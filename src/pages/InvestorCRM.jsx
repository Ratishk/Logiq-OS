import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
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
import { callClaude } from '../services/anthropic'

const LP_TYPES = ['HNWI', 'Family Office', 'Institution', 'Fund of Funds', 'Endowment']
const VEHICLES = ['Public Equity SMA', 'Private Stakes', 'ETF — LCO', 'Multiple']
const FREQ = ['Monthly', 'Quarterly', 'Ad Hoc']
const HEALTH = ['Green', 'Amber', 'Red']

const STAGES = [
  'Identified',
  'Outreach Sent',
  'Intro Call Done',
  'In Diligence',
  'Commitment Received',
  'Passed',
]

const STAGE_HEADER = {
  Identified: 'Identified',
  'Outreach Sent': 'Outreach',
  'Intro Call Done': 'Intro call',
  'In Diligence': 'Diligence',
  'Commitment Received': 'Commit',
  Passed: 'Passed',
}

const AUM_RANGES = ['<$10M', '$10–50M', '$50–250M', '$250M–$1B', '$1B+']
const SECTORS = ['AI', 'Robotics', 'Space', 'Fintech', 'Tech', 'Healthcare', 'Diversified', 'Other']
const RISK = ['Conservative', 'Balanced', 'Aggressive', 'Very Aggressive']
const LIQ = [
  'Needs quarterly',
  'Comfortable with 1-year',
  'Comfortable with 3+ years',
  'Comfortable with 5+ years',
]
const EM = ['Yes — multiple', 'Yes — one or two', 'No']
const ALLOC = ['Actively deploying', 'Mostly allocated', 'Fully allocated']
const REL = ['Strong', 'Warm', 'Cold', 'None']

function contactFlag(lastContact) {
  if (!lastContact) return 'red'
  const d = parseISO(lastContact)
  if (!isValid(d)) return 'amber'
  const days = differenceInCalendarDays(new Date(), d)
  if (days > 60) return 'red'
  if (days > 30) return 'amber'
  return 'ok'
}

function scoreColor(overall) {
  if (overall >= 8) return 'text-logiq-success'
  if (overall >= 5) return 'text-logiq-warning'
  return 'text-logiq-danger'
}

const LIKENESS_SYSTEM = `You are an analyst at Logiq Capital Partners, a new family office RIA. You are evaluating how well a prospective investor matches Logiq as an LP. Logiq's profile: (1) emerging manager — founded 2024, no audited 3-year track record yet; (2) contrarian, concentrated, long-term public equity strategy focused on fundamental research and identifying business inflection points; (3) private stakes in Anthropic, OpenAI, SpaceX, Figure AI — these are illiquid and may not return capital for 5–10 years; (4) recently launched NYSE ETF (LCO) — liquid but new; (5) targets HNWIs, family offices, and select institutional investors; (6) typical minimum investment $250K–$1M+.

Score this prospect on four dimensions using this guidance:

Strategy Fit (35% weight): 9-10: Explicitly invests in AI/frontier tech, comfortable with concentration and illiquidity, long time horizon. 6-8: General tech interest, moderate concentration comfort. 3-5: Some overlap, material mismatches. 1-2: Fundamentally incompatible.

Stage Fit (25% weight): 9-10: Has backed first-time managers before, flexible on track record, strong existing relationship. 6-8: Open to emerging managers, some relationship exists. 3-5: Prefers 3+ year track record, limited relationship. 1-2: Requires 5+ year audited track record.

Liquidity Fit (25% weight): 9-10: 10%+ already in illiquid alternatives, experienced with private stakes, strong overall liquidity. 6-8: Some illiquid exposure, adequate liquidity. 3-5: Mostly liquid, some lock-up discomfort. 1-2: Requires full liquidity.

Capacity Fit (15% weight): 9-10: Actively deploying, under-allocated to alternatives, growing AUM. 6-8: Has capacity, timing uncertain. 3-5: Mostly allocated. 1-2: Fully allocated.

Compute overall as: 0.35*strategy_fit + 0.25*stage_fit + 0.25*liquidity_fit + 0.15*capacity_fit (report overall as single number 1-10 rounded to one decimal).

Return ONLY a JSON object with this exact structure (use double quotes): {"strategy_fit": number, "stage_fit": number, "liquidity_fit": number, "capacity_fit": number, "overall": number, "explanation": "two paragraph plain English...", "outreach_recommendation": "one paragraph..."}`

