import { useMemo, useState, useRef, useEffect } from 'react'
import * as pdfjs from 'pdfjs-dist'
import { useLogiqStorage } from '../hooks/useLogiqStorage'
import { KEYS } from '../utils/storage'
import { Modal } from '../components/Modal'
import { callClaude } from '../services/anthropic'
import { fetchUrlForVault } from '../services/fetchUrlDoc'

pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()

const DOC_TYPES = [
  'Earnings Transcript',
  'Sell-Side Research',
  'Internal Memo',
  'Expert Interview',
  'Financial Model',
  'News Article',
  'Regulatory Filing',
  'Other',
]

async function extractPdfText(file) {
  const buf = await file.arrayBuffer()
  const doc = await pdfjs.getDocument({ data: buf }).promise
  let text = ''
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    const content = await page.getTextContent()
    text +=
      content.items.map((it) => (typeof it.str === 'string' ? it.str : '')).join(' ') + '\n'
  }
  return text
}

function words(text, max = 3000) {
  const w = text.split(/\s+/).filter(Boolean)
  return w.slice(0, max).join(' ')
}

function storageEstimateMB() {
  let total = 0
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    total += (localStorage.getItem(k)?.length || 0) * 2
  }
  return total / (1024 * 1024)
}

export default function ResearchVault() {
  const [docs, setDocs] = useLogiqStorage(KEYS.VAULT, [])
  const [q, setQ] = useState('')
  const [typeFilters, setTypeFilters] = useState({})
  const [tickerFilter, setTickerFilter] = useState('')
  const [active, setActive] = useState(null)
  const [uploadBusy, setUploadBusy] = useState(false)
  const [importUrl, setImportUrl] = useState('')
  const [importBusy, setImportBusy] = useState(false)
  const [importErr, setImportErr] = useState(null)
  const [importAiSummary, setImportAiSummary] = useState(true)
  const fileRef = useRef(null)

  const allTickers = useMemo(() => {
    const s = new Set()
    docs.forEach((d) => (d.tickers || []).forEach((t) => s.add(t.toUpperCase())))
    return [...s].sort()
  }, [docs])

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const activeTypes = Object.entries(typeFilters)
      .filter(([, v]) => v)
      .map(([k]) => k)
    return docs.filter((d) => {
      if (activeTypes.length && !activeTypes.includes(d.docType)) return false
      if (tickerFilter && !(d.tickers || []).map((t) => t.toUpperCase()).includes(tickerFilter.toUpperCase()))
        return false
      if (!needle) return true
      const blob = [
        d.title,
        d.docType,
        d.sourceUrl || '',
        ...(d.tickers || []),
        ...(d.tags || []),
        d.summary || '',
        (d.extractedText || '').slice(0, 2000),
      ]
        .join(' ')
        .toLowerCase()
      return blob.includes(needle)
    })
  }, [docs, q, typeFilters, tickerFilter])

  const mb = storageEstimateMB()

  const onUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploadBusy(true)
    try {
      const reader = new FileReader()
      const base64 = await new Promise((res, rej) => {
        reader.onload = () => {
          const r = reader.result
          if (typeof r === 'string') res(r.split(',')[1] || r)
          else rej(new Error('read fail'))
        }
        reader.onerror = () => rej(reader.error)
        reader.readAsDataURL(file)
      })
      let summary = ''
      let extracted = ''
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        try {
          extracted = await extractPdfText(file)
          const chunk = words(extracted, 3000)
          if (chunk.trim()) {
            summary = await callClaude({
              system:
                'Summarize this financial document in exactly 3 concise sentences. Focus on the most important finding, the key data point or claim, and the main implication for an investor. Return only the 3-sentence summary, nothing else.',
              user: chunk,
              maxTokens: 400,
            })
          }
        } catch {
          summary = 'Summary unavailable (PDF parse or API error).'
        }
      } else {
        summary = 'Non-PDF upload: add summary manually in notes or re-upload as PDF for auto-summary.'
      }
      const id = crypto.randomUUID()
      setDocs((prev) => [
        ...prev,
        {
          id,
          title: file.name.replace(/\.[^.]+$/, ''),
          fileName: file.name,
          mime: file.type,
          base64,
          docType: DOC_TYPES[0],
          tickers: [],
          tags: [],
          date: new Date().toISOString().slice(0, 10),
          summary,
          extractedText: extracted || '',
        },
      ])
    } finally {
      setUploadBusy(false)
      e.target.value = ''
    }
  }

  const onImportFromUrl = async () => {
    setImportErr(null)
    const u = importUrl.trim()
    if (!u) {
      setImportErr('Paste a URL first.')
      return
    }
    setImportBusy(true)
    try {
      const { title, text, sourceUrl, contentType } = await fetchUrlForVault({ url: u })
      let summary = ''
      if (importAiSummary && text.trim().length > 80) {
        try {
          const chunk = words(text, 3000)
          summary = await callClaude({
            system:
              'Summarize this web article or page in exactly 3 concise sentences for an investment analyst. Focus on the main fact, evidence, and why it might matter for equity or private-market research. Return only the 3 sentences.',
            user: chunk,
            maxTokens: 400,
          })
        } catch {
          summary = text.slice(0, 420).trim() + (text.length > 420 ? '…' : '')
        }
      } else {
        summary = text.slice(0, 500).trim() + (text.length > 500 ? '…' : '')
      }
      const id = crypto.randomUUID()
      setDocs((prev) => [
        ...prev,
        {
          id,
          title: title || 'Web import',
          sourceUrl,
          fileName: '',
          mime: contentType?.includes('json') ? 'application/json' : 'text/html',
          base64: '',
          docType: 'News Article',
          tickers: [],
          tags: ['web-import'],
          date: new Date().toISOString().slice(0, 10),
          summary,
          extractedText: text,
        },
      ])
      setImportUrl('')
    } catch (e) {
      setImportErr(String(e.message || e))
    } finally {
      setImportBusy(false)
    }
  }

  return (
    <div className="grid h-full min-h-0 flex-1 grid-cols-[200px_1fr] gap-4 overflow-hidden max-lg:grid-cols-1 max-lg:overflow-y-auto">
      <aside className="min-h-0 space-y-3 overflow-y-auto overscroll-y-contain rounded-lg border border-logiq-border bg-logiq-card p-3 max-lg:max-h-none">
        <h2 className="text-xs font-bold uppercase text-logiq-text-secondary">Filters</h2>
        <div>
          <p className="mb-1 text-[10px] text-logiq-text-secondary">Document type</p>
          <div className="max-h-40 space-y-1 overflow-y-auto text-xs">
            {DOC_TYPES.map((t) => (
              <label key={t} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={!!typeFilters[t]}
                  onChange={(e) => setTypeFilters({ ...typeFilters, [t]: e.target.checked })}
                />
                {t}
              </label>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-1 text-[10px] text-logiq-text-secondary">Ticker</p>
          <select
            className="w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1 text-xs"
            value={tickerFilter}
            onChange={(e) => setTickerFilter(e.target.value)}
          >
            <option value="">All</option>
            {allTickers.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        {mb > 4 && (
          <p className="text-[10px] text-logiq-warning">
            Local storage ~{mb.toFixed(1)} MB. Large vault may hit browser limits.
          </p>
        )}
      </aside>

      <div className="flex min-h-0 flex-col gap-3 overflow-hidden max-lg:overflow-visible">
        <div className="shrink-0 space-y-2 rounded-lg border border-logiq-border bg-logiq-card/60 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-logiq-text">Import from URL</p>
            <span className="text-[10px] text-logiq-text-secondary">Server fetch — works on Vercel / Netlify</span>
          </div>
          <p className="text-[10px] leading-snug text-logiq-text-secondary">
            Pulls public page text (HTML → plain text or JSON). Respect robots.txt and site terms. Some sites block automated access.
          </p>
          <div className="flex flex-wrap gap-2">
            <input
              type="url"
              className="min-w-[200px] flex-1 rounded-md border border-logiq-border bg-logiq-bg px-2 py-1.5 text-sm text-logiq-text"
              placeholder="https://example.com/article…"
              value={importUrl}
              onChange={(e) => setImportUrl(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), onImportFromUrl())}
            />
            <button
              type="button"
              disabled={importBusy}
              onClick={onImportFromUrl}
              className="shrink-0 rounded-md bg-logiq-accent px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
            >
              {importBusy ? 'Fetching…' : 'Fetch & add to vault'}
            </button>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-[11px] text-logiq-text-secondary">
            <input
              type="checkbox"
              checked={importAiSummary}
              onChange={(e) => setImportAiSummary(e.target.checked)}
              className="rounded border-logiq-border"
            />
            Use Claude for 3-sentence summary (optional — needs Anthropic key)
          </label>
          {importErr && <p className="text-[11px] text-logiq-warning">{importErr}</p>}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <input
            className="min-w-[160px] flex-1 rounded-md border border-logiq-border bg-logiq-bg px-2 py-1.5 text-sm"
            placeholder="Search titles, tickers, tags…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <input ref={fileRef} type="file" accept=".pdf,.doc,.docx,application/pdf" className="hidden" onChange={onUpload} />
          <button
            type="button"
            disabled={uploadBusy}
            onClick={() => fileRef.current?.click()}
            className="shrink-0 rounded-md border border-logiq-border bg-logiq-bg px-3 py-1.5 text-xs font-semibold text-logiq-text hover:bg-logiq-card"
          >
            {uploadBusy ? '…' : 'Upload PDF'}
          </button>
        </div>

        <ul className="min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-y-contain pr-1">
          {filtered.length === 0 && (
            <li className="rounded-lg border border-dashed border-logiq-border px-4 py-8 text-center text-sm text-logiq-text-secondary">
              No documents match. Import a URL above, upload a PDF, or clear filters.
            </li>
          )}
          {filtered.map((d) => (
            <li key={d.id}>
              <button
                type="button"
                onClick={() => setActive(d)}
                className="w-full rounded-lg border border-logiq-border bg-logiq-card px-3 py-2 text-left text-sm transition hover:border-logiq-accent/50"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold text-logiq-text">{d.title}</p>
                  {(d.tags || []).includes('web-import') && (
                    <span className="rounded bg-logiq-accent/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-logiq-accent">
                      Web
                    </span>
                  )}
                </div>
                <p className="text-xs text-logiq-text-secondary">
                  {d.docType} · {(d.tickers || []).join(', ') || 'No tickers'}
                  {d.sourceUrl && (
                    <>
                      {' '}
                      · <span className="truncate">link</span>
                    </>
                  )}
                </p>
                <p className="mt-1 line-clamp-2 text-xs text-logiq-text-secondary">{d.summary}</p>
              </button>
            </li>
          ))}
        </ul>
      </div>

      {active && (
        <DocumentDetailModal
          doc={active}
          onClose={() => setActive(null)}
          onSave={(row) => {
            setDocs((prev) => prev.map((x) => (x.id === row.id ? row : x)))
            setActive(row)
          }}
        />
      )}
    </div>
  )
}

function DocumentDetailModal({ doc, onClose, onSave }) {
  const [f, setF] = useState(doc)
  const [chat, setChat] = useState([])
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setF(doc)
  }, [doc])

  useEffect(() => {
    setChat([])
    setQ('')
  }, [doc.id])

  const src = f.mime?.includes('pdf')
    ? `data:application/pdf;base64,${f.base64}`
    : null

  const ask = async () => {
    if (!q.trim()) return
    const text = words(f.extractedText || f.summary || '', 12000)
    setBusy(true)
    try {
      const ans = await callClaude({
        system:
          'You are analyzing a financial document for an investment firm. Answer the following question based solely on the content of this document. Be precise and cite the relevant section or page if possible. If the answer is not in the document, say so clearly.',
        user: `Document:\n${text}\n\nQuestion: ${q}`,
        maxTokens: 1200,
      })
      setChat((c) => [...c, { role: 'user', text: q }, { role: 'assistant', text: ans }])
      setQ('')
    } catch (e) {
      setChat((c) => [...c, { role: 'assistant', text: `Error: ${e.message}` }])
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open title={f.title} onClose={onClose} wide>
      <div className="grid max-h-[75vh] grid-cols-1 gap-4 overflow-y-auto lg:grid-cols-2">
        <div>
          {src ? (
            <iframe title="pdf" src={src} className="h-[420px] w-full rounded border border-logiq-border" />
          ) : f.sourceUrl ? (
            <div className="rounded-lg border border-logiq-border bg-logiq-bg/50 p-3 text-sm">
              <p className="text-xs font-semibold text-logiq-text-secondary">Web import</p>
              <a
                href={f.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 break-all text-logiq-accent hover:underline"
              >
                {f.sourceUrl}
              </a>
              {f.extractedText && (
                <details className="mt-3">
                  <summary className="cursor-pointer text-xs text-logiq-text-secondary">Extracted text preview</summary>
                  <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded border border-logiq-border bg-logiq-bg p-2 text-[11px] leading-relaxed text-logiq-text">
                    {f.extractedText.slice(0, 12000)}
                    {f.extractedText.length > 12000 ? '\n…' : ''}
                  </pre>
                </details>
              )}
            </div>
          ) : (
            <p className="text-sm text-logiq-text-secondary">Preview available for PDF. Non-PDF files are stored locally.</p>
          )}
          <div className="mt-3 space-y-2 text-sm">
            <label className="text-logiq-text-secondary">
              Title
              <input
                className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1"
                value={f.title}
                onChange={(e) => setF({ ...f, title: e.target.value })}
              />
            </label>
            <label className="text-logiq-text-secondary">
              Tickers (comma)
              <input
                className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1"
                value={(f.tickers || []).join(', ')}
                onChange={(e) =>
                  setF({
                    ...f,
                    tickers: e.target.value.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean),
                  })
                }
              />
            </label>
            <label className="text-logiq-text-secondary">
              Type
              <select
                className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1"
                value={f.docType}
                onChange={(e) => setF({ ...f, docType: e.target.value })}
              >
                {DOC_TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label className="text-logiq-text-secondary">
              Tags (comma)
              <input
                className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1"
                value={(f.tags || []).join(', ')}
                onChange={(e) =>
                  setF({ ...f, tags: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })
                }
              />
            </label>
            <label className="text-logiq-text-secondary">
              Summary
              <textarea
                className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1 text-xs"
                rows={4}
                value={f.summary}
                onChange={(e) => setF({ ...f, summary: e.target.value })}
              />
            </label>
            <button type="button" className="rounded bg-logiq-accent px-3 py-1 text-sm text-white" onClick={() => onSave(f)}>
              Save metadata
            </button>
          </div>
        </div>
        <div className="flex flex-col rounded-lg border border-logiq-border bg-logiq-bg/50 p-3">
          <h3 className="text-xs font-bold uppercase text-logiq-text-secondary">Document Q&A</h3>
          <div className="mt-2 flex-1 space-y-2 overflow-y-auto text-sm">
            {chat.map((m, i) => (
              <div
                key={i}
                className={`rounded-lg px-3 py-2 ${m.role === 'user' ? 'ml-8 bg-logiq-card' : 'mr-8 bg-logiq-border/30'}`}
              >
                {m.text}
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-2">
            <input
              className="flex-1 rounded border border-logiq-border bg-logiq-bg px-2 py-1 text-sm"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Ask a question…"
              onKeyDown={(e) => e.key === 'Enter' && ask()}
            />
            <button type="button" disabled={busy} className="rounded bg-logiq-accent px-3 py-1 text-sm text-white" onClick={ask}>
              Send
            </button>
          </div>
        </div>
      </div>
    </Modal>
  )
}
