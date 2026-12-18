import Avatar from "./Avatar";

// Who is on a project or task at a glance: up to `max` overlapping avatars, then "+N". The full list is in the tooltip and for screen readers.
export default function AvatarStack({ people, max = 4, size = 24 }: { people: { id: string; name: string }[]; max?: number; size?: number }) {
  if (people.length === 0) return <span className="text-xs text-muted">Nobody yet</span>;
  const shown = people.slice(0, max);
  const more = people.length - shown.length;
  const all = people.map((p) => p.name).join(", ");
  return (
    <span className="inline-flex items-center" title={all}>
      <span className="sr-only">Team: {all}</span>
      <span aria-hidden className="flex -space-x-1.5">
        {shown.map((p) => <span key={p.id} className="rounded-full ring-2 ring-surface"><Avatar name={p.name} userId={p.id} size={size} /></span>)}
        {more > 0 && <span className="inline-flex items-center justify-center rounded-full bg-hover font-semibold text-muted ring-2 ring-surface" style={{ width: size, height: size, fontSize: size * 0.38 }}>+{more}</span>}
      </span>
    </span>
  );
}
