import { format, addDays } from 'date-fns'
import { toZonedTime, fromZonedTime } from 'date-fns-tz'

const NY = 'America/New_York'

function todayAtNY(hour, minute) {
  const ny = toZonedTime(new Date(), NY)
  const y = ny.getFullYear()
  const mo = ny.getMonth()
  const d = ny.getDate()
  return fromZonedTime(new Date(y, mo, d, hour, minute, 0, 0), NY)
}

function nyWeekday() {
  return toZonedTime(new Date(), NY).getDay()
}

/** US equity session approximation: 9:30–16:00 ET */
export function getMarketSession() {
  const now = new Date()
  const dow = nyWeekday()
  const isWeekend = dow === 0 || dow === 6

  const open = todayAtNY(9, 30)
  const close = todayAtNY(16, 0)
  const preStart = todayAtNY(4, 0)
  const postEnd = todayAtNY(20, 0)

  if (isWeekend) {
    const ny = toZonedTime(now, NY)
    let add = dow === 6 ? 2 : 1
    const target = addDays(ny, add)
    const nextOpen = fromZonedTime(
      new Date(
        target.getFullYear(),
        target.getMonth(),
        target.getDate(),
        9,
        30,
        0,
        0
      ),
      NY
    )
    return {
      label: 'Closed',
      variant: 'closed',
      countdownMs: Math.max(0, nextOpen.getTime() - now.getTime()),
      countdownLabel: `Opens ${format(toZonedTime(nextOpen, NY), 'EEE MMM d')} 9:30 ET`,
    }
  }

  if (now < preStart) {
    return {
      label: 'Closed',
      variant: 'closed',
      countdownMs: Math.max(0, open.getTime() - now.getTime()),
      countdownLabel: 'until pre-market',
    }
  }

  if (now < open) {
    return {
      label: 'Pre-Market',
      variant: 'premarket',
      countdownMs: Math.max(0, open.getTime() - now.getTime()),
      countdownLabel: 'until open',
    }
  }

  if (now >= open && now <= close) {
    return {
      label: 'Open',
      variant: 'open',
      countdownMs: Math.max(0, close.getTime() - now.getTime()),
      countdownLabel: 'until close',
    }
  }

  if (now < postEnd) {
    return {
      label: 'After-Hours',
      variant: 'after',
      countdownMs: Math.max(0, postEnd.getTime() - now.getTime()),
      countdownLabel: 'until session ends',
    }
  }

  let next = addDays(open, 1)
  while (
    toZonedTime(next, NY).getDay() === 0 ||
    toZonedTime(next, NY).getDay() === 6
  ) {
    next = addDays(next, 1)
  }

  return {
    label: 'Closed',
    variant: 'closed',
    countdownMs: Math.max(0, next.getTime() - now.getTime()),
    countdownLabel: 'until next open',
  }
}

export function formatCountdown(ms) {
  if (ms < 0) ms = 0
  const totalSec = Math.floor(ms / 1000)
  const h = Math.floor(totalSec / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  if (h > 24) return `${Math.floor(h / 24)}d ${h % 24}h`
  if (h > 0) return `${h}h ${m}m`
  if (m > 0) return `${m}m ${s}s`
  return `${s}s`
}
