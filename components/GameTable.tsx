"use client";

// The game screen: opponents on top, the current bid huge in the middle,
// your dice and actions in the bottom thumb zone (spec §4).

import { useEffect, useRef, useState } from "react";
import { totalDiceInPlay } from "@/lib/game/logic";
import type { RoomPublic } from "@/lib/game/types";
import { BidControls } from "./BidControls";
import { Die } from "./Die";
import { PlayerChips } from "./PlayerChips";
import { RevealOverlay } from "./RevealOverlay";

function useCountdown(deadline: number | null): number | null {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    if (deadline === null) {
      setLeft(null);
      return;
    }
    const tick = () => setLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 250);
    return () => clearInterval(t);
  }, [deadline]);
  return left;
}

export function GameTable({
  room,
  myPlayerId,
  myDice,
  busy,
  onBid,
  onChallenge,
  onSpotOn,
  onRematch,
}: {
  room: RoomPublic;
  myPlayerId: string | null;
  myDice: number[];
  busy: boolean;
  onBid: (quantity: number, face: number) => void;
  onChallenge: () => void;
  onSpotOn: () => void;
  onRematch: () => void;
}) {
  const me = room.players.find((p) => p.id === myPlayerId);
  const isMyTurn = room.currentTurn === myPlayerId && room.status === "playing";
  const turnPlayer = room.players.find((p) => p.id === room.currentTurn);
  const bidder = room.currentBid
    ? room.players.find((p) => p.id === room.currentBid!.playerId)
    : null;
  const secondsLeft = useCountdown(room.turnDeadline);
  const [showHistory, setShowHistory] = useState(false);

  // Reveal playback: when a new result lands, show the overlay before the
  // fresh round (which the server has already dealt underneath).
  const [reveal, setReveal] = useState<RoomPublic["lastResult"]>(null);
  const seenReveal = useRef<number | null>(null); // null = first snapshot not seen yet
  useEffect(() => {
    const r = room.lastResult;
    if (seenReveal.current === null) {
      // Don't replay a reveal that happened before we (re)loaded.
      seenReveal.current = r?.roundNumber ?? 0;
      return;
    }
    if (!r) {
      seenReveal.current = 0; // new game (start/rematch) resets the counter
      return;
    }
    if (r.roundNumber > seenReveal.current) {
      seenReveal.current = r.roundNumber;
      setReveal(r);
    }
  }, [room.lastResult]);

  // Haptic + announcement on your turn.
  const wasMyTurn = useRef(false);
  useEffect(() => {
    if (isMyTurn && !wasMyTurn.current) navigator.vibrate?.(60);
    wasMyTurn.current = isMyTurn;
  }, [isMyTurn]);

  // Wake lock while the game is active.
  useEffect(() => {
    if (room.status !== "playing") return;
    let lock: { release(): Promise<void> } | null = null;
    const acquire = () =>
      (navigator as Navigator & { wakeLock?: { request(t: string): Promise<never> } }).wakeLock
        ?.request("screen")
        .then((l: { release(): Promise<void> }) => (lock = l))
        .catch(() => {});
    acquire();
    const onVisible = () => {
      if (document.visibilityState === "visible") acquire();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      lock?.release().catch(() => {});
    };
  }, [room.status]);

  const maxQuantity = totalDiceInPlay(room.players);
  const spectating = !me || me.isSpectator || (me.diceCount === 0 && room.status === "playing");
  const gameOver = room.status === "finished";
  const winner = room.players.find((p) => p.id === room.winnerId);

  return (
    <div className="flex flex-1 flex-col">
      <PlayerChips
        players={room.players}
        currentTurn={room.currentTurn}
        myPlayerId={myPlayerId}
        startingDice={room.settings.startingDice}
      />

      {/* Middle: the bid */}
      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-4 text-center">
        {gameOver ? (
          <div className="pop-in flex flex-col items-center gap-3">
            <p className="text-5xl">🏆</p>
            <p className="text-3xl font-black">{winner?.name ?? "Someone"} wins!</p>
            <ul className="text-sm text-muted">
              {room.players
                .filter((p) => !p.isSpectator)
                .sort((a, b) => b.diceCount - a.diceCount)
                .map((p, i) => (
                  <li key={p.id}>
                    {i + 1}. {p.name} — {p.diceCount} {p.diceCount === 1 ? "die" : "dice"}
                  </li>
                ))}
            </ul>
            <button
              type="button"
              className="mt-2 h-14 rounded-2xl bg-accent px-8 text-lg font-bold text-background active:bg-accent-dim disabled:opacity-40"
              disabled={busy}
              onClick={onRematch}
            >
              Rematch
            </button>
          </div>
        ) : (
          <>
            <p className="text-xs uppercase tracking-widest text-muted">
              Round {room.roundNumber} · {maxQuantity} dice in play
            </p>
            {room.currentBid ? (
              <div className="pop-in flex items-center gap-3" key={`${room.currentBid.quantity}-${room.currentBid.face}`}>
                <span className="text-6xl font-black tabular-nums">{room.currentBid.quantity}</span>
                <span className="text-3xl text-muted">×</span>
                <Die face={room.currentBid.face} size={64} />
              </div>
            ) : (
              <p className="text-2xl font-bold text-muted">No bid yet</p>
            )}
            {bidder && <p className="text-sm text-muted">bid by {bidder.name}</p>}
            <p aria-live="polite" className="mt-1 text-base font-semibold text-gold">
              {isMyTurn
                ? "Your turn"
                : turnPlayer
                  ? `Waiting for ${turnPlayer.name}…`
                  : ""}
              {secondsLeft !== null && room.status === "playing" ? ` · ${secondsLeft}s` : ""}
            </p>
            {room.bids.length > 0 && (
              <button
                type="button"
                className="text-xs text-muted underline underline-offset-4"
                onClick={() => setShowHistory(true)}
              >
                bid history ({room.bids.length})
              </button>
            )}
          </>
        )}
      </div>

      {/* Bottom: your tray */}
      <div className="border-t border-edge bg-surface p-4 pb-6">
        {spectating ? (
          <p className="text-center text-sm text-muted" aria-live="polite">
            {me && me.diceCount === 0 && !me.isSpectator
              ? "You're out — spectating until the rematch 🎲💀"
              : "Spectating — you'll be dealt in on the next rematch"}
          </p>
        ) : (
          <>
            <div className="mb-3 flex justify-center gap-2" aria-label="your dice">
              {myDice.map((d, i) => (
                <Die
                  key={`${room.roundNumber}-${i}`}
                  face={d}
                  size={48}
                  wild={room.settings.wildOnes && d === 1}
                  shake
                />
              ))}
            </div>
            {gameOver ? null : isMyTurn ? (
              <BidControls
                currentBid={room.currentBid}
                settings={room.settings}
                maxQuantity={maxQuantity}
                canChallenge={room.currentBid !== null}
                busy={busy}
                onBid={onBid}
                onChallenge={onChallenge}
                onSpotOn={onSpotOn}
              />
            ) : (
              <p className="text-center text-sm text-muted" aria-live="polite">
                {turnPlayer ? `Waiting for ${turnPlayer.name}…` : "Waiting…"}
              </p>
            )}
          </>
        )}
      </div>

      {/* Bid history bottom sheet */}
      {showHistory && (
        <button
          type="button"
          className="fixed inset-0 z-40 flex flex-col justify-end bg-background/60"
          onClick={() => setShowHistory(false)}
          aria-label="close bid history"
        >
          <div className="max-h-[60vh] overflow-y-auto rounded-t-2xl border-t border-edge bg-surface p-4 text-left">
            <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">
              Round {room.roundNumber} bids
            </h3>
            <ul className="divide-y divide-edge">
              {room.bids.map((b, i) => (
                <li key={i} className="flex justify-between py-2 text-sm">
                  <span>{b.playerName}</span>
                  <span className="font-semibold tabular-nums">
                    {b.quantity} × {b.face}s
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </button>
      )}

      {reveal && (
        <RevealOverlay
          result={reveal}
          players={room.players}
          wildOnes={room.settings.wildOnes}
          onDone={() => setReveal(null)}
        />
      )}
    </div>
  );
}
