const KEYS = {
  PORTFOLIO: 'logiq_portfolio',
  LPS: 'logiq_lps',
  PROSPECTS: 'logiq_prospects',
  DEALS: 'logiq_deals',
  VAULT: 'logiq_vault',
  SETTINGS: 'logiq_settings',
  CALENDAR: 'logiq_calendar',
  CALENDAR_HIDDEN: 'logiq_calendar_hidden',
  TASKS: 'logiq_tasks',
  WATCHLIST: 'logiq_alt_watchlist',
}

export function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key)
    if (raw == null) return fallback
    return JSON.parse(raw)
  } catch {
    return fallback
  }
}

export function writeJSON(key, value) {
  localStorage.setItem(key, JSON.stringify(value))
  window.dispatchEvent(new CustomEvent('logiq-storage', { detail: { key } }))
}

export function exportAllData() {
  const out = {}
  Object.values(KEYS).forEach((k) => {
    out[k] = readJSON(k, null)
  })
  return out
}

export function importAllData(obj) {
  if (!obj || typeof obj !== 'object') return
  Object.entries(obj).forEach(([k, v]) => {
    if (v !== undefined) writeJSON(k, v)
  })
}

export { KEYS }
