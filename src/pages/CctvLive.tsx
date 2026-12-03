import NavTabs from '../components/NavTabs'
import MetricCard from '../components/MetricCard'
import CameraView from '../components/CameraView'
import { formatTs, useLiveFeed } from '../hooks/useLiveFeed'

export default function CctvLive() {
  const { snapshot, connected, error } = useLiveFeed()
  const cam = snapshot?.camera
  const camOnline = snapshot?.status.cameraOnline ?? false
  const people = snapshot?.cameraView?.people ?? 0

  return (
    <div className="page page-wide cctv-theme">
      <NavTabs />

      <header className="page-header cctv-header">
        <div>
          <h1>CCTV 即時畫面</h1>
          <p className="cctv-sub">鏡頭人流偵測 ｜ 綠框 = 偵測到人</p>
        </div>
        <div className="cctv-meta">
          <div>
            <span className="meta-label">橋接</span>
            <strong className={connected ? 'status-online' : 'status-offline'}>
              {connected ? '已連接' : error ?? '連接中…'}
            </strong>
          </div>
          <div>
            <span className="meta-label">鏡頭</span>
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
          sub={camOnline ? `更新於 ${formatTs(snapshot?.status.cameraLastHeartbeat)}` : '等待 shop PC 推送'}
        />
        <MetricCard label="入店人次" value={cam?.enter ?? 0} sub="新出現在畫面" />
        <MetricCard label="離店人次" value={cam?.exit ?? 0} sub="離開畫面約 3 秒" />
        <MetricCard label="店內估算" value={cam?.inside ?? 0} sub="入 − 離" />
      </section>

      <section className="section">
        <CameraView online={camOnline} people={people} />
      </section>

      <p className="cctv-disclaimer">
        CCTV 專用頁。目前 demo：有人進入畫面 → 入店 +1；離開畫面約 3 秒 → 離店 +1。綠框 = 偵測到人。BLE
        即時監察數字不受影響。
      </p>
    </div>
  )
}
