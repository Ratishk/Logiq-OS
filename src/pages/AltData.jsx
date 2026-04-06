import { useCallback, useEffect, useMemo, useState } from 'react'
import { parseISO, differenceInCalendarDays, subDays } from 'date-fns'
import { useLogiqStorage } from '../hooks/useLogiqStorage'
import { KEYS } from '../utils/storage'
import { fetchCongressTrades, fetchDarkPoolRecent, fetchFlowAlerts, darkPoolRatio } from '../services/unusualWhales'
import { parseSnapshotForCard, fetchPolygonSnapshot, fetchPolygonNewsItems } from '../services/polygon'
import { getMergedKeys } from '../utils/keys'

const SECTOR_MAP = {
  AAPL: 'Tech',
  MSFT: 'Tech',
  GOOGL: 'Tech',
  META: 'Tech',
  NVDA: 'Tech',
  JPM: 'Fintech',
  XOM: 'Energy',
}

function sectorOf(ticker) {
  return SECTOR_MAP[ticker?.toUpperCase()] || 'Other'
}

export default function AltData() {
  const [tab, setTab] = useState('congress')
  const [portfolio] = useLogiqStorage(KEYS.PORTFOLIO, [])
  const [watchExtra, setWatchExtra] = useLogiqStorage(KEYS.WATCHLIST, [])
  const [congress, setCongress] = useState(null)
  const [congressErr, setCongressErr] = useState(null)
  const [dp, setDp] = useState(null)
  const [dpErr, setDpErr] = useState(null)
  const [flow, setFlow] = useState(null)
  const [flowErr, setFlowErr] = useState(null)
  const [prices, setPrices] = useState({})
  const [polyNewsByTicker, setPolyNewsByTicker] = useState(null)
  const [polyNewsErr, setPolyNewsErr] = useState(null)

  const portfolioTickers = useMemo(
    () => [...new Set(portfolio.filter((p) => p.type !== 'private').map((p) => p.ticker?.toUpperCase()))],
    [portfolio]
  )
  const watchSet = useMemo(() => {
    const s = new Set(portfolioTickers)
    ;(watchExtra || []).forEach((t) => s.add(String(t).toUpperCase()))
    return s
  }, [portfolioTickers, watchExtra])

  const refresh = useCallback(async () => {
    const uw = getMergedKeys().unusualWhales
    if (uw) {
      try {
        const c = await fetchCongressTrades()
        setCongress(c)
        setCongressErr(null)
      } catch (e) {
        setCongressErr(String(e.message || e))
      }
      try {
        const d = await fetchDarkPoolRecent()
        setDp(d)
        setDpErr(null)
      } catch (e) {
        setDpErr(String(e.message || e))
      }
      try {
        const f = await fetchFlowAlerts({
          min_premium: 250000,
          vol_greater_oi: true,
          is_otm: true,
          max_dte: 183,
          max_multileg_volume_ratio: 0.1,
          min_ask_perc: 0.7,
          limit: 50,
        })
        setFlow(f)
        setFlowErr(null)
      } catch (e) {
        setFlowErr(String(e.message || e))
      }
    } else {
      setCongress(null)
      setCongressErr(null)
      setDp(null)
      setDpErr(null)
      setFlow(null)
      setFlowErr(null)
    }

    const tickers = [...watchSet].slice(0, 50)
    if (tickers.length && getMergedKeys().polygon) {
      try {
        const snap = await fetchPolygonSnapshot(tickers)
        const m = {}
        tickers.forEach((t) => {
          m[t] = parseSnapshotForCard(snap[t])?.price
        })
        setPrices(m)
      } catch {
        /* keep stale */
      }
      try {
        const top = tickers.slice(0, 24)
        const entries = await Promise.all(
          top.map(async (t) => {
            const items = await fetchPolygonNewsItems(t, { limit: 6 }).catch(() => [])
            return [t, items]
          })
        )
        setPolyNewsByTicker(Object.fromEntries(entries))
        setPolyNewsErr(null)
      } catch (e) {
        setPolyNewsErr(String(e.message || e))
      }
    } else {
      setPolyNewsByTicker(null)
      setPolyNewsErr(null)
    }
  }, [watchSet])

  useEffect(() => {
    const t = setTimeout(() => {
      refresh()
    }, 0)
    const id = setInterval(refresh, 5 * 60_000)
    return () => {
      clearTimeout(t)
      clearInterval(id)
    }
  }, [refresh])

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-y-contain pb-1">
      <p className="shrink-0 rounded-lg border border-logiq-border bg-logiq-card px-3 py-2 text-xs leading-snug text-logiq-text-secondary">
        For informational purposes only. Not investment advice.
      </p>
      <div className="flex flex-wrap gap-2">
        {[
          ['headlines', 'Ticker headlines (Polygon)'],
          ['congress', 'Congressional trading'],
          ['darkpool', 'Dark pool monitor'],
          ['flow', 'Unusual options flow'],
        ].map(([k, l]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`rounded-md px-4 py-2 text-sm font-medium ${
              tab === k ? 'bg-logiq-accent text-white' : 'bg-logiq-card text-logiq-text-secondary'
            }`}
          >
            {l}
          </button>
        ))}
      </div>

      {tab === 'headlines' && (
        <PolygonHeadlinesFeed
          watchSet={watchSet}
          watchExtra={watchExtra}
          setWatchExtra={setWatchExtra}
          byTicker={polyNewsByTicker}
          error={polyNewsErr}
          hasPolygon={Boolean(getMergedKeys().polygon)}
        />
      )}
      {tab === 'congress' && (
        <CongressFeed data={congress} error={congressErr} needsUw={Boolean(getMergedKeys().unusualWhales)} />
      )}
      {tab === 'darkpool' && (
        <DarkPoolFeed
          data={dp}
          error={dpErr}
          watchSet={watchSet}
          watchExtra={watchExtra}
          setWatchExtra={setWatchExtra}
          prices={prices}
          needsUw={Boolean(getMergedKeys().unusualWhales)}
        />
      )}
      {tab === 'flow' && (
        <FlowFeed
          data={flow}
          error={flowErr}
          portfolioTickers={portfolioTickers}
          watchExtra={watchExtra}
          needsUw={Boolean(getMergedKeys().unusualWhales)}
        />
      )}
    </div>
  )
}

