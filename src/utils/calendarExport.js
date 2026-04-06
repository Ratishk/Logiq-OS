import { format, parseISO, isValid } from 'date-fns'

function escapeIcs(text) {
  return String(text || '')
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
}

/** Google Calendar “template” URL (no OAuth). End date is exclusive. */
export function googleCalendarEventUrl(event) {
  const d = event.date?.slice(0, 10)
  if (!d) return null
  const start = d.replace(/-/g, '')
  const end = format(addDaysUtc(parseISO(d), 1), 'yyyyMMdd')
  const text = encodeURIComponent(event.title || 'Event')
  const details = encodeURIComponent([event.description, event.link ? JSON.stringify(event.link) : ''].filter(Boolean).join('\n'))
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${text}&dates=${start}/${end}&details=${details}`
}

function addDaysUtc(date, n) {
  const x = new Date(date.getTime())
  x.setUTCDate(x.getUTCDate() + n)
  return x
}

/** Build iCalendar (.ics) for Apple Calendar, Google import, Outlook, etc. */
export function buildCalendarIcs(events, { prodId = '-//Logiq OS//EN' } = {}) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:${prodId}`, 'CALSCALE:GREGORIAN']
  const stamp = format(new Date(), "yyyyMMdd'T'HHmmss'Z'")
  events.forEach((e, i) => {
    const day = e.date?.slice(0, 10)
    if (!day) return
    const d = parseISO(day)
    if (!isValid(d)) return
    const ds = format(d, 'yyyyMMdd')
    const uid = `${e.id || i}-${ds}@logiq-os.local`
    lines.push('BEGIN:VEVENT')
    lines.push(`UID:${uid}`)
    lines.push(`DTSTAMP:${stamp}`)
    lines.push(`DTSTART;VALUE=DATE:${ds}`)
    lines.push(`DTEND;VALUE=DATE:${format(addDaysUtc(d, 1), 'yyyyMMdd')}`)
    lines.push(`SUMMARY:${escapeIcs(e.title)}`)
    if (e.description) lines.push(`DESCRIPTION:${escapeIcs(e.description)}`)
    lines.push('END:VEVENT')
  })
  lines.push('END:VCALENDAR')
  return lines.join('\r\n')
}

export function downloadTextFile(filename, text, mime = 'text/calendar;charset=utf-8') {
  const blob = new Blob([text], { type: mime })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  URL.revokeObjectURL(a.href)
}
