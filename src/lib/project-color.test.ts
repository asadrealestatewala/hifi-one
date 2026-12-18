import { describe, expect, it } from "vitest";
import { PROJECT_COLORS, isProjectColor, mayRecolor, projectColor } from "./project-color";

const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

describe("project colours", () => {
  it("offers twelve distinct colours, each readable with white text and as text on the cream page", () => {
    expect(PROJECT_COLORS).toHaveLength(12);
    expect(new Set(PROJECT_COLORS.map((c) => c.hex)).size).toBe(12);
    for (const c of PROJECT_COLORS) {
      expect(ratio("#ffffff", c.hex), c.key).toBeGreaterThanOrEqual(4.5);
      expect(ratio(c.hex, "#f8f4ec"), c.key).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("uses the chosen colour, and a steady colour from the id when none is chosen or the value is unknown", () => {
    expect(projectColor({ id: "abc", color: "teal" }).key).toBe("teal");
    const auto = projectColor({ id: "cmxt64ce0000g7dxxv23gvf2o" });
    expect(projectColor({ id: "cmxt64ce0000g7dxxv23gvf2o", color: null })).toEqual(auto);
    expect(projectColor({ id: "cmxt64ce0000g7dxxv23gvf2o", color: "hotpink" })).toEqual(auto);
    expect(isProjectColor("blue")).toBe(true);
    expect(isProjectColor("#ff0000")).toBe(false);
  });

  it("lets the project's manager or a projects manager change the colour, nobody else", () => {
    expect(mayRecolor({ canManageAll: true, managerId: "pm", userId: "cmo" })).toBe(true);
    expect(mayRecolor({ canManageAll: false, managerId: "pm", userId: "pm" })).toBe(true);
    expect(mayRecolor({ canManageAll: false, managerId: "pm", userId: "designer" })).toBe(false);
  });
});