function parseLikenessJson(text) {
  try {
    const m = text.match(/\{[\s\S]*\}/)
    if (!m) return null
    return JSON.parse(m[0])
  } catch {
    return null
  }
}

function DraggableProspect({ id, children }) {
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

function StageColumn({ stage, children, count }) {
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

export default function InvestorCRM() {
  const navigate = useNavigate()
  const [tab, setTab] = useState('lps')
  const [lps, setLps] = useLogiqStorage(KEYS.LPS, [])
  const [prospects, setProspects] = useLogiqStorage(KEYS.PROSPECTS, [])
  const [view, setView] = useState('kanban')
  const [modal, setModal] = useState(null)
  const [sortKey, setSortKey] = useState('score')

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))

  const needsAttention = useMemo(() => {
    return lps.filter((lp) => contactFlag(lp.lastPersonalContact) !== 'ok')
  }, [lps])

  const sortedProspects = useMemo(() => {
    const arr = [...prospects]
    if (sortKey === 'score')
      arr.sort((a, b) => (b.likenessScore || 0) - (a.likenessScore || 0))
    if (sortKey === 'name') arr.sort((a, b) => a.fullName.localeCompare(b.fullName))
    return arr
  }, [prospects, sortKey])

  const prospectStats = useMemo(() => {
    const active = prospects.filter((p) => p.stage !== 'Passed').length
    const passed = prospects.filter((p) => p.stage === 'Passed').length
    return { total: prospects.length, active, passed }
  }, [prospects])

  const onDragEnd = (e) => {
    const { active, over } = e
    if (!over || !STAGES.includes(String(over.id))) return
    setProspects((prev) =>
      prev.map((p) => (p.id === active.id ? { ...p, stage: over.id } : p))
    )
  }

  const scoreProspect = async (p) => {
    const user = JSON.stringify(p, null, 2)
    const text = await callClaude({ system: LIKENESS_SYSTEM, user, maxTokens: 2048 })
    const j = parseLikenessJson(text)
    if (!j) throw new Error('Could not parse likeness JSON')
    return {
      likenessScore: Number(j.overall) || 0,
      likenessSub: {
        strategy: j.strategy_fit,
        stage: j.stage_fit,
        liquidity: j.liquidity_fit,
        capacity: j.capacity_fit,
      },
      likenessExplanation: j.explanation || '',
      likenessOutreach: j.outreach_recommendation || '',
    }
  }

  const saveProspect = async (form, existingId) => {
    const base = { ...form, id: existingId || crypto.randomUUID() }
    try {
      const scored = await scoreProspect(base)
      Object.assign(base, scored)
    } catch {
      base.likenessScore = base.likenessScore ?? 5
      base.likenessExplanation = base.likenessExplanation || 'Scoring unavailable — check Anthropic key.'
      base.likenessOutreach = base.likenessOutreach || ''
      base.likenessSub = base.likenessSub || {}
    }
    setProspects((prev) => {
      const i = prev.findIndex((x) => x.id === base.id)
      if (i >= 0) {
        const n = [...prev]
        n[i] = base
        return n
      }
      return [...prev, base]
    })
    setModal(null)
  }

  const addNote = (arr, note) => [...(arr || []), { at: new Date().toISOString(), text: note }]

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-3 overflow-hidden pb-1">
      <div className="flex shrink-0 flex-wrap gap-1 rounded-lg border border-logiq-border bg-logiq-card/50 p-0.5">
        {[
          ['lps', 'LPs'],
          ['prospects', 'Prospects'],
        ].map(([k, l]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium ${
              tab === k ? 'bg-logiq-accent text-white' : 'text-logiq-text-secondary hover:text-logiq-text'
            }`}
          >
            {l}
          </button>
        ))}
      </div>

      {tab === 'lps' && (
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
          <LpsTab lps={lps} needsAttention={needsAttention} navigate={navigate} setModal={setModal} />
        </div>
      )}

      {tab === 'prospects' && (
        <div className="flex min-h-0 flex-1 flex-col gap-0 overflow-hidden">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-logiq-border/60 py-1.5">
            <div className="flex min-w-0 flex-1 items-center gap-1.5 text-[10px] text-logiq-text-secondary">
              <span className="whitespace-nowrap rounded border border-logiq-border bg-logiq-card px-1.5 py-0.5 font-mono text-logiq-text">
                {prospectStats.active} active
              </span>
              <span className="hidden whitespace-nowrap rounded border border-logiq-border bg-logiq-card px-1.5 py-0.5 font-mono text-logiq-text sm:inline">
                {prospectStats.passed} passed
              </span>
              <span className="whitespace-nowrap rounded border border-logiq-border bg-logiq-card px-1.5 py-0.5 font-mono text-logiq-text">
                {prospectStats.total} total
              </span>
            </div>
            <button
              type="button"
              onClick={() => setModal({ type: 'prospect', form: emptyProspect() })}
              className="shrink-0 rounded-md bg-logiq-accent px-2.5 py-1 text-[11px] font-semibold text-white"
            >
              + Prospect
            </button>
          </div>

          <div className="flex min-h-0 flex-1 flex-col overflow-hidden pt-1.5">
            {view === 'kanban' && (
              <DndContext sensors={sensors} onDragEnd={onDragEnd}>
                <div className="relative flex min-h-0 flex-1 flex-col">
                  {prospects.length === 0 && (
                    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-logiq-bg/75 p-4">
                      <div className="pointer-events-auto max-w-sm rounded-xl border border-logiq-border bg-logiq-card p-5 text-center shadow-lg">
                        <p className="text-sm font-semibold text-logiq-text">No prospects yet</p>
                        <p className="mt-2 text-xs leading-relaxed text-logiq-text-secondary">
                          All six pipeline stages stay on one screen. Drag cards as they advance; use List for a sortable
                          table.
                        </p>
                        <button
                          type="button"
                          onClick={() => setModal({ type: 'prospect', form: emptyProspect() })}
                          className="mt-4 rounded-md bg-logiq-accent px-4 py-2 text-sm font-semibold text-white"
                        >
                          Add prospect
                        </button>
                      </div>
                    </div>
                  )}
                  <div className="grid h-full min-h-0 min-w-0 flex-1 gap-1 overflow-hidden [grid-template-columns:repeat(6,minmax(0,1fr))]">
                    {STAGES.map((stage) => {
                      const col = prospects.filter((p) => p.stage === stage)
                      return (
                        <StageColumn key={stage} stage={stage} count={col.length}>
                          {col.map((p) => (
                            <DraggableProspect key={p.id} id={p.id}>
                              <ProspectMiniCard
                                p={p}
                                onOpen={() => setModal({ type: 'prospectView', p })}
                                onEmail={async () => {
                                  const draft = await draftOutreach(p)
                                  setModal({ type: 'outreach', p, draft })
                                }}
                              />
                            </DraggableProspect>
                          ))}
                        </StageColumn>
                      )
                    })}
                  </div>
                </div>
              </DndContext>
            )}

            {view === 'list' && (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-logiq-border">
                <div className="shrink-0 border-b border-logiq-border bg-logiq-card px-3 py-1.5 text-[11px] text-logiq-text-secondary">
                  {sortedProspects.length} prospect{sortedProspects.length === 1 ? '' : 's'} · drag on Board to change
                  stage
                </div>
                <div className="min-h-0 flex-1 overflow-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 z-10 border-b border-logiq-border bg-logiq-card text-logiq-text-secondary">
                      <tr>
                        <th className="p-2">Name</th>
                        <th className="p-2">Org</th>
                        <th className="p-2">Type</th>
                        <th className="p-2">AUM</th>
                        <th className="p-2">Stage</th>
                        <th className="p-2">Score</th>
                        <th className="p-2">Last contact</th>
                        <th className="p-2">Next due</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedProspects.map((p) => (
                        <tr key={p.id} className="border-b border-logiq-border/50">
                          <td className="p-2 font-medium">{p.fullName}</td>
                          <td className="p-2">{p.organization}</td>
                          <td className="p-2">{p.investorType}</td>
                          <td className="p-2">{p.aumRange}</td>
                          <td className="p-2">{p.stage}</td>
                          <td className={`p-2 font-semibold ${scoreColor(p.likenessScore)}`}>
                            {p.likenessScore?.toFixed(1) ?? '—'}
                          </td>
                          <td className="p-2 text-logiq-text-secondary">{p.lastContactDate || '—'}</td>
                          <td className="p-2">{p.nextActionDue || '—'}</td>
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
                className="max-w-[140px] shrink-0 rounded border border-logiq-border bg-logiq-bg px-1.5 py-0.5 text-[10px] text-logiq-text"
                value={sortKey}
                onChange={(e) => setSortKey(e.target.value)}
                aria-label="Sort prospects"
              >
                <option value="score">Sort: Score</option>
                <option value="name">Sort: Name</option>
              </select>
            )}
            <span className="ml-auto hidden text-[10px] text-logiq-text-secondary lg:inline">
              Hover column title for full stage name
            </span>
          </div>
        </div>
      )}

      {modal?.type === 'lp' && (
        <LpFormModal
          initial={modal.lp}
          onClose={() => setModal(null)}
          onSave={(row) => {
            setLps((prev) => {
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

      {modal?.type === 'lpNotes' && (
        <Modal open title={modal.lp.fullName} onClose={() => setModal(null)} wide>
          <ul className="max-h-[60vh] space-y-2 overflow-y-auto text-sm">
            {(modal.lp.notesLog || []).map((n, i) => (
              <li key={i} className="rounded border border-logiq-border p-2">
                <span className="text-xs text-logiq-text-secondary">{format(new Date(n.at), 'PPp')}</span>
                <p className="mt-1">{n.text}</p>
              </li>
            ))}
          </ul>
        </Modal>
      )}

      {modal?.type === 'contact' && (
        <Modal open title="Log contact" onClose={() => setModal(null)}>
          <ContactLogForm
            onSave={(note) => {
              const lp = modal.lp
              setLps((prev) =>
                prev.map((x) =>
                  x.id === lp.id
                    ? {
                        ...x,
                        lastPersonalContact: format(new Date(), 'yyyy-MM-dd'),
                        notesLog: addNote(x.notesLog, note),
                      }
                    : x
                )
              )
              setModal(null)
            }}
          />
        </Modal>
      )}

      {modal?.type === 'prospect' && (
        <ProspectFormModal
          initial={modal.form}
          onClose={() => setModal(null)}
          onSave={saveProspect}
        />
      )}

      {modal?.type === 'prospectView' && (
        <ProspectDetailModal
          p={modal.p}
          onClose={() => setModal(null)}
          onRegenerate={async () => {
            try {
              const scored = await scoreProspect(modal.p)
              setProspects((prev) => prev.map((x) => (x.id === modal.p.id ? { ...x, ...scored } : x)))
              setModal({ type: 'prospectView', p: { ...modal.p, ...scored } })
            } catch (e) {
              alert(e.message)
            }
          }}
          onEdit={() => setModal({ type: 'prospect', form: modal.p })}
          onEmail={async () => {
            const draft = await draftOutreach(modal.p)
            setModal({ type: 'outreach', p: modal.p, draft })
          }}
        />
      )}

      {modal?.type === 'outreach' && (
        <Modal open title="Draft outreach email" onClose={() => setModal(null)} wide>
          <textarea
            className="min-h-[240px] w-full rounded-md border border-logiq-border bg-logiq-bg p-3 text-sm text-logiq-text"
            defaultValue={modal.draft}
            id="outreach-ta"
          />
          <button
            type="button"
            className="mt-3 rounded-md bg-logiq-accent px-4 py-2 text-sm text-white"
            onClick={() => {
              const el = document.getElementById('outreach-ta')
              navigator.clipboard.writeText(el?.value || '')
              alert('Copied.')
            }}
          >
            Copy
          </button>
        </Modal>
      )}
    </div>
  )
}

function emptyLp() {
  return {
    id: crypto.randomUUID(),
    fullName: '',
    organization: '',
    investorType: LP_TYPES[0],
    capitalCommitted: 0,
    vehicles: [VEHICLES[0]],
    commitmentDate: '',
    updateFrequency: FREQ[0],
    lastReportSent: '',
    lastPersonalContact: '',
    nextTouchpoint: '',
    relationshipHealth: HEALTH[0],
    notesLog: [],
    linkedDocs: [],
  }
}

function emptyProspect() {
  return {
    id: crypto.randomUUID(),
    fullName: '',
    organization: '',
    aumRange: AUM_RANGES[1],
    investorType: LP_TYPES[0],
    checkSize: '$250K–$1M',
    sectors: ['Tech'],
    riskTolerance: RISK[1],
    liquidityPreference: LIQ[2],
    priorEmerging: EM[1],
    priorPrivate: 'Yes',
    allocationStatus: ALLOC[0],
    relationshipDN: REL[1],
    stage: STAGES[0],
    lastContactDate: '',
    nextAction: '',
    nextActionDue: '',
    notesLog: [],
  }
}

async function draftOutreach(p) {
  const system = `You are at Logiq Capital Partners. Write a personalized, warm cold outreach email to the prospect. Three short paragraphs. No buzzwords. Lead with the angle most likely to resonate based on their profile. Pre-empt their most likely objection. Sign as David.`
  const user = JSON.stringify(p, null, 2)
  return callClaude({ system, user, maxTokens: 1200 })
}

function LpsTab({ lps, needsAttention, navigate, setModal }) {
  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setModal({ type: 'lp', lp: emptyLp() })}
          className="rounded-md bg-logiq-accent px-4 py-2 text-sm font-semibold text-white"
        >
          Add LP
        </button>
      </div>

      {needsAttention.length > 0 && (
        <section className="rounded-lg border border-logiq-warning/40 bg-logiq-warning/10 p-4">
          <h2 className="text-sm font-semibold text-logiq-warning">Needs attention</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {needsAttention.map((lp) => (
              <li key={lp.id}>
                {lp.fullName} — last contact {lp.lastPersonalContact || 'unknown'}{' '}
                <span className="text-logiq-text-secondary">({contactFlag(lp.lastPersonalContact)})</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="space-y-3">
        {lps.map((lp) => {
          const flag = contactFlag(lp.lastPersonalContact)
          return (
            <div
              key={lp.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-logiq-border bg-logiq-card p-4"
            >
              <div>
                <p className="font-semibold text-logiq-text">{lp.fullName}</p>
                <p className="text-sm text-logiq-text-secondary">{lp.organization}</p>
                <p className="mt-1 text-xs text-logiq-text-secondary">
                  Committed {new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(Number(lp.capitalCommitted) || 0)} · Last contact {lp.lastPersonalContact || '—'} · Next touchpoint {lp.nextTouchpoint || '—'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                    lp.relationshipHealth === 'Green'
                      ? 'bg-logiq-success/20 text-logiq-success'
                      : lp.relationshipHealth === 'Amber'
                        ? 'bg-logiq-warning/20 text-logiq-warning'
                        : 'bg-logiq-danger/20 text-logiq-danger'
                  }`}
                >
                  {lp.relationshipHealth}
                </span>
                {flag !== 'ok' && (
                  <span className="text-[10px] font-semibold text-logiq-warning">AUTO: {flag}</span>
                )}
                <button
                  type="button"
                  className="rounded border border-logiq-border px-2 py-1 text-xs"
                  onClick={() => setModal({ type: 'contact', lp })}
                >
                  Log contact
                </button>
                <button
                  type="button"
                  className="rounded border border-logiq-border px-2 py-1 text-xs"
                  onClick={() => navigate('/reports', { state: { prefillLpName: lp.fullName } })}
                >
                  Send update
                </button>
                <button type="button" className="rounded border border-logiq-border px-2 py-1 text-xs" onClick={() => setModal({ type: 'lp', lp })}>
                  Edit
                </button>
                <button
                  type="button"
                  className="rounded border border-logiq-border px-2 py-1 text-xs"
                  onClick={() => setModal({ type: 'lpNotes', lp })}
                >
                  Full record
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function ContactLogForm({ onSave }) {
  const [note, setNote] = useState('')
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (!note.trim()) return
        onSave(note)
      }}
      className="space-y-3"
    >
      <textarea
        className="min-h-[100px] w-full rounded-md border border-logiq-border bg-logiq-bg p-2 text-sm"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Note"
      />
      <button type="submit" className="rounded-md bg-logiq-accent px-4 py-2 text-sm text-white">
        Save
      </button>
    </form>
  )
}

