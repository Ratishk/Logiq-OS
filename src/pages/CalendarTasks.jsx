import { useMemo, useState, useEffect, useCallback } from 'react'
import {
  format,
  parseISO,
  isValid,
  differenceInCalendarDays,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  addDays,
} from 'date-fns'
import { useLogiqStorage } from '../hooks/useLogiqStorage'
import { KEYS, readJSON } from '../utils/storage'
import { Modal } from '../components/Modal'
import { buildCalendarIcs, downloadTextFile, googleCalendarEventUrl } from '../utils/calendarExport'
import { fetchTickerEvents } from '../services/polygon'
import { getMergedKeys } from '../utils/keys'

const CAT = {
  earnings: { label: 'Earnings', color: 'bg-blue-500' },
  lp: { label: 'LP touchpoint', color: 'bg-purple-500' },
  deal: { label: 'Deal flow', color: 'bg-orange-500' },
  sec: { label: 'SEC / Regulatory', color: 'bg-red-500' },
  meeting: { label: 'Investor meeting', color: 'bg-emerald-500' },
  ops: { label: 'Firm ops', color: 'bg-slate-500' },
}

function extractEarningsDate(eventsJson) {
  const list = eventsJson?.results || eventsJson?.events || []
  const arr = Array.isArray(list) ? list : []
  for (const e of arr) {
    const typ = String(e.event_type || e.type || '').toLowerCase()
    if (!typ.includes('earning')) continue
    const raw = e.date || e.start_date || e.event_date
    if (!raw) continue
    const d = typeof raw === 'string' ? parseISO(raw.split('T')[0]) : new Date(raw)
    if (isValid(d)) return d
  }
  return null
}