function PolygonHeadlinesFeed({ watchSet, watchExtra, setWatchExtra, byTicker, error, hasPolygon }) {
  const tickers = useMemo(() => [...watchSet].sort(), [watchSet])

  if (!hasPolygon) {
    return (
      <p className="rounded-lg border border-logiq-border bg-logiq-card px-4 py-3 text-sm text-logiq-text-secondary">
        Add your Polygon API key in Settings (or <code className="text-xs">VITE_POLYGON_API_KEY</code> in{' '}
        <code className="text-xs">.env</code>) to load Benzinga-backed reference news for your watchlist.
      </p>
    )
  }

  return (
    <div className="space-y-3">
      {error && <p className="text-xs text-logiq-warning">{error}</p>}
      <label className="block text-xs text-logiq-text-secondary">
        Additional watchlist (comma-separated tickers)
        <input
          className="mt-1 w-full max-w-md rounded border border-logiq-border bg-logiq-bg px-2 py-1 text-sm text-logiq-text"
          defaultValue={(watchExtra || []).join(', ')}
          onBlur={(e) =>
            setWatchExtra(
              e.target.value.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean)
            )
          }
        />
      </label>
      {tickers.length === 0 && (
        <p className="text-sm text-logiq-text-secondary">Add public tickers to your portfolio or the watchlist above.</p>
      )}
      <ul className="space-y-4">
        {tickers.map((t) => {
          const items = byTicker?.[t] || []
          return (
            <li key={t} className="rounded-lg border border-logiq-border bg-logiq-card p-3">
              <h3 className="font-mono text-sm font-bold text-logiq-text">{t}</h3>
              {items.length === 0 ? (
                <p className="mt-1 text-xs text-logiq-text-secondary">No recent articles from Polygon for this symbol.</p>
              ) : (
                <ul className="mt-2 space-y-2 text-sm">
                  {items.map((row) => (
                    <li key={row.id || row.article_url + row.title}>
                      <a
                        href={row.article_url || '#'}
                        target="_blank"
                        rel="noreferrer"
                        className="text-logiq-accent hover:underline"
                      >
                        {row.title || 'Untitled'}
                      </a>
                      <p className="text-[11px] text-logiq-text-secondary">
                        {row.publisher?.name || '—'} · {row.published_utc ? String(row.published_utc).slice(0, 10) : '—'}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function CongressFeed({ data, error, needsUw }) {
  const [sector, setSector] = useState('All')
  const [tx, setTx] = useState('All')
  const [days, setDays] = useState(30)
  const [party, setParty] = useState('All')

  const rows = useMemo(() => {
    const list = data?.data ?? data?.results ?? data ?? []
    const arr = Array.isArray(list) ? list : []
    const since = subDays(new Date(), days)
    return arr.filter((r) => {
      const t = r.ticker || r.symbol
      if (sector !== 'All' && sectorOf(t) !== sector) return false
      const typ = String(r.transaction_type || r.type || '').toLowerCase()
      if (tx === 'Purchases' && !typ.includes('purchase') && !typ.includes('buy')) return false
      if (tx === 'Sales' && !typ.includes('sale') && !typ.includes('sell')) return false
      const filed = r.filing_date || r.disclosure_date || r.date
      try {
        if (filed && parseISO(filed) < since) return false
      } catch {
        /* keep */
      }
      const p = String(r.party || r.political_party || '').toLowerCase()
      if (party === 'Democrat' && !p.startsWith('d')) return false
      if (party === 'Republican' && !p.startsWith('r')) return false
      return true
    })
  }, [data, sector, tx, days, party])

  if (!needsUw) {
    return (
      <p className="rounded-lg border border-logiq-border bg-logiq-card px-4 py-3 text-sm text-logiq-text-secondary">
        Congressional trading is powered by <strong>Unusual Whales</strong>, not Polygon. Add an Unusual Whales API key in
        Settings when you want this feed. Use <strong>Ticker headlines (Polygon)</strong> for news with your Polygon key
        only.
      </p>
    )
  }

  return (
    <div className="space-y-3">
      {error && <p className="text-xs text-logiq-warning">{error} · showing last successful data if any</p>}
      <div className="flex flex-wrap gap-2 text-xs">
        <select className="rounded border border-logiq-border bg-logiq-bg px-2 py-1" value={sector} onChange={(e) => setSector(e.target.value)}>
          {['All', 'Tech', 'Fintech', 'Energy', 'Other'].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <select className="rounded border border-logiq-border bg-logiq-bg px-2 py-1" value={tx} onChange={(e) => setTx(e.target.value)}>
          {['All', 'Purchases', 'Sales'].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <select className="rounded border border-logiq-border bg-logiq-bg px-2 py-1" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          {[7, 30, 90].map((x) => (
            <option key={x} value={x}>
              Last {x}d
            </option>
          ))}
        </select>
        <select className="rounded border border-logiq-border bg-logiq-bg px-2 py-1" value={party} onChange={(e) => setParty(e.target.value)}>
          {['All', 'Democrat', 'Republican'].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </div>
      <ul className="space-y-2">
        {rows.slice(0, 100).map((r, i) => {
          const name = r.politician || r.name || r.representative || '—'
          const pty = String(r.party || r.political_party || '')
          const pColor = pty.toLowerCase().startsWith('d') ? 'text-blue-400' : pty.toLowerCase().startsWith('r') ? 'text-red-400' : 'text-logiq-text-secondary'
          const typ = String(r.transaction_type || r.type || '')
          const buy = typ.toLowerCase().includes('purchase') || typ.toLowerCase().includes('buy')
          const tcol = buy ? 'text-logiq-success' : 'text-logiq-danger'
          const txDate = r.transaction_date || r.tx_date
          const fileDate = r.filing_date || r.disclosure_date
          let lag = null
          try {
            if (txDate && fileDate) lag = differenceInCalendarDays(parseISO(fileDate), parseISO(txDate))
          } catch {
            lag = null
          }
          const lagClass = lag != null && lag > 60 ? 'text-logiq-danger' : lag != null && lag > 30 ? 'text-logiq-warning' : 'text-logiq-text-secondary'
          return (
            <li key={i} className="rounded-lg border border-logiq-border bg-logiq-card p-3 text-sm">
              <span className={pColor}>{name}</span>
              <span className="text-logiq-text-secondary"> · </span>
              <span className="font-mono">{r.ticker || r.symbol}</span>
              <span className={`ml-2 font-semibold ${tcol}`}>{typ || 'Trade'}</span>
              <p className="mt-1 text-xs text-logiq-text-secondary">
                {r.amount || r.disclosed_range || '—'} · Tx {txDate || '—'} · Filed {fileDate || '—'}{' '}
                {lag != null && <span className={lagClass}>· Lag {lag}d</span>}
              </p>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function DarkPoolFeed({ data, error, watchSet, watchExtra, setWatchExtra, prices, needsUw }) {
  if (!needsUw) {
    return (
      <p className="rounded-lg border border-logiq-border bg-logiq-card px-4 py-3 text-sm text-logiq-text-secondary">
        Dark pool prints are from <strong>Unusual Whales</strong>. Add that API key in Settings to enable this tab.
      </p>
    )
  }
  const list = data?.data ?? data?.results ?? data ?? []
  const arr = (Array.isArray(list) ? list : []).filter((r) => {
    const t = (r.ticker || r.symbol || '').toUpperCase()
    return watchSet.has(t)
  })

  return (
    <div className="space-y-3">
      {error && <p className="text-xs text-logiq-warning">{error}</p>}
      <label className="block text-xs text-logiq-text-secondary">
        Additional watchlist (comma-separated tickers)
        <input
          className="mt-1 w-full max-w-md rounded border border-logiq-border bg-logiq-bg px-2 py-1 text-sm text-logiq-text"
          defaultValue={(watchExtra || []).join(', ')}
          onBlur={(e) =>
            setWatchExtra(
              e.target.value.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean)
            )
          }
        />
      </label>
      <ul className="space-y-2">
        {arr.length === 0 && <p className="text-sm text-logiq-text-secondary">No dark pool rows for your watchlist.</p>}
        {arr.map((r, i) => {
          const t = (r.ticker || r.symbol || '').toUpperCase()
          const ratio = darkPoolRatio(r)
          const hot = ratio != null && ratio >= 1.5
          const warm = ratio != null && ratio >= 1.25 && !hot
          const px = r.price || r.execution_price
          const cur = prices[t]
          return (
            <li
              key={i}
              className={`rounded-lg border bg-logiq-card p-3 text-sm ${
                hot ? 'border-logiq-danger' : warm ? 'border-logiq-warning' : 'border-logiq-border'
              }`}
            >
              <span className="font-mono font-bold">{t}</span> · {r.company || r.name || ''}
              <p className="mt-1 text-xs text-logiq-text-secondary">
                DP vol {r.volume ?? r.dark_pool_volume ?? '—'} · vs 30d avg{' '}
                {ratio != null ? `${(ratio * 100).toFixed(0)}%` : '—'} · Exec {px ?? '—'} vs mkt {cur ?? '—'} ·{' '}
                {r.executed_at || r.time || r.ts || ''}
              </p>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function FlowFeed({ data, error, portfolioTickers, watchExtra, needsUw }) {
  const [mode, setMode] = useState('all')
  const list = data?.data ?? data?.results ?? data ?? []
  const arr = Array.isArray(list) ? list : []
  const watch = new Set([...portfolioTickers, ...(watchExtra || []).map((t) => String(t).toUpperCase())])
  const rows = arr.filter((r) => {
    const t = (r.ticker_symbol || r.ticker || r.symbol || '').toUpperCase()
    if (mode === 'watch' && !watch.has(t)) return false
    return true
  })

  if (!needsUw) {
    return (
      <p className="rounded-lg border border-logiq-border bg-logiq-card px-4 py-3 text-sm text-logiq-text-secondary">
        Unusual options flow requires an <strong>Unusual Whales</strong> API key in Settings.
      </p>
    )
  }

  return (
    <div className="space-y-3">
      {error && <p className="text-xs text-logiq-warning">{error}</p>}
      <div className="flex gap-2 text-xs">
        <button
          type="button"
          className={`rounded px-3 py-1 ${mode === 'all' ? 'bg-logiq-accent text-white' : 'bg-logiq-card'}`}
          onClick={() => setMode('all')}
        >
          All market
        </button>
        <button
          type="button"
          className={`rounded px-3 py-1 ${mode === 'watch' ? 'bg-logiq-accent text-white' : 'bg-logiq-card'}`}
          onClick={() => setMode('watch')}
        >
          My watchlist
        </button>
      </div>
      <ul className="space-y-2">
        {rows.map((r, i) => {
          const call = r.is_call !== false && String(r.option_type || '').toLowerCase() !== 'put'
          const bullish = call
          const prem = Number(r.total_premium ?? r.premium ?? 0)
          const premM = prem / 1e6
          const border = bullish ? 'border-l-logiq-success' : 'border-l-logiq-danger'
          return (
            <li key={i} className={`rounded-lg border border-logiq-border border-l-4 ${border} bg-logiq-card p-3 text-sm`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono font-bold">{r.ticker_symbol || r.ticker}</span>
                <span className="rounded bg-logiq-border/40 px-2 py-0.5 text-[10px]">
                  {bullish ? 'Bullish · Call' : 'Bearish · Put'}
                </span>
                {r.is_sweep && <span className="text-[10px] text-logiq-warning">Sweep</span>}
              </div>
              <p className="mt-1 text-xs text-logiq-text-secondary">
                Strike {r.strike} · Exp {r.expiry || r.expiration} · Prem ${premM.toFixed(2)}M · Vol {r.volume} · OI{' '}
                {r.open_interest} · DTE {r.dte ?? '—'}
              </p>
              <p className="text-[10px] text-logiq-text-secondary">{r.timestamp || r.ts || ''}</p>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
