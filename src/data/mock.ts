export type BleSignal = {
  name: string
  kind?: string
  category?: string
  mac: string
  rssi: number
}

export type HourlyBucket = {
  label: string
  enter: number
  exit: number
  inside: number
}

export type DwellBucket = {
  label: string
  count: number
}

export type DeviceTypeStat = {
  name: string
  count: number
}

export const GATEWAY = {
  ip: '192.168.50.7',
  mqttHost: '18.166.29.197',
  clientId: '28ABFAF89854',
  eventTopic: 'gateway/28ABFAF89854/event',
  heartbeatTopic: 'gateway/28ABFAF89854/heartbeat',
} as const

function formatMac(raw: string) {
  return raw
    .replace(/[^0-9A-Fa-f]/g, '')
    .toUpperCase()
    .match(/.{1,2}/g)
    ?.join(':') ?? raw
}

export const liveSignals: BleSignal[] = [
  { name: '—', kind: 'Microsoft', mac: formatMac('2778FF1C5E11'), rssi: -26 },
  { name: '—', kind: 'Apple Find My', mac: formatMac('5E9E1A2B4C01'), rssi: -27 },
  { name: '—', kind: 'Apple Continuity', mac: formatMac('A1B2C3D4E5F6'), rssi: -28 },
  { name: 'Y25_7024', kind: '未知', mac: formatMac('7024AABBCC01'), rssi: -29 },
  { name: '—', kind: '未知', mac: formatMac('112233445566'), rssi: -30 },
  { name: '—', kind: 'Apple AirPods', mac: formatMac('88AA99BB77CC'), rssi: -31 },
  { name: '—', kind: 'Apple Nearby', mac: formatMac('CCDDEEFF0011'), rssi: -32 },
  { name: '—', kind: 'Apple Handoff', mac: formatMac('334455667788'), rssi: -33 },
  { name: '—', kind: 'Samsung', mac: formatMac('998877665544'), rssi: -34 },
  { name: '—', kind: 'Microsoft', mac: formatMac('556677889900'), rssi: -34 },
]

export const hourlyData: HourlyBucket[] = [
  { label: '09:00–10:00', enter: 0, exit: 0, inside: 0 },
  { label: '10:00–11:00', enter: 0, exit: 0, inside: 0 },
  { label: '11:00–12:00', enter: 0, exit: 0, inside: 0 },
  { label: '12:00–13:00', enter: 0, exit: 0, inside: 0 },
  { label: '13:00–14:00', enter: 0, exit: 0, inside: 0 },
  { label: '14:00–15:00', enter: 0, exit: 0, inside: 0 },
  { label: '15:00–16:00', enter: 0, exit: 0, inside: 0 },
  { label: '16:00–17:00', enter: 0, exit: 0, inside: 0 },
  { label: '17:00–18:00', enter: 0, exit: 0, inside: 0 },
  { label: '18:00–19:00', enter: 0, exit: 0, inside: 0 },
  { label: '19:00–20:00', enter: 0, exit: 0, inside: 0 },
  { label: '20:00–21:00', enter: 0, exit: 0, inside: 0 },
]

/** Demo chart values so bars are visible before camera data arrives */
export const hourlyDemo: HourlyBucket[] = [
  { label: '09:00', enter: 12, exit: 4, inside: 8 },
  { label: '10:00', enter: 28, exit: 18, inside: 18 },
  { label: '11:00', enter: 41, exit: 30, inside: 29 },
  { label: '12:00', enter: 55, exit: 48, inside: 36 },
  { label: '13:00', enter: 38, exit: 42, inside: 32 },
  { label: '14:00', enter: 33, exit: 29, inside: 36 },
  { label: '15:00', enter: 47, exit: 35, inside: 48 },
  { label: '16:00', enter: 52, exit: 44, inside: 56 },
  { label: '17:00', enter: 61, exit: 50, inside: 67 },
  { label: '18:00', enter: 49, exit: 55, inside: 61 },
  { label: '19:00', enter: 36, exit: 48, inside: 49 },
  { label: '20:00', enter: 18, exit: 40, inside: 27 },
]

export const dwellBuckets: DwellBucket[] = [
  { label: '2 分鐘以內', count: 91 },
  { label: '2–5 分鐘', count: 61 },
  { label: '5–10 分鐘', count: 56 },
  { label: '10–20 分鐘', count: 44 },
  { label: '20 分鐘以上', count: 2 },
]

export const deviceTypes: DeviceTypeStat[] = [
  { name: 'Apple Nearby', count: 1108 },
  { name: 'Apple Find My', count: 850 },
  { name: '未知', count: 504 },
  { name: 'Microsoft', count: 250 },
  { name: 'Apple AirPods', count: 249 },
  { name: 'Apple Continuity', count: 93 },
  { name: 'Apple AirPlay', count: 85 },
  { name: 'Apple Handoff', count: 74 },
  { name: 'Apple iBeacon', count: 41 },
  { name: 'Sony', count: 28 },
  { name: 'Xiaomi', count: 22 },
  { name: 'Samsung', count: 19 },
]

export function nowStamp() {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

export function todayInputValue() {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
