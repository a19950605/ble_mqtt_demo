import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import NavTabs from '../components/NavTabs'
import MetricCard from '../components/MetricCard'
import BarChart from '../components/BarChart'
import { todayInputValue } from '../data/mock'
import { useLiveFeed } from '../hooks/useLiveFeed'
import { downloadBleReportExcel } from '../lib/exportExcel'

export default function DailyReport() {
  const [params] = useSearchParams()
  const date = params.get('date') || todayInputValue()
  const justGenerated = params.get('generated') === '1'
  const { snapshot, connected } = useLiveFeed()

  const client = snapshot?.client
  const hourly = snapshot?.hourly ?? []
  const dwell = snapshot?.dwell ?? []
  const categories = client?.categories ?? []
  const nearbyList = client?.nearbyList ?? []
  const maxCat = Math.max(...categories.map((d) => d.count), 1)
  const hasData = (client?.nearToday ?? 0) > 0

  const enter = snapshot?.today.enter ?? 0
  const exit = snapshot?.today.exit ?? 0
  const insideEst = snapshot?.today.inside ?? client?.nearbyNow ?? 0
  const unique = snapshot?.today.uniqueDevices ?? client?.nearToday ?? 0
  const returning = snapshot?.today.returningDevices ?? client?.returningNear ?? 0

  const hourlyWithInside = useMemo(() => {
    return hourly.map((row) => ({
      ...row,
      insideEst: row.inside,
    }))
  }, [hourly])

  function handleExcel() {
    if (!snapshot) return
    downloadBleReportExcel(snapshot, date)
  }

  return (
    <div className="page report-page">
      <NavTabs />

      {justGenerated ? (
        <div className="toast-ok" role="status">
          報告已產生 · {snapshot?.today.date ?? date}
          <button type="button" className="btn btn-accent" onClick={handleExcel} disabled={!snapshot}>
            下載 Excel
          </button>
        </div>
      ) : null}

      <header className="page-header report-header">
        <div>
          <h1>JTSoft BLE 日報</h1>
          <p>
            {snapshot?.today.date ?? date} ｜ 營業 09:00–21:00
            {!connected ? ' ｜ 離線' : ''}
          </p>
        </div>
        <button type="button" className="btn btn-accent" onClick={handleExcel} disabled={!snapshot}>
          下載 Excel
        </button>
      </header>

      <section className="grid-5">
        <MetricCard label="入店人次" value={enter} />
        <MetricCard label="離店人次" value={exit} />
        <MetricCard label="店內估算" value={insideEst} />
        <MetricCard label="唯一裝置" value={unique} />
        <MetricCard label="回頭裝置" value={returning} />
      </section>

      <section className="section grid-4" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
        <MetricCard
          label="目前附近"
          value={client?.nearbyNow ?? 0}
        />
        <MetricCard
          label="高峰時段"
          value={<span style={{ fontSize: 22 }}>{client?.peakPeriod ?? '無'}</span>}
        />
        <MetricCard label="停留中位數" value={client?.medianDwellMin ?? 0} sub="分鐘" />
        <MetricCard label="停留活動" value={client?.visitIndex ?? 0} sub="≥ 30 秒" />
      </section>

      <section className="section">
        <h2 className="section-title">每小時唯一裝置</h2>
        <div className="card card-pad">
          {hourly.length === 0 ? (
            <p className="hint">暫無數據</p>
          ) : (
            <BarChart
              items={hourly.map((h) => ({
                label: h.label,
                value: hasData ? (h.nearDevices ?? h.uniqueDevices) : 0,
              }))}
            />
          )}
        </div>
      </section>

      <section className="section">
        <h2 className="section-title">時段明細</h2>
        <div className="card" style={{ overflow: 'hidden' }}>
          <table className="table">
            <thead>
              <tr>
                <th>時段</th>
                <th>入店</th>
                <th>離店</th>
                <th>店內估算</th>
                <th>BLE 唯一</th>
              </tr>
            </thead>
            <tbody>
              {hourlyWithInside.map((row) => (
                <tr key={row.range}>
                  <td>{row.range}</td>
                  <td className="mono">{row.enter}</td>
                  <td className="mono">{row.exit}</td>
                  <td className="mono">{row.insideEst}</td>
                  <td className="mono">{row.nearDevices ?? row.uniqueDevices}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section">
        <h2 className="section-title">唯一裝置明細</h2>
        <div className="card" style={{ overflow: 'auto', maxHeight: 360 }}>
          <table className="table">
            <thead>
              <tr>
                <th>MAC</th>
                <th>名稱</th>
                <th>類型</th>
                <th>首次出現</th>
                <th>最後出現</th>
                <th>造訪</th>
                <th>停留(分)</th>
              </tr>
            </thead>
            <tbody>
              {(snapshot?.details?.uniqueDevices ?? []).length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ color: 'var(--muted)' }}>
                    暫無
                  </td>
                </tr>
              ) : (
                (snapshot?.details?.uniqueDevices ?? []).slice(0, 100).map((d) => (
                  <tr key={d.mac}>
                    <td className="mono">{d.mac}</td>
                    <td>{d.name}</td>
                    <td>{d.category}</td>
                    <td className="mono">{d.firstSeen}</td>
                    <td className="mono">{d.lastSeen}</td>
                    <td className="mono">{d.visitCount}</td>
                    <td className="mono">{d.totalDwellMin}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section">
        <h2 className="section-title">回頭裝置明細</h2>
        <div className="card" style={{ overflow: 'auto', maxHeight: 280 }}>
          <table className="table">
            <thead>
              <tr>
                <th>MAC</th>
                <th>名稱</th>
                <th>造訪次數</th>
                <th>各次時間</th>
              </tr>
            </thead>
            <tbody>
              {(snapshot?.details?.returningDevices ?? []).length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ color: 'var(--muted)' }}>
                    暫無回頭裝置
                  </td>
                </tr>
              ) : (
                (snapshot?.details?.returningDevices ?? []).map((d) => (
                  <tr key={`r-${d.mac}`}>
                    <td className="mono">{d.mac}</td>
                    <td>{d.name}</td>
                    <td className="mono">{d.visitCount}</td>
                    <td style={{ fontSize: 12 }}>{d.visitTimes}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section">
        <h2 className="section-title">停留活動（≥30秒）</h2>
        <div className="card" style={{ overflow: 'auto', maxHeight: 320 }}>
          <table className="table">
            <thead>
              <tr>
                <th>MAC</th>
                <th>名稱</th>
                <th>類型</th>
                <th>入店時間</th>
                <th>離店時間</th>
                <th>停留(分)</th>
                <th>狀態</th>
              </tr>
            </thead>
            <tbody>
              {(snapshot?.details?.staySessions ?? []).length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ color: 'var(--muted)' }}>
                    暫無
                  </td>
                </tr>
              ) : (
                (snapshot?.details?.staySessions ?? []).slice(0, 100).map((s, i) => (
                  <tr key={`s-${s.mac}-${i}`}>
                    <td className="mono">{s.mac}</td>
                    <td>{s.name}</td>
                    <td>{s.category}</td>
                    <td className="mono">{s.enterAt}</td>
                    <td className="mono">{s.exitAt}</td>
                    <td className="mono">{s.dwellMin}</td>
                    <td>{s.status}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section">
        <h2 className="section-title">目前附近</h2>
        <div className="card" style={{ overflow: 'hidden' }}>
          <table className="table">
            <thead>
              <tr>
                <th>類型</th>
                <th>名稱</th>
                <th>MAC</th>
                <th>入店時間</th>
                <th>停留</th>
                <th>RSSI</th>
              </tr>
            </thead>
            <tbody>
              {nearbyList.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ color: 'var(--muted)' }}>
                    暫無
                  </td>
                </tr>
              ) : (
                nearbyList.map((s, i) => (
                  <tr key={`${s.mac}-${i}`}>
                    <td>{s.category}</td>
                    <td>{s.name}</td>
                    <td className="mono">{s.mac}</td>
                    <td className="mono">{s.enterAt ?? '—'}</td>
                    <td className="mono">{s.dwellMin} 分</td>
                    <td className="mono">{s.rssi}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section grid-2">
        <div>
          <h2 className="section-title">停留時長</h2>
          <div className="card card-pad">
            {dwell.length === 0 ? (
              <p className="hint">暫無</p>
            ) : (
              dwell.map((b) => (
                <div className="dwell-row" key={b.label}>
                  <span>{b.label}</span>
                  <span className="dwell-count">{b.count}</span>
                </div>
              ))
            )}
          </div>
        </div>

        <div>
          <h2 className="section-title">裝置來源（唯一裝置）</h2>
          <div className="card card-pad">
            {categories.length === 0 ? (
              <p className="hint">暫無</p>
            ) : (
              categories.map((d) => (
                <div
                  className="bar-row"
                  key={d.name}
                  style={{ gridTemplateColumns: '120px 1fr 48px' }}
                >
                  <span
                    style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                  >
                    {d.name}
                  </span>
                  <div className="bar-track">
                    <div
                      className="bar-fill"
                      style={{ width: `${(d.count / maxCat) * 100}%` }}
                    />
                  </div>
                  <span className="bar-value">{d.count}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  )
}