export default function CalendarTasks() {
  const [events, setEvents] = useLogiqStorage(KEYS.CALENDAR, [])
  const [hiddenIds, setHiddenIds] = useLogiqStorage(KEYS.CALENDAR_HIDDEN, [])
  const [tasks, setTasks] = useLogiqStorage(KEYS.TASKS, [])
  const [lps] = useLogiqStorage(KEYS.LPS, [])
  const [deals] = useLogiqStorage(KEYS.DEALS, [])
  const [portfolio] = useLogiqStorage(KEYS.PORTFOLIO, [])
  const [view, setView] = useState('calendar')
  const [month, setMonth] = useState(() => new Date())
  const [listMode, setListMode] = useState(false)
  const [modal, setModal] = useState(null)
  const [earnMap, setEarnMap] = useState({})

  const publicTickers = useMemo(
    () => [...new Set(portfolio.filter((p) => p.type !== 'private').map((p) => p.ticker?.toUpperCase()))],
    [portfolio]
  )

  useEffect(() => {
    if (!getMergedKeys().polygon || !publicTickers.length) return
    let cancelled = false
    ;(async () => {
      const m = {}
      for (const t of publicTickers) {
        try {
          const ev = await fetchTickerEvents(t)
          const d = extractEarningsDate(ev)
          if (d) m[t] = format(d, 'yyyy-MM-dd')
        } catch {
          /* skip */
        }
      }
      if (!cancelled) setEarnMap(m)
    })()
    return () => {
      cancelled = true
    }
  }, [publicTickers.join(',')]) // eslint-disable-line react-hooks/exhaustive-deps

  const derived = useMemo(() => {
    const out = []
    Object.entries(earnMap).forEach(([ticker, day]) => {
      out.push({
        id: `earn-${ticker}-${day}`,
        title: `${ticker} earnings`,
        date: day,
        category: 'earnings',
        description: 'From portfolio',
        link: { type: 'portfolio', ticker },
      })
    })
    lps.forEach((lp) => {
      if (!lp.nextTouchpoint) return
      out.push({
        id: `lp-${lp.id}`,
        title: `Touchpoint: ${lp.fullName}`,
        date: lp.nextTouchpoint,
        category: 'lp',
        description: lp.organization,
        link: { type: 'lp', id: lp.id },
      })
    })
    deals.forEach((d) => {
      if (!d.nextActionDue) return
      out.push({
        id: `deal-${d.id}`,
        title: d.nextAction || `Deal: ${d.companyName}`,
        date: d.nextActionDue,
        category: 'deal',
        description: d.companyName,
        link: { type: 'deal', id: d.id },
      })
    })
    return out
  }, [earnMap, lps, deals])

  const allEvents = useMemo(() => [...derived, ...events], [derived, events])

  const hiddenSet = useMemo(() => new Set(Array.isArray(hiddenIds) ? hiddenIds : []), [hiddenIds])

  const visibleEvents = useMemo(
    () => allEvents.filter((e) => !hiddenSet.has(e.id)),
    [allEvents, hiddenSet]
  )

  const days = useMemo(() => {
    const start = startOfMonth(month)
    const end = endOfMonth(month)
    return eachDayOfInterval({ start, end })
  }, [month])

  const eventsByDay = useMemo(() => {
    const m = {}
    visibleEvents.forEach((e) => {
      const k = e.date?.slice(0, 10)
      if (!k) return
      if (!m[k]) m[k] = []
      m[k].push(e)
    })
    return m
  }, [visibleEvents])

  const syncTasks = useCallback(() => {
    const next = [...tasks]
    const have = new Set(next.map((t) => t.autoKey).filter(Boolean))
    lps.forEach((lp) => {
      if (contactStale(lp) && !have.has(`lp-${lp.id}`)) {
        next.push({
          id: crypto.randomUUID(),
          autoKey: `lp-${lp.id}`,
          title: `Re-engage ${lp.fullName}`,
          column: 'todo',
          owner: 'David',
          dueDate: format(new Date(), 'yyyy-MM-dd'),
          priority: 'High',
          linked: { type: 'lp', id: lp.id },
          notes: '',
        })
      }
    })
    deals.forEach((d) => {
      if (d.nextActionDue && !have.has(`deal-${d.id}`)) {
        next.push({
          id: crypto.randomUUID(),
          autoKey: `deal-${d.id}`,
          title: d.nextAction || `Follow up ${d.companyName}`,
          column: 'todo',
          owner: 'Nayyir',
          dueDate: d.nextActionDue,
          priority: 'Medium',
          linked: { type: 'deal', id: d.id },
          notes: '',
        })
      }
    })
    if (next.length !== tasks.length) setTasks(next)
  }, [lps, deals, tasks, setTasks])

  const briefing = useMemo(() => {
    const today = format(new Date(), 'yyyy-MM-dd')
    const tom = format(addDays(new Date(), 1), 'yyyy-MM-dd')
    const dueToday = tasks.filter((t) => t.dueDate === today && t.column !== 'done')
    const overdue = tasks.filter((t) => t.dueDate && t.dueDate < today && t.column !== 'done')
    const earnToday = visibleEvents.filter((e) => e.category === 'earnings' && (e.date === today || e.date === tom))
    const attn = lps.filter((lp) => contactStale(lp))
    return { dueToday, overdue, earnToday, attn }
  }, [tasks, visibleEvents, lps])

  const exportIcs = useCallback(() => {
    const ics = buildCalendarIcs(visibleEvents)
    downloadTextFile(`logiq-calendar-${format(new Date(), 'yyyy-MM-dd')}.ics`, ics)
  }, [visibleEvents])

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-y-contain pb-1">
      <p className="shrink-0 rounded-lg border border-logiq-border bg-logiq-card px-3 py-2 text-[11px] leading-snug text-logiq-text-secondary">
        Sync: export <strong>.ics</strong> or <strong>Add to Google Calendar</strong> per event (no live OAuth in this build).
      </p>
      <div className="flex shrink-0 flex-wrap gap-1 rounded-lg border border-logiq-border bg-logiq-card/50 p-0.5">
        <button
          type="button"
          onClick={() => setView('calendar')}
          className={`rounded-md px-3 py-1.5 text-xs font-medium ${view === 'calendar' ? 'bg-logiq-accent text-white' : 'text-logiq-text-secondary'}`}
        >
          Calendar
        </button>
        <button
          type="button"
          onClick={() => setView('tasks')}
          className={`rounded-md px-3 py-1.5 text-xs font-medium ${view === 'tasks' ? 'bg-logiq-accent text-white' : 'text-logiq-text-secondary'}`}
        >
          Tasks
        </button>
      </div>

      {view === 'calendar' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button type="button" className="rounded border border-logiq-border px-2 py-1 text-xs" onClick={() => setMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1))}>
                ←
              </button>
              <span className="text-sm font-semibold">{format(month, 'MMMM yyyy')}</span>
              <button type="button" className="rounded border border-logiq-border px-2 py-1 text-xs" onClick={() => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1))}>
                →
              </button>
            </div>
            <label className="flex items-center gap-2 text-xs text-logiq-text-secondary">
              <input type="checkbox" checked={listMode} onChange={(e) => setListMode(e.target.checked)} />
              List view
            </label>
            <button
              type="button"
              onClick={() => setModal({ type: 'event', event: emptyEvent() })}
              className="rounded-md bg-logiq-accent px-3 py-1.5 text-xs font-semibold text-white"
            >
              Add event
            </button>
            <button
              type="button"
              onClick={exportIcs}
              className="rounded-md border border-logiq-border px-3 py-1.5 text-xs font-medium text-logiq-text"
            >
              Download calendar (.ics)
            </button>
          </div>

          {!listMode ? (
            <div className="grid grid-cols-7 gap-1 text-center text-[10px]">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d} className="py-1 text-logiq-text-secondary">
                  {d}
                </div>
              ))}
              {Array.from({ length: days[0].getDay() }).map((_, i) => (
                <div key={`pad-${i}`} />
              ))}
              {days.map((d) => {
                const key = format(d, 'yyyy-MM-dd')
                const evs = eventsByDay[key] || []
                return (
                  <div key={key} className="min-h-[88px] rounded border border-logiq-border/60 bg-logiq-card/40 p-1 text-left">
                    <p className="text-[10px] text-logiq-text-secondary">{format(d, 'd')}</p>
                    <div className="mt-1 space-y-0.5">
                      {evs.slice(0, 3).map((e) => (
                        <button
                          key={e.id}
                          type="button"
                          onClick={() => setModal({ type: 'view', event: e })}
                          className={`block w-full truncate rounded px-0.5 text-[9px] text-white ${CAT[e.category]?.color || 'bg-slate-600'}`}
                        >
                          {e.title}
                        </button>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <ul className="space-y-2 text-sm">
              {visibleEvents
                .slice()
                .sort((a, b) => a.date.localeCompare(b.date))
                .map((e) => (
                  <li key={e.id}>
                    <button type="button" className="w-full rounded border border-logiq-border bg-logiq-card px-3 py-2 text-left" onClick={() => setModal({ type: 'view', event: e })}>
                      <span className="text-logiq-text-secondary">{e.date}</span> · {e.title}
                    </button>
                  </li>
                ))}
            </ul>
          )}
        </div>
      )}

      {view === 'tasks' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-logiq-border bg-logiq-card p-4">
            <h2 className="text-sm font-semibold text-logiq-text">Daily briefing</h2>
            <ul className="mt-2 space-y-1 text-xs text-logiq-text-secondary">
              <li>Due today: {briefing.dueToday.map((t) => t.title).join(', ') || 'None'}</li>
              <li>Overdue: {briefing.overdue.map((t) => t.title).join(', ') || 'None'}</li>
              <li>Earnings today/tomorrow: {briefing.earnToday.map((e) => e.title).join(', ') || 'None'}</li>
              <li>LPs needing attention: {briefing.attn.map((l) => l.fullName).join(', ') || 'None'}</li>
            </ul>
            <button type="button" onClick={syncTasks} className="mt-3 rounded border border-logiq-border px-2 py-1 text-xs">
              Sync tasks from CRM / deals
            </button>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setModal({ type: 'task', task: emptyTask() })}
              className="rounded-md bg-logiq-accent px-3 py-1.5 text-xs font-semibold text-white"
            >
              New task
            </button>
          </div>
          <div className="grid grid-cols-4 gap-3">
            {[
              ['todo', 'To Do'],
              ['progress', 'In Progress'],
              ['blocked', 'Blocked'],
              ['done', 'Done'],
            ].map(([col, label]) => (
              <div key={col} className="rounded-lg border border-logiq-border bg-logiq-bg/40 p-2">
                <p className="mb-2 text-[10px] font-bold uppercase text-logiq-text-secondary">{label}</p>
                <div className="space-y-2">
                  {tasks
                    .filter((t) => t.column === col)
                    .map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setModal({ type: 'task', task: t })}
                        className="w-full rounded border border-logiq-border bg-logiq-card p-2 text-left text-xs"
                      >
                        <p className="font-medium text-logiq-text">{t.title}</p>
                        <p className="text-logiq-text-secondary">{t.owner}</p>
                        <TaskDue due={t.dueDate} />
                        <span
                          className={`mt-1 inline-block h-2 w-2 rounded-full ${
                            t.priority === 'High'
                              ? 'bg-logiq-danger'
                              : t.priority === 'Medium'
                                ? 'bg-logiq-warning'
                                : 'bg-logiq-text-secondary'
                          }`}
                        />
                      </button>
                    ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {modal?.type === 'event' && (
        <EventModal
          key={modal.event.id}
          initial={modal.event}
          onClose={() => setModal(null)}
          onSave={(row) => {
            setEvents((prev) => [...prev.filter((e) => e.id !== row.id), row])
            setModal(null)
          }}
        />
      )}

      {modal?.type === 'view' && (
        <EventViewModal
          event={modal.event}
          events={events}
          onClose={() => setModal(null)}
          onEditManual={(ev) => setModal({ type: 'event', event: ev })}
          onDeleteManual={(id) => {
            setEvents((prev) => prev.filter((e) => e.id !== id))
            setModal(null)
          }}
          onHideDerived={(id) => {
            setHiddenIds((prev) => [...new Set([...(Array.isArray(prev) ? prev : []), id])])
            setModal(null)
          }}
          onUnhide={(id) => {
            setHiddenIds((prev) => (Array.isArray(prev) ? prev.filter((x) => x !== id) : []))
            setModal(null)
          }}
          isHidden={hiddenSet.has(modal.event.id)}
        />
      )}

      {modal?.type === 'task' && (
        <TaskModal
          key={modal.task.id}
          task={modal.task}
          onClose={() => setModal(null)}
          onDelete={(id) => {
            setTasks((prev) => prev.filter((t) => t.id !== id))
            setModal(null)
          }}
          onSave={(row) => {
            setTasks((prev) => {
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

function EventViewModal({
  event,
  events,
  onClose,
  onEditManual,
  onDeleteManual,
  onHideDerived,
  onUnhide,
  isHidden,
}) {
  const isManual = events.some((e) => e.id === event.id)
  const gUrl = googleCalendarEventUrl(event)

  return (
    <Modal open title={event.title} onClose={onClose} wide>
      <p className="text-sm text-logiq-text-secondary">{event.date}</p>
      {event.time && <p className="text-xs text-logiq-text-secondary">Time: {event.time}</p>}
      <p className="mt-2 text-sm text-logiq-text">{event.description || '—'}</p>
      {event.link && (
        <p className="mt-2 text-xs text-logiq-accent">
          Linked: {event.link.type} {event.link.id || event.link.ticker}
        </p>
      )}
      <p className="mt-2 text-[11px] text-logiq-text-secondary">
        {isManual ? 'Manual event (stored in Logiq OS)' : 'Derived from portfolio, CRM, or deal flow'}
      </p>
      <div className="mt-4 flex flex-wrap gap-2 border-t border-logiq-border pt-4">
        {gUrl && (
          <a
            href={gUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-md bg-logiq-accent px-3 py-2 text-xs font-semibold text-white"
          >
            Add to Google Calendar
          </a>
        )}
        <button
          type="button"
          onClick={() => downloadTextFile(`logiq-event-${event.id}.ics`, buildCalendarIcs([event]))}
          className="rounded-md border border-logiq-border px-3 py-2 text-xs text-logiq-text"
        >
          Download this event (.ics)
        </button>
        {isManual && (
          <>
            <button
              type="button"
              onClick={() => onEditManual(events.find((e) => e.id === event.id) || event)}
              className="rounded-md border border-logiq-border px-3 py-2 text-xs text-logiq-text"
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => {
                if (confirm('Delete this event permanently?')) onDeleteManual(event.id)
              }}
              className="rounded-md border border-logiq-danger/50 px-3 py-2 text-xs text-logiq-danger"
            >
              Delete
            </button>
          </>
        )}
        {!isManual && !isHidden && (
          <button
            type="button"
            onClick={() => {
              if (confirm('Hide this item only from Logiq calendar? (Source data is unchanged.)')) onHideDerived(event.id)
            }}
            className="rounded-md border border-logiq-warning/50 px-3 py-2 text-xs text-logiq-warning"
          >
            Hide from calendar
          </button>
        )}
        {isHidden && (
          <button
            type="button"
            onClick={() => onUnhide(event.id)}
            className="rounded-md border border-logiq-border px-3 py-2 text-xs text-logiq-text"
          >
            Unhide
          </button>
        )}
      </div>
    </Modal>
  )
}

function contactStale(lp) {
  if (!lp.lastPersonalContact) return true
  const d = parseISO(lp.lastPersonalContact)
  if (!isValid(d)) return true
  return differenceInCalendarDays(new Date(), d) > 30
}

function emptyEvent() {
  return {
    id: crypto.randomUUID(),
    title: '',
    date: format(new Date(), 'yyyy-MM-dd'),
    time: '',
    category: 'ops',
    description: '',
    linkType: '',
    linkId: '',
    reminderDays: '',
  }
}

function EventModal({ initial, onClose, onSave }) {
  const [f, setF] = useState(initial)
  const lps = readJSON(KEYS.LPS, [])
  const deals = readJSON(KEYS.DEALS, [])
  return (
    <Modal open title="Event" onClose={onClose} wide>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          let link
          if (f.linkType === 'lp') link = { type: 'lp', id: f.linkId }
          if (f.linkType === 'deal') link = { type: 'deal', id: f.linkId }
          onSave({
            ...f,
            link,
          })
        }}
        className="space-y-3 text-sm"
      >
        <label className="text-logiq-text-secondary">
          Title
          <input className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-logiq-text-secondary">
            Date
            <input type="date" className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
          </label>
          <label className="text-logiq-text-secondary">
            Time
            <input type="time" className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} />
          </label>
        </div>
        <label className="text-logiq-text-secondary">
          Category
          <select className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
            {Object.entries(CAT).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-logiq-text-secondary">
          Description
          <textarea className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1" rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-logiq-text-secondary">
            Link type
            <select className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1" value={f.linkType} onChange={(e) => setF({ ...f, linkType: e.target.value })}>
              <option value="">None</option>
              <option value="lp">LP</option>
              <option value="deal">Deal</option>
            </select>
          </label>
          <label className="text-logiq-text-secondary">
            Record
            <select className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1" value={f.linkId} onChange={(e) => setF({ ...f, linkId: e.target.value })}>
              <option value="">—</option>
              {f.linkType === 'lp' && lps.map((lp) => (
                <option key={lp.id} value={lp.id}>
                  {lp.fullName}
                </option>
              ))}
              {f.linkType === 'deal' && deals.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.companyName}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="text-logiq-text-secondary">
          Reminder (days before → task board)
          <input type="number" className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1" value={f.reminderDays} onChange={(e) => setF({ ...f, reminderDays: e.target.value })} />
        </label>
        <div className="flex justify-end gap-2">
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

function emptyTask() {
  return {
    id: crypto.randomUUID(),
    title: '',
    column: 'todo',
    owner: 'David',
    dueDate: format(new Date(), 'yyyy-MM-dd'),
    priority: 'Medium',
    linked: null,
    notes: '',
  }
}

function TaskModal({ task, onClose, onSave, onDelete }) {
  const [f, setF] = useState(task)
  return (
    <Modal open title="Task" onClose={onClose} wide>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          onSave(f)
        }}
        className="grid grid-cols-2 gap-3 text-sm"
      >
        <label className="col-span-2 text-logiq-text-secondary">
          Title
          <input className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required />
        </label>
        <label className="text-logiq-text-secondary">
          Column
          <select className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1" value={f.column} onChange={(e) => setF({ ...f, column: e.target.value })}>
            {[
              ['todo', 'To Do'],
              ['progress', 'In Progress'],
              ['blocked', 'Blocked'],
              ['done', 'Done'],
            ].map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="text-logiq-text-secondary">
          Owner
          <select className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1" value={f.owner} onChange={(e) => setF({ ...f, owner: e.target.value })}>
            {['David', 'Nayyir', 'Both'].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label className="text-logiq-text-secondary">
          Due
          <input type="date" className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} />
        </label>
        <label className="text-logiq-text-secondary">
          Priority
          <select className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1" value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}>
            {['High', 'Medium', 'Low'].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label className="col-span-2 text-logiq-text-secondary">
          Notes
          <textarea className="mt-1 w-full rounded border border-logiq-border bg-logiq-bg px-2 py-1" rows={3} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
        </label>
        <div className="col-span-2 flex flex-wrap justify-between gap-2">
          {onDelete && (
            <button
              type="button"
              onClick={() => {
                if (confirm('Delete this task?')) onDelete(f.id)
              }}
              className="rounded border border-logiq-danger/50 px-3 py-1 text-logiq-danger"
            >
              Delete task
            </button>
          )}
          <div className="ml-auto flex gap-2">
            <button type="button" onClick={onClose} className="rounded border border-logiq-border px-3 py-1">
              Cancel
            </button>
            <button type="submit" className="rounded bg-logiq-accent px-3 py-1 text-white">
              Save
            </button>
          </div>
        </div>
      </form>
    </Modal>
  )
}

function TaskDue({ due }) {
  if (!due) return null
  const d = parseISO(due)
  if (!isValid(d)) return null
  const days = differenceInCalendarDays(d, new Date())
  let cls = 'text-logiq-text-secondary'
  if (days < 0) cls = 'text-logiq-danger'
  else if (days <= 3) cls = 'text-logiq-warning'
  const label = days < 0 ? `Overdue ${Math.abs(days)}d` : days === 0 ? 'Due today' : `Due in ${days}d`
  return <p className={`mt-1 text-[10px] ${cls}`}>{label}</p>
}
