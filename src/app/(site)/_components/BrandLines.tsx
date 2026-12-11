// Thin flowing lines taken from the swoosh across the middle of the red H logo, repeated as a quiet background motif.
// Pure SVG (no image request), decorative only, and drawn in once on load unless the visitor prefers reduced motion.
const COUNT = 9;

function curve(i: number): string {
  const o = i * 18;
  // A gentle S curve rising from left to right, like the crossbar wave on the H.
  return `M -40 ${300 + o} C 180 ${300 + o}, 300 ${150 + o}, 520 ${150 + o} S 860 ${40 + o}, 1040 ${20 + o}`;
}

export function BrandLines({ className = "" }: { className?: string }) {
  return (
    <svg className={`hs-lines ${className}`} viewBox="0 0 1000 480" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      {Array.from({ length: COUNT }, (_, i) => (
        <path key={i} d={curve(i)} pathLength={1} style={{ animationDelay: `${i * 90}ms`, opacity: 1 - i * 0.08 }} />
      ))}
    </svg>
  );
}
