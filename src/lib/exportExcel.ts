import * as XLSX from 'xlsx'
import type { Snapshot } from '../types'

function sheet(wb: XLSX.WorkBook, name: string, rows: (string | number)[][]) {
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name.slice(0, 31))
}

export function downloadBleReportExcel(snapshot: Snapshot, date: string) {
  const wb = XLSX.utils.book_new()
  const client = snapshot.client
  const today = snapshot.today
  const details = snapshot.details

  sheet(wb, '摘要', [
    ['JTSoft BLE 報告'],
    ['日期', today.date || date],
    ['目前附近', client?.nearbyNow ?? 0],
    ['唯一裝置', today.uniqueDevices ?? 0],
    ['回頭裝置', today.returningDevices ?? 0],
    ['入店人次', today.enter ?? 0],
    ['離店人次', today.exit ?? 0],
    ['店內估算', today.inside ?? 0],
    ['停留中位數(分鐘)', today.medianDwellMin ?? 0],
    ['高峰時段', today.peakPeriod ?? ''],
    ['停留活動(≥30秒)', client?.visitIndex ?? 0],
    ['計數來源', snapshot.status.countsFrom === 'camera' ? 'CCTV' : 'BLE'],
  ])

  sheet(wb, '時段明細', [
    ['時段', '入店', '離店', '店內估算', 'BLE唯一'],
    ...snapshot.hourly.map((h) => [
      h.range,
      h.enter,
      h.exit,
      h.inside,
      h.nearDevices ?? h.uniqueDevices,
    ]),
  ])

  sheet(wb, '唯一裝置明細', [
    ['MAC', '名稱', '類型', '首次出現', '最後出現', '造訪次數', '累計停留(分)', '最強RSSI'],
    ...(details?.uniqueDevices ?? []).map((d) => [
      d.mac,
      d.name,
      d.category,
      d.firstSeen,
      d.lastSeen,
      d.visitCount,
      d.totalDwellMin,
      d.maxRssi,
    ]),
  ])

  sheet(wb, '回頭裝置明細', [
    ['MAC', '名稱', '類型', '造訪次數', '各次時間', '首次', '最後', '累計停留(分)'],
    ...(details?.returningDevices ?? []).map((d) => [
      d.mac,
      d.name,
      d.category,
      d.visitCount,
      d.visitTimes,
      d.firstSeen,
      d.lastSeen,
      d.totalDwellMin,
    ]),
  ])

  sheet(wb, '停留活動明細', [
    ['MAC', '名稱', '類型', '第幾次', '入店時間', '離店時間', '停留(分)', '狀態'],
    ...(details?.staySessions ?? []).map((s) => [
      s.mac,
      s.name,
      s.category,
      s.visitNo,
      s.enterAt,
      s.exitAt,
      s.dwellMin,
      s.status,
    ]),
  ])

  sheet(wb, '入店離店紀錄', [
    ['時間', '事件', 'MAC', '名稱', '類型'],
    ...(details?.movementLog ?? []).map((m) => [m.time, m.event, m.mac, m.name, m.category]),
  ])

  sheet(wb, '目前附近', [
    ['MAC', '名稱', '類型', '入店時間', '已停留(分)', 'RSSI'],
    ...(client?.nearbyList ?? []).map((s) => [
      s.mac,
      s.name,
      s.category,
      s.enterAt ?? '',
      s.dwellMin,
      s.rssi,
    ]),
  ])

  sheet(wb, '裝置來源', [
    ['裝置來源', '唯一裝置數'],
    ...(client?.categories ?? []).map((c) => [c.name, c.count]),
  ])

  const filename = `JTSoft_BLE_${(today.date || date).replace(/[^\d-]/g, '')}.xlsx`
  XLSX.writeFile(wb, filename)
}

export function downloadCctvReportExcel(snapshot: Snapshot) {
  const wb = XLSX.utils.book_new()
  const report = snapshot.cctvReport
  const cam = snapshot.camera
  const kpis = report?.kpis

  sheet(wb, '摘要', [
    ['JTSoft CCTV 週報'],
    ['期間', report?.weekRange?.label ?? ''],
    ['時區', report?.timezone ?? 'Asia/Hong_Kong'],
    ['近7日入店總計', kpis?.totalFootfall ?? 0],
    ['有數據日均', kpis?.avgDaily ?? 0],
    ['峰值時段', kpis?.peakSlot?.hours ?? ''],
    ['峰值時段人次', kpis?.peakSlot?.count ?? 0],
    ['最高人流日', kpis?.peakDay?.date ?? ''],
    ['最高人流日人次', kpis?.peakDay?.count ?? 0],
    ['今日入店', cam?.enter ?? kpis?.todayEnter ?? 0],
    ['今日離店', cam?.exit ?? kpis?.todayExit ?? 0],
    ['店內估算', cam?.inside ?? 0],
    ['今日同時峰值', cam?.peakInside ?? 0],
    ['男(估計)', cam?.male ?? 0],
    ['女(估計)', cam?.female ?? 0],
  ])

  sheet(wb, '每日入店', [
    ['日期', '星期', '入店', '離店'],
    ...(report?.dailyTrend ?? []).map((d) => [d.date, d.label, d.count, d.exit ?? 0]),
  ])

  sheet(wb, '時段分佈(週合計)', [
    ['時段', '入店', '佔比%'],
    ...(report?.hourlyShare ?? []).map((h) => [h.label, h.count, h.pct]),
  ])

  sheet(wb, '時段分佈(按日)', [
    ['日期', '星期', '時段', '入店', '離店'],
    ...(report?.hourlyByDay ?? []).flatMap((d) =>
      d.hours
        .filter((h) => h.enter > 0 || h.exit > 0)
        .map((h) => [d.date, d.weekday, h.hour, h.enter, h.exit]),
    ),
  ])

  sheet(wb, '星期分佈', [
    ['星期', '入店', '佔比%'],
    ...(report?.weekdayShare ?? []).map((w) => [w.label, w.count, w.pct]),
  ])

  sheet(wb, '今日時段', [
    ['時段', '入店', '離店'],
    ...snapshot.hourly.map((h) => [h.range, h.camEnter ?? 0, h.camExit ?? 0]),
  ])

  const age = Object.entries(cam?.ageBuckets ?? {})
  if (age.length) {
    sheet(wb, '年齡段估計', [['年齡段', '人次'], ...age.map(([k, v]) => [k, v])])
  }

  const end = report?.weekRange?.end || snapshot.today.date || 'report'
  const filename = `JTSoft_CCTV_${String(end).replace(/[^\d-]/g, '')}.xlsx`
  XLSX.writeFile(wb, filename)
}
