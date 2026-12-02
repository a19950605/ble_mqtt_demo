import NavTabs from '../components/NavTabs'
import {
  avgDwellMin,
  dailyTrend,
  heatmapZones,
  hourlyShare,
  kpis,
  passByAndConversion,
  prevWeek,
  prevWeekRange,
  storeName,
  weekRange,
  weekdayShare,
} from '../data/cctvMock'

function deltaClass(n: number) {
  return n >= 0 ? 'delta-up' : 'delta-down'
}

function deltaText(n: number) {
  const sign = n > 0 ? '+' : ''
  return `${sign}${n.toFixed(1)}%`
}

export default function CctvWeeklyReport() {
  const maxDaily = Math.max(...dailyTrend.map((d) => d.count), 1)
  const maxPass = Math.max(...passByAndConversion.map((d) => d.passBy), 1)
  const maxHour = Math.max(...hourlyShare.map((d) => d.pct), 1)
  const maxWeekday = Math.max(...weekdayShare.map((d) => d.pct), 1)
  const maxDwell = Math.max(...avgDwellMin.map((d) => d.minutes ?? 0), 1)

  return (
    <div className="page page-wide cctv-theme">
      <NavTabs />

      <header className="page-header cctv-header">
        <div>
          <h1>商舖人流分析報告</h1>
          <p className="cctv-sub">CCTV 人流數據 ｜ 了解顧客行為，優化營運策略</p>
        </div>
        <div className="cctv-meta">
          <div>
            <span className="meta-label">數據期間</span>
            <strong>{weekRange.label}</strong>
          </div>
          <div>
            <span className="meta-label">商舖名稱</span>
            <strong>{storeName}</strong>
          </div>
        </div>
      </header>

      <section className="grid-4 cctv-kpi-row">
        <div className="card card-pad cctv-kpi">
          <span className="metric-label">總人流量</span>
          <div className="metric-value">{kpis.totalFootfall.toLocaleString()}</div>
          <div className={`metric-sub ${deltaClass(kpis.totalDeltaPct)}`}>
            較上周 {deltaText(kpis.totalDeltaPct)}
          </div>
        </div>
        <div className="card card-pad cctv-kpi">
          <span className="metric-label">日均人流</span>
          <div className="metric-value">
            {kpis.avgDaily.toLocaleString()}
            <span className="unit">人/日</span>
          </div>
          <div className={`metric-sub ${deltaClass(kpis.avgDailyDeltaPct)}`}>
            較上周 {deltaText(kpis.avgDailyDeltaPct)}
          </div>
        </div>
        <div className="card card-pad cctv-kpi">
          <span className="metric-label">峰值時段及人流</span>
          <div className="kpi-stack">
            <strong>{kpis.peakSlot.date}</strong>
            <span>
              {kpis.peakSlot.hours} · {kpis.peakSlot.count} 人
            </span>
          </div>
        </div>
        <div className="card card-pad cctv-kpi">
          <span className="metric-label">最高人流日</span>
          <div className="kpi-stack">
            <strong>
              {kpis.peakDay.date} · {kpis.peakDay.count} 人
            </strong>
            <span className={deltaClass(kpis.peakDay.vsAvgPct)}>
              高於日均 {deltaText(kpis.peakDay.vsAvgPct)}
            </span>
          </div>
        </div>
      </section>

      <section className="section grid-3">
        <div className="card card-pad">
          <h2 className="section-title">每日人流趨勢</h2>
          <div className="vbars">
            {dailyTrend.map((d) => (
              <div className="vbar" key={d.date}>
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
          <h2 className="section-title">時段人流分佈</h2>
          <div className="pct-bars">
            {hourlyShare.map((h) => (
              <div className="pct-row" key={h.label}>
                <span>{h.label}</span>
                <div className="bar-track">
                  <div
                    className="bar-fill cctv-fill"
                    style={{ width: `${(h.pct / maxHour) * 100}%` }}
                  />
                </div>
                <span className="bar-value">{h.pct}%</span>
              </div>
            ))}
          </div>
        </div>

        <div className="card card-pad">
          <h2 className="section-title">星期人流分佈</h2>
          <div className="pct-bars">
            {weekdayShare.map((w) => (
              <div className="pct-row" key={w.label}>
                <span>{w.label}</span>
                <div className="bar-track">
                  <div
                    className="bar-fill cctv-fill"
                    style={{ width: `${(w.pct / maxWeekday) * 100}%` }}
                  />
                </div>
                <span className="bar-value">{w.pct}%</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section grid-2">
        <div className="card card-pad">
          <h2 className="section-title">店內區域人流熱力圖</h2>
          <p className="section-note">
            {weekRange.label} · Camera 01（示意；正式版疊加實景截圖）
          </p>
          <div className="heatmap" aria-label="Camera 01 heatmap">
            <div className="heatmap-floor">
              {heatmapZones.map((z, i) => (
                <div
                  key={i}
                  className="heat-blob"
                  style={{
                    left: `${z.x}%`,
                    top: `${z.y}%`,
                    width: `${z.w}%`,
                    height: `${z.h}%`,
                    opacity: 0.25 + z.intensity * 0.55,
                  }}
                />
              ))}
              <span className="cam-tag">Camera 01</span>
            </div>
          </div>
        </div>

        <div className="card card-pad">
          <h2 className="section-title">門口人流數據 & 進店率</h2>
          <div className="combo-legend">
            <span>
              <i className="swatch cctv-fill" /> 當日經過人流
            </span>
            <span>
              <i className="swatch line-amber" /> 進店率
            </span>
          </div>
          <div className="combo-chart">
            {passByAndConversion.map((d) => (
              <div className="combo-col" key={d.date}>
                <div className="combo-bars">
                  <div
                    className="combo-pass"
                    style={{ height: `${(d.passBy / maxPass) * 100}%` }}
                    title={`${d.passBy}`}
                  />
                  <div
                    className="combo-rate"
                    style={{ bottom: `${(d.enterRate / 8) * 100}%` }}
                    title={`${d.enterRate}%`}
                  />
                </div>
                <span className="vbar-label">{d.date}</span>
                <span className="combo-meta">
                  {d.passBy.toLocaleString()} · {d.enterRate}%
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section grid-2">
        <div className="card card-pad">
          <h2 className="section-title">前一次數據結果</h2>
          <p className="section-note">{prevWeekRange.label}</p>
          <div className="prev-grid">
            <div>
              <span className="metric-label">總人流量</span>
              <div className="metric-value sm">{prevWeek.totalFootfall.toLocaleString()}</div>
            </div>
            <div>
              <span className="metric-label">日均人流量</span>
              <div className="metric-value sm">{prevWeek.avgDaily.toLocaleString()}</div>
            </div>
            <div>
              <span className="metric-label">高峰日人流量</span>
              <div className="metric-value sm">{prevWeek.peakDay.toLocaleString()}</div>
            </div>
          </div>
        </div>

        <div className="card card-pad">
          <h2 className="section-title">顧客行為（平均停留時間）</h2>
          <div className="vbars dwell-bars">
            {avgDwellMin.map((d) => (
              <div className="vbar" key={d.date}>
                <span className="vbar-val">{d.minutes ?? '—'}</span>
                <div className="vbar-track">
                  <div
                    className="vbar-fill cctv-fill"
                    style={{
                      height: d.minutes ? `${(d.minutes / maxDwell) * 100}%` : '0%',
                    }}
                  />
                </div>
                <span className="vbar-label">{d.date}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <p className="cctv-disclaimer">
        註：CCTV 數據為邊緣運算演算法估算結果，可能受現場光影變換、人員遮擋或極端擠擁等環境因素影響，數據僅供營運趨勢分析與相對比較參考。
      </p>
    </div>
  )
}
