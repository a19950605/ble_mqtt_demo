import { useEffect, useState, type FormEvent } from 'react'
import NavTabs from '../components/NavTabs'

type SettingsForm = {
  mqttHost: string
  mqttPort: number
  mqttUser: string
  mqttPass: string
  mqttClientId: string
  gatewayMac: string
  gatewayIp: string
  rssiThreshold: number
  sessionGapSec: number
}

type SettingsResponse = {
  settings: SettingsForm & {
    mqttUrl?: string
    hasPassword?: boolean
    topics?: { event: string; heartbeat: string }
  }
  mqttConnected: boolean
  note?: Record<string, string>
}

const empty: SettingsForm = {
  mqttHost: '',
  mqttPort: 1883,
  mqttUser: '',
  mqttPass: '',
  mqttClientId: '',
  gatewayMac: '',
  gatewayIp: '',
  rssiThreshold: -75,
  sessionGapSec: 120,
}

export default function Settings() {
  const [form, setForm] = useState<SettingsForm>(empty)
  const [meta, setMeta] = useState<SettingsResponse | null>(null)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  async function load() {
    setErr(null)
    const r = await fetch('/api/settings')
    const data = (await r.json()) as SettingsResponse
    setMeta(data)
    setForm({
      mqttHost: data.settings.mqttHost,
      mqttPort: data.settings.mqttPort,
      mqttUser: data.settings.mqttUser || '',
      mqttPass: '',
      mqttClientId: data.settings.mqttClientId || '',
      gatewayMac: data.settings.gatewayMac,
      gatewayIp: data.settings.gatewayIp || '',
      rssiThreshold: data.settings.rssiThreshold,
      sessionGapSec: data.settings.sessionGapSec,
    })
  }

  useEffect(() => {
    load().catch((e) => setErr(String(e.message || e)))
  }, [])

  function set<K extends keyof SettingsForm>(key: K, value: SettingsForm[K]) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setMsg(null)
    setErr(null)
    try {
      const body: Record<string, unknown> = { ...form }
      if (!form.mqttPass) delete body.mqttPass
      const r = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await r.json()
      if (!r.ok || !data.ok) throw new Error(data.error || '儲存失敗')
      setMsg('已儲存並重新連接 MQTT')
      await load()
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="page">
      <NavTabs />

      <header className="page-header">
        <h1>連線設定</h1>
        <p>
          MQTT{' '}
          <span className={meta?.mqttConnected ? 'status-online' : 'status-offline'}>
            {meta?.mqttConnected ? '已連接' : '未連接'}
          </span>
          {meta?.settings.mqttUrl ? (
            <>
              {' · '}
              <span className="mono">{meta.settings.mqttUrl}</span>
            </>
          ) : null}
        </p>
      </header>

      <div className="settings-grid">
        <div className="card card-pad">
          <h2 className="section-title">必須：MQTT（收 BLE 數據）</h2>
          <p className="section-note">
            閘道把掃描結果推去 MQTT。改 broker IP／port／帳密時，改呢度並儲存即可。
          </p>
          <form className="settings-form" onSubmit={save}>
            <label>
              MQTT IP / Host
              <input
                value={form.mqttHost}
                onChange={(e) => set('mqttHost', e.target.value)}
                placeholder="18.166.29.197"
                required
              />
            </label>
            <label>
              MQTT Port
              <input
                type="number"
                value={form.mqttPort}
                onChange={(e) => set('mqttPort', Number(e.target.value))}
              />
            </label>
            <label>
              Username（可空）
              <input
                value={form.mqttUser}
                onChange={(e) => set('mqttUser', e.target.value)}
                autoComplete="off"
              />
            </label>
            <label>
              Password（可空；留空＝不改）
              <input
                type="password"
                value={form.mqttPass}
                onChange={(e) => set('mqttPass', e.target.value)}
                placeholder={meta?.settings.hasPassword ? '已設定（輸入新密碼才更新）' : ''}
                autoComplete="new-password"
              />
            </label>
            <label>
              Gateway MAC（topic 用）
              <input
                value={form.gatewayMac}
                onChange={(e) => set('gatewayMac', e.target.value)}
                placeholder="28ABFAF89854"
                required
              />
            </label>
            <p className="hint mono">
              Topic：gateway/{form.gatewayMac || '…'}/event
            </p>

            <h2 className="section-title" style={{ marginTop: 18 }}>
              可選：閘道 LAN IP
            </h2>
            <p className="section-note">
              <strong>唔一定要設。</strong>
              只係方便開閘道網頁（例如 http://192.168.50.7/）改閘道本身 MQTT／WiFi。
              只要閘道已連上你填嘅 MQTT，App 唔使經呢個 IP 收掃描。
            </p>
            <label>
              Gateway IP（可空）
              <input
                value={form.gatewayIp}
                onChange={(e) => set('gatewayIp', e.target.value)}
                placeholder="192.168.50.7"
              />
            </label>
            {form.gatewayIp ? (
              <p className="hint">
                網頁：{' '}
                <a href={`http://${form.gatewayIp}/`} target="_blank" rel="noreferrer">
                  http://{form.gatewayIp}/
                </a>
              </p>
            ) : null}

            <h2 className="section-title" style={{ marginTop: 18 }}>
              分析參數
            </h2>
            <label>
              RSSI 門檻（≥ 先當接近）
              <input
                type="number"
                value={form.rssiThreshold}
                onChange={(e) => set('rssiThreshold', Number(e.target.value))}
              />
            </label>
            <label>
              Session 超時（秒）
              <input
                type="number"
                value={form.sessionGapSec}
                onChange={(e) => set('sessionGapSec', Number(e.target.value))}
              />
            </label>

            <div className="report-bar" style={{ marginTop: 16 }}>
              <button className="btn btn-accent" type="submit" disabled={saving}>
                {saving ? '儲存中…' : '儲存並重連'}
              </button>
              {msg ? <span className="status-online">{msg}</span> : null}
              {err ? <span className="status-offline">{err}</span> : null}
            </div>
          </form>
        </div>

        <div className="card card-pad">
          <h2 className="section-title">幾時要改咩？</h2>
          <ul className="settings-help">
            <li>
              <strong>MQTT IP 變咗</strong> → 一定要改「MQTT IP / Host」（同 port／帳密如有）。
            </li>
            <li>
              <strong>換咗另一部閘道</strong> → 改 <strong>Gateway MAC</strong>（topic 跟 MAC）。
            </li>
            <li>
              <strong>閘道換咗區網 IP</strong>（例如 DHCP）→ 只影響你瀏覽器開閘道設定頁；
              <strong>App 收數據唔使改</strong>，除非你要開個網頁。
            </li>
            <li>
              <strong>閘道未連上 MQTT</strong> → 要去閘道網頁（Gateway IP）檢查 MQTT 設定，唔係只改 App。
            </li>
          </ul>
        </div>
      </div>
    </div>
  )
}
