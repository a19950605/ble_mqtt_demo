import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import NavTabs from '../components/NavTabs'
import MetricCard from '../components/MetricCard'
import { todayInputValue } from '../data/mock'
import { formatTs, useLiveFeed } from '../hooks/useLiveFeed'
import { downloadBleReportExcel } from '../lib/exportExcel'

export default function LiveMonitor() {
  const navigate = useNavigate()
  const { snapshot, connected, error } = useLiveFeed()
  const [reportDate, setReportDate] = useState(todayInputValue())
  const [generating, setGenerating] = useState(false)
  const [showTech, setShowTech] = useState(false)

  const bleOnline = snapshot?.status.bleOnline ?? false
  const camOnline = snapshot?.status.cameraOnline ?? false
  const client = snapshot?.client
  const nearbyList = client?.nearbyList ?? []
  const enter = snapshot?.today.enter ?? 0
  const exit = snapshot?.today.exit ?? 0
  const insideEst = snapshot?.today.inside ?? client?.nearbyNow ?? 0
  const unique = snapshot?.today.uniqueDevices ?? client?.nearToday ?? 0
  const returning = snapshot?.today.returningDevices ?? client?.returningNear ?? 0

  function handleGenerate() {
    setGenerating(true)
    window.setTimeout(() => {
      setGenerating(false)
      if (snapshot) {
        downloadBleReportExcel(snapshot, reportDate)
      }
      navigate(`/ble/report?date=${reportDate}&generated=1`)
    }, 600)
  }

  return (
    <div className="page">
      <NavTabs />

      <header className="page-header">
        <h1>JTSoft · BLE 監察</h1>
        <p>
          閘道 <span className="mono">{snapshot?.gateway.ip ?? '192.168.50.7'}</span>
          {' · '}
          <span className={connected ? 'status-online' : 'status-offline'}>
            {connected ? '已連接' : error ?? '連接中…'}
          </span>
        </p>
      </header>

      <section className="grid-4">
        <MetricCard
          label="BLE 閘道"
          value={
            <span className={bleOnline ? 'status-online' : 'status-offline'}>
              <span className="pulse-dot" />
              {bleOnline ? '在線' : '離線'}
            </span>
          }
          sub={bleOnline ? `更新於 ${formatTs(snapshot?.status.lastBleAt)}` : '無訊號'}
        />
        <MetricCard
          label="鏡頭"
          value={
            <span className={camOnline ? 'status-online' : 'status-offline'}>
              {camOnline ? '在線' : '離線'}
            </span>
          }
        />
        <MetricCard label="入店人次" value={enter} />
        <MetricCard label="離店人次" value={exit} />
      </section>

      <section className="section grid-4">
        <MetricCard label="店內估算" value={insideEst} />
        <MetricCard label="目前附近" value={client?.nearbyNow ?? 0} />
        <MetricCard label="唯一裝置" value={unique} />
        <MetricCard label="回頭裝置" value={returning} />
      </section>

      <section className="section grid-2">
        <div>
          <h2 className="section-title">附近裝置</h2>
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
                      暫無較強訊號裝置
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
        </div>

        <div>
          <h2 className="section-title">裝置來源（唯一裝置）</h2>
          <div className="card card-pad">
            {(client?.categories ?? []).length === 0 ? (
              <p className="hint">等待數據…</p>
            ) : (
              (client?.categories ?? []).map((c) => {
                const max = Math.max(...(client?.categories ?? []).map((x) => x.count), 1)
                return (
                  <div
                    className="bar-row"
                    key={c.name}
                    style={{ gridTemplateColumns: '120px 1fr 48px' }}
                  >
                    <span
                      style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                    >
                      {c.name}
                    </span>
                    <div className="bar-track">
                      <div className="bar-fill" style={{ width: `${(c.count / max) * 100}%` }} />
                    </div>
                    <span className="bar-value">{c.count}</span>
                  </div>
                )
              })
            )}
          </div>
        </div>
      </section>

      <section className="section">
        <h2 className="section-title">產生日報</h2>
        <div className="card card-pad report-bar">
          <input
            type="date"
            value={reportDate}
            onChange={(e) => setReportDate(e.target.value)}
            aria-label="報告日期"
          />
          <button className="btn btn-accent" disabled={generating || !snapshot} onClick={handleGenerate}>
            {generating ? '產生中…' : '產生報告'}
          </button>
        </div>
      </section>

      <section className="section">
        <button type="button" className="tech-toggle" onClick={() => setShowTech((v) => !v)}>
          {showTech ? '隱藏技術診斷' : '技術診斷'}
        </button>
        {showTech ? (
          <div className="card card-pad tech-panel">
            <div className="grid-4" style={{ marginBottom: 12 }}>
              <MetricCard label="10 秒廣播量" value={snapshot?.scan.last10s ?? 0} />
              <MetricCard label="1 分鐘廣播量" value={snapshot?.scan.last1m ?? 0} />
              <MetricCard label="最新一包" value={snapshot?.scan.latestPacket ?? 0} />
              <MetricCard label="原始全日 MAC" value={snapshot?.today.rawUniqueDevices ?? 0} />
            </div>
            <table className="table">
              <thead>
                <tr>
                  <th>名稱</th>
                  <th>協議</th>
                  <th>MAC</th>
                  <th>RSSI</th>
                </tr>
              </thead>
              <tbody>
                {(snapshot?.recentSignalsAll ?? snapshot?.recentSignals ?? []).map((s, i) => (
                  <tr key={`t-${s.mac}-${i}`}>
                    <td>{s.name}</td>
                    <td>{s.kind}</td>
                    <td className="mono">{s.mac}</td>
                    <td className="mono">{s.rssi}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
    </div>
  )
}
