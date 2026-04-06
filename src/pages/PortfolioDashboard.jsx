import { useCallback, useEffect, useMemo, useState } from 'react'
import { format, differenceInCalendarDays, parseISO, isValid } from 'date-fns'
import { useLogiqStorage } from '../hooks/useLogiqStorage'
import { KEYS } from '../utils/storage'
import { Modal } from '../components/Modal'
import { SkeletonCard } from '../components/Skeleton'
import { PortfolioRiskPanel } from '../components/PortfolioRiskPanel'
import {
  fetchPolygonSnapshot,
  fetchTickerEvents,
  fetchAnalystConsensus,
  parseSnapshotForCard,
} from '../services/polygon'
import { fetchFlowAlerts, fetchDarkPoolRecent, optionsFlowFlagForTicker, darkPoolRatio } from '../services/unusualWhales'
import { fetchTickerNews } from '../services/news'
import { getMarketSession, formatCountdown } from '../utils/marketHours'
import { getMergedKeys } from '../utils/keys'

function formatMoney(n) {
  if (n == null || Number.isNaN(n)) return '—'
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(n)
}

function formatPct(n) {
  if (n == null || Number.isNaN(n)) return '—'
  const s = n >= 0 ? '+' : ''
  return `${s}${n.toFixed(2)}%`
}

function consensusBadgeClass(c) {
  if (!c || c === '—') return 'bg-logiq-border/40 text-logiq-text-secondary'
  if (c.includes('Strong Buy')) return 'bg-logiq-success/20 text-logiq-success'
  if (c.includes('Buy')) return 'bg-emerald-900/40 text-emerald-300'
  if (c.includes('Hold')) return 'bg-logiq-warning/20 text-logiq-warning'
  return 'bg-logiq-danger/20 text-logiq-danger'
}

function extractNextEarnings(eventsJson) {
  const list = eventsJson?.results || eventsJson?.events || eventsJson?.data || []
  const arr = Array.isArray(list) ? list : []
  let best = null
  for (const e of arr) {
    const typ = String(e.event_type || e.type || e.kind || '').toLowerCase()
    if (!typ.includes('earning') && !typ.includes('eps')) continue
    const raw = e.date || e.announcement_date || e.start_date || e.event_date
    if (!raw) continue
    const d = typeof raw === 'string' ? parseISO(raw.split('T')[0]) : new Date(raw)
    if (!isValid(d)) continue
    if (!best || d < best.date) best = { date: d, bmo: String(e.time || e.when || '').toLowerCase().includes('bmo') }
  }
  return best
}

const PRIVATE_CATEGORIES = ['Anthropic', 'OpenAI', 'SpaceX', 'Figure AI', 'Other / custom']

