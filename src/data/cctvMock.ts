/** Mock CCTV weekly analytics — UI only until camera edge feed is wired. */

export const storeName = 'JTSoft'

export const weekRange = {
  start: '2026-08-27',
  end: '2026-09-02',
  label: '2026年8月27日 - 2026年9月2日',
}

export const prevWeekRange = {
  start: '2026-08-20',
  end: '2026-08-26',
  label: '2026年8月20日 - 2026年8月26日',
}

export const kpis = {
  totalFootfall: 3519,
  totalDeltaPct: -4.9,
  avgDaily: 587,
  avgDailyDeltaPct: 10.9,
  peakSlot: {
    date: '2026年8月30日',
    hours: '15:00-17:00',
    count: 296,
  },
  peakDay: {
    date: '2026年8月30日',
    count: 781,
    vsAvgPct: 33.2,
  },
}

export const prevWeek = {
  totalFootfall: 3702,
  avgDaily: 529,
  peakDay: 665,
}

export const dailyTrend = [
  { date: '8/27', label: '四', count: 512 },
  { date: '8/28', label: '五', count: 548 },
  { date: '8/29', label: '六', count: 601 },
  { date: '8/30', label: '日', count: 781 },
  { date: '8/31', label: '一', count: 434 },
  { date: '9/1', label: '二', count: 468 },
  { date: '9/2', label: '三', count: 175 },
]

export const hourlyShare = [
  { label: '09-11', pct: 7 },
  { label: '11-13', pct: 18 },
  { label: '13-15', pct: 22 },
  { label: '15-17', pct: 28 },
  { label: '17-20', pct: 25 },
]

export const weekdayShare = [
  { label: '四', pct: 15 },
  { label: '五', pct: 16 },
  { label: '六', pct: 17 },
  { label: '日', pct: 22 },
  { label: '一', pct: 12 },
  { label: '二', pct: 13 },
  { label: '三', pct: 5 },
]

export const passByAndConversion = [
  { date: '8/27', passBy: 12840, enterRate: 4 },
  { date: '8/28', passBy: 11920, enterRate: 5 },
  { date: '8/29', passBy: 12450, enterRate: 5 },
  { date: '8/30', passBy: 13013, enterRate: 6 },
  { date: '8/31', passBy: 11735, enterRate: 5 },
  { date: '9/1', passBy: 12100, enterRate: 4 },
  { date: '9/2', passBy: 9800, enterRate: 2 },
]

export const avgDwellMin = [
  { date: '08/27', minutes: 30.6 },
  { date: '08/28', minutes: 35.0 },
  { date: '08/29', minutes: 30.5 },
  { date: '08/30', minutes: 34.6 },
  { date: '08/31', minutes: 32.7 },
  { date: '09/01', minutes: 25.7 },
  { date: '09/02', minutes: null as number | null },
]

/** Simple SVG heatmap zones over a placeholder floor frame (Camera 01). */
export const heatmapZones = [
  { x: 8, y: 12, w: 28, h: 38, intensity: 0.95 },
  { x: 38, y: 8, w: 22, h: 30, intensity: 0.75 },
  { x: 62, y: 18, w: 30, h: 42, intensity: 0.55 },
  { x: 18, y: 55, w: 35, h: 28, intensity: 0.35 },
  { x: 58, y: 62, w: 28, h: 22, intensity: 0.2 },
]
