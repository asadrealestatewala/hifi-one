import { PROJECT_COLORS } from "@/lib/project-color";

// Twelve colour swatches as plain radio buttons (works without JavaScript and with the keyboard). An empty value keeps the automatic colour.
export default function ProjectColorField({ value, autoHex, name = "color" }: { value: string | null; autoHex?: string; name?: string }) {
  return (
    <fieldset>
      <legend className="label">Project colour</legend>
      <div className="flex flex-wrap gap-2">
        <label className="relative cursor-pointer" title="Automatic">
          <input type="radio" name={name} value="" defaultChecked={!value} className="peer sr-only" />
          <span className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-dashed border-border text-xs text-muted peer-checked:ring-2 peer-checked:ring-foreground peer-checked:ring-offset-2 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-primary" style={autoHex ? { background: `color-mix(in srgb, ${autoHex} 18%, transparent)` } : undefined}>A</span>
          <span className="sr-only">Automatic</span>
        </label>
        {PROJECT_COLORS.map((c) => (
          <label key={c.key} className="relative cursor-pointer" title={c.label}>
            <input type="radio" name={name} value={c.key} defaultChecked={value === c.key} className="peer sr-only" />
            <span className="block h-8 w-8 rounded-full peer-checked:ring-2 peer-checked:ring-foreground peer-checked:ring-offset-2 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-primary" style={{ background: c.hex }} />
            <span className="sr-only">{c.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
