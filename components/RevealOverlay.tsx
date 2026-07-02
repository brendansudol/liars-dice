"use client";

// Full-screen reveal after a challenge/spot-on: everyone's dice face-up
// grouped by player, matching dice highlighted, verdict banner. Skippable by
// tap; auto-dismisses after ~4.5s (spec §3).

import { useEffect } from "react";
import type { PlayerPublic, RevealResult } from "@/lib/game/types";
import { Die } from "./Die";

export function RevealOverlay({
  result,
  players,
  wildOnes,
  onDone,
}: {
  result: RevealResult;
  players: PlayerPublic[];
  wildOnes: boolean;
  onDone: () => void;
}) {
  useEffect(() => {
    navigator.vibrate?.(120);
    const t = setTimeout(onDone, 4500);
    return () => clearTimeout(t);
  }, [onDone]);

  const nameOf = (id: string) =>
    players.find((p) => p.id === id)?.name ?? "someone";
  const matches = (die: number) =>
    die === result.bid.face || (wildOnes && die === 1 && result.bid.face !== 1);

  const verdict =
    result.kind === "spot-on"
      ? result.callSucceeded
        ? `Spot on! Everyone else loses a die`
        : `Not exact — ${result.callerName} loses a die`
      : result.callSucceeded
        ? `The bid was good! ${result.loserNames.join(", ")} loses a die`
        : `${result.bidderName} was lying! ${result.loserNames.join(", ")} loses a die`;

  return (
    <button
      type="button"
      className="fixed inset-0 z-50 flex w-full flex-col items-center justify-center gap-4 bg-background/95 p-4 text-left backdrop-blur"
      onClick={onDone}
      aria-label="dismiss reveal"
    >
      <div aria-live="polite" className="text-center">
        <p className="text-sm text-muted">
          {result.callerName}
          {result.kind === "timeout-challenge" ? " (timer)" : ""} called{" "}
          {result.kind === "spot-on" ? "spot on" : "LIAR"} on {result.bidderName}&apos;s{" "}
          <strong className="text-foreground">
            {result.bid.quantity} × {result.bid.face}s
          </strong>
        </p>
        <p className="pop-in mt-2 text-3xl font-black">
          {result.actualCount} × {result.bid.face}s
          {wildOnes && result.bid.face !== 1 ? " (1s wild)" : ""}
        </p>
        <p className={`mt-1 text-lg font-bold ${result.callSucceeded ? "text-accent" : "text-danger"}`}>
          {verdict}
        </p>
      </div>

      <div className="flex max-h-[50vh] w-full max-w-md flex-col gap-2 overflow-y-auto">
        {Object.entries(result.revealedDice).map(([playerId, dice], idx) => (
          <div
            key={playerId}
            className="fade-up flex items-center justify-between rounded-xl border border-edge bg-surface px-3 py-2"
            style={{ animationDelay: `${idx * 120}ms` }}
          >
            <span className="text-sm font-medium">{nameOf(playerId)}</span>
            <span className="flex gap-1">
              {dice.map((d, i) => (
                <Die key={i} face={d} size={32} highlight={matches(d)} />
              ))}
            </span>
          </div>
        ))}
      </div>

      {result.eliminatedNames.length > 0 && (
        <p className="text-lg font-bold text-danger" aria-live="polite">
          {result.eliminatedNames.join(", ")} {result.eliminatedNames.length > 1 ? "are" : "is"} out! 🎲💀
        </p>
      )}
      <p className="text-xs text-muted">tap to continue</p>
    </button>
  );
}
