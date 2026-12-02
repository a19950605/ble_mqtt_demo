/** Parse BLE AD structures from a hex advertising payload. */
export function parseAdvHex(hex = '') {
  const clean = String(hex).replace(/[^0-9a-fA-F]/g, '')
  const bytes = []
  for (let i = 0; i + 1 < clean.length; i += 2) {
    bytes.push(parseInt(clean.slice(i, i + 2), 16))
  }

  const fields = []
  let i = 0
  while (i < bytes.length) {
    const len = bytes[i]
    if (len === 0 || i + len >= bytes.length) break
    const type = bytes[i + 1]
    const data = bytes.slice(i + 2, i + 1 + len)
    fields.push({ type, data })
    i += len + 1
  }
  return fields
}

function companyName(id) {
  const map = {
    0x004c: 'Apple',
    0x0006: 'Microsoft',
    0x0075: 'Samsung',
    0x00e0: 'Google',
    0x00d2: 'Sony',
    0x038f: 'Xiaomi',
    0x015d: 'Estimote',
    0x0059: 'Nordic',
  }
  return map[id] || `廠商 0x${id.toString(16).toUpperCase().padStart(4, '0')}`
}

/**
 * Apple manufacturer Continuity type → short label.
 * These are broadcast *services*, not phone models.
 */
function appleContinuityLabel(typeByte) {
  switch (typeByte) {
    case 0x01:
      return 'Apple AirPrint'
    case 0x05:
      return 'Apple AirDrop'
    case 0x07:
      return 'Apple AirPods'
    case 0x08:
      return 'Apple Siri'
    case 0x09:
      return 'Apple AirPlay'
    case 0x0b:
      return 'Apple Watch'
    case 0x0c:
      return 'Apple Handoff'
    case 0x0d:
      return 'Apple Tether'
    case 0x0e:
      return 'Apple Tether'
    case 0x0f:
      return 'Apple Nearby'
    case 0x10:
      return 'Apple Nearby'
    case 0x12:
      return 'Apple Find My'
    default:
      return 'Apple Continuity'
  }
}

function decodeManufacturer(data) {
  if (data.length < 2) return null
  const companyId = data[0] | (data[1] << 8)
  const payload = data.slice(2)

  if (companyId === 0x004c) {
    if (payload[0] === 0x02 && payload[1] === 0x15) return 'Apple iBeacon'
    if (payload.length >= 1) return appleContinuityLabel(payload[0])
    return 'Apple'
  }

  if (companyId === 0x0006) return 'Microsoft'
  if (companyId === 0x0075) return 'Samsung'
  if (companyId === 0x00d2) return 'Sony'
  if (companyId === 0x038f) return 'Xiaomi'

  return companyName(companyId)
}

function decodeServiceData(uuid16) {
  if (uuid16 === 0xfeaa) return 'Eddystone'
  if (uuid16 === 0xfd6f) return 'Exposure Notif'
  return null
}

/** Local name from gateway field or AD Complete/Short Local Name. */
export function localNameOf(device = {}) {
  const fromGw = String(device.name || '').trim()
  if (fromGw) return fromGw

  const fields = parseAdvHex(device.adv || '')
  for (const f of fields) {
    // 0x09 Complete Local Name, 0x08 Shortened Local Name
    if ((f.type === 0x09 || f.type === 0x08) && f.data.length) {
      const s = Buffer.from(f.data).toString('utf8').replace(/\0/g, '').trim()
      if (s) return s
    }
  }
  return ''
}

/**
 * Broadcast category decoded from advertising bytes.
 * Not a handset model — most phones hide the real model and only emit Continuity/MSFT frames.
 */
export function broadcastKindOf(device = {}) {
  if (device.type === 1) return 'iBeacon'
  if (device.type === 2) return 'Eddystone UID'
  if (device.type === 3) return 'Eddystone URL'
  if (device.type === 4) return 'Eddystone TLM'
  if (device.type === 5) return 'Eddystone EID'

  const fields = parseAdvHex(device.adv || '')
  for (const f of fields) {
    if (f.type === 0xff) {
      const label = decodeManufacturer(f.data)
      if (label) return label
    }
    if (f.type === 0x16 && f.data.length >= 2) {
      const uuid16 = f.data[0] | (f.data[1] << 8)
      const label = decodeServiceData(uuid16)
      if (label) return label
    }
  }
  return '未知'
}

/** @deprecated prefer localNameOf + broadcastKindOf */
export function classifyDevice(device = {}) {
  return localNameOf(device) || broadcastKindOf(device)
}

export function formatMac(raw = '') {
  const hex = String(raw).replace(/[^0-9A-Fa-f]/g, '').toUpperCase()
  if (hex.length !== 12) return raw
  return hex.match(/.{1,2}/g).join(':')
}
