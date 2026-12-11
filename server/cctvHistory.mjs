/**
 * Persist CCTV daily enter/exit so /cctv/report can show real (not mock) data.
 * File: server/data/cctv-daily.json
 */
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DATA_DIR = path.join(__dirname, 'data')
const FILE = path.join(DATA_DIR, 'cctv-daily.json')

function ensure() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true })
  if (!fs.existsSync(FILE)) fs.writeFileSync(FILE, '{}', 'utf8')
}

function readAll() {
  ensure()
  try {
    return JSON.parse(fs.readFileSync(FILE, 'utf8') || '{}')
  } catch {
    return {}
  }
}

function writeAll(data) {
  ensure()
  fs.writeFileSync(FILE, JSON.stringify(data, null, 2), 'utf8')
}

function emptyDay() {
  return { enter: 0, exit: 0, byHour: {} }
}

export function loadDayRecord(day) {
  const all = readAll()
  return all[day] || null
}

/** direction: 'in' | 'out' */
export function recordCctvCrossing(day, hour, direction, extra = {}) {
  const all = readAll()
  const row = all[day] || emptyDay()
  const hk = String(hour).padStart(2, '0')
  if (!row.byHour[hk]) row.byHour[hk] = { enter: 0, exit: 0 }
  if (direction === 'in') {
    row.enter += 1
    row.byHour[hk].enter += 1
  } else if (direction === 'out') {
    row.exit += 1
    row.byHour[hk].exit += 1
  }
  if (extra.peakInside != null) {
    row.peakInside = Math.max(row.peakInside || 0, Number(extra.peakInside) || 0)
  }
  all[day] = row
  writeAll(all)
}

