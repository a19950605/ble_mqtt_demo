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
          <p className="cctv-sub">人流計數 ｜ 即時畫面已關閉以減輕負載</p>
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
        </div>
      </header>

      <section className="grid-4 cctv-kpi-row">
        <MetricCard
          label="畫面人數"
          value={people}
          sub={camOnline ? `更新於 ${formatTs(snapshot?.status.cameraLastHeartbeat)}` : '等待 shop PC'}
        />
        <MetricCard label="入店人次" value={cam?.enter ?? 0} sub="新出現在畫面" />
        <MetricCard label="離店人次" value={cam?.exit ?? 0} sub="離開畫面約 3 秒" />
        <MetricCard label="店內估算" value={cam?.inside ?? 0} sub="入 − 離" />
      </section>

      <section className="section grid-4">
        <MetricCard label="男（估計）" value={cam?.male ?? 0} sub="入店時估計" />
        <MetricCard label="女（估計）" value={cam?.female ?? 0} sub="入店時估計" />
        <MetricCard
          label="已估年齡段"
          value={ageEntries.reduce((s, [, n]) => s + n, 0)}
          sub="有臉才會計"
        />
        <MetricCard
          label="即時畫面"
          value={<span style={{ fontSize: 18 }}>已關閉</span>}
          sub="UPLOAD_FRAMES=0"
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
                    尚無估計（需偵測到臉；僅供 demo）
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
        年齡／性別為演算法估計，僅供示範，不作身份識別或正式統計。即時 JPEG 串流已關閉以減輕
        AWS／店舖電腦負載；計數與估計仍由 shop PC 的 <span className="mono">camera\\run.ps1</span>{' '}
        推送。
      </p>
    </div>
  )
}
