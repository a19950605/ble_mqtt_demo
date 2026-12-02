import { useEffect, useState } from 'react'

type Item = { label: string; value: number }

type Props = {
  items: Item[]
  animate?: boolean
}

export default function BarChart({ items, animate = true }: Props) {
  const max = Math.max(...items.map((i) => i.value), 1)
  const [ready, setReady] = useState(!animate)

  useEffect(() => {
    if (!animate) return
    const id = requestAnimationFrame(() => setReady(true))
    return () => cancelAnimationFrame(id)
  }, [animate])

  return (
    <div>
      {items.map((item) => (
        <div className="bar-row" key={item.label}>
          <span>{item.label}</span>
          <div className="bar-track">
            <div
              className="bar-fill"
              style={{ width: ready ? `${(item.value / max) * 100}%` : '0%' }}
            />
          </div>
          <span className="bar-value">{item.value}</span>
        </div>
      ))}
    </div>
  )
}
