import { projectColor } from "@/lib/project-color";

// A project's colour square with its initials: the same colour on every list, card and header (src/lib/project-color.ts).
export default function ProjectBadge({ project, size = 32 }: { project: { id: string; name: string; color?: string | null }; size?: number }) {
  const c = projectColor(project);
  const initials = project.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
  return (
    <span aria-hidden className="inline-flex shrink-0 items-center justify-center rounded-lg font-semibold text-white" style={{ width: size, height: size, fontSize: size * 0.38, background: c.hex }} title={c.label}>
      {initials}
    </span>
  );
}

// A small colour dot for tables where a full badge is too much.
export function ProjectDot({ project }: { project: { id: string; color?: string | null } }) {
  return <span aria-hidden className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: projectColor(project).hex }} />;
}
