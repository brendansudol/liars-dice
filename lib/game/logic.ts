// Pure game logic — no I/O. Runs on the server for authoritative decisions
// and on the client for optimistic checks (e.g. disabling illegal bids).

import type { Bid, PlayerPublic, RoomSettings } from "./types";

/** Total dice still in play across non-spectator players. */
export function totalDiceInPlay(players: { diceCount: number; isSpectator: boolean }[]): number {
  return players.reduce((n, p) => (p.isSpectator ? n : n + p.diceCount), 0);
}

/**
 * Is `next` a legal bid given the current bid?
 * Returns null if legal, or an error code.
 */
export function validateBid(
  prev: Pick<Bid, "quantity" | "face"> | null,
  next: { quantity: number; face: number },
  settings: Pick<RoomSettings, "wildOnes">,
  maxQuantity: number,
): "BID_INVALID" | "BID_FACE_WILD" | "BID_TOO_LOW" | null {
  if (
    !Number.isInteger(next.quantity) ||
    !Number.isInteger(next.face) ||
    next.quantity < 1 ||
    next.quantity > maxQuantity ||
    next.face < 1 ||
    next.face > 6
  ) {
    return "BID_INVALID";
  }
  if (settings.wildOnes && next.face === 1) return "BID_FACE_WILD";
  if (prev === null) return null; // first bid of the round: anything legal
  const higher =
    next.quantity > prev.quantity || (next.quantity === prev.quantity && next.face > prev.face);
  return higher ? null : "BID_TOO_LOW";
}

/** Count dice showing `face` across all hands, counting 1s as wild when enabled. */
export function countFace(
  hands: number[][],
  face: number,
  wildOnes: boolean,
): number {
  let count = 0;
  for (const hand of hands) {
    for (const die of hand) {
      if (die === face || (wildOnes && die === 1 && face !== 1)) count++;
    }
  }
  return count;
}

/** On a challenge: who loses a die? */
export function adjudicateChallenge(
  bidQuantity: number,
  actualCount: number,
): "challenger" | "bidder" {
  return actualCount >= bidQuantity ? "challenger" : "bidder";
}

/** On a spot-on call: true = exactly right (everyone else loses a die). */
export function adjudicateSpotOn(bidQuantity: number, actualCount: number): boolean {
  return actualCount === bidQuantity;
}

type Seated = Pick<PlayerPublic, "id" | "seat" | "diceCount" | "isSpectator">;

function alivePlayers(players: Seated[]): Seated[] {
  return players
    .filter((p) => !p.isSpectator && p.diceCount > 0)
    .sort((a, b) => a.seat - b.seat);
}

/** Next player clockwise (by seat) from `fromId` who still has dice. */
export function nextAlivePlayer(players: Seated[], fromId: string): string | null {
  const from = players.find((p) => p.id === fromId);
  if (!from) return null;
  const alive = alivePlayers(players);
  if (alive.length === 0) return null;
  // First alive player with seat > from.seat, wrapping around.
  const after = alive.find((p) => p.seat > from.seat) ?? alive[0];
  return after.id;
}

/**
 * Who opens the next round: the player who lost a die, or if they were
 * eliminated, the next surviving player clockwise from their seat.
 */
export function nextOpener(players: Seated[], loserId: string): string | null {
  const loser = players.find((p) => p.id === loserId);
  if (!loser) return null;
  if (loser.diceCount > 0 && !loser.isSpectator) return loser.id;
  return nextAlivePlayer(players, loserId);
}

/** The game is over when one or zero players still hold dice. */
export function findWinner(players: Seated[]): string | null {
  const alive = alivePlayers(players);
  return alive.length === 1 ? alive[0].id : null;
}

/** Minimal legal auto-bid used when a turn timer expires with no bid on the table. */
export function minimalAutoBid(settings: Pick<RoomSettings, "wildOnes">): {
  quantity: number;
  face: number;
} {
  return { quantity: 1, face: settings.wildOnes ? 2 : 1 };
}

/** Roll `n` dice using the provided RNG (defaults to Math.random). */
export function rollDice(n: number, rng: () => number = Math.random): number[] {
  return Array.from({ length: n }, () => 1 + Math.floor(rng() * 6));
}
