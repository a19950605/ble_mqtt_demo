import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import NavTabs from '../components/NavTabs'

type CamForm = {
  sampleIntervalSec: number
  enableAgeGender: boolean
}

const empty: CamForm = {
  sampleIntervalSec: 2,
  enableAgeGender: false,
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
      enableAgeGender: Boolean(s.enableAgeGender),
    })
  }

  useEffect(() => {
    load().catch((e) => setErr(String(e.message || e)))
  }, [])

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
      setMsg('已儲存')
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
          <h1>鏡頭設定</h1>
        </div>
      </header>

      <form className="settings-grid" onSubmit={save}>
        <div className="card card-pad">
          <label>
            取樣間隔（秒）
            <input
              type="number"
              min={1}
              max={10}
              value={form.sampleIntervalSec}
              onChange={(e) =>
                setForm((f) => ({ ...f, sampleIntervalSec: Number(e.target.value) }))
              }
            />
          </label>
          <label className="check-row">
            <input
              type="checkbox"
              checked={form.enableAgeGender}
              onChange={(e) => setForm((f) => ({ ...f, enableAgeGender: e.target.checked }))}
            />
            <span>估算年齡／性別（需要清楚的臉）</span>
          </label>
          <div className="report-bar" style={{ marginTop: 16, gap: 12 }}>
            <button className="btn btn-accent" type="submit" disabled={saving}>
              {saving ? '儲存中…' : '儲存'}
            </button>
            <Link className="btn" to="/">
              返回
            </Link>
            {msg ? <span className="status-online">{msg}</span> : null}
            {err ? <span className="status-offline">{err}</span> : null}
          </div>
        </div>
      </form>
    </div>
  )
}
