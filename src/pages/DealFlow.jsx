import { useEffect, useMemo, useState } from 'react'
import { format, differenceInCalendarDays, parseISO, isValid } from 'date-fns'
import {
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  useDroppable,
  useDraggable,
} from '@dnd-kit/core'
import { useLogiqStorage } from '../hooks/useLogiqStorage'
import { KEYS } from '../utils/storage'
import { Modal } from '../components/Modal'

const SECTORS = ['AI', 'Robotics', 'Space', 'Fintech', 'Public Equity', 'Healthcare', 'Other']
const OPP_TYPES = ['Public Long', 'Public Short', 'Private Direct', 'Fund Investment', 'Secondary']
const SOURCES = ['Inbound', 'Conference', 'Referral', 'Proprietary Research', 'News', 'Other']
const STAGES = [
  'Screening',
  'Initial Research',
  'Deep Dive',
  'Partner Review',
  'Decision Pending',
  'Passed',
  'Invested',
]

/** Short column titles so all 7 stages fit one row without horizontal scroll */
const STAGE_HEADER = {
  Screening: 'Screening',
  'Initial Research': 'Initial',
  'Deep Dive': 'Deep dive',
  'Partner Review': 'Partner',
  'Decision Pending': 'Decision',
  Passed: 'Passed',
  Invested: 'Invested',
}

function DraggableDeal({ id, children }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id })
  const style = transform
    ? { transform: `translate3d(${transform.x}px,${transform.y}px,0)`, zIndex: 50 }
    : undefined
  return (
    <div ref={setNodeRef} style={style} {...listeners} {...attributes} className={isDragging ? 'opacity-60' : ''}>
      {children}
    </div>
  )
}

function StageCol({ stage, children, count }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage })
  const label = STAGE_HEADER[stage] || stage
  return (
    <div
      ref={setNodeRef}
      title={stage}
      className={`flex min-h-0 min-w-0 flex-col rounded-md border border-logiq-border bg-logiq-bg/40 p-1 ${
        isOver ? 'ring-1 ring-logiq-accent' : ''
      }`}
    >
      <div className="mb-0.5 shrink-0 select-none border-b border-logiq-border/50 pb-0.5 text-center">
        <p className="line-clamp-2 text-[9px] font-bold uppercase leading-tight tracking-tight text-logiq-text-secondary">
          {label}
        </p>
        <p className="mt-0.5 font-mono text-[10px] tabular-nums text-logiq-text">{count ?? 0}</p>
      </div>
      <div className="deal-col-scroll min-h-0 flex-1 space-y-1 overflow-y-auto overflow-x-hidden overscroll-contain">
        {children}
      </div>
    </div>
  )
}

function daysInStage(deal) {
  const raw = deal.stageEnteredAt || deal.updatedAt || deal.createdAt
  if (!raw) return 0
  const d = parseISO(raw)
  if (!isValid(d)) return 0
  return differenceInCalendarDays(new Date(), d)
}

function lastNoteAt(deal) {
  const log = deal.notesLog || []
  if (!log.length) return null
  const last = log[log.length - 1]
  return last?.at ? parseISO(last.at) : null
}

function stalledDeal(deal) {
  const days = daysInStage(deal)
  if (days < 21) return false
  const ln = lastNoteAt(deal)
  if (!ln) return true
  return differenceInCalendarDays(new Date(), ln) >= 21
}