function LpFormModal({ initial, onClose, onSave }) {
  const [f, setF] = useState(initial)
  const isEdit = Boolean(initial?.fullName)
  return (
    <Modal open title={isEdit ? 'Edit LP' : 'New LP'} onClose={onClose} wide>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          onSave(f)
        }}
        className="grid grid-cols-2 gap-3 text-sm"
      >
        {[
          ['fullName', 'Full name'],
          ['organization', 'Organization'],
        ].map(([k, lab]) => (
          <label key={k} className="text-logiq-text-secondary">
            {lab}
            <input
              className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1 text-logiq-text"
              value={f[k]}
              onChange={(e) => setF({ ...f, [k]: e.target.value })}
              required={k === 'fullName'}
            />
          </label>
        ))}
        <label className="text-logiq-text-secondary">
          Investor type
          <select
            className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1"
            value={f.investorType}
            onChange={(e) => setF({ ...f, investorType: e.target.value })}
          >
            {LP_TYPES.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label className="text-logiq-text-secondary">
          Capital committed
          <input
            type="number"
            className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1"
            value={f.capitalCommitted}
            onChange={(e) => setF({ ...f, capitalCommitted: e.target.value })}
          />
        </label>
        <label className="text-logiq-text-secondary col-span-2">
          Vehicles (comma-separated)
          <input
            className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1"
            value={(f.vehicles || []).join(', ')}
            onChange={(e) =>
              setF({
                ...f,
                vehicles: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
              })
            }
          />
        </label>
        {[
          ['commitmentDate', 'Commitment date', 'date'],
          ['lastReportSent', 'Last report sent', 'date'],
          ['lastPersonalContact', 'Last personal contact', 'date'],
          ['nextTouchpoint', 'Next touchpoint', 'date'],
        ].map(([k, lab, type]) => (
          <label key={k} className="text-logiq-text-secondary">
            {lab}
            <input
              type={type}
              className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1"
              value={f[k] || ''}
              onChange={(e) => setF({ ...f, [k]: e.target.value })}
            />
          </label>
        ))}
        <label className="text-logiq-text-secondary">
          Update frequency
          <select
            className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1"
            value={f.updateFrequency}
            onChange={(e) => setF({ ...f, updateFrequency: e.target.value })}
          >
            {FREQ.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label className="text-logiq-text-secondary">
          Relationship health
          <select
            className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1"
            value={f.relationshipHealth}
            onChange={(e) => setF({ ...f, relationshipHealth: e.target.value })}
          >
            {HEALTH.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <div className="col-span-2 flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="rounded border border-logiq-border px-3 py-1">
            Cancel
          </button>
          <button type="submit" className="rounded bg-logiq-accent px-3 py-1 text-white">
            Save
          </button>
        </div>
      </form>
    </Modal>
  )
}

function ProspectMiniCard({ p, onOpen, onEmail }) {
  return (
    <div className="rounded border border-logiq-border bg-logiq-card p-1">
      <button
        type="button"
        className="w-full truncate text-left text-[10px] font-semibold leading-tight text-logiq-text"
        title={p.fullName}
        onClick={onOpen}
      >
        {p.fullName || '—'}
      </button>
      <p className="truncate text-[9px] text-logiq-text-secondary" title={p.organization}>
        {p.organization || '—'}
      </p>
      <div className="mt-0.5 flex items-center justify-between gap-0.5">
        <span className={`text-[10px] font-bold tabular-nums ${scoreColor(p.likenessScore)}`}>
          {p.likenessScore != null ? p.likenessScore.toFixed(1) : '—'}
        </span>
        <button
          type="button"
          className="shrink-0 rounded bg-logiq-border/30 px-1 py-0.5 text-[8px] font-semibold uppercase text-logiq-accent hover:bg-logiq-border/50"
          onClick={(e) => {
            e.stopPropagation()
            onEmail().catch((err) => alert(err.message))
          }}
        >
          Mail
        </button>
      </div>
    </div>
  )
}

function ProspectFormModal({ initial, onClose, onSave }) {
  const [f, setF] = useState(initial)
  const [busy, setBusy] = useState(false)
  return (
    <Modal open title="Prospect" onClose={onClose} wide>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          try {
            await onSave(f, f.id)
          } catch (err) {
            alert(err.message)
          } finally {
            setBusy(false)
          }
        }}
        className="grid max-h-[70vh] grid-cols-2 gap-3 overflow-y-auto text-sm"
      >
        {[
          ['fullName', 'Full name'],
          ['organization', 'Organization'],
          ['checkSize', 'Typical check size'],
        ].map(([k, lab]) => (
          <label key={k} className="text-logiq-text-secondary">
            {lab}
            <input
              className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1 text-logiq-text"
              value={f[k] || ''}
              onChange={(e) => setF({ ...f, [k]: e.target.value })}
              required={k === 'fullName'}
            />
          </label>
        ))}
        <label className="text-logiq-text-secondary">
          AUM range
          <select
            className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1"
            value={f.aumRange}
            onChange={(e) => setF({ ...f, aumRange: e.target.value })}
          >
            {AUM_RANGES.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label className="text-logiq-text-secondary">
          Investor type
          <select
            className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1"
            value={f.investorType}
            onChange={(e) => setF({ ...f, investorType: e.target.value })}
          >
            {LP_TYPES.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label className="col-span-2 text-logiq-text-secondary">
          Sectors (comma)
          <input
            className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1"
            value={(f.sectors || []).join(', ')}
            onChange={(e) =>
              setF({ ...f, sectors: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })
            }
          />
        </label>
        {[
          ['riskTolerance', 'Risk tolerance', RISK],
          ['liquidityPreference', 'Liquidity', LIQ],
          ['priorEmerging', 'Emerging mgr exp', EM],
        ].map(([k, lab, opts]) => (
          <label key={k} className="text-logiq-text-secondary">
            {lab}
            <select
              className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1"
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
          Private stake exp
          <select
            className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1"
            value={f.priorPrivate}
            onChange={(e) => setF({ ...f, priorPrivate: e.target.value })}
          >
            {['Yes', 'No'].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label className="text-logiq-text-secondary">
          Allocation
          <select
            className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1"
            value={f.allocationStatus}
            onChange={(e) => setF({ ...f, allocationStatus: e.target.value })}
          >
            {ALLOC.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label className="text-logiq-text-secondary">
          Relationship w/ David/Nayyir
          <select
            className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1"
            value={f.relationshipDN}
            onChange={(e) => setF({ ...f, relationshipDN: e.target.value })}
          >
            {REL.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label className="text-logiq-text-secondary">
          Stage
          <select
            className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1"
            value={f.stage}
            onChange={(e) => setF({ ...f, stage: e.target.value })}
          >
            {STAGES.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        {[
          ['lastContactDate', 'Last contact', 'date'],
          ['nextActionDue', 'Next action due', 'date'],
        ].map(([k, lab, type]) => (
          <label key={k} className="text-logiq-text-secondary">
            {lab}
            <input
              type={type}
              className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1"
              value={f[k] || ''}
              onChange={(e) => setF({ ...f, [k]: e.target.value })}
            />
          </label>
        ))}
        <label className="col-span-2 text-logiq-text-secondary">
          Next action
          <input
            className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1"
            value={f.nextAction || ''}
            onChange={(e) => setF({ ...f, nextAction: e.target.value })}
          />
        </label>
        <div className="col-span-2 flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="rounded border border-logiq-border px-3 py-1">
            Cancel
          </button>
          <button type="submit" disabled={busy} className="rounded bg-logiq-accent px-3 py-1 text-white disabled:opacity-50">
            {busy ? 'Scoring…' : 'Save'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function Bar({ label, v }) {
  const pct = Math.min(100, Math.max(0, ((Number(v) || 0) / 10) * 100))
  return (
    <div>
      <div className="flex justify-between text-[10px] text-logiq-text-secondary">
        <span>{label}</span>
        <span>{v ?? '—'}</span>
      </div>
      <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-logiq-border">
        <div className="h-full rounded-full bg-logiq-accent" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

function ProspectDetailModal({ p, onClose, onRegenerate, onEdit, onEmail }) {
  return (
    <Modal open title={p.fullName} onClose={onClose} wide>
      <div className="space-y-4 text-sm">
        <p className={`text-4xl font-bold ${scoreColor(p.likenessScore)}`}>{p.likenessScore?.toFixed(1) ?? '—'}</p>
        <div className="grid grid-cols-2 gap-2">
          <Bar label="Strategy fit" v={p.likenessSub?.strategy} />
          <Bar label="Stage fit" v={p.likenessSub?.stage} />
          <Bar label="Liquidity fit" v={p.likenessSub?.liquidity} />
          <Bar label="Capacity fit" v={p.likenessSub?.capacity} />
        </div>
        <div>
          <h4 className="text-xs font-semibold uppercase text-logiq-text-secondary">Explanation</h4>
          <p className="mt-1 whitespace-pre-wrap text-logiq-text">{p.likenessExplanation}</p>
        </div>
        <div className="rounded-md border border-logiq-accent/40 bg-logiq-accent/10 p-3">
          <h4 className="text-xs font-semibold uppercase text-logiq-accent">Outreach recommendation</h4>
          <p className="mt-1 whitespace-pre-wrap">{p.likenessOutreach}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="rounded bg-logiq-card px-3 py-1" onClick={onRegenerate}>
            Regenerate score
          </button>
          <button type="button" className="rounded bg-logiq-card px-3 py-1" onClick={onEdit}>
            Edit
          </button>
          <button
            type="button"
            className="rounded bg-logiq-accent px-3 py-1 text-white"
            onClick={() => onEmail().catch((e) => alert(e.message))}
          >
            Draft outreach email
          </button>
        </div>
      </div>
    </Modal>
  )
}
