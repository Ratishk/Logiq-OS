import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { format } from 'date-fns'
import { readJSON, KEYS } from '../utils/storage'
import { callClaude } from '../services/anthropic'
import { parseSnapshotForCard, fetchPolygonSnapshot } from '../services/polygon'

const DEFAULT_DISCLAIMER = `This confidential communication is for informational purposes only and does not constitute an offer to sell or a solicitation of an offer to buy any security. Past performance is not indicative of future results. Private investments are speculative, illiquid, and involve risk of loss.`

const SYSTEM_BASE = `You are drafting an investor update letter for Logiq Capital Partners, a new family office RIA founded and led by David Lee (29 years corporate finance, former head of Global Credit and Special Solutions at Bank of America Asia Pacific) and Nayyir (former analyst at Verition multi-strategy hedge fund, former Greenhill banker). The firm invests in public equities using a deep fundamental, contrarian, long-term approach, and holds private stakes in frontier technology companies including Anthropic, OpenAI, SpaceX, and Figure AI. The firm recently launched an actively managed ETF on the NYSE called the LOGIQ Contrarian Opportunities Fund (ticker: LCO). Tone: professional, direct, confident, and personal — write as if David Lee is speaking to a small group of sophisticated investors who know him personally. Do not use promotional language. Do not make forward-looking return guarantees. Do not use jargon or buzzwords.`

const STEPS = ['Report setup', 'Content input', 'AI draft', 'Performance table', 'Preview & export']