export default function PortfolioDashboard() {
  const [positions, setPositions] = useLogiqStorage(KEYS.PORTFOLIO, [])
  const [tab, setTab] = useState('holdings')
  const [holdingsFilter, setHoldingsFilter] = useState('all')
  const [modal, setModal] = useState(false)
  const [session, setSession] = useState(() => getMarketSession())
  const [clock, setClock] = useState(() => Date.now())

  const [snapshots, setSnapshots] = useState({})
  const [snapErr, setSnapErr] = useState(null)
  const [snapOkAt, setSnapOkAt] = useState(null)
  const [priceReady, setPriceReady] = useState(true)

  const [flowPayload, setFlowPayload] = useState(null)
  const [flowErr, setFlowErr] = useState(null)

  const [dpPayload, setDpPayload] = useState(null)
  const [dpErr, setDpErr] = useState(null)

  const [newsByTicker, setNewsByTicker] = useState({})
  const [newsErr, setNewsErr] = useState(null)

  const [metaByTicker, setMetaByTicker] = useState({})

  const publicPositions = useMemo(() => positions.filter((p) => p.type !== 'private'), [positions])
  const privatePositions = useMemo(() => positions.filter((p) => p.type === 'private'), [positions])
  const tickers = useMemo(
    () => [...new Set(publicPositions.map((p) => p.ticker?.toUpperCase()).filter(Boolean))],
    [publicPositions]
  )

  const visiblePositions = useMemo(() => {
    if (holdingsFilter === 'public') return publicPositions
    if (holdingsFilter === 'private') return privatePositions
    return positions
  }, [positions, publicPositions, privatePositions, holdingsFilter])

  const refreshPrices = useCallback(async () => {
    if (!tickers.length) {
      setSnapshots({})
      setPriceReady(true)
      return
    }
    if (!getMergedKeys().polygon) {
      setSnapErr('Add your Polygon API key in Settings or .env (VITE_POLYGON_API_KEY).')
      setSnapshots({})
      setPriceReady(true)
      return
    }
    setPriceReady(false)
    try {
      const map = await fetchPolygonSnapshot(tickers)
      setSnapshots(map)
      setSnapErr(null)
      setSnapOkAt(Date.now())
    } catch (e) {
      if (e.name === 'AbortError') return
      setSnapErr(String(e.message || e))
    } finally {
      setPriceReady(true)
    }
  }, [tickers])

  const refreshFlowDp = useCallback(async () => {
    if (!getMergedKeys().unusualWhales) return
    try {
      const flow = await fetchFlowAlerts({ limit: 100 })
      setFlowPayload(flow)
      setFlowErr(null)
    } catch (e) {
      setFlowErr(String(e.message || e))
    }
    try {
      const dp = await fetchDarkPoolRecent()
      setDpPayload(dp)
      setDpErr(null)
    } catch (e) {
      setDpErr(String(e.message || e))
    }
  }, [])

  const refreshNews = useCallback(async () => {
    if (!tickers.length) return
    if (!getMergedKeys().news && !getMergedKeys().polygon) return
    try {
      const next = {}
      for (const t of tickers) {
        try {
          next[t] = await fetchTickerNews(t)
        } catch {
          next[t] = null
        }
      }
      setNewsByTicker((prev) => ({ ...prev, ...next }))
      setNewsErr(null)
    } catch (e) {
      setNewsErr(String(e.message || e))
    }
  }, [tickers])

  const loadStaticMeta = useCallback(async () => {
    if (!tickers.length || !getMergedKeys().polygon) return
    const next = {}
    for (const t of tickers) {
      try {
        const [ev, cons] = await Promise.all([
          fetchTickerEvents(t).catch(() => null),
          fetchAnalystConsensus(t).catch(() => null),
        ])
        const earn = ev ? extractNextEarnings(ev) : null
        next[t] = {
          earningsDate: earn?.date ? earn.date.toISOString().slice(0, 10) : undefined,
          earningsBmo: earn?.bmo,
          analyst: cons || 'Hold',
        }
      } catch {
        next[t] = { analyst: 'Hold' }
      }
    }
    setMetaByTicker((prev) => ({ ...prev, ...next }))
  }, [tickers])

  useEffect(() => {
    const t = setTimeout(() => {
      loadStaticMeta()
    }, 0)
    return () => clearTimeout(t)
  }, [loadStaticMeta])

  useEffect(() => {
    const t = setTimeout(() => {
      refreshPrices()
    }, 0)
    const id = setInterval(refreshPrices, 60_000)
    return () => {
      clearTimeout(t)
      clearInterval(id)
    }
  }, [refreshPrices])

  useEffect(() => {
    const t = setTimeout(() => {
      refreshFlowDp()
    }, 0)
    const id = setInterval(refreshFlowDp, 5 * 60_000)
    return () => {
      clearTimeout(t)
      clearInterval(id)
    }
  }, [refreshFlowDp])

  useEffect(() => {
    const t = setTimeout(() => {
      refreshNews()
    }, 0)
    const id = setInterval(refreshNews, 15 * 60_000)
    return () => {
      clearTimeout(t)
      clearInterval(id)
    }
  }, [refreshNews])

  useEffect(() => {
    const id = setInterval(() => {
      setSession(getMarketSession())
      setClock(Date.now())
    }, 1000)
    return () => clearInterval(id)
  }, [])

  const summary = useMemo(() => {
    let total = 0
    let publicNav = 0
    let privateCarrying = 0
    let dayPnl = 0
    let best = { t: '—', pct: -Infinity }
    let worst = { t: '—', pct: Infinity }
    positions.forEach((p) => {
      if (p.type === 'private') {
        const v = Number(p.manualValuation) || 0
        total += v
        privateCarrying += v
        return
      }
      const snap = snapshots[p.ticker?.toUpperCase()]
      const q = parseSnapshotForCard(snap)
      const price = q?.price
      const shares = Number(p.shares) || 0
      if (price == null) return
      const mv = price * shares
      total += mv
      publicNav += mv
      const ch = q?.change != null ? q.change * shares : 0
      dayPnl += ch
      const pct = q?.pct
      if (pct != null) {
        if (pct > best.pct) best = { t: p.ticker, pct }
        if (pct < worst.pct) worst = { t: p.ticker, pct }
      }
    })
    const prevVal = total - dayPnl
    const dayPct = prevVal > 0 ? (dayPnl / prevVal) * 100 : 0
    if (best.pct === -Infinity) best = { t: '—', pct: 0 }
    if (worst.pct === Infinity) worst = { t: '—', pct: 0 }
    return { total, publicNav, privateCarrying, dayPnl, dayPct, best, worst }
  }, [positions, snapshots])

  const dpList = useMemo(() => {
    const raw = dpPayload?.data ?? dpPayload?.results ?? dpPayload ?? []
    return Array.isArray(raw) ? raw : []
  }, [dpPayload])

  const darkPoolForTicker = useCallback(
    (ticker) => {
      const sym = ticker.toUpperCase()
      let maxRatio = 0
      let hit = false
      dpList.forEach((row) => {
        const t = (row.ticker || row.symbol || row.ticker_symbol || '').toUpperCase()
        if (t !== sym) return
        hit = true
        const r = darkPoolRatio(row)
        if (r != null && r > maxRatio) maxRatio = r
      })
      return { maxRatio, hasData: hit }
    },
    [dpList]
  )

  const addPosition = (form) => {
    const id = crypto.randomUUID()
    const isPrivate = form.positionKind === 'private'
    setPositions((prev) => [
      ...prev,
      {
        id,
        ticker: form.ticker.trim().toUpperCase() || (isPrivate ? 'PRIVATE' : ''),
        shares: Number(form.shares),
        costBasis: Number(form.costBasis),
        purchaseDate: form.purchaseDate,
        type: isPrivate ? 'private' : 'public',
        displayName: form.displayName?.trim() || undefined,
        privateCategory: isPrivate ? form.privateCategory || undefined : undefined,
        manualValuation: isPrivate ? Number(form.manualValuation) || 0 : undefined,
      },
    ])
    setModal(false)
  }

  const showPriceSkeleton = tickers.length > 0 && !priceReady

  const sessionColor =
    session.variant === 'open'
      ? 'text-logiq-success'
      : session.variant === 'premarket' || session.variant === 'after'
        ? 'text-logiq-warning'
        : 'text-logiq-text-secondary'

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-y-contain pb-1">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1 rounded-lg border border-logiq-border bg-logiq-card/50 p-0.5">
          {[
            ['holdings', 'Holdings'],
            ['earnings', 'Earnings'],
          ].map(([k, l]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                tab === k ? 'bg-logiq-accent text-white' : 'text-logiq-text-secondary hover:text-logiq-text'
              }`}
            >
              {l}
            </button>
          ))}
        </div>
        {tab === 'holdings' && (
          <div className="flex flex-wrap gap-1 rounded-lg border border-logiq-border bg-logiq-bg/40 p-0.5">
            {[
              ['all', 'All'],
              ['public', 'Public'],
              ['private', 'Private'],
            ].map(([k, l]) => (
              <button
                key={k}
                type="button"
                onClick={() => setHoldingsFilter(k)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                  holdingsFilter === k ? 'bg-logiq-card text-logiq-text ring-1 ring-logiq-accent' : 'text-logiq-text-secondary hover:text-logiq-text'
                }`}
              >
                {l}
              </button>
            ))}
          </div>
        )}
        <button
          type="button"
          onClick={() => setModal(true)}
          className="ml-auto shrink-0 rounded-md bg-logiq-accent px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
        >
          Add position
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4 xl:grid-cols-7">
        {[
          ['Total portfolio', formatMoney(summary.total)],
          ['Public equities (mark)', formatMoney(summary.publicNav)],
          ['Private stakes (carrying)', formatMoney(summary.privateCarrying)],
          ['Daily P&L (public)', `${formatMoney(summary.dayPnl)} (${formatPct(summary.dayPct)})`],
          ['Best today', `${summary.best.t} ${formatPct(summary.best.pct)}`],
          ['Worst today', `${summary.worst.t} ${formatPct(summary.worst.pct)}`],
          [
            'Market session',
            <span key="m" className={sessionColor}>
              {session.label} · {formatCountdown(session.countdownMs)} {session.countdownLabel}
            </span>,
          ],
        ].map(([label, val], i) => (
          <div
            key={i}
            className="rounded-lg border border-logiq-border bg-logiq-card px-3 py-2"
          >
            <p className="text-[10px] font-medium uppercase tracking-wide text-logiq-text-secondary">{label}</p>
            <div className="mt-0.5 text-xs font-semibold leading-tight text-logiq-text">{val}</div>
            {snapErr && (label === 'Total portfolio' || label === 'Public equities (mark)') && (
              <p className="mt-1 text-[10px] text-logiq-warning">Live quotes · {snapErr}</p>
            )}
          </div>
        ))}
      </div>

      <PortfolioRiskPanel positions={positions} snapshots={snapshots} />

      {tab === 'holdings' && (
        <div className="space-y-3">
          {!positions.length && (
            <p className="text-sm text-logiq-text-secondary">No positions yet. Add a listed equity or an illiquid private stake.</p>
          )}

          {showPriceSkeleton && (
            <div className="grid grid-cols-3 gap-4 max-lg:grid-cols-2">
              {[1, 2, 3].map((i) => (
                <SkeletonCard key={i} />
              ))}
            </div>
          )}

          {!visiblePositions.length && positions.length > 0 && (
            <p className="text-sm text-logiq-text-secondary">No positions in this view. Switch tabs above.</p>
          )}

          <div className="grid grid-cols-3 gap-4 max-lg:grid-cols-2">
            {visiblePositions.map((p) => (
              <PositionCard
                key={p.id}
                position={p}
                snapshot={p.type === 'private' ? null : snapshots[p.ticker?.toUpperCase()]}
                flowPayload={flowPayload}
                flowErr={flowErr}
                dpErr={dpErr}
                dpInfo={p.type === 'private' ? null : darkPoolForTicker(p.ticker)}
                newsLine={p.type === 'private' ? null : newsByTicker[p.ticker?.toUpperCase()]}
                newsStale={!!newsErr}
                meta={metaByTicker[p.ticker?.toUpperCase()]}
                priceStale={!!snapErr}
                lastPriceOk={snapOkAt}
                clock={clock}
                hasPolygonKey={Boolean(getMergedKeys().polygon)}
                priceReady={priceReady}
              />
            ))}
          </div>
        </div>
      )}

      {tab === 'earnings' && (
        <EarningsTimeline positions={publicPositions} metaByTicker={metaByTicker} />
      )}

      <AddPositionModal open={modal} onClose={() => setModal(false)} onSave={addPosition} />
    </div>
  )
}

