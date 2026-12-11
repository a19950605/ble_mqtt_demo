import { useMemo, useState } from 'react'
import NavTabs from '../components/NavTabs'
import { useLiveFeed } from '../hooks/useLiveFeed'
import { downloadCctvReportExcel } from '../lib/exportExcel'

export default function CctvWeeklyReport() {
  const { snapshot, connected } = useLiveFeed()
  const report = snapshot?.cctvReport
  const cam = snapshot?.camera

  const dailyTrend = report?.dailyTrend ?? []
  const hourlyShare = report?.hourlyShare ?? []
  const hourlyByDay = report?.hourlyByDay ?? []
  const weekdayShare = report?.weekdayShare ?? []
  const kpis = report?.kpis
  const maxDaily = Math.max(...dailyTrend.map((d) => d.count), 1)
  const maxHour = Math.max(...hourlyShare.map((d) => d.count || d.pct), 1)
  const maxWeekday = Math.max(...weekdayShare.map((d) => d.count || d.pct), 1)
  const hasAny = dailyTrend.some((d) => d.count > 0 || (d.exit ?? 0) > 0)

  const defaultDate =
    hourlyByDay.find((d) => d.date === snapshot?.today.date)?.date ||
    hourlyByDay.find((d) => d.totalEnter > 0)?.date ||
    hourlyByDay[hourlyByDay.length - 1]?.date ||
    ''
  const [selectedDate, setSelectedDate] = useState('')
  const activeDate = selectedDate || defaultDate
  const dayDetail = useMemo(
    () => hourlyByDay.find((d) => d.date === activeDate) || null,
    [hourlyByDay, activeDate],
  )
  const maxDayHour = Math.max(...(dayDetail?.hours.map((h) => h.enter) ?? [0]), 1)

  function handleDownload() {
    if (!snapshot) return
    downloadCctvReportExcel(snapshot)
  }

  return (
    <div className="page page-wide cctv-theme">
      <NavTabs />

      <header className="page-header cctv-header">
        <div>
          <h1>商舖人流分析報告</h1>
          <p className="cctv-sub">每日即時存檔｜報告顯示最近 7 日滾動視圖</p>
        </div>
        <div className="cctv-meta">
          <div>
            <span className="meta-label">數據期間</span>
            <strong>{report?.weekRange?.label ?? '—'}</strong>
          </div>
          <div>
            <span className="meta-label">商舖</span>
            <strong>{report?.storeName ?? 'JTSoft'}</strong>
          </div>
          <div>
            <span className="meta-label">狀態</span>
            <strong className={connected ? 'status-online' : 'status-offline'}>
              {connected ? '已連接' : '離線'}
            </strong>
          </div>
          <div>
            <button type="button" className="btn btn-accent" onClick={handleDownload} disabled={!snapshot}>
              下載 Excel
            </button>
          </div>
        </div>
      </header>

      {!hasAny ? (
        <div className="toast-ok" role="status">
          尚無 CCTV 紀錄。數據會寫入 <span className="mono">server/data/cctv-daily.json</span>
          （每天累加，不是一週存一次）。
        </div>
      ) : null}

      <section className="grid-4 cctv-kpi-row">
        <div className="card card-pad cctv-kpi">
          <span className="metric-label">近 7 日入店總計</span>
          <div className="metric-value">{(kpis?.totalFootfall ?? 0).toLocaleString()}</div>
          <div className="metric-sub">CCTV enter 合計</div>
        </div>
        <div className="card card-pad cctv-kpi">
          <span className="metric-label">有數據日均</span>
          <div className="metric-value">
            {(kpis?.avgDaily ?? 0).toLocaleString()}
            <span className="unit">人/日</span>
          </div>
          <div className="metric-sub">
            今日 入 {cam?.enter ?? kpis?.todayEnter ?? 0} · 離 {cam?.exit ?? kpis?.todayExit ?? 0}
          </div>
        </div>
        <div className="card card-pad cctv-kpi">
          <span className="metric-label">峰值時段（週內）</span>
          <div className="kpi-stack">
            <strong>{kpis?.peakSlot?.hours ?? '—'}</strong>
            <span>{kpis?.peakSlot?.count ?? 0} 人次</span>
          </div>
        </div>
        <div className="card card-pad cctv-kpi">
          <span className="metric-label">最高人流日</span>
          <div className="kpi-stack">
            <strong>
              {kpis?.peakDay?.short ?? '—'} · {kpis?.peakDay?.count ?? 0} 人
            </strong>
            <span>
              {kpis?.peakDay?.vsAvgPct
                ? `相對日均 ${kpis.peakDay.vsAvgPct >= 0 ? '+' : ''}${kpis.peakDay.vsAvgPct.toFixed(1)}%`
                : '—'}
            </span>
          </div>
        </div>
      </section>

      <section className="section grid-3">
        <div className="card card-pad">
          <h2 className="section-title">每日入店趨勢</h2>
          <div className="vbars">
            {dailyTrend.map((d) => (
              <div className="vbar" key={`${d.date}-${d.label}`}>
                <span className="vbar-val">{d.count}</span>
                <div className="vbar-track">
                  <div
                    className="vbar-fill cctv-fill"
                    style={{ height: `${(d.count / maxDaily) * 100}%` }}
                  />
                </div>
                <span className="vbar-label">
                  {d.date}
                  <small>{d.label}</small>
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="card card-pad">
          <h2 className="section-title">時段入店分佈（週合計）</h2>
          <div className="pct-bars">
            {hourlyShare.map((h) => (
              <div className="pct-row" key={h.label}>
                <span>{h.label}</span>
                <div className="pct-track">
                  <div
                    className="bar-fill cctv-fill"
                    style={{ width: `${((h.count || h.pct) / maxHour) * 100}%` }}
                  />
                </div>
                <span className="mono">
                  {h.count} · {h.pct}%
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="card card-pad">
          <h2 className="section-title">星期分佈</h2>
          <div className="pct-bars">
            {weekdayShare.map((w) => (
              <div className="pct-row" key={`${w.label}-${w.count}`}>
                <span>{w.label}</span>
                <div className="pct-track">
                  <div
                    className="bar-fill cctv-fill"
                    style={{ width: `${((w.count || w.pct) / maxWeekday) * 100}%` }}
                  />
                </div>
                <span className="mono">
                  {w.count} · {w.pct}%
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="card card-pad">
          <div className="cctv-meta" style={{ marginBottom: 12 }}>
            <h2 className="section-title" style={{ margin: 0 }}>
              時段入店分佈（按日）
            </h2>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
              <span className="meta-label">日期</span>
              <select
                value={activeDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                style={{ minWidth: 180 }}
              >
                {hourlyByDay.map((d) => (
                  <option key={d.date} value={d.date}>
                    {d.date}（{d.weekday}）入 {d.totalEnter}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {!dayDetail ? (
            <p className="hint">無該日數據</p>
          ) : (
            <>
              <p className="hint" style={{ marginTop: 0 }}>
                {dayDetail.date} · 入 {dayDetail.totalEnter} · 離 {dayDetail.totalExit}
              </p>
              <div className="pct-bars">
                {dayDetail.hours.map((h) => (
                  <div className="pct-row" key={h.hour}>
                    <span>{h.hour}</span>
                    <div className="pct-track">
                      <div
                        className="bar-fill cctv-fill"
                        style={{ width: `${(h.enter / maxDayHour) * 100}%` }}
                      />
                    </div>
                    <span className="mono">
                      入 {h.enter} · 離 {h.exit}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </section>

      <section className="section">
        <h2 className="section-title">今日 CCTV 時段（即時記憶＋磁碟還原）</h2>
        <div className="card" style={{ overflow: 'hidden' }}>
          <table className="table">
            <thead>
              <tr>
                <th>時段</th>
                <th>入店</th>
                <th>離店</th>
              </tr>
            </thead>
            <tbody>
              {(snapshot?.hourly ?? []).map((h) => (
                <tr key={h.range}>
                  <td>{h.range}</td>
                  <td className="mono">{h.camEnter ?? 0}</td>
                  <td className="mono">{h.camExit ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <p className="cctv-disclaimer">
        {report?.note ??
          '每日寫入磁碟；報告為近 7 日視圖。年齡／性別需清晰正面臉，不確定時不計入（減少誤判女）。'}
      </p>
    </div>
  )
}