export default function LPReports() {
  const loc = useLocation()
  const [step, setStep] = useState(0)
  const [reportType, setReportType] = useState('Quarterly Update')
  const [dateStart, setDateStart] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [dateEnd, setDateEnd] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [title, setTitle] = useState('Logiq Investor Update')
  const [bullets, setBullets] = useState({
    market: '',
    public: '',
    private: '',
    outlook: '',
  })
  const [drafts, setDrafts] = useState({
    market: '',
    public: '',
    private: '',
    outlook: '',
  })
  const [loadingSection, setLoadingSection] = useState(null)
  const [tableRows, setTableRows] = useState([])
  const [pdfError, setPdfError] = useState(null)
  const previewRef = useRef(null)

  const settings = readJSON(KEYS.SETTINGS, {})
  const disclaimer = settings.disclaimerText || DEFAULT_DISCLAIMER

  useEffect(() => {
    const st = loc.state
    if (st?.prefillLpName) {
      setTitle(`Update for ${st.prefillLpName}`)
    }
  }, [loc.state])

  useEffect(() => {
    if (step !== 3 && step !== 4) return
    let cancelled = false
    ;(async () => {
      const portfolio = readJSON(KEYS.PORTFOLIO, [])
      const tickers = portfolio.filter((p) => p.type !== 'private').map((p) => p.ticker)
      let snap = {}
      try {
        if (tickers.length) snap = await fetchPolygonSnapshot(tickers)
      } catch {
        /* stale ok */
      }
      if (cancelled) return
      setTableRows((prev) => {
        const prevMap = Object.fromEntries(prev.map((r) => [r.id, r]))
        return portfolio.map((p) => {
          const isPrivate = p.type === 'private'
          const q = !isPrivate ? parseSnapshotForCard(snap[p.ticker?.toUpperCase()]) : null
          const ret = q?.pct != null ? q.pct.toFixed(2) : ''
          const old = prevMap[p.id]
          const name =
            isPrivate
              ? p.displayName || p.privateCategory || p.ticker || 'Private stake'
              : p.displayName || p.ticker
          return {
            id: p.id,
            ticker: p.ticker,
            name,
            bucket: isPrivate ? 'Private' : 'Public',
            periodReturn: old?.periodReturn || (isPrivate ? '' : ret),
            contribution: old?.contribution ?? '',
            commentary: old?.commentary ?? '',
          }
        })
      })
    })()
    return () => {
      cancelled = true
    }
  }, [step])

  const periodLabel = useMemo(() => `${format(new Date(dateStart), 'MMM d, yyyy')} – ${format(new Date(dateEnd), 'MMM d, yyyy')}`, [dateStart, dateEnd])

  const draftSection = async (key, sectionTitle) => {
    const bulletsText = bullets[key]
    if (!bulletsText.trim()) return
    setLoadingSection(key)
    try {
      const system = `${SYSTEM_BASE} Expand the following bullet points into polished prose for the ${sectionTitle} section of the ${periodLabel} investor update letter. Return only the prose, no preamble:`
      const text = await callClaude({ system, user: bulletsText })
      setDrafts((d) => ({ ...d, [key]: text.trim() }))
    } catch (e) {
      setDrafts((d) => ({ ...d, [key]: `Error: ${e.message}` }))
    } finally {
      setLoadingSection(null)
    }
  }

  const draftAll = async () => {
    for (const [k, label] of [
      ['market', 'Market Commentary'],
      ['public', 'Public Portfolio Highlights'],
      ['private', 'Private Portfolio Update'],
      ['outlook', 'Outlook & Positioning'],
    ]) {
      await draftSection(k, label)
    }
  }

  const exportPdf = async () => {
    const el = previewRef.current
    if (!el) return
    setPdfError(null)
    try {
      const html2pdf = (await import('html2pdf.js')).default
      const opt = {
        margin: [10, 10, 10, 10],
        filename: `${title.replace(/\s+/g, '_')}.pdf`,
        image: { type: 'jpeg', quality: 0.92 },
        html2canvas: { scale: 2, useCORS: true, logging: false, letterRendering: true },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        pagebreak: { mode: ['avoid-all', 'css', 'legacy'] },
      }
      const worker = html2pdf().set(opt).from(el)
      const done = worker.save()
      if (done && typeof done.then === 'function') await done
    } catch (e) {
      const msg = e?.message || String(e)
      setPdfError(msg)
      alert(
        `PDF export failed (${msg}). Use your browser Print dialog on the preview below (Cmd/Ctrl+P → Save as PDF).`
      )
    }
  }

  const printPreview = () => {
    window.print()
  }

  const emailVersion = () => {
    const body = [
      title,
      periodLabel,
      '',
      'Market Commentary',
      drafts.market.slice(0, 800),
      '',
      'Highlights',
      drafts.public.slice(0, 800),
      '',
      disclaimer.slice(0, 400),
    ].join('\n')
    navigator.clipboard.writeText(body)
    alert('Plain-text summary copied to clipboard.')
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-y-contain pb-1">
      <div className="flex shrink-0 flex-wrap gap-1.5">
        {STEPS.map((s, i) => (
          <button
            key={s}
            type="button"
            onClick={() => setStep(i)}
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
              step === i ? 'border-logiq-accent bg-logiq-accent text-white' : 'border-logiq-border text-logiq-text-secondary'
            }`}
          >
            {i + 1}. {s}
          </button>
        ))}
      </div>

      {step === 0 && (
        <div className="max-w-xl space-y-4 rounded-lg border border-logiq-border bg-logiq-card p-6">
          <label className="block text-sm text-logiq-text-secondary">
            Report type
            <select
              className="mt-1 w-full rounded-md border border-logiq-border bg-logiq-bg px-3 py-2 text-logiq-text"
              value={reportType}
              onChange={(e) => setReportType(e.target.value)}
            >
              {['Quarterly Update', 'Monthly Flash', 'Ad Hoc Commentary'].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm text-logiq-text-secondary">
              Period start
              <input
                type="date"
                className="mt-1 w-full rounded-md border border-logiq-border bg-logiq-bg px-3 py-2 text-logiq-text"
                value={dateStart}
                onChange={(e) => setDateStart(e.target.value)}
              />
            </label>
            <label className="text-sm text-logiq-text-secondary">
              Period end
              <input
                type="date"
                className="mt-1 w-full rounded-md border border-logiq-border bg-logiq-bg px-3 py-2 text-logiq-text"
                value={dateEnd}
                onChange={(e) => setDateEnd(e.target.value)}
              />
            </label>
          </div>
          <label className="block text-sm text-logiq-text-secondary">
            Report title
            <input
              className="mt-1 w-full rounded-md border border-logiq-border bg-logiq-bg px-3 py-2 text-logiq-text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
        </div>
      )}

      {step === 1 && (
        <div className="grid gap-6 max-w-4xl">
          {[
            ['market', 'Market Commentary'],
            ['public', 'Public Portfolio Highlights'],
            ['private', 'Private Portfolio Update (Anthropic, OpenAI, SpaceX, Figure AI)'],
            ['outlook', 'Outlook & Positioning'],
          ].map(([k, lab]) => (
            <label key={k} className="block text-sm text-logiq-text-secondary">
              {lab}
              <textarea
                className="mt-1 min-h-[100px] w-full rounded-md border border-logiq-border bg-logiq-bg px-3 py-2 text-sm text-logiq-text"
                value={bullets[k]}
                onChange={(e) => setBullets({ ...bullets, [k]: e.target.value })}
                placeholder="One bullet per line"
              />
            </label>
          ))}
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4 max-w-4xl">
          <button
            type="button"
            disabled={!!loadingSection}
            onClick={draftAll}
            className="rounded-md bg-logiq-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {loadingSection ? 'Drafting…' : 'Draft with Claude'}
          </button>
          {loadingSection && (
            <div className="flex items-center gap-2 text-sm text-logiq-text-secondary">
              <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-logiq-accent border-t-transparent" />
              Generating {loadingSection}…
            </div>
          )}
          {[
            ['market', 'Market commentary'],
            ['public', 'Public portfolio highlights'],
            ['private', 'Private portfolio update'],
            ['outlook', 'Outlook & positioning'],
          ].map(([k, lab]) => (
            <div key={k}>
              <p className="mb-1 text-xs font-medium text-logiq-text-secondary">{lab}</p>
              <textarea
                className="min-h-[140px] w-full rounded-md border border-logiq-border bg-logiq-bg px-3 py-2 text-sm leading-relaxed text-logiq-text"
                value={drafts[k]}
                onChange={(e) => setDrafts({ ...drafts, [k]: e.target.value })}
              />
            </div>
          ))}
        </div>
      )}

      {step === 3 && (
        <div className="space-y-8">
          {[
            ['Public equities', (r) => r.bucket !== 'Private'],
            ['Private illiquid stakes', (r) => r.bucket === 'Private'],
          ].map(([sectionTitle, pred]) => {
            const rows = tableRows.filter(pred)
            if (!rows.length) return null
            return (
              <div key={sectionTitle} className="overflow-x-auto rounded-lg border border-logiq-border">
                <h3 className="border-b border-logiq-border bg-logiq-card px-4 py-3 text-sm font-semibold text-logiq-text">
                  {sectionTitle}
                </h3>
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-logiq-border bg-logiq-card/80 text-logiq-text-secondary">
                    <tr>
                      <th className="p-3">Ticker / code</th>
                      <th className="p-3">Name</th>
                      <th className="p-3">Period return %</th>
                      <th className="p-3">Contribution %</th>
                      <th className="p-3">Commentary</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.id} className="border-b border-logiq-border/60">
                        <td className="p-3 font-mono">{r.ticker || '—'}</td>
                        <td className="p-3">{r.name}</td>
                        <td className="p-3">
                          <input
                            className="w-24 rounded border border-logiq-border bg-logiq-bg px-2 py-1"
                            value={r.periodReturn}
                            onChange={(e) =>
                              setTableRows((rows0) =>
                                rows0.map((x) => (x.id === r.id ? { ...x, periodReturn: e.target.value } : x))
                              )
                            }
                            placeholder={r.bucket === 'Private' ? 'Manual' : ''}
                          />
                        </td>
                        <td className="p-3">
                          <input
                            className="w-24 rounded border border-logiq-border bg-logiq-bg px-2 py-1"
                            value={r.contribution}
                            onChange={(e) =>
                              setTableRows((rows0) =>
                                rows0.map((x) => (x.id === r.id ? { ...x, contribution: e.target.value } : x))
                              )
                            }
                          />
                        </td>
                        <td className="p-3">
                          <input
                            className="w-full min-w-[200px] rounded border border-logiq-border bg-logiq-bg px-2 py-1"
                            value={r.commentary}
                            onChange={(e) =>
                              setTableRows((rows0) =>
                                rows0.map((x) => (x.id === r.id ? { ...x, commentary: e.target.value } : x))
                              )
                            }
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          })}
          {tableRows.length === 0 && (
            <p className="text-sm text-logiq-text-secondary">Add positions in the portfolio module first.</p>
          )}
        </div>
      )}

      {step === 4 && (
        <div className="space-y-4">
          <p className="text-xs text-logiq-text-secondary">
            AI drafting uses <code className="text-logiq-accent">/api/anthropic</code> (Vite dev server, or deploy with{' '}
            <code className="text-logiq-accent">api/anthropic.js</code> on Vercel / Netlify function) so the browser is not blocked by CORS.
            Keep your Anthropic key in Settings or server env.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={exportPdf} className="rounded-md bg-logiq-accent px-4 py-2 text-sm font-semibold text-white">
              Export PDF
            </button>
            <button type="button" onClick={printPreview} className="rounded-md border border-logiq-border px-4 py-2 text-sm text-logiq-text">
              Print / Save as PDF
            </button>
            <button type="button" onClick={emailVersion} className="rounded-md border border-logiq-border px-4 py-2 text-sm text-logiq-text">
              Email version
            </button>
          </div>
          {pdfError && <p className="text-xs text-logiq-danger">PDF library error: {pdfError}</p>}
          <div
            ref={previewRef}
            className="rounded-lg border border-logiq-border bg-white p-10 text-gray-900 shadow-inner"
            style={{ minHeight: '800px' }}
          >
            <div className="relative border-b border-gray-200 pb-8">
              <p className="absolute right-0 top-0 rotate-[-12deg] text-4xl font-bold text-gray-200">CONFIDENTIAL</p>
              <h1 className="text-3xl font-bold text-[#0A1628]">Logiq Capital Partners</h1>
              <h2 className="mt-4 text-2xl font-semibold">{title}</h2>
              <p className="mt-2 text-sm text-gray-600">{periodLabel}</p>
              <p className="mt-1 text-sm text-gray-600">{format(new Date(), 'MMMM d, yyyy')}</p>
            </div>
            <section className="mt-8 space-y-4 text-sm leading-relaxed">
              <h3 className="text-lg font-semibold text-[#0A1628]">Letter from David</h3>
              <div className="whitespace-pre-wrap">{drafts.market}</div>
              <div className="whitespace-pre-wrap">{drafts.public}</div>
              <div className="whitespace-pre-wrap">{drafts.private}</div>
              <div className="whitespace-pre-wrap">{drafts.outlook}</div>
            </section>
            <section className="mt-10 space-y-6">
              <h3 className="text-lg font-semibold text-[#0A1628]">Portfolio performance</h3>
              {[
                ['Public equities', (r) => r.bucket !== 'Private'],
                ['Private illiquid stakes', (r) => r.bucket === 'Private'],
              ].map(([title, pred]) => {
                const rows = tableRows.filter(pred)
                if (!rows.length) return null
                return (
                  <div key={title}>
                    <h4 className="mb-2 text-sm font-semibold text-gray-800">{title}</h4>
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-gray-300">
                          <th className="py-2 text-left">Ticker</th>
                          <th className="py-2 text-left">Name</th>
                          <th className="py-2">Period %</th>
                          <th className="py-2">Contribution %</th>
                          <th className="py-2 text-left">Commentary</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((r) => (
                          <tr key={r.id} className="border-b border-gray-100">
                            <td className="py-2 font-mono">{r.ticker || '—'}</td>
                            <td className="py-2">{r.name}</td>
                            <td className="py-2 text-center">{r.periodReturn}</td>
                            <td className="py-2 text-center">{r.contribution}</td>
                            <td className="py-2">{r.commentary}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              })}
            </section>
            <footer className="mt-12 border-t border-gray-200 pt-6 text-[10px] leading-relaxed text-gray-600">
              {disclaimer}
            </footer>
          </div>
        </div>
      )}

      <div className="flex justify-between border-t border-logiq-border pt-4">
        <button
          type="button"
          disabled={step === 0}
          onClick={() => setStep((s) => Math.max(0, s - 1))}
          className="text-sm text-logiq-text-secondary disabled:opacity-30"
        >
          Back
        </button>
        <button
          type="button"
          disabled={step === STEPS.length - 1}
          onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
          className="rounded-md bg-logiq-card px-4 py-2 text-sm font-medium text-logiq-text"
        >
          Next
        </button>
      </div>
    </div>
  )
}
