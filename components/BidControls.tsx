"use client";

// Bottom action area on your turn: quantity stepper, face selector, Bid,
// LIAR! (confirm-on-tap), and Spot on when enabled.

import { useEffect, useState } from "react";
import { validateBid } from "@/lib/game/logic";
import type { Bid, RoomSettings } from "@/lib/game/types";

export function BidControls({
  currentBid,
  settings,
  maxQuantity,
  canChallenge,
  busy,
  onBid,
  onChallenge,
  onSpotOn,
}: {
  currentBid: Bid | null;
  settings: RoomSettings;
  maxQuantity: number;
  canChallenge: boolean;
  busy: boolean;
  onBid: (quantity: number, face: number) => void;
  onChallenge: () => void;
  onSpotOn: () => void;
}) {
  const minFace = settings.wildOnes ? 2 : 1;
  // Default proposal: the lowest legal raise over the current bid.
  const defaultBid = () => {
    if (!currentBid) return { quantity: 1, face: minFace };
    if (currentBid.face < 6) return { quantity: currentBid.quantity, face: currentBid.face + 1 };
    return { quantity: Math.min(currentBid.quantity + 1, maxQuantity), face: minFace };
  };
  const [quantity, setQuantity] = useState(defaultBid().quantity);
  const [face, setFace] = useState(defaultBid().face);
  const [confirmLiar, setConfirmLiar] = useState(false);

  // Re-propose whenever the bid on the table changes.
  const bidKey = currentBid ? `${currentBid.quantity}-${currentBid.face}` : "none";
  useEffect(() => {
    const d = defaultBid();
    setQuantity(d.quantity);
    setFace(d.face);
    setConfirmLiar(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bidKey]);

  useEffect(() => {
    if (!confirmLiar) return;
    const t = setTimeout(() => setConfirmLiar(false), 3000);
    return () => clearTimeout(t);
  }, [confirmLiar]);

  const bidError = validateBid(currentBid, { quantity, face }, settings, maxQuantity);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-2" aria-label="bid quantity">
          <button
            type="button"
            aria-label="decrease quantity"
            className="h-11 w-11 rounded-xl border border-edge bg-raised text-xl font-bold active:bg-surface disabled:opacity-30"
            disabled={quantity <= 1}
            onClick={() => setQuantity((q) => Math.max(1, q - 1))}
          >
            −
          </button>
          <span className="w-10 text-center text-3xl font-bold tabular-nums" aria-live="polite">
            {quantity}
          </span>
          <button
            type="button"
            aria-label="increase quantity"
            className="h-11 w-11 rounded-xl border border-edge bg-raised text-xl font-bold active:bg-surface disabled:opacity-30"
            disabled={quantity >= maxQuantity}
            onClick={() => setQuantity((q) => Math.min(maxQuantity, q + 1))}
          >
            +
          </button>
        </div>
        <div className="flex gap-1" role="radiogroup" aria-label="bid face">
          {[1, 2, 3, 4, 5, 6].map((f) => {
            const disabled = settings.wildOnes && f === 1;
            return (
              <button
                key={f}
                type="button"
                role="radio"
                aria-checked={face === f}
                aria-label={`face ${f}${disabled ? " (wild, cannot bid)" : ""}`}
                disabled={disabled}
                className={`h-11 w-9 rounded-lg border text-lg font-semibold ${
                  face === f ? "border-gold bg-gold/20 text-gold" : "border-edge bg-raised"
                } disabled:opacity-25`}
                onClick={() => setFace(f)}
              >
                {f}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          className="h-14 flex-1 rounded-2xl bg-accent text-lg font-bold text-background active:bg-accent-dim disabled:opacity-40"
          disabled={busy || bidError !== null}
          onClick={() => onBid(quantity, face)}
        >
          {bidError === "BID_TOO_LOW" ? "Bid too low" : "Bid"}
        </button>
        {canChallenge && (
          <button
            type="button"
            className={`h-14 flex-1 rounded-2xl text-lg font-black tracking-wide ${
              confirmLiar ? "bg-danger text-white" : "border-2 border-danger text-danger"
            } disabled:opacity-40`}
            disabled={busy}
            onClick={() => {
              if (confirmLiar) {
                setConfirmLiar(false);
                onChallenge();
              } else {
                setConfirmLiar(true);
              }
            }}
          >
            {confirmLiar ? "SURE? TAP AGAIN" : "LIAR!"}
          </button>
        )}
      </div>
      {canChallenge && settings.spotOn && (
        <button
          type="button"
          className="h-11 rounded-xl border border-gold/60 text-sm font-semibold text-gold disabled:opacity-40"
          disabled={busy}
          onClick={onSpotOn}
        >
          Spot on — the bid is exactly right
        </button>
      )}
    </div>
  );
}