export default function DealFlow() {
  const [deals, setDeals] = useLogiqStorage(KEYS.DEALS, [])
  const [view, setView] = useState('kanban')
  const [sortKey, setSortKey] = useState('check')
  const [sectorFilter, setSectorFilter] = useState('All')
  const [modal, setModal] = useState(null)

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))

  const dealsInView = useMemo(() => {
    if (sectorFilter === 'All') return deals
    return deals.filter((d) => d.sector === sectorFilter)
  }, [deals, sectorFilter])

  const pipelineStats = useMemo(() => {
    const active = deals.filter((d) => d.stage !== 'Passed')
    const stalled = active.filter(stalledDeal).length
    const pipelineUsd = active.reduce((s, d) => s + (Number(d.expectedCheck) || 0), 0)
    return { active: active.length, stalled, pipelineUsd }
  }, [deals])

  const sortedList = useMemo(() => {
    const arr = [...dealsInView]
    if (sortKey === 'check')
      arr.sort((a, b) => (Number(b.expectedCheck) || 0) - (Number(a.expectedCheck) || 0))
    if (sortKey === 'stageDays') arr.sort((a, b) => daysInStage(b) - daysInStage(a))
    if (sortKey === 'sector') arr.sort((a, b) => a.sector.localeCompare(b.sector))
    return arr
  }, [dealsInView, sortKey])

  const onDragEnd = (e) => {
    const { active, over } = e
    if (!over || !STAGES.includes(String(over.id))) return
    setDeals((prev) =>
      prev.map((d) =>
        d.id === active.id
          ? { ...d, stage: over.id, stageEnteredAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
          : d
      )
    )
  }

  const emptyDeal = () => ({
    id: crypto.randomUUID(),
    companyName: '',
    ticker: '',
    sector: SECTORS[0],
    opportunityType: OPP_TYPES[0],
    source: SOURCES[0],
    stage: STAGES[0],
    expectedCheck: 0,
    thesis: '',
    keyRisks: '',
    nextAction: '',
    nextActionDue: '',
    notesLog: [],
    linkedDocs: [],
    createdAt: new Date().toISOString(),
    stageEnteredAt: new Date().toISOString(),
  })

  const money0 = (n) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(
      Number(n) || 0
    )

  const moneyCompact = (n) => {
    const x = Number(n) || 0
    if (x >= 1e9) return `$${(x / 1e9).toFixed(1)}B`
    if (x >= 1e6) return `$${(x / 1e6).toFixed(1)}M`
    if (x >= 1e3) return `$${(x / 1e3).toFixed(0)}K`
    return `$${x}`
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-0 overflow-hidden">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-logiq-border/60 py-1.5">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 text-[10px] text-logiq-text-secondary">
          <span className="whitespace-nowrap rounded border border-logiq-border bg-logiq-card px-1.5 py-0.5 font-mono text-logiq-text">
            {pipelineStats.active} act
          </span>
          <span className="hidden whitespace-nowrap rounded border border-logiq-border bg-logiq-card px-1.5 py-0.5 font-mono text-logiq-text sm:inline">
            {moneyCompact(pipelineStats.pipelineUsd)} pipe
          </span>
          {pipelineStats.stalled > 0 && (
            <span className="whitespace-nowrap rounded border border-logiq-warning/50 bg-logiq-warning/10 px-1.5 py-0.5 font-mono text-logiq-warning">
              {pipelineStats.stalled} stall
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setModal({ deal: emptyDeal() })}
          className="shrink-0 rounded-md bg-logiq-accent px-2.5 py-1 text-[11px] font-semibold text-white"
        >
          + Deal
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden pt-1.5">
        {dealsInView.length === 0 && deals.length > 0 && (
          <p className="shrink-0 pb-1 text-center text-[10px] text-logiq-warning">
            No deals for this sector — set <strong>Sector</strong> to All below.
          </p>
        )}
        {view === 'kanban' && (
          <DndContext sensors={sensors} onDragEnd={onDragEnd}>
            <div className="relative flex min-h-0 flex-1 flex-col">
              {deals.length === 0 && (
                <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-logiq-bg/75 p-4">
                  <div className="pointer-events-auto max-w-sm rounded-xl border border-logiq-border bg-logiq-card p-5 text-center shadow-lg">
                    <p className="text-sm font-semibold text-logiq-text">Start your pipeline</p>
                    <p className="mt-2 text-xs leading-relaxed text-logiq-text-secondary">
                      All stages stay on one screen. Drag cards between columns; use List for sortable table view.
                    </p>
                    <button
                      type="button"
                      onClick={() => setModal({ deal: emptyDeal() })}
                      className="mt-4 rounded-md bg-logiq-accent px-4 py-2 text-sm font-semibold text-white"
                    >
                      New deal
                    </button>
                  </div>
                </div>
              )}
              <div className="grid h-full min-h-0 min-w-0 flex-1 gap-1 overflow-hidden [grid-template-columns:repeat(7,minmax(0,1fr))]">
                {STAGES.map((stage) => {
                  const colDeals = dealsInView.filter((d) => d.stage === stage)
                  return (
                    <StageCol key={stage} stage={stage} count={colDeals.length}>
                      {colDeals.map((d) => (
                        <DraggableDeal key={d.id} id={d.id}>
                          <button
                            type="button"
                            onClick={() => setModal({ deal: d })}
                            className="w-full max-w-full rounded border border-logiq-border bg-logiq-card px-1 py-1 text-left"
                            title={d.companyName || 'Deal'}
                          >
                            <p className="truncate text-[10px] font-semibold leading-tight text-logiq-text">
                              {d.companyName || '—'}
                            </p>
                            <div className="mt-0.5 flex items-center justify-between gap-0.5 text-[9px] leading-none text-logiq-text-secondary">
                              <span className="min-w-0 truncate">{d.sector}</span>
                              <span className="shrink-0 font-mono text-logiq-text/80">{moneyCompact(d.expectedCheck)}</span>
                            </div>
                            {stalledDeal(d) && (
                              <p className="mt-0.5 text-center text-[8px] font-bold uppercase text-logiq-warning">Stall</p>
                            )}
                          </button>
                        </DraggableDeal>
                      ))}
                    </StageCol>
                  )
                })}
              </div>
            </div>
          </DndContext>
        )}

        {view === 'list' && (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-logiq-border">
            <div className="shrink-0 border-b border-logiq-border bg-logiq-card px-3 py-1.5 text-xs text-logiq-text-secondary">
              {sortedList.length} deal{sortedList.length === 1 ? '' : 's'} in view · drag deals in Kanban to change stage
            </div>
            <div className="min-h-0 flex-1 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 z-10 bg-logiq-card text-logiq-text-secondary">
                  <tr>
                    <th className="p-2">Company</th>
                    <th className="p-2">Ticker</th>
                    <th className="p-2">Sector</th>
                    <th className="p-2">Stage</th>
                    <th className="p-2">Check</th>
                    <th className="p-2">Days</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedList.length === 0 && (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-xs text-logiq-text-secondary">
                        No deals in this view. Clear the sector filter or add a deal.
                      </td>
                    </tr>
                  )}
                  {sortedList.map((d) => (
                    <tr key={d.id} className="border-t border-logiq-border/50">
                      <td className="p-2">
                        <button
                          type="button"
                          className="text-left font-medium text-logiq-accent"
                          onClick={() => setModal({ deal: d })}
                        >
                          {d.companyName}
                        </button>
                        {stalledDeal(d) && <span className="ml-2 text-[10px] text-logiq-warning">Stalled</span>}
                      </td>
                      <td className="p-2 font-mono">{d.ticker || '—'}</td>
                      <td className="p-2">{d.sector}</td>
                      <td className="p-2">{d.stage}</td>
                      <td className="p-2">{money0(d.expectedCheck)}</td>
                      <td className="p-2">{daysInStage(d)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2 border-t border-logiq-border/60 py-1.5">
        <div className="flex shrink-0 rounded border border-logiq-border bg-logiq-card/50 p-0.5">
          <button
            type="button"
            onClick={() => setView('kanban')}
            className={`rounded px-2 py-0.5 text-[10px] font-medium ${view === 'kanban' ? 'bg-logiq-accent text-white' : 'text-logiq-text-secondary'}`}
          >
            Board
          </button>
          <button
            type="button"
            onClick={() => setView('list')}
            className={`rounded px-2 py-0.5 text-[10px] font-medium ${view === 'list' ? 'bg-logiq-accent text-white' : 'text-logiq-text-secondary'}`}
          >
            List
          </button>
        </div>
        {view === 'list' && (
          <select
            className="max-w-[130px] shrink-0 rounded border border-logiq-border bg-logiq-bg px-1.5 py-0.5 text-[10px] text-logiq-text"
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value)}
            aria-label="Sort list"
          >
            <option value="check">Sort: Check</option>
            <option value="stageDays">Sort: Days</option>
            <option value="sector">Sort: Sector</option>
          </select>
        )}
        <label className="ml-auto flex min-w-0 max-w-[min(200px,40vw)] shrink-0 items-center gap-1.5 text-[10px] text-logiq-text-secondary">
          <span className="shrink-0 uppercase">Sector</span>
          <select
            className="min-w-0 flex-1 rounded border border-logiq-border bg-logiq-bg px-1.5 py-0.5 text-[10px] text-logiq-text"
            value={sectorFilter}
            onChange={(e) => setSectorFilter(e.target.value)}
          >
            {['All', ...SECTORS].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
      </div>

      {modal?.deal && (
        <DealModal
          key={modal.deal.id}
          deal={modal.deal}
          onClose={() => setModal(null)}
          onSave={(row) => {
            setDeals((prev) => {
              const i = prev.findIndex((x) => x.id === row.id)
              if (i >= 0) {
                const n = [...prev]
                n[i] = row
                return n
              }
              return [...prev, row]
            })
            setModal(null)
          }}
        />
      )}
    </div>
  )
}

function DealModal({ deal, onClose, onSave }) {
  const [f, setF] = useState(deal)
  useEffect(() => {
    setF(deal)
  }, [deal])

  return (
    <Modal open title={f.companyName || 'New deal'} onClose={onClose} wide>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          onSave({ ...f, updatedAt: new Date().toISOString() })
        }}
        className="space-y-4 text-sm"
      >
        <div className="rounded-lg border border-logiq-accent/30 bg-logiq-accent/5 p-3">
          <p className="text-[10px] font-bold uppercase tracking-wide text-logiq-accent">Next step</p>
          <label className="mt-1 block text-logiq-text-secondary">
            Next action
            <input
              className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-2 text-logiq-text"
              value={f.nextAction}
              onChange={(e) => setF({ ...f, nextAction: e.target.value })}
              placeholder="e.g. Send IC memo, schedule expert call…"
            />
          </label>
          <label className="mt-2 block text-logiq-text-secondary">
            Due
            <input
              type="date"
              className="mt-1 w-full max-w-[200px] rounded border border-logiq-border bg-logiq-bg px-2 py-1.5"
              value={f.nextActionDue || ''}
              onChange={(e) => setF({ ...f, nextActionDue: e.target.value })}
            />
          </label>
        </div>

        <div>
          <p className="mb-2 text-[10px] font-bold uppercase text-logiq-text-secondary">Company</p>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-logiq-text-secondary">
              Name
              <input
                className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1.5"
                value={f.companyName}
                onChange={(e) => setF({ ...f, companyName: e.target.value })}
                required
              />
            </label>
            <label className="text-logiq-text-secondary">
              Ticker
              <input
                className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1.5 font-mono"
                value={f.ticker}
                onChange={(e) => setF({ ...f, ticker: e.target.value.toUpperCase() })}
                placeholder="Optional"
              />
            </label>
          </div>
        </div>

        <div>
          <p className="mb-2 text-[10px] font-bold uppercase text-logiq-text-secondary">Classification</p>
          <div className="grid grid-cols-2 gap-3">
            {[
              ['sector', 'Sector', SECTORS],
              ['opportunityType', 'Opportunity type', OPP_TYPES],
              ['source', 'Source', SOURCES],
              ['stage', 'Stage', STAGES],
            ].map(([k, lab, opts]) => (
              <label key={k} className="text-logiq-text-secondary">
                {lab}
                <select
                  className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1.5"
                  value={f[k]}
                  onChange={(e) => setF({ ...f, [k]: e.target.value })}
                >
                  {opts.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
            ))}
            <label className="text-logiq-text-secondary">
              Expected check ($)
              <input
                type="number"
                className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1.5 font-mono"
                value={f.expectedCheck}
                onChange={(e) => setF({ ...f, expectedCheck: e.target.value })}
              />
            </label>
          </div>
        </div>

        <div>
          <p className="mb-2 text-[10px] font-bold uppercase text-logiq-text-secondary">Thesis & risks</p>
          <label className="block text-logiq-text-secondary">
            Thesis
            <textarea
              className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1.5 text-xs leading-relaxed"
              rows={3}
              value={f.thesis}
              onChange={(e) => setF({ ...f, thesis: e.target.value })}
            />
          </label>
          <label className="mt-2 block text-logiq-text-secondary">
            Key risks
            <textarea
              className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1.5 text-xs leading-relaxed"
              rows={2}
              value={f.keyRisks}
              onChange={(e) => setF({ ...f, keyRisks: e.target.value })}
            />
          </label>
        </div>

        <div className="rounded-lg border border-logiq-border bg-logiq-bg/40 p-3">
          <p className="text-xs font-semibold text-logiq-text-secondary">Notes log</p>
          <ul className="mt-2 max-h-36 space-y-1.5 overflow-y-auto text-xs text-logiq-text">
            {(f.notesLog || []).length === 0 && <li className="text-logiq-text-secondary">No notes yet.</li>}
            {(f.notesLog || []).map((n, i) => (
              <li key={i} className="border-b border-logiq-border/40 pb-1">
                <span className="text-logiq-text-secondary">{format(new Date(n.at), 'MMM d, yyyy')}</span> — {n.text}
              </li>
            ))}
          </ul>
          <AddNote
            onAdd={(text) =>
              setF({
                ...f,
                notesLog: [...(f.notesLog || []), { at: new Date().toISOString(), text }],
              })
            }
          />
        </div>

        <div className="sticky bottom-0 flex justify-end gap-2 border-t border-logiq-border bg-logiq-card pt-4">
          <button type="button" onClick={onClose} className="rounded-md border border-logiq-border px-4 py-2 text-sm">
            Cancel
          </button>
          <button type="submit" className="rounded-md bg-logiq-accent px-4 py-2 text-sm font-semibold text-white">
            Save deal
          </button>
        </div>
      </form>
    </Modal>
  )
}

function AddNote({ onAdd }) {
  const [t, setT] = useState('')
  return (
    <div className="mt-2 flex gap-2">
      <input
        className="flex-1 rounded border border-logiq-border bg-logiq-bg px-2 py-1 text-xs"
        value={t}
        onChange={(e) => setT(e.target.value)}
        placeholder="Add note"
      />
      <button
        type="button"
        className="rounded bg-logiq-card px-2 py-1 text-xs"
        onClick={() => {
          if (!t.trim()) return
          onAdd(t)
          setT('')
        }}
      >
        Add
      </button>
    </div>
  )
}
