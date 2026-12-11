import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import NavTabs from '../components/NavTabs'

type CamForm = {
  sampleIntervalSec: number
  liveView: boolean
  detectModel: 'yolov8n' | 'retail-0013'
  enableAgeGender: boolean
  countMode: 'appear' | 'line'
  lostSec: number
  revisitGapMin: number
  similarityThreshold: number
}

const empty: CamForm = {
  sampleIntervalSec: 2,
  liveView: false,
  detectModel: 'yolov8n',
  enableAgeGender: false,
  countMode: 'appear',
  lostSec: 3,
  revisitGapMin: 90,
  similarityThreshold: 0.35,
}

export default function CameraSettings() {
  const [form, setForm] = useState<CamForm>(empty)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  async function load() {
    setErr(null)
    const r = await fetch('/api/camera/settings')
    const data = await r.json()
    if (!r.ok) throw new Error(data.error || 'load failed')
    const s = data.settings
    setForm({
      sampleIntervalSec: s.sampleIntervalSec ?? 2,
      liveView: Boolean(s.liveView),
      detectModel: s.detectModel === 'retail-0013' ? 'retail-0013' : 'yolov8n',
      enableAgeGender: Boolean(s.enableAgeGender),
      countMode: s.countMode === 'line' ? 'line' : 'appear',
      lostSec: s.lostSec ?? 3,
      revisitGapMin: s.revisitGapMin ?? 90,
      similarityThreshold: s.similarityThreshold ?? 0.35,
    })
  }

  useEffect(() => {
    load().catch((e) => setErr(String(e.message || e)))
  }, [])

  function set<K extends keyof CamForm>(key: K, value: CamForm[K]) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setMsg(null)
    setErr(null)
    try {
      const r = await fetch('/api/camera/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const data = await r.json()
      if (!r.ok || !data.ok) throw new Error(data.error || '儲存失敗')
      setMsg('已儲存 — 店舖 PC agent 會套用（不含 RTSP）')
      await load()
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="page page-wide cctv-theme">
      <NavTabs />

      <header className="page-header cctv-header">
        <div>
          <h1>CCTV 鏡頭設定</h1>
          <p className="cctv-sub">網站只調模型／計數選項 — 唔會、也不能連你區網 RTSP</p>
        </div>
      </header>

      <div className="toast-ok" role="status">
        <strong>RTSP 唔喺網頁。</strong>
        相機位址只寫在店舖電腦 <span className="mono">camera/.env</span> 的{' '}
        <span className="mono">RTSP_URL</span>。AWS／瀏覽器永遠唔開{' '}
        <span className="mono">rtsp://192.168.x.x</span>。
        <br />
        流程：Tapo（區網）→ 店舖 PC <span className="mono">run.ps1</span> → HTTP 計數 → 網站。
      </div>

      <form className="settings-grid" onSubmit={save}>
        <div className="card card-pad">
          <h2 className="section-title">Agent 選項（店舖 PC 讀取）</h2>
          <label>
            取樣間隔（秒）
            <input
              type="number"
              min={1}
              max={10}
              value={form.sampleIntervalSec}
              onChange={(e) => set('sampleIntervalSec', Number(e.target.value))}
            />
          </label>

          <label className="check-row">
            <input
              type="checkbox"
              checked={form.liveView}
              onChange={(e) => set('liveView', e.target.checked)}
            />
            <span>開啟即時畫面（由店舖 PC 上載 JPEG，不是瀏覽器開 RTSP）</span>
          </label>
          <p className="hint">預設關。開 = agent 推 JPEG 到伺服器，唔係網頁直連相機。</p>

          <label>
            計數模式
            <select
              value={form.countMode}
              onChange={(e) => set('countMode', e.target.value as CamForm['countMode'])}
            >
              <option value="appear">appear — 出現／離開畫面</option>
              <option value="line">line — 過門線</option>
            </select>
          </label>
          <label>
            離開畫面判定（秒）
            <input
              type="number"
              min={1}
              value={form.lostSec}
              onChange={(e) => set('lostSec', Number(e.target.value))}
            />
          </label>
        </div>

        <div className="card card-pad">
          <h2 className="section-title">人數偵測模型</h2>
          <label className="radio-row">
            <input
              type="radio"
              name="detectModel"
              checked={form.detectModel === 'yolov8n'}
              onChange={() => set('detectModel', 'yolov8n')}
            />
            <span>
              <strong>YOLOv8n</strong>（建議）
            </span>
          </label>
          <label className="radio-row">
            <input
              type="radio"
              name="detectModel"
              checked={form.detectModel === 'retail-0013'}
              onChange={() => set('detectModel', 'retail-0013')}
            />
            <span>
              <strong>person-detection-retail-0013</strong>（OpenVINO，缺檔退回 YOLO）
            </span>
          </label>

          <h2 className="section-title" style={{ marginTop: 18 }}>
            年齡／性別（可選）
          </h2>
          <label className="check-row">
            <input
              type="checkbox"
              checked={form.enableAgeGender}
              onChange={(e) => set('enableAgeGender', e.target.checked)}
            />
            <span>啟用年齡／性別估計（demo，非身份）</span>
          </label>
        </div>

        <div className="card card-pad" style={{ gridColumn: '1 / -1' }}>
          <h2 className="section-title">店舖 PC 要設咩（本地檔，唔上雲）</h2>
          <pre className="mono" style={{ whiteSpace: 'pre-wrap', fontSize: 13, margin: 0 }}>
{`# camera/.env  on shop PC
RTSP_URL=rtsp://USER:PASS@192.168.50.112:554/stream2
BRIDGE_URL=http://YOUR-EC2-OR-localhost:8787
ALLOW_REMOTE_RTSP=0`}
          </pre>
          <div className="report-bar" style={{ marginTop: 16, gap: 12 }}>
            <button className="btn btn-accent" type="submit" disabled={saving}>
              {saving ? '儲存中…' : '儲存設定'}
            </button>
            <Link className="btn" to="/cctv">
              返回 CCTV
            </Link>
            {msg ? <span className="status-online">{msg}</span> : null}
            {err ? <span className="status-offline">{err}</span> : null}
          </div>
        </div>
      </form>
    </div>
  )
}
