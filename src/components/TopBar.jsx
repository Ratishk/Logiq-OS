import { format } from 'date-fns'

export function TopBar({ title }) {
  return (
    <header className="flex h-11 shrink-0 items-center justify-between border-b border-logiq-border bg-logiq-bg/95 px-6 backdrop-blur-sm">
      <h1 className="text-base font-semibold tracking-tight text-logiq-text">{title}</h1>
      <time className="text-xs text-logiq-text-secondary">{format(new Date(), 'EEE, MMM d, yyyy')}</time>
    </header>
  )
}
