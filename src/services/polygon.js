import { getMergedKeys } from '../utils/keys'

const BASE = 'https://api.polygon.io'

/** Batch snapshot; fills any missing tickers with per-ticker requests (more reliable on some plans). */
export async function fetchPolygonSnapshot(tickers, signal) {
  const apiKey = getMergedKeys().polygon
  if (!apiKey) throw new Error('Missing Polygon API key')
  const list = (Array.isArray(tickers) ? tickers : String(tickers).split(','))
    .map((t) => String(t).trim().toUpperCase())
    .filter(Boolean)
  if (!list.length) return {}

  const map = {}

  if (list.length === 1) {
    const one = await fetchOneSnapshot(list[0], apiKey, signal)
    if (one) map[list[0]] = one
    return map
  }

  const url = `${BASE}/v2/snapshot/locale/us/markets/stocks/tickers?tickers=${encodeURIComponent(list.join(','))}&apiKey=${encodeURIComponent(apiKey)}`
  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error(`Polygon ${res.status}`)
  const json = await res.json()
  ;(json.tickers || []).forEach((t) => {
    const sym = (t.ticker || t?.day?.t || '').toUpperCase()
    if (sym) map[sym] = t
  })

  for (const sym of list) {
    if (map[sym]) continue
    const one = await fetchOneSnapshot(sym, apiKey, signal)
    if (one) map[sym] = one
  }

  return map
}

async function fetchOneSnapshot(sym, apiKey, signal) {
  const url = `${BASE}/v2/snapshot/locale/us/markets/stocks/tickers/${encodeURIComponent(sym)}?apiKey=${encodeURIComponent(apiKey)}`
  const res = await fetch(url, { signal })
  if (!res.ok) return null
  const json = await res.json()
  const t = json.ticker ?? json
  if (!t) return null
  const ticker = (t.ticker || sym).toUpperCase()
  return { ...t, ticker }
}

export async function fetchTickerSnapshot(ticker, signal) {
  const m = await fetchPolygonSnapshot([ticker], signal)
  return m[ticker.toUpperCase()] || null
}

/** Earnings / corporate events — shape varies by plan */
export async function fetchTickerEvents(ticker, signal) {
  const apiKey = getMergedKeys().polygon
  if (!apiKey) throw new Error('Missing Polygon API key')
  const url = `${BASE}/v3/reference/tickers/${encodeURIComponent(ticker)}/events?apiKey=${encodeURIComponent(apiKey)}&limit=20`
  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error(`Polygon events ${res.status}`)
  return res.json()
}

/** Benzinga consensus — may require paid tier; returns null on failure */
export async function fetchAnalystConsensus(ticker, signal) {
  const apiKey = getMergedKeys().polygon
  if (!apiKey) throw new Error('Missing Polygon API key')
  const url = `${BASE}/benzinga/v1/consensus?tickers=${encodeURIComponent(ticker)}&apiKey=${encodeURIComponent(apiKey)}&limit=1`
  const res = await fetch(url, { signal })
  if (!res.ok) return null
  const json = await res.json()
  const row = json.results?.[0] || json[0]
  if (!row) return null
  const raw = row.consensus_rating || row.rating || row.consensus
  return normalizeConsensus(raw)
}

/** Reference news — works on many Polygon plans; returns recent articles for a ticker. */
export async function fetchPolygonNewsItems(ticker, { limit = 8, signal } = {}) {
  const apiKey = getMergedKeys().polygon
  if (!apiKey) throw new Error('Missing Polygon API key')
  const t = String(ticker).trim().toUpperCase()
  if (!t) return []
  const url = `${BASE}/v2/reference/news?ticker=${encodeURIComponent(t)}&limit=${encodeURIComponent(String(Math.min(limit, 50)))}&order=desc&sort=published_utc&apiKey=${encodeURIComponent(apiKey)}`
  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error(`Polygon news ${res.status}`)
  const json = await res.json()
  return Array.isArray(json.results) ? json.results : []
}

/** Single headline for portfolio cards — prefers first Polygon article title. */
export async function fetchPolygonNewsHeadline(ticker, signal) {
  const items = await fetchPolygonNewsItems(ticker, { limit: 1, signal }).catch(() => [])
  return items[0]?.title || null
}

function normalizeConsensus(raw) {
  if (!raw) return null
  const s = String(raw).toLowerCase().replace(/_/g, ' ')
  if (s.includes('strong') && s.includes('buy')) return 'Strong Buy'
  if (s.includes('buy')) return 'Buy'
  if (s.includes('hold')) return 'Hold'
  if (s.includes('strong') && s.includes('sell')) return 'Strong Sell'
  if (s.includes('sell')) return 'Sell'
  return raw
}

export function parseSnapshotForCard(t) {
  if (!t) return null
  const day = t.day || {}
  const prev = t.prevDay || {}
  const price = t.lastTrade?.p ?? t.lastQuote?.P ?? t.lastQuote?.p ?? day.c
  const prevClose = prev.c
  const change =
    t.todaysChange != null
      ? t.todaysChange
      : price != null && prevClose != null
        ? price - prevClose
        : null
  const pct =
    t.todaysChangePerc != null
      ? t.todaysChangePerc
      : change != null && prevClose
        ? (change / prevClose) * 100
        : null
  return { price, prevClose, change, pct }
}
