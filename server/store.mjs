import { broadcastKindOf, formatMac, localNameOf } from './decode.mjs'
import { CATEGORY_ORDER, clientCategory } from './categories.mjs'
import { config } from './config.mjs'
import { recordCctvCrossing, getCctvWeekReport, loadDayRecord } from './cctvHistory.mjs'

/** Shop local time (EC2 is often UTC — without this, hourly unique stays 0 all morning HKT) */
const STORE_TZ = process.env.STORE_TZ || 'Asia/Hong_Kong'

function tzParts(tsSec) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: STORE_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  })
  const map = {}
  for (const p of fmt.formatToParts(new Date(tsSec * 1000))) {
    if (p.type !== 'literal') map[p.type] = p.value
  }
  return map
}

function dayKey(tsSec) {
  const p = tzParts(tsSec)
  return `${p.year}-${p.month}-${p.day}`
}

function formatTs(tsSec) {
  if (!tsSec) return ''
  const p = tzParts(tsSec)
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`
}

function hourOf(tsSec) {
  return Number(tzParts(tsSec).hour)
}

function emptyHourly() {
  const rows = []
  for (let h = config.analytics.businessHours.start; h < config.analytics.businessHours.end; h++) {
    const pad = (n) => String(n).padStart(2, '0')
    rows.push({
      label: `${pad(h)}:00`,
      range: `${pad(h)}:00–${pad(h + 1)}:00`,
      enter: 0,
      exit: 0,
      inside: 0,
      camEnter: 0,
      camExit: 0,
      bleSightings: 0,
      uniqueMacs: new Set(),
      nearMacs: new Set(),
    })
  }
  return rows
}

function hourRow(hourly, tsSec) {
  const h = hourOf(tsSec)
  return hourly.find((r) => Number(r.label.slice(0, 2)) === h) || null
}

function ensureProfile(state, mac, meta = {}) {
  let p = state.deviceProfiles.get(mac)
  if (!p) {
    p = {
      mac,
      name: meta.name || '',
      category: meta.category || '',
      kind: meta.kind || '',
      firstSeen: meta.ts,
      lastSeen: meta.ts,
      maxRssi: meta.rssi ?? -999,
      visits: [],
    }
    state.deviceProfiles.set(mac, p)
  }
  return p
}

export function createStore() {
  const state = {
    lastHeartbeatAt: null,
    lastEventAt: null,
    cameraOnline: false,
    cameraLastHeartbeat: null,
    // Legacy flags — leave null so BLE today.enter/exit stay BLE-only (unchanged)
    cameraEnterToday: null,
    cameraExitToday: null,
    // CCTV page only — never fed into today.enter / today.exit
    cctvEnterToday: 0,
    cctvExitToday: 0,
    cctvInside: 0,
    cctvPeakInside: 0,
    cctvPeopleNow: 0,
    cctvMaleToday: 0,
    cctvFemaleToday: 0,
    cctvAgeBuckets: {},
    bleEnterToday: 0,
    bleExitToday: 0,
    scanBatches: [],
    lastPacketSize: 0,
    recentSignals: [],
    activeSessions: new Map(),
    closedSessions: [],
    macDays: new Map(),
    nearMacDays: new Map(),
    visitCountToday: new Map(),
    /** mac -> full profile with visit timeline */
    deviceProfiles: new Map(),
    deviceTypeCounts: new Map(),
    /** category -> Set(mac) — unique devices per source bucket */
    categoryMacs: new Map(),
    hourly: emptyHourly(),
    today: dayKey(Math.floor(Date.now() / 1000)),
  }

  // Restore today's CCTV totals from disk after process restart
  ;(function hydrateCctv() {
    const rec = loadDayRecord(state.today)
    if (!rec) return
    state.cctvEnterToday = rec.enter || 0
    state.cctvExitToday = rec.exit || 0
    state.cctvInside = Math.max(0, (rec.enter || 0) - (rec.exit || 0))
    // Hydrate peak from disk but never treat enter−exit as concurrent peak
    state.cctvPeakInside = Math.max(0, Number(rec.peakInside) || 0)
    for (const [hk, v] of Object.entries(rec.byHour || {})) {
      const row = state.hourly.find((r) => r.label.startsWith(hk))
      if (!row) continue
      row.camEnter = v.enter || 0
      row.camExit = v.exit || 0
    }
  })()

  function ensureDay(tsSec) {
    const key = dayKey(tsSec)
    if (key !== state.today) {
      state.today = key
      state.closedSessions = []
      state.deviceTypeCounts = new Map()
      state.categoryMacs = new Map()
      state.hourly = emptyHourly()
      state.bleEnterToday = 0
      state.bleExitToday = 0
      state.cameraEnterToday = null
      state.cameraExitToday = null
      state.cctvEnterToday = 0
      state.cctvExitToday = 0
      state.cctvInside = 0
      state.cctvPeakInside = 0
      state.cctvPeopleNow = 0
      state.cctvMaleToday = 0
      state.cctvFemaleToday = 0
      state.cctvAgeBuckets = {}
      state.scanBatches = []
      state.activeSessions.clear()
      state.nearMacDays = new Map()
      state.visitCountToday = new Map()
      state.deviceProfiles = new Map()
    }
  }

  function bumpPeakFromPeopleNow() {
    // Peak = max concurrent people actually seen on camera — never enter−exit drift
    if (state.cctvPeopleNow > state.cctvPeakInside) {
      state.cctvPeakInside = state.cctvPeopleNow
    }
  }

  function ingestCameraHeartbeat(meta = {}) {
    const tm = Math.floor(Date.now() / 1000)
    ensureDay(tm)
    state.cameraOnline = true
    state.cameraLastHeartbeat = tm
    if (meta.people != null && Number.isFinite(Number(meta.people))) {
      state.cctvPeopleNow = Math.max(0, Number(meta.people))
      // A missed exit leaves enter−exit at 1 after the room is empty
      if (state.cctvInside > state.cctvPeopleNow) {
        state.cctvInside = state.cctvPeopleNow
      }
      if (state.cctvPeopleNow > state.cctvPeakInside) {
        state.cctvPeakInside = state.cctvPeopleNow
      }
    }
  }

  /** CCTV crossing — does not touch BLE today.enter/exit */
  function ingestCameraCrossing(direction, meta = {}) {
    const tm = Math.floor(Date.now() / 1000)
    ensureDay(tm)
    state.cameraOnline = true
    state.cameraLastHeartbeat = tm
    const row = hourRow(state.hourly, tm)
    if (direction === 'in') {
      state.cctvEnterToday += 1
      state.cctvInside += 1
      // Do not bump peak from enter−exit; peak only from visible peopleNow
      if (row) row.camEnter = (row.camEnter || 0) + 1
      const g = String(meta.gender || '').toLowerCase()
      if (g === 'male') state.cctvMaleToday += 1
      if (g === 'female') state.cctvFemaleToday += 1
      const age = String(meta.ageBucket || meta.age_bucket || '').trim()
      if (age) {
        state.cctvAgeBuckets[age] = (state.cctvAgeBuckets[age] || 0) + 1
      }
    } else if (direction === 'out') {
      state.cctvExitToday += 1
      state.cctvInside = Math.max(0, state.cctvInside - 1)
      if (row) row.camExit = (row.camExit || 0) + 1
    }
    recordCctvCrossing(dayKey(tm), hourOf(tm), direction, {
      peakInside: state.cctvPeakInside,
    })
  }

  function addCategoryMac(category, mac) {
    let set = state.categoryMacs.get(category)
    if (!set) {
      set = new Set()
      state.categoryMacs.set(category, set)
    }
    set.add(mac)
  }

  function bump(map, key) {
    map.set(key, (map.get(key) || 0) + 1)
  }

  function recomputeHourlyInside() {
    let inside = 0
    for (const row of state.hourly) {
      inside = Math.max(0, inside + row.enter - row.exit)
      row.inside = inside
    }
  }

  function recordEnter(tsSec, mac, meta) {
    state.bleEnterToday += 1
    const row = hourRow(state.hourly, tsSec)
    if (row) row.enter += 1
    bump(state.visitCountToday, mac)
    recomputeHourlyInside()

    const p = ensureProfile(state, mac, { ...meta, ts: tsSec })
    p.name = meta.name || p.name
    p.category = meta.category || p.category
    p.kind = meta.kind || p.kind
    p.lastSeen = tsSec
    if (meta.rssi != null && meta.rssi > p.maxRssi) p.maxRssi = meta.rssi
    p.visits.push({
      enterAt: tsSec,
      exitAt: null,
      rssi: meta.rssi ?? null,
    })
  }

  function recordExit(tsSec, mac, sess) {
    state.bleExitToday += 1
    const row = hourRow(state.hourly, tsSec)
    if (row) row.exit += 1
    recomputeHourlyInside()

    const p = state.deviceProfiles.get(mac)
    if (p) {
      p.lastSeen = tsSec
      const open = [...p.visits].reverse().find((v) => v.exitAt == null)
      if (open) {
        open.exitAt = tsSec
        open.rssi = sess?.rssi ?? open.rssi
      }
    }
  }

  function closeStaleSessions(nowSec) {
    const gap = config.analytics.sessionGapSec
    for (const [mac, sess] of state.activeSessions) {
      if (nowSec - sess.last >= gap) {
        state.closedSessions.push({ ...sess, mac, ended: sess.last })
        state.activeSessions.delete(mac)
        recordExit(sess.last, mac, sess)
      }
    }
  }

  function ingestHeartbeat(msg) {
    const tm = Number(msg.tm) || Math.floor(Date.now() / 1000)
    ensureDay(tm)
    state.lastHeartbeatAt = tm
  }

  function ingestScanEvent(msg) {
    const tm = Number(msg.tm) || Math.floor(Date.now() / 1000)
    ensureDay(tm)
    state.lastEventAt = tm

    const devices = Array.isArray(msg.devices) ? msg.devices : []
    const n = devices.length || Number(msg.total) || 0
    state.lastPacketSize = n
    state.scanBatches.push({ t: tm, n })
    state.scanBatches = state.scanBatches.filter((b) => b.t >= tm - 120)

    closeStaleSessions(tm)

    for (const dev of devices) {
      const mac = String(dev.mac || '').toUpperCase()
      if (!mac) continue
      const rssi = Number(dev.rssi)
      const localName = localNameOf(dev)
      const kind = broadcastKindOf(dev)
      const category = clientCategory(kind)
      const near = Number.isFinite(rssi) && rssi >= config.analytics.rssiThreshold
      const meta = { name: localName, category, kind, rssi, ts: tm }

      state.recentSignals.unshift({
        name: localName || '—',
        kind,
        category,
        mac: formatMac(mac),
        rssi,
        near,
        at: tm,
      })
      if (state.recentSignals.length > config.analytics.recentLimit) {
        state.recentSignals.length = config.analytics.recentLimit
      }

      bump(state.deviceTypeCounts, kind)

      const hrow = hourRow(state.hourly, tm)
      if (hrow) {
        hrow.bleSightings += 1
        hrow.uniqueMacs.add(mac)
        if (near) hrow.nearMacs.add(mac)
      }

      const days = state.macDays.get(mac) || new Set()
      days.add(dayKey(tm))
      state.macDays.set(mac, days)

      if (!near) continue

      // 裝置來源 = unique near-range MACs per category (not packet hits)
      addCategoryMac(category, mac)

      const nearDays = state.nearMacDays.get(mac) || new Set()
      nearDays.add(dayKey(tm))
      state.nearMacDays.set(mac, nearDays)

      const existing = state.activeSessions.get(mac)
      if (existing) {
        existing.last = tm
        existing.rssi = rssi
        existing.label = kind
        existing.category = category
        existing.name = localName || existing.name
        const p = ensureProfile(state, mac, meta)
        p.lastSeen = tm
        p.name = localName || p.name
        p.category = category
        if (rssi > p.maxRssi) p.maxRssi = rssi
      } else {
        state.activeSessions.set(mac, {
          first: tm,
          last: tm,
          label: kind,
          category,
          name: localName,
          rssi,
          day: dayKey(tm),
        })
        recordEnter(tm, mac, meta)
      }
    }
  }

  function countInWindow(seconds, nowSec) {
    const from = nowSec - seconds
    return state.scanBatches
      .filter((b) => b.t >= from)
      .reduce((sum, b) => sum + b.n, 0)
  }

  function countMacsOnDay(map, day) {
    let n = 0
    for (const days of map.values()) {
      if (days.has(day)) n++
    }
    return n
  }

  function returningToday() {
    let n = 0
    for (const count of state.visitCountToday.values()) {
      if (count >= 2) n++
    }
    return n
  }

  function dwellBuckets() {
    closeStaleSessions(Math.floor(Date.now() / 1000))
    const all = [
      ...state.closedSessions.map((s) => (s.ended || s.last) - s.first),
      ...[...state.activeSessions.values()].map((s) => s.last - s.first),
    ].map((sec) => Math.max(0, sec))

    const buckets = [
      { label: '少於 2 分鐘', count: 0 },
      { label: '2–5 分鐘', count: 0 },
      { label: '5–10 分鐘', count: 0 },
      { label: '10–20 分鐘', count: 0 },
      { label: '20 分鐘以上', count: 0 },
    ]
    for (const sec of all) {
      const min = sec / 60
      if (min < 2) buckets[0].count++
      else if (min < 5) buckets[1].count++
      else if (min < 10) buckets[2].count++
      else if (min < 20) buckets[3].count++
      else buckets[4].count++
    }
    return buckets
  }

  function medianDwellMinutes() {
    closeStaleSessions(Math.floor(Date.now() / 1000))
    const mins = [
      ...state.closedSessions.map((s) => ((s.ended || s.last) - s.first) / 60),
      ...[...state.activeSessions.values()].map((s) => (s.last - s.first) / 60),
    ]
      .filter((m) => m >= 0)
      .sort((a, b) => a - b)
    if (!mins.length) return 0
    const mid = Math.floor(mins.length / 2)
    const v = mins.length % 2 ? mins[mid] : (mins[mid - 1] + mins[mid]) / 2
    return Math.round(v * 10) / 10
  }

  function buildDetails() {
    const nowSec = Math.floor(Date.now() / 1000)
    // Close open visit display times for active sessions without mutating exit
    const uniqueDevices = []
    const returningDevices = []
    const staySessions = []
    const movementLog = []

    for (const [mac, p] of state.deviceProfiles) {
      const visits = p.visits.map((v, idx) => {
        const end = v.exitAt ?? (state.activeSessions.has(mac) ? nowSec : v.enterAt)
        const dwellSec = Math.max(0, end - v.enterAt)
        return {
          visitNo: idx + 1,
          enterAt: v.enterAt,
          enterAtText: formatTs(v.enterAt),
          exitAt: v.exitAt,
          exitAtText: v.exitAt ? formatTs(v.exitAt) : state.activeSessions.has(mac) ? '仍在店內' : '',
          dwellSec,
          dwellMin: Math.round((dwellSec / 60) * 10) / 10,
          status: v.exitAt ? '已離店' : state.activeSessions.has(mac) ? '在店內' : '未知',
        }
      })

      const totalDwell = visits.reduce((s, v) => s + v.dwellSec, 0)
      const row = {
        mac: formatMac(mac),
        name: p.name || '—',
        category: p.category || '—',
        kind: p.kind || '—',
        firstSeen: formatTs(p.firstSeen),
        lastSeen: formatTs(p.lastSeen),
        firstSeenAt: p.firstSeen,
        lastSeenAt: p.lastSeen,
        visitCount: visits.length,
        maxRssi: p.maxRssi > -900 ? p.maxRssi : '',
        totalDwellMin: Math.round((totalDwell / 60) * 10) / 10,
        visits,
      }
      uniqueDevices.push(row)

      if (visits.length >= 2) {
        returningDevices.push({
          ...row,
          visitTimes: visits.map((v) => `${v.enterAtText} → ${v.exitAtText || '…'}`).join(' | '),
        })
      }

      for (const v of visits) {
        movementLog.push({
          mac: row.mac,
          name: row.name,
          category: row.category,
          event: '入店',
          time: v.enterAtText,
          at: v.enterAt,
        })
        if (v.exitAt) {
          movementLog.push({
            mac: row.mac,
            name: row.name,
            category: row.category,
            event: '離店',
            time: v.exitAtText,
            at: v.exitAt,
          })
        }
        if (v.dwellSec >= 30) {
          staySessions.push({
            mac: row.mac,
            name: row.name,
            category: row.category,
            enterAt: v.enterAtText,
            exitAt: v.exitAtText || '仍在店內',
            dwellMin: v.dwellMin,
            dwellSec: v.dwellSec,
            status: v.status,
            visitNo: v.visitNo,
          })
        }
      }
    }

    uniqueDevices.sort((a, b) => (a.firstSeenAt || 0) - (b.firstSeenAt || 0))
    returningDevices.sort((a, b) => b.visitCount - a.visitCount)
    staySessions.sort((a, b) => b.dwellSec - a.dwellSec)
    movementLog.sort((a, b) => (a.at || 0) - (b.at || 0))

    return { uniqueDevices, returningDevices, staySessions, movementLog }
  }

  function clientCategories() {
    const rows = CATEGORY_ORDER.map((name) => ({
      name,
      count: state.categoryMacs.get(name)?.size || 0,
    })).filter((r) => r.count > 0)
    for (const [name, set] of state.categoryMacs) {
      if (!CATEGORY_ORDER.includes(name) && set.size > 0) {
        rows.push({ name, count: set.size })
      }
    }
    return rows.sort((a, b) => b.count - a.count)
  }

  function snapshot() {
    const nowSec = Math.floor(Date.now() / 1000)
    ensureDay(nowSec)
    closeStaleSessions(nowSec)

    const lastBle = Math.max(state.lastHeartbeatAt || 0, state.lastEventAt || 0)
    const bleOnline = lastBle > 0 && nowSec - lastBle < 90

    const cameraOnline =
      state.cameraLastHeartbeat != null && nowSec - state.cameraLastHeartbeat < 30
    state.cameraOnline = cameraOnline
    // Stale people count when agent hung / stopped — don't keep showing 畫面人數 1
    if (!cameraOnline) state.cctvPeopleNow = 0

    // Identical to original: cameraEnterToday stays null → always BLE for today.*
    const enter =
      state.cameraEnterToday != null ? state.cameraEnterToday : state.bleEnterToday
    const exit =
      state.cameraExitToday != null ? state.cameraExitToday : state.bleExitToday
    const insideEst = Math.max(0, state.activeSessions.size)

    const nearbyList = [...state.activeSessions.entries()]
      .sort((a, b) => b[1].rssi - a[1].rssi)
      .slice(0, 40)
      .map(([mac, s]) => ({
        name: s.name || '—',
        category: s.category || clientCategory(s.label),
        mac: formatMac(mac),
        rssi: s.rssi,
        dwellMin: Math.round(((s.last - s.first) / 60) * 10) / 10,
        enterAt: formatTs(s.first),
      }))

    const hourly = state.hourly.map((r) => ({
      label: r.label,
      range: r.range,
      enter: r.enter,
      exit: r.exit,
      inside: r.inside,
      bleSightings: r.bleSightings,
      uniqueDevices: r.uniqueMacs.size,
      nearDevices: r.nearMacs.size,
      camEnter: r.camEnter || 0,
      camExit: r.camExit || 0,
    }))

    const peak = [...hourly].sort((a, b) => b.nearDevices - a.nearDevices)[0]
    const peakLabel = peak && peak.nearDevices > 0 ? peak.label : '無'
    const nearToday = countMacsOnDay(state.nearMacDays, state.today)
    const rawToday = countMacsOnDay(state.macDays, state.today)
    const returning = returningToday()
    const details = buildDetails()

    return {
      type: 'snapshot',
      at: nowSec,
      gateway: {
        ip: config.gatewayIp,
        mac: config.mqtt.gatewayMac,
        eventTopic: `gateway/${config.mqtt.gatewayMac}/event`,
        mqttUrl: config.mqtt.url,
      },
      status: {
        bleOnline,
        lastBleAt: lastBle || null,
        cameraOnline,
        cameraLastHeartbeat: state.cameraLastHeartbeat,
        countsFrom: state.cameraEnterToday != null ? 'camera' : 'ble',
      },
      client: {
        nearbyNow: state.activeSessions.size,
        nearToday,
        visitIndex: details.staySessions.length,
        returningNear: returning,
        medianDwellMin: medianDwellMinutes(),
        peakPeriod: peakLabel,
        categories: clientCategories(),
        nearbyList,
      },
      // CCTV page only
      camera: {
        enter: state.cctvEnterToday,
        exit: state.cctvExitToday,
        inside: Math.max(0, state.cctvInside),
        peakInside: state.cctvPeakInside,
        peopleNow: state.cctvPeopleNow,
        male: state.cctvMaleToday,
        female: state.cctvFemaleToday,
        ageBuckets: { ...state.cctvAgeBuckets },
        timezone: STORE_TZ,
      },
      cctvReport: getCctvWeekReport(dayKey(nowSec), {
        enter: state.cctvEnterToday,
        exit: state.cctvExitToday,
        inside: Math.max(0, state.cctvInside),
        peakInside: state.cctvPeakInside,
        hourly: hourly.map((h) => ({
          label: h.label,
          range: h.range,
          enter: h.camEnter,
          exit: h.camExit,
        })),
      }),
      today: {
        date: state.today,
        enter,
        exit,
        inside: insideEst,
        uniqueDevices: nearToday,
        rawUniqueDevices: rawToday,
        returningDevices: returning,
        medianDwellMin: medianDwellMinutes(),
        peakPeriod: peakLabel,
      },
      details,
      scan: {
        last10s: countInWindow(10, nowSec),
        last1m: countInWindow(60, nowSec),
        latestPacket: state.lastPacketSize,
        refreshedAt: state.lastEventAt,
      },
      recentSignals: state.recentSignals.filter((s) => s.near).slice(0, 25),
      recentSignalsAll: state.recentSignals.slice(0, 25),
      hourly,
      dwell: dwellBuckets(),
      deviceTypes: [...state.deviceTypeCounts.entries()]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 20),
      config: {
        rssiThreshold: config.analytics.rssiThreshold,
        sessionGapSec: config.analytics.sessionGapSec,
      },
    }
  }

  return {
    ingestHeartbeat,
    ingestScanEvent,
    ingestCameraHeartbeat,
    ingestCameraCrossing,
    snapshot,
    markMqtt() {},
  }
}