function PositionCard({
  position: p,
  snapshot,
  flowPayload,
  flowErr,
  dpErr,
  dpInfo,
  newsLine,
  newsStale,
  meta,
  priceStale,
  lastPriceOk,
  clock,
  hasPolygonKey,
  priceReady,
}) {
  const q = parseSnapshotForCard(snapshot)
  const shares = Number(p.shares) || 0
  const cost = Number(p.costBasis) || 0
  const isPrivate = p.type === 'private'
  const price = isPrivate ? null : q?.price
  const mv = isPrivate ? Number(p.manualValuation) || 0 : price != null ? price * shares : null
  const costTotal = shares * cost
  const unreal = mv != null ? mv - costTotal : null
  const unrealPct = costTotal && unreal != null ? (unreal / costTotal) * 100 : null
  const title = isPrivate ? p.displayName || p.privateCategory || p.ticker : p.displayName || p.ticker
  const noLiveQuote = !isPrivate && hasPolygonKey && !snapshot && priceReady && !priceStale

  const flowFlag = isPrivate || !flowPayload || flowErr ? 'none' : optionsFlowFlagForTicker(flowPayload, p.ticker)
  const flowDot =
    flowFlag === 'significant'
      ? 'bg-logiq-danger'
      : flowFlag === 'moderate'
        ? 'bg-logiq-warning'
        : 'bg-logiq-text-secondary/50'

  const dpRatio = dpInfo?.maxRatio
  const dpHot = dpRatio != null && dpRatio >= 1.5
  const dpWarm = dpRatio != null && dpRatio >= 1.25 && !dpHot

  let earnLabel = null
  let earnUrgent = 'normal'
  if (meta?.earningsDate) {
    const d = parseISO(meta.earningsDate)
    if (isValid(d)) {
      const earnDays = differenceInCalendarDays(d, new Date())
      if (earnDays <= 0) {
        earnLabel = 'Earnings today'
        earnUrgent = 'tomorrow'
      } else if (earnDays === 1) {
        earnLabel = 'Earnings tomorrow'
        earnUrgent = 'tomorrow'
      } else {
        earnLabel = `Earnings in ${earnDays} days`
        if (earnDays <= 5) earnUrgent = 'soon'
      }
    }
  }

  const analyst = isPrivate ? null : meta?.analyst || '—'

  const ageSec = lastPriceOk ? Math.floor((clock - lastPriceOk) / 1000) : null

  return (
    <div
      className={`rounded-lg border bg-logiq-card p-5 shadow-sm ${
        isPrivate ? 'border-purple-500/30' : 'border-logiq-border'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-2xl font-bold tracking-tight text-logiq-text">{title}</h3>
          <p className="text-xs text-logiq-text-secondary">
            {isPrivate ? (
              <>
                <span className="rounded bg-purple-500/20 px-1.5 py-0.5 font-medium text-purple-200">Private · illiquid</span>
                {p.privateCategory && ` · ${p.privateCategory}`}
                {p.ticker && p.ticker !== 'PRIVATE' && ` · ${p.ticker}`}
              </>
            ) : (
              <>{meta?.companyName || 'Listed equity'}</>
            )}
          </p>
        </div>
        {!isPrivate && (
          <span className={`rounded px-2 py-0.5 text-[10px] font-semibold ${consensusBadgeClass(analyst)}`}>
            {analyst}
          </span>
        )}
      </div>

      {noLiveQuote && (
        <p className="mt-3 rounded border border-logiq-warning/40 bg-logiq-warning/10 px-2 py-1.5 text-[11px] text-logiq-warning">
          No quote returned for this symbol yet. Confirm the ticker and Polygon key; data may appear after the next refresh.
        </p>
      )}

      <div className="mt-4 space-y-2 text-sm">
        <div className="flex justify-between">
          <span className="text-logiq-text-secondary">{isPrivate ? 'Carrying value' : 'Last price'}</span>
          <span className="font-medium">{isPrivate ? formatMoney(mv) : formatMoney(price)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-logiq-text-secondary">Daily change</span>
          <span
            className={
              isPrivate
                ? 'text-logiq-text-secondary'
                : q?.change == null
                  ? 'text-logiq-text-secondary'
                  : q.change >= 0
                    ? 'text-logiq-success'
                    : 'text-logiq-danger'
            }
          >
            {isPrivate ? (
              'Manual mark · n/a'
            ) : (
              `${formatMoney(q?.change != null && price != null ? q.change * shares : null)} (${formatPct(q?.pct)})`
            )}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-logiq-text-secondary">{isPrivate ? 'Units / sh equivalent' : 'Shares'}</span>
          <span>{shares.toLocaleString()}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-logiq-text-secondary">Cost / sh</span>
          <span>{formatMoney(cost)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-logiq-text-secondary">Unrealized</span>
          <span className={unreal >= 0 ? 'text-logiq-success' : 'text-logiq-danger'}>
            {formatMoney(unreal)} ({formatPct(unrealPct)})
          </span>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-logiq-border pt-3 text-xs">
        {isPrivate ? (
          <span className="text-logiq-text-secondary">Alt data and options flow apply to listed equities only.</span>
        ) : (
          <>
            <span className="flex items-center gap-1 text-logiq-text-secondary" title="Options flow (Unusual Whales)">
              <span className={`inline-block h-2 w-2 rounded-full ${flowDot}`} />
              Options flow
            </span>
            <span
              className={`flex items-center gap-1 ${dpHot ? 'text-logiq-danger' : dpWarm ? 'text-logiq-warning' : 'text-logiq-text-secondary'}`}
              title="Dark pool vs 30d avg"
            >
              Dark pool {dpRatio != null ? `${(dpRatio * 100).toFixed(0)}%` : '—'}
              {dpHot && ' ⚑'}
            </span>
            {earnLabel && (
              <span
                className={
                  earnUrgent === 'tomorrow'
                    ? 'text-logiq-danger'
                    : earnUrgent === 'soon'
                      ? 'text-logiq-warning'
                      : 'text-logiq-text'
                }
              >
                {earnLabel}
                {meta?.earningsBmo ? ' · BMO' : ''}
              </span>
            )}
          </>
        )}
      </div>

      {newsLine && (
        <p
          className="mt-2 truncate text-xs text-logiq-text-secondary hover:whitespace-normal hover:text-logiq-text"
          title={newsLine}
        >
          {newsLine}
        </p>
      )}

      <p className="mt-3 text-[10px] text-logiq-text-secondary/80">
        Last updated: {ageSec != null ? `${ageSec}s ago` : '—'}
        {priceStale && ' · data may be stale'}
        {newsStale && ' · news may be stale'}
        {flowErr && ' · flow unavailable'}
        {dpErr && ' · dark pool feed may be stale'}
      </p>
    </div>
  )
}

function EarningsTimeline({ positions, metaByTicker }) {
  const rows = useMemo(() => {
    const out = []
    positions.forEach((p) => {
      const m = metaByTicker[p.ticker?.toUpperCase()]
      if (!m?.earningsDate) return
      const d = parseISO(m.earningsDate)
      if (!isValid(d)) return
      if (differenceInCalendarDays(d, new Date()) > 30) return
      const days = differenceInCalendarDays(d, new Date())
      let tone = 'text-logiq-text'
      if (days <= 1) tone = 'text-logiq-danger'
      else if (days <= 5) tone = 'text-logiq-warning'
      const name = m.companyName || p.ticker
      out.push({ ...p, ...m, d, days, tone, name })
    })
    out.sort((a, b) => a.d - b.d)
    return out
  }, [positions, metaByTicker])

  return (
    <div className="rounded-lg border border-logiq-border bg-logiq-card">
      <div className="border-b border-logiq-border px-5 py-3">
        <h2 className="text-sm font-semibold text-logiq-text">30-day earnings timeline</h2>
        <p className="text-xs text-logiq-text-secondary">Actual vs est. EPS shown when available from filings.</p>
      </div>
      <div className="divide-y divide-logiq-border">
        {rows.length === 0 && (
          <p className="p-5 text-sm text-logiq-text-secondary">No upcoming earnings in range for portfolio tickers.</p>
        )}
        {rows.map((r) => (
          <div key={r.id + r.earningsDate} className="grid grid-cols-[1fr_2fr] gap-4 px-5 py-4 max-lg:grid-cols-1">
            <div>
              <p className={`text-lg font-bold ${r.tone}`}>{r.ticker}</p>
              <p className="text-sm text-logiq-text-secondary">{r.name}</p>
              <p className="mt-1 text-xs text-logiq-text-secondary">
                Report: {format(r.d, 'MMM d, yyyy')} · {r.earningsBmo ? 'Before open' : 'After close'}
              </p>
            </div>
            <div className="text-xs text-logiq-text-secondary">
              <p className="mb-2 font-medium text-logiq-text">Last 4 quarters (EPS)</p>
              <p>Data requires Polygon financials tier — populate manually in research vault if needed.</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function AddPositionModal({ open, onClose, onSave }) {
  const [form, setForm] = useState({
    positionKind: 'public',
    ticker: '',
    displayName: '',
    privateCategory: PRIVATE_CATEGORIES[0],
    shares: '',
    costBasis: '',
    purchaseDate: format(new Date(), 'yyyy-MM-dd'),
    manualValuation: '',
  })

  const reset = () =>
    setForm({
      positionKind: 'public',
      ticker: '',
      displayName: '',
      privateCategory: PRIVATE_CATEGORIES[0],
      shares: '',
      costBasis: '',
      purchaseDate: format(new Date(), 'yyyy-MM-dd'),
      manualValuation: '',
    })

  const submit = (e) => {
    e.preventDefault()
    if (form.positionKind === 'public' && !form.ticker.trim()) return
    if (form.positionKind === 'private' && !form.displayName.trim() && !form.ticker.trim()) return
    onSave(form)
    reset()
  }

  const isPrivate = form.positionKind === 'private'

  return (
    <Modal open={open} onClose={onClose} title="Add position" wide>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-xs text-logiq-text-secondary">Choose how this holding is tracked. Listed names use live prices; private stakes use your carrying value only.</p>
        <div className="flex gap-2 rounded-lg border border-logiq-border bg-logiq-bg/50 p-1">
          {[
            ['public', 'Public equity'],
            ['private', 'Private stake'],
          ].map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setForm({ ...form, positionKind: k })}
              className={`flex-1 rounded-md px-3 py-2 text-sm font-medium ${
                form.positionKind === k ? 'bg-logiq-accent text-white' : 'text-logiq-text-secondary hover:text-logiq-text'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {!isPrivate && (
          <label className="block text-sm text-logiq-text-secondary">
            Ticker symbol
            <input
              className="mt-1 w-full rounded-md border border-logiq-border bg-logiq-bg px-3 py-2 text-logiq-text"
              value={form.ticker}
              onChange={(e) => setForm({ ...form, ticker: e.target.value })}
              placeholder="e.g. AAPL"
              required
            />
          </label>
        )}

        {isPrivate && (
          <>
            <label className="block text-sm text-logiq-text-secondary">
              Company or stake name
              <input
                className="mt-1 w-full rounded-md border border-logiq-border bg-logiq-bg px-3 py-2 text-logiq-text"
                value={form.displayName}
                onChange={(e) => setForm({ ...form, displayName: e.target.value })}
                placeholder="e.g. Series D — Company X"
              />
            </label>
            <label className="block text-sm text-logiq-text-secondary">
              Category
              <select
                className="mt-1 w-full rounded-md border border-logiq-border bg-logiq-bg px-3 py-2 text-logiq-text"
                value={form.privateCategory}
                onChange={(e) => setForm({ ...form, privateCategory: e.target.value })}
              >
                {PRIVATE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm text-logiq-text-secondary">
              Optional ticker / internal code
              <input
                className="mt-1 w-full rounded-md border border-logiq-border bg-logiq-bg px-3 py-2 text-logiq-text"
                value={form.ticker}
                onChange={(e) => setForm({ ...form, ticker: e.target.value })}
                placeholder="Leave blank if none"
              />
            </label>
          </>
        )}

        {!isPrivate && (
          <>
            <label className="block text-sm text-logiq-text-secondary">
              Display name override (optional)
              <input
                className="mt-1 w-full rounded-md border border-logiq-border bg-logiq-bg px-3 py-2 text-logiq-text"
                value={form.displayName}
                onChange={(e) => setForm({ ...form, displayName: e.target.value })}
                placeholder="Shown on cards instead of ticker"
              />
            </label>
            <p className="-mt-2 text-[11px] text-logiq-text-secondary">Leave empty to use the ticker as the card title.</p>
          </>
        )}

        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm text-logiq-text-secondary">
            {isPrivate ? 'Units (or notional shares)' : 'Shares'}
            <input
              type="number"
              step="any"
              className="mt-1 w-full rounded-md border border-logiq-border bg-logiq-bg px-3 py-2 text-logiq-text"
              value={form.shares}
              onChange={(e) => setForm({ ...form, shares: e.target.value })}
              required
            />
          </label>
          <label className="text-sm text-logiq-text-secondary">
            {isPrivate ? 'Cost per unit' : 'Average cost / share'}
            <input
              type="number"
              step="any"
              className="mt-1 w-full rounded-md border border-logiq-border bg-logiq-bg px-3 py-2 text-logiq-text"
              value={form.costBasis}
              onChange={(e) => setForm({ ...form, costBasis: e.target.value })}
              required
            />
          </label>
        </div>
        <label className="block text-sm text-logiq-text-secondary">
          {isPrivate ? 'As of / purchase date' : 'Purchase date'}
          <input
            type="date"
            className="mt-1 w-full rounded-md border border-logiq-border bg-logiq-bg px-3 py-2 text-logiq-text"
            value={form.purchaseDate}
            onChange={(e) => setForm({ ...form, purchaseDate: e.target.value })}
          />
        </label>
        {isPrivate && (
          <label className="block text-sm text-logiq-text-secondary">
            Carrying value (USD)
            <input
              type="number"
              step="any"
              className="mt-1 w-full rounded-md border border-logiq-border bg-logiq-bg px-3 py-2 text-logiq-text"
              value={form.manualValuation}
              onChange={(e) => setForm({ ...form, manualValuation: e.target.value })}
              required
            />
          </label>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="rounded-md border border-logiq-border px-4 py-2 text-sm">
            Cancel
          </button>
          <button type="submit" className="rounded-md bg-logiq-accent px-4 py-2 text-sm font-semibold text-white">
            Save position
          </button>
        </div>
      </form>
    </Modal>
  )
}