function shiftDay(dayStr, delta) {
  const [y, m, d] = dayStr.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  dt.setUTCDate(dt.getUTCDate() + delta)
  const pad = (n) => String(n).padStart(2, '0')
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`
}

const WEEKDAY_ZH = ['日', '一', '二', '三', '四', '五', '六']

function weekdayLabel(dayStr) {
  const [y, m, d] = dayStr.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return WEEKDAY_ZH[dt.getUTCDay()]
}

function shortDate(dayStr) {
  const [, m, d] = dayStr.split('-')
  return `${Number(m)}/${Number(d)}`
}

/**
 * Build last-7-days report. `todayLive` overlays in-memory today (survives before persist catches up).
 */
export function getCctvWeekReport(todayKey, todayLive = null) {
  const all = readAll()
  if (todayLive) {
    const prev = all[todayKey] || emptyDay()
    const byHour = { ...(prev.byHour || {}) }
    // Merge live hourly without wiping disk data after restart (memory starts at 0)
    if (Array.isArray(todayLive.hourly)) {
      for (const h of todayLive.hourly) {
        const hk = String(h.label || '').slice(0, 2)
        if (!hk) continue
        const liveEnter = h.enter || 0
        const liveExit = h.exit || 0
        if (liveEnter === 0 && liveExit === 0) continue
        const old = byHour[hk] || { enter: 0, exit: 0 }
        byHour[hk] = {
          enter: Math.max(old.enter || 0, liveEnter),
          exit: Math.max(old.exit || 0, liveExit),
        }
      }
    }
    all[todayKey] = {
      enter: Math.max(prev.enter || 0, todayLive.enter || 0),
      exit: Math.max(prev.exit || 0, todayLive.exit || 0),
      peakInside: Math.max(prev.peakInside || 0, todayLive.peakInside || 0),
      byHour,
    }
  }

  const days = []
  for (let i = 6; i >= 0; i--) {
    const key = shiftDay(todayKey, -i)
    const row = all[key] || emptyDay()
    days.push({
      date: key,
      short: shortDate(key),
      weekday: weekdayLabel(key),
      enter: row.enter || 0,
      exit: row.exit || 0,
      footfall: row.enter || 0,
      byHour: row.byHour || {},
    })
  }

  const totalFootfall = days.reduce((s, d) => s + d.footfall, 0)
  const daysWithData = days.filter((d) => d.footfall > 0 || d.exit > 0).length || 1
  const avgDaily = Math.round(totalFootfall / daysWithData)

  let peakDay = days[0]
  for (const d of days) {
    if (d.footfall > peakDay.footfall) peakDay = d
  }

  // Aggregate hourly share across the week (enter counts)
  const hourBuckets = [
    { label: '09-11', hours: ['09', '10'] },
    { label: '11-13', hours: ['11', '12'] },
    { label: '13-15', hours: ['13', '14'] },
    { label: '15-17', hours: ['15', '16'] },
    { label: '17-21', hours: ['17', '18', '19', '20'] },
  ]
  const hourTotals = hourBuckets.map((b) => {
    let n = 0
    for (const d of days) {
      for (const h of b.hours) n += d.byHour[h]?.enter || 0
    }
    return { label: b.label, count: n }
  })
  const hourSum = hourTotals.reduce((s, h) => s + h.count, 0) || 1
  const hourlyShare = hourTotals.map((h) => ({
    label: h.label,
    count: h.count,
    pct: Math.round((h.count / hourSum) * 100),
  }))

  // Per-date hourly (not collapsed across the week)
  const businessHours = []
  for (let h = 9; h < 21; h++) businessHours.push(String(h).padStart(2, '0'))
  const hourlyByDay = days.map((d) => {
    const hours = businessHours.map((hk) => ({
      hour: `${hk}:00`,
      enter: d.byHour[hk]?.enter || 0,
      exit: d.byHour[hk]?.exit || 0,
    }))
    const dayEnter = hours.reduce((s, x) => s + x.enter, 0) || 1
    return {
      date: d.date,
      short: d.short,
      weekday: d.weekday,
      totalEnter: d.enter,
      totalExit: d.exit,
      hours: hours.map((x) => ({
        ...x,
        pct: Math.round((x.enter / dayEnter) * 100),
      })),
      buckets: hourBuckets.map((b) => {
        let n = 0
        let x = 0
        for (const h of b.hours) {
          n += d.byHour[h]?.enter || 0
          x += d.byHour[h]?.exit || 0
        }
        return { label: b.label, enter: n, exit: x }
      }),
    }
  })

  let peakSlot = { label: '—', count: 0 }
  for (const h of hourTotals) {
    if (h.count > peakSlot.count) peakSlot = { label: h.label, count: h.count }
  }

  const weekdayShareRaw = days.map((d) => ({
    label: d.weekday,
    count: d.footfall,
  }))
  const wdSum = weekdayShareRaw.reduce((s, w) => s + w.count, 0) || 1
  const weekdayShare = weekdayShareRaw.map((w) => ({
    label: w.label,
    count: w.count,
    pct: Math.round((w.count / wdSum) * 100),
  }))

  return {
    timezone: process.env.STORE_TZ || 'Asia/Hong_Kong',
    storeName: 'JTSoft',
    weekRange: {
      start: days[0].date,
      end: days[6].date,
      label: `${days[0].date} – ${days[6].date}`,
    },
    kpis: {
      totalFootfall,
      avgDaily,
      peakSlot: {
        hours: peakSlot.label,
        count: peakSlot.count,
      },
      peakDay: {
        date: peakDay.date,
        short: peakDay.short,
        count: peakDay.footfall,
        vsAvgPct: avgDaily ? ((peakDay.footfall - avgDaily) / avgDaily) * 100 : 0,
      },
      todayEnter: todayLive?.enter ?? all[todayKey]?.enter ?? 0,
      todayExit: todayLive?.exit ?? all[todayKey]?.exit ?? 0,
      todayInside: todayLive?.inside ?? 0,
    },
    dailyTrend: days.map((d) => ({
      date: d.short,
      label: d.weekday,
      count: d.footfall,
      exit: d.exit,
    })),
    hourlyShare,
    hourlyByDay,
    weekdayShare,
    note: '每日入／離即時寫入 server/data/cctv-daily.json（不是只存一週一次）。報告視圖為最近 7 日滾動。年齡／性別為粗估，可關。',
  }
}
