import { getMergedKeys } from '../utils/keys'
import { fetchPolygonNewsHeadline } from './polygon'

/** Headline for a ticker: NewsAPI if key set, otherwise Polygon reference news. */
export async function fetchTickerNews(ticker, signal) {
  const key = getMergedKeys().news
  if (key) {
    const url = `https://newsapi.org/v2/everything?q=${encodeURIComponent(ticker)}&language=en&sortBy=publishedAt&pageSize=5&apiKey=${encodeURIComponent(key)}`
    const res = await fetch(url, { signal })
    if (!res.ok) throw new Error(`NewsAPI ${res.status}`)
    const json = await res.json()
    const a = json.articles?.[0]
    return a?.title || null
  }
  const poly = getMergedKeys().polygon
  if (!poly) throw new Error('Add News API or Polygon key in Settings / .env')
  const h = await fetchPolygonNewsHeadline(ticker, signal)
  if (h) return h
  return null
}
