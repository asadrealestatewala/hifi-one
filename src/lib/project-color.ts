// Project colours (Friendliness Phase 3, 2026-12-18): each project shows one of twelve colours on lists, cards and headers, so
// people find their project at a glance. Stored as a key on Project.color; a project without one gets a steady colour from its id,
// so no existing project needed a data change. Every colour passes WCAG AA for white text and as text on the cream page.
export const PROJECT_COLORS = [
  { key: "red", label: "Red", hex: "#b91c1c" },
  { key: "orange", label: "Orange", hex: "#c2410c" },
  { key: "amber", label: "Amber", hex: "#b45309" },
  { key: "lime", label: "Lime", hex: "#4d7c0f" },
  { key: "green", label: "Green", hex: "#15803d" },
  { key: "teal", label: "Teal", hex: "#0f766e" },
  { key: "cyan", label: "Cyan", hex: "#0e7490" },
  { key: "blue", label: "Blue", hex: "#1d4ed8" },
  { key: "indigo", label: "Indigo", hex: "#4338ca" },
  { key: "violet", label: "Violet", hex: "#6d28d9" },
  { key: "pink", label: "Pink", hex: "#be185d" },
  { key: "slate", label: "Slate", hex: "#475569" },
] as const;

export type ProjectColorKey = (typeof PROJECT_COLORS)[number]["key"];

export function isProjectColor(v: unknown): v is ProjectColorKey {
  return typeof v === "string" && PROJECT_COLORS.some((c) => c.key === v);
}

// The colour to show: the chosen one, or a steady one picked from the id.
export function projectColor(p: { id: string; color?: string | null }): (typeof PROJECT_COLORS)[number] {
  const chosen = PROJECT_COLORS.find((c) => c.key === p.color);
  if (chosen) return chosen;
  let h = 0;
  for (const ch of p.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PROJECT_COLORS[h % PROJECT_COLORS.length];
}

// Who may change a project's colour: anyone who manages projects, or this project's own manager.
export function mayRecolor(p: { canManageAll: boolean; managerId: string; userId: string }): boolean {
  return p.canManageAll || p.managerId === p.userId;
}
