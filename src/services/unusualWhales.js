import { getMergedKeys } from '../utils/keys'

const BASE = 'https://api.unusualwhales.com/api'

function authHeaders() {
  const key = getMergedKeys().unusualWhales
  if (!key) throw new Error('Missing Unusual Whales API key')
  return { Authorization: `Bearer ${key}` }
}

export async function fetchFlowAlerts(params = {}, signal) {
  const q = new URLSearchParams({
    min_premium: String(params.min_premium ?? 250000),
    vol_greater_oi: String(params.vol_greater_oi ?? true),
    is_otm: String(params.is_otm ?? true),
    max_dte: String(params.max_dte ?? 183),
    max_multileg_volume_ratio: String(params.max_multileg_volume_ratio ?? 0.1),
    min_ask_perc: String(params.min_ask_perc ?? 0.7),
    limit: String(params.limit ?? 50),
    ...(params.ticker_symbol ? { ticker_symbol: params.ticker_symbol } : {}),
  })
  const url = `${BASE}/option-trades/flow-alerts?${q}`
  const res = await fetch(url, { headers: authHeaders(), signal })
  if (!res.ok) throw new Error(`UW flow ${res.status}`)
  return res.json()
}

export async function fetchCongressTrades(signal) {
  const url = `${BASE}/congress/recent-trades`
  const res = await fetch(url, { headers: authHeaders(), signal })
  if (!res.ok) throw new Error(`UW congress ${res.status}`)
  return res.json()
}

export async function fetchDarkPoolRecent(signal) {
  const url = `${BASE}/darkpool/recent`
  const res = await fetch(url, { headers: authHeaders(), signal })
  if (!res.ok) throw new Error(`UW darkpool ${res.status}`)
  return res.json()
}

/** Map ticker to coarse options-flow flag from alerts list */
export function optionsFlowFlagForTicker(alertsPayload, ticker) {
  const sym = ticker.toUpperCase()
  const list = alertsPayload?.data ?? alertsPayload?.results ?? alertsPayload ?? []
  const arr = Array.isArray(list) ? list : []
  const hits = arr.filter((r) => {
    const t = (r.ticker_symbol || r.ticker || r.symbol || '').toUpperCase()
    return t === sym
  })
  if (hits.length === 0) return 'none'
  const prem = hits.reduce((acc, h) => acc + (Number(h.total_premium) || Number(h.premium) || 0), 0)
  if (prem >= 5_000_000 || hits.length >= 5) return 'significant'
  if (prem >= 1_000_000 || hits.length >= 2) return 'moderate'
  return 'moderate'
}

/** Dark pool entry ratio vs 30d avg if fields exist */
export function darkPoolRatio(entry) {
  const vol = Number(entry.volume ?? entry.dark_pool_volume ?? entry.dp_volume)
  const avg = Number(entry.avg_30d_volume ?? entry.avg_volume_30d ?? entry.thirty_day_avg)
  if (!vol || !avg || avg <= 0) return null
  return vol / avg
}
