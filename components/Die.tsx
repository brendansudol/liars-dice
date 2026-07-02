// A die face: pips plus a numeral for accessibility (spec §4).

const PIP_LAYOUT: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[28, 28], [50, 50], [72, 72]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
  6: [[28, 28], [72, 28], [28, 50], [72, 50], [28, 72], [72, 72]],
};

export function Die({
  face,
  size = 44,
  highlight = false,
  wild = false,
  shake = false,
}: {
  face: number;
  size?: number;
  highlight?: boolean;
  wild?: boolean;
  shake?: boolean;
}) {
  const pips = PIP_LAYOUT[face] ?? [];
  return (
    <span
      className={`relative inline-flex items-center justify-center rounded-lg border-2 ${
        highlight
          ? "border-gold bg-gold/20"
          : wild
            ? "border-accent bg-accent/15"
            : "border-edge bg-raised"
      } ${shake ? "dice-shake" : ""}`}
      style={{ width: size, height: size }}
      role="img"
      aria-label={`die showing ${face}${wild ? " (wild)" : ""}`}
    >
      <svg viewBox="0 0 100 100" width={size - 8} height={size - 8} aria-hidden="true">
        {pips.map(([x, y], i) => (
          <circle
            key={i}
            cx={x}
            cy={y}
            r={11}
            fill={highlight ? "var(--gold)" : wild ? "var(--accent)" : "var(--foreground)"}
          />
        ))}
      </svg>
      <span
        aria-hidden="true"
        className="absolute -bottom-1 -right-1 rounded bg-background px-0.5 text-[10px] leading-tight text-muted"
      >
        {face}
      </span>
    </span>
  );
}

/** Small inline die glyph for text like "5 × ⚃". */
export function FaceGlyph({ face, size = 28 }: { face: number; size?: number }) {
  return <Die face={face} size={size} />;
}
