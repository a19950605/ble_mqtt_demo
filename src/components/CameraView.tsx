import { useEffect, useState } from 'react'

type Props = {
  online: boolean
  people?: number
  countsFrom?: string
}

export default function CameraView({ online, people = 0, countsFrom }: Props) {
  const [tick, setTick] = useState(0)
  const [ok, setOk] = useState(false)

  // Poll JPEG so it works even if MJPEG is flaky behind some proxies
  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 400)
    return () => window.clearInterval(id)
  }, [])

  const src = `/api/camera/frame.jpg?t=${tick}`

  return (
    <div className="card camera-card">
      <div className="camera-head">
        <h2 className="section-title" style={{ margin: 0 }}>
          即時串流
        </h2>
        <span className={online && ok ? 'status-online' : 'status-offline'}>
          {online && ok ? `偵測中 · ${people} 人` : '等待店舖電腦推送畫面…'}
        </span>
      </div>
      <div className="camera-stage">
        <img
          src={src}
          alt="camera"
          className="camera-img"
          onLoad={() => setOk(true)}
          onError={() => setOk(false)}
        />
        {!ok ? (
          <div className="camera-empty">
            <p>相機在店舖區網，偵測程式要喺<strong>同一 Wi‑Fi 嘅電腦</strong>跑。</p>
            <p className="mono">camera\\setup.ps1 → python counter.py</p>
            <p>綠框 = 偵測到人；畫面會推上網站（本機或 AWS）。</p>
            {countsFrom ? <p>計數來源：{countsFrom}</p> : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}
