import type { PlayerPublic } from "@/lib/game/types";

// Top-of-table opponent row: name, dice pips, active ring, connection dot.
export function PlayerChips({
  players,
  currentTurn,
  myPlayerId,
  startingDice,
}: {
  players: PlayerPublic[];
  currentTurn: string | null;
  myPlayerId: string | null;
  startingDice: number;
}) {
  const seated = players
    .filter((p) => !p.isSpectator)
    .sort((a, b) => a.seat - b.seat);
  return (
    <div className="flex gap-2 overflow-x-auto px-4 py-3" role="list" aria-label="players">
      {seated.map((p) => {
        const active = p.id === currentTurn;
        const out = p.diceCount === 0;
        return (
          <div
            key={p.id}
            role="listitem"
            className={`flex min-w-[76px] shrink-0 flex-col items-center gap-1 rounded-xl border px-3 py-2 ${
              active ? "border-gold bg-gold/10" : "border-edge bg-surface"
            } ${out ? "opacity-40" : ""}`}
            aria-label={`${p.name}${p.id === myPlayerId ? " (you)" : ""}, ${p.diceCount} dice${
              active ? ", their turn" : ""
            }${p.connected ? "" : ", disconnected"}`}
          >
            <div className="flex items-center gap-1">
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${p.connected ? "bg-accent" : "bg-muted/50"}`}
              />
              <span className="max-w-[90px] truncate text-sm font-medium">
                {p.isHost ? "👑 " : ""}
                {p.name}
                {p.id === myPlayerId ? " ✳︎" : ""}
              </span>
            </div>
            <span aria-hidden="true" className="text-xs tracking-widest text-muted">
              {out
                ? "💀"
                : "●".repeat(p.diceCount) + "○".repeat(Math.max(0, startingDice - p.diceCount))}
            </span>
          </div>
        );
      })}
    </div>
  );
}
