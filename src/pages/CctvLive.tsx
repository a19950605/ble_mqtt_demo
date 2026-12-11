import { Link } from 'react-router-dom'
import NavTabs from '../components/NavTabs'
import MetricCard from '../components/MetricCard'
import { formatTs, useLiveFeed } from '../hooks/useLiveFeed'

export default function CctvLive() {
  const { snapshot, connected, error } = useLiveFeed()
  const cam = snapshot?.camera
  const camOnline = snapshot?.status.cameraOnline ?? false
  const people = cam?.peopleNow ?? snapshot?.cameraView?.people ?? 0
  const ageEntries = Object.entries(cam?.ageBuckets ?? {}).sort((a, b) => b[1] - a[1])

  return (
    <div className="page page-wide cctv-theme">
      <NavTabs />

      <header className="page-header cctv-header">
        <div>
          <h1>CCTV 即時數據</h1>
          <p className="cctv-sub">人流計數 ｜ 峰值店內人數 ｜ 年齡性別可選</p>
        </div>
        <div className="cctv-meta">
          <div>
            <span className="meta-label">橋接</span>
            <strong className={connected ? 'status-online' : 'status-offline'}>
              {connected ? '已連接' : error ?? '連接中…'}
            </strong>
          </div>
          <div>
            <span className="meta-label">鏡頭代理</span>
            <strong className={camOnline ? 'status-online' : 'status-offline'}>
              {camOnline ? '在線' : '離線'}
            </strong>
          </div>
          <div>
            <Link className="btn" to="/cctv/settings">
              鏡頭設定
            </Link>
          </div>
        </div>
      </header>

      <section className="grid-4 cctv-kpi-row">
        <MetricCard
          label="畫面人數"
          value={people}
          sub={camOnline ? `更新於 ${formatTs(snapshot?.status.cameraLastHeartbeat)}` : '等待 shop PC'}
        />
        <MetricCard label="入店人次" value={cam?.enter ?? 0} sub="累計進入" />
        <MetricCard label="離店人次" value={cam?.exit ?? 0} sub="累計離開" />
        <MetricCard
          label="店內估算"
          value={cam?.inside ?? 0}
          sub={`今日同時最高 ${cam?.peakInside ?? 0} 人`}
        />
      </section>

      <section className="section grid-4">
        <MetricCard
          label="今日峰值（同時）"
          value={cam?.peakInside ?? 0}
          sub="當日畫面同時最多人數"
        />
        <MetricCard label="男（估計）" value={cam?.male ?? 0} sub="僅啟用年齡性別時" />
        <MetricCard label="女（估計）" value={cam?.female ?? 0} sub="僅啟用年齡性別時" />
        <MetricCard
          label="已估年齡段"
          value={ageEntries.reduce((s, [, n]) => s + n, 0)}
          sub="有臉才會計"
        />
      </section>

      <section className="section">
        <h2 className="section-title">年齡段分佈（估計）</h2>
        <div className="card" style={{ overflow: 'hidden' }}>
          <table className="table">
            <thead>
              <tr>
                <th>年齡段</th>
                <th>人次</th>
              </tr>
            </thead>
            <tbody>
              {ageEntries.length === 0 ? (
                <tr>
                  <td colSpan={2} style={{ color: 'var(--muted)' }}>
                    未啟用或尚無估計 — 到「鏡頭設定」開啟年齡／性別（可選）
                  </td>
                </tr>
              ) : (
                ageEntries.map(([bucket, n]) => (
                  <tr key={bucket}>
                    <td className="mono">{bucket}</td>
                    <td className="mono">{n}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <p className="cctv-disclaimer">
        畫面人數＝鏡頭當下偵測人數。店內估算＝入 − 離。年齡／性別可在{' '}
        <Link to="/cctv/settings">鏡頭設定</Link> 開啟。
      </p>
    </div>
  )
}
