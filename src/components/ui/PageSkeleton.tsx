// Placeholder shown by a section's loading.tsx while its data loads, shaped like the screen it stands in for:
// "list" is header, figure cards, filters and a table; "board" is header and pipeline columns; "detail" is a record header,
// a tab bar and a board (a project page); "home" is a greeting and a grid of cards (dashboard, My day).
export default function PageSkeleton({ variant = "list", stats = 4, rows = 8 }: { variant?: "list" | "board" | "detail" | "home"; stats?: number; rows?: number }) {
  return (
    <div className="space-y-5" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading…</span>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-2"><div className="skeleton h-7 w-48" /><div className="skeleton h-4 w-72 max-w-full" /></div>
        <div className="skeleton h-9 w-32" />
      </div>
      {variant === "detail" ? (
        <>
          <div className="card space-y-3 !p-5"><div className="flex items-center gap-3"><div className="skeleton h-11 w-11 rounded-full" /><div className="flex-1 space-y-2"><div className="skeleton h-5 w-56 max-w-full" /><div className="skeleton h-4 w-40" /></div></div><div className="skeleton h-2 w-full" /></div>
          <div className="flex gap-4">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="skeleton h-8 w-24" />)}</div>
          <div className="flex gap-3 overflow-hidden">{[0, 1, 2, 3].map((i) => <div key={i} className="w-64 shrink-0 space-y-2"><div className="skeleton h-6 w-28" />{[0, 1, 2].map((j) => <div key={j} className="skeleton h-20" />)}</div>)}</div>
        </>
      ) : variant === "home" ? (
        <>
          {stats > 0 && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: stats }, (_, i) => <div key={i} className="skeleton h-20" />)}</div>}
          <div className="grid gap-4 lg:grid-cols-2">{[0, 1, 2, 3].map((i) => <div key={i} className="card space-y-3 !p-4"><div className="skeleton h-5 w-40" />{[0, 1, 2].map((j) => <div key={j} className="skeleton h-4" />)}</div>)}</div>
        </>
      ) : variant === "board" ? (
        <div className="flex gap-3 overflow-hidden">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="w-64 shrink-0 space-y-2"><div className="skeleton h-6 w-32" />{[0, 1, 2].map((j) => <div key={j} className="skeleton h-20" />)}</div>
          ))}
        </div>
      ) : (
        <>
          {stats > 0 && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: stats }, (_, i) => <div key={i} className="skeleton h-20" />)}</div>}
          <div className="flex flex-wrap gap-3"><div className="skeleton h-9 w-72 max-w-full" /><div className="skeleton h-9 w-56 max-w-full" /></div>
          <div className="card space-y-3 !p-4">{Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton h-5" />)}</div>
        </>
      )}
    </div>
  );
}
