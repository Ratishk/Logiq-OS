import { useState, useCallback } from 'react'
import { readJSON, writeJSON, exportAllData, importAllData, KEYS } from '../utils/storage'
import { testAnthropicConnection } from '../services/anthropic'

const DEFAULT_DISCLAIMER = `This confidential communication is for informational purposes only and does not constitute an offer to sell or a solicitation of an offer to buy any security. Past performance is not indicative of future results. Private investments are speculative, illiquid, and involve risk of loss.`

function loadSettings() {
  return readJSON(KEYS.SETTINGS, {})
}

export default function SettingsPage({ embedded, onClose }) {
  const [s, setS] = useState(loadSettings)
  const [status, setStatus] = useState({})

  const patch = useCallback((k, v) => {
    setS((prev) => {
      const next = { ...prev, [k]: v }
      writeJSON(KEYS.SETTINGS, next)
      return next
    })
  }, [])

  const testPolygon = async () => {
    const k = s.polygonKey || import.meta.env.VITE_POLYGON_API_KEY
    if (!k) {
      setStatus((x) => ({ ...x, polygon: 'No key' }))
      return
    }
    try {
      const r = await fetch(
        `https://api.polygon.io/v3/reference/tickers/AAPL?apiKey=${encodeURIComponent(k)}`
      )
      setStatus((x) => ({ ...x, polygon: r.ok ? 'Connected' : `Failed ${r.status}` }))
    } catch (e) {
      setStatus((x) => ({ ...x, polygon: String(e.message || e) }))
    }
  }

  const testUW = async () => {
    const k = s.unusualWhalesKey || import.meta.env.VITE_UNUSUAL_WHALES_KEY
    if (!k) {
      setStatus((x) => ({ ...x, uw: 'No key' }))
      return
    }
    try {
      const r = await fetch('https://api.unusualwhales.com/api/darkpool/recent', {
        headers: { Authorization: `Bearer ${k}` },
      })
      setStatus((x) => ({ ...x, uw: r.ok ? 'Connected' : `Failed ${r.status}` }))
    } catch (e) {
      setStatus((x) => ({ ...x, uw: String(e.message || e) }))
    }
  }

  const testNews = async () => {
    const k = s.newsKey || import.meta.env.VITE_NEWS_API_KEY
    if (!k) {
      setStatus((x) => ({ ...x, news: 'No key' }))
      return
    }
    try {
      const r = await fetch(
        `https://newsapi.org/v2/top-headlines?country=us&pageSize=1&apiKey=${encodeURIComponent(k)}`
      )
      setStatus((x) => ({ ...x, news: r.ok ? 'Connected' : `Failed ${r.status}` }))
    } catch (e) {
      setStatus((x) => ({ ...x, news: String(e.message || e) }))
    }
  }

  const testAnthropic = async () => {
    try {
      await testAnthropicConnection()
      setStatus((x) => ({ ...x, anthropic: 'Connected' }))
    } catch (e) {
      setStatus((x) => ({ ...x, anthropic: String(e.message || e) }))
    }
  }

  const exportData = () => {
    const blob = new Blob([JSON.stringify(exportAllData(), null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `logiq-export-${Date.now()}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const importData = () => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'application/json'
    input.onchange = () => {
      const f = input.files?.[0]
      if (!f) return
      const r = new FileReader()
      r.onload = () => {
        try {
          importAllData(JSON.parse(String(r.result)))
          alert('Import complete.')
        } catch {
          alert('Invalid JSON file.')
        }
      }
      r.readAsText(f)
    }
    input.click()
  }

  const body = (
    <div className="mx-auto max-w-2xl space-y-8">
      <div>
        <h2 className="text-xl font-semibold text-logiq-text">API keys</h2>
        <p className="mt-1 text-sm text-logiq-text-secondary">
          Keys are stored in this browser (localStorage). Environment variables from <code className="text-logiq-accent">.env</code> are used when a field is empty.
          With only Polygon, you still get quotes, earnings/events (per plan), analyst consensus (if your tier allows), portfolio news headlines, and Alt Data → <strong>Ticker headlines</strong> — no NewsAPI key required.
        </p>
      </div>

      {[
        ['polygonKey', 'Polygon.io', testPolygon, 'polygon'],
        ['unusualWhalesKey', 'Unusual Whales', testUW, 'uw'],
        ['newsKey', 'NewsAPI.org', testNews, 'news'],
        ['anthropicKey', 'Anthropic', testAnthropic, 'anthropic'],
      ].map(([field, label, testFn, stKey]) => (
        <div key={field} className="space-y-2">
          <label className="text-sm font-medium text-logiq-text-secondary">{label}</label>
          <div className="flex gap-2">
            <input
              type="password"
              className="flex-1 rounded-md border border-logiq-border bg-logiq-bg px-3 py-2 text-sm text-logiq-text outline-none focus:border-logiq-accent"
              value={s[field] || ''}
              onChange={(e) => patch(field, e.target.value)}
              placeholder="Overrides .env for this browser if set"
            />
            <button
              type="button"
              onClick={testFn}
              className="shrink-0 rounded-md border border-logiq-border px-3 py-2 text-sm text-logiq-text hover:bg-logiq-card"
            >
              Test
            </button>
          </div>
          {status[stKey] && (
            <p className="text-xs text-logiq-text-secondary">Last test: {status[stKey]}</p>
          )}
        </div>
      ))}

      <div className="space-y-2">
        <label className="text-sm font-medium text-logiq-text-secondary">LP report disclaimer (default)</label>
        <textarea
          className="min-h-[120px] w-full rounded-md border border-logiq-border bg-logiq-bg px-3 py-2 text-sm text-logiq-text outline-none focus:border-logiq-accent"
          value={s.disclaimerText ?? DEFAULT_DISCLAIMER}
          onChange={(e) => patch('disclaimerText', e.target.value)}
        />
      </div>

      <div className="flex flex-wrap gap-3 border-t border-logiq-border pt-6">
        <button
          type="button"
          onClick={exportData}
          className="rounded-md bg-logiq-accent px-4 py-2 text-sm font-medium text-white hover:opacity-90"
        >
          Export all data
        </button>
        <button
          type="button"
          onClick={importData}
          className="rounded-md border border-logiq-border px-4 py-2 text-sm text-logiq-text hover:bg-logiq-card"
        >
          Import data
        </button>
      </div>
    </div>
  )

  if (embedded) {
    return (
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4">
        <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-logiq-border bg-logiq-bg p-8 shadow-2xl">
          <div className="mb-6 flex items-center justify-between">
            <h1 className="text-2xl font-bold text-logiq-text">Settings</h1>
            <button
              type="button"
              onClick={onClose}
              className="rounded px-3 py-1 text-logiq-text-secondary hover:bg-logiq-card hover:text-logiq-text"
            >
              Close
            </button>
          </div>
          {body}
        </div>
      </div>
    )
  }

  return (
    <div className="p-8">
      <h1 className="mb-8 text-2xl font-bold text-logiq-text">Settings</h1>
      {body}
    </div>
  )
}
