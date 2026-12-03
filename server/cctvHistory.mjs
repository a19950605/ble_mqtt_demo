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

/** direction: 'in' | 'out' */
export function recordCctvCrossing(day, hour, direction) {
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
    all[todayKey] = {
      enter: Math.max(prev.enter || 0, todayLive.enter || 0),
      exit: Math.max(prev.exit || 0, todayLive.exit || 0),
      byHour: { ...(prev.byHour || {}) },
    }
    if (Array.isArray(todayLive.hourly)) {
      for (const h of todayLive.hourly) {
        const hk = String(h.label || '').slice(0, 2)
        if (!hk) continue
        all[todayKey].byHour[hk] = {
          enter: h.enter || 0,
          exit: h.exit || 0,
        }
      }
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
    weekdayShare,
    note: '數據來自 CCTV 入店人次（真實推送）。不足 7 日會顯示 0。',
  }
}
