import { useMemo } from 'react'
import { computePortfolioRiskIndex } from '../utils/portfolioRisk'

export function PortfolioRiskPanel({ positions, snapshots }) {
  const r = useMemo(() => computePortfolioRiskIndex(positions, snapshots), [positions, snapshots])

  const barColor =
    r.score >= 75 ? 'bg-logiq-danger' : r.score >= 55 ? 'bg-logiq-warning' : r.score >= 40 ? 'bg-logiq-accent' : 'bg-logiq-success'

  return (
    <div className="rounded-lg border border-logiq-border bg-logiq-card p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-xs font-semibold text-logiq-text">LCII risk snapshot</h2>
          <p className="mt-0.5 text-[10px] leading-snug text-logiq-text-secondary">
            Internal concentration & illiquidity heuristic · <code className="text-logiq-accent">docs/RISK_METHODOLOGY.md</code>
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-2xl font-bold tabular-nums leading-none text-logiq-text">{r.score}</p>
          <p className="text-[10px] font-medium uppercase tracking-wide text-logiq-text-secondary">{r.band}</p>
        </div>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-logiq-border">
        <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${r.score}%` }} />
      </div>
      <ul className="mt-2 space-y-1 text-[11px] leading-snug text-logiq-text-secondary">
        {r.factors.map((f) => (
          <li key={f.name}>
            <span className="font-medium text-logiq-text">{f.name}:</span> {f.detail}
          </li>
        ))}
      </ul>
    </div>
  )
}
