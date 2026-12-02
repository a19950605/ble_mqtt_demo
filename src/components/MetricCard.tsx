import type { ReactNode } from 'react'

type Props = {
  label: string
  value: ReactNode
  sub?: ReactNode
  valueClassName?: string
}

export default function MetricCard({ label, value, sub, valueClassName }: Props) {
  return (
    <div className="card card-pad">
      <span className="metric-label">{label}</span>
      <div className={`metric-value ${valueClassName ?? ''}`.trim()}>{value}</div>
      {sub ? <div className="metric-sub">{sub}</div> : null}
    </div>
  )
}
