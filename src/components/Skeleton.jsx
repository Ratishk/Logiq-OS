export function SkeletonCard() {
  return (
    <div className="skeleton-shimmer rounded-lg border border-logiq-border bg-logiq-card p-5">
      <div className="mb-4 h-6 w-24 rounded bg-logiq-border/40" />
      <div className="mb-2 h-4 w-full rounded bg-logiq-border/30" />
      <div className="h-4 w-2/3 rounded bg-logiq-border/30" />
    </div>
  )
}

export function SkeletonBar() {
  return (
    <div className="skeleton-shimmer h-14 flex-1 rounded-lg border border-logiq-border bg-logiq-card/80" />
  )
}
