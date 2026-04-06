import { parseSnapshotForCard } from '../services/polygon'

/**
 * Logiq Concentration & Illiquidity Index (LCII) — internal heuristic only, not a market risk model.
 * Documented in docs/RISK_METHODOLOGY.md
 */
export function computePortfolioRiskIndex(positions, snapshots = {}) {
  if (!positions?.length) {
    return {
      score: 0,
      label: 'No positions',
      band: '—',
      factors: [],
    }
  }

  const weights = []
  let total = 0

  positions.forEach((p) => {
    let mv = 0
    if (p.type === 'private') {
      mv = Number(p.manualValuation) || 0
    } else {
      const q = parseSnapshotForCard(snapshots[p.ticker?.toUpperCase()])
      const price = q?.price
      const sh = Number(p.shares) || 0
      if (price != null) mv = price * sh
    }
    if (mv > 0) {
      weights.push({ mv, private: p.type === 'private' })
      total += mv
    }
  })

  if (total <= 0) {
    return {
      score: 35,
      label: 'Unpriced public book',
      band: 'Medium',
      factors: [{ name: 'Mark-to-market', detail: 'Add Polygon key or wait for quotes to refine weights.' }],
    }
  }

  const w = weights.map((x) => x.mv / total)
  const hhi = w.reduce((s, x) => s + x * x, 0)
  const maxW = Math.max(...w)
  const privateShare = weights.reduce((s, x) => s + (x.private ? x.mv : 0), 0) / total
  const n = w.length

  // Components on 0–100 scale (higher = more structural risk for a concentrated FO book)
  const concentration = Math.min(100, maxW * 85 + (hhi - 1 / n) * 120)
  const illiquidity = privateShare * 75
  const countPenalty = n <= 2 ? 25 : n <= 4 ? 12 : 0

  const score = Math.round(Math.min(100, Math.max(5, concentration * 0.55 + illiquidity * 0.35 + countPenalty)))

  let band = 'Moderate'
  if (score >= 75) band = 'Elevated'
  else if (score >= 55) band = 'Medium-high'
  else if (score <= 35) band = 'Lower (diversified)'

  return {
    score,
    label: 'LCII (proprietary heuristic)',
    band,
    factors: [
      { name: 'Largest position', detail: `${(maxW * 100).toFixed(1)}% of marked book` },
      { name: 'Concentration (HHI)', detail: hhi.toFixed(3) },
      { name: 'Private / illiquid share', detail: `${(privateShare * 100).toFixed(1)}%` },
      { name: 'Position count', detail: String(n) },
    ],
  }
}
