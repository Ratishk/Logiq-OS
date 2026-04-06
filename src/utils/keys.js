import { readJSON, KEYS } from './storage'

export function getMergedKeys() {
  const s = readJSON(KEYS.SETTINGS, {}) || {}
  return {
    polygon: s.polygonKey || import.meta.env.VITE_POLYGON_API_KEY || '',
    unusualWhales: s.unusualWhalesKey || import.meta.env.VITE_UNUSUAL_WHALES_KEY || '',
    news: s.newsKey || import.meta.env.VITE_NEWS_API_KEY || '',
    anthropic: s.anthropicKey || import.meta.env.VITE_ANTHROPIC_KEY || '',
  }
}
