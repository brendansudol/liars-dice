// Shared game types — used by the server engine, API handlers, and client UI.

export type RoomStatus = "lobby" | "playing" | "finished";

export interface RoomSettings {
  startingDice: number; // 3–6
  wildOnes: boolean; // 1s count toward any bid face; bidding on 1s disallowed
  spotOn: boolean; // exact-call action enabled
  turnTimerSeconds: 0 | 30 | 60; // 0 = off
  maxPlayers: number; // 2–8
}

export const DEFAULT_SETTINGS: RoomSettings = {
  startingDice: 5,
  wildOnes: true,
  spotOn: false,
  turnTimerSeconds: 0,
  maxPlayers: 8,
};

export interface Bid {
  quantity: number;
  face: number; // 1–6
  playerId: string;
}

export interface BidRecord extends Bid {
  playerName: string;
}

export interface PlayerPublic {
  id: string;
  name: string;
  seat: number;
  diceCount: number;
  isHost: boolean;
  isSpectator: boolean;
  connected: boolean;
}

export type RevealKind = "challenge" | "spot-on" | "timeout-challenge";

export interface RevealResult {
  kind: RevealKind;
  roundNumber: number;
  bid: Bid;
  bidderName: string;
  callerId: string;
  callerName: string;
  actualCount: number;
  /** For challenge: true = bid held up (challenger loses). For spot-on: true = exact (everyone else loses). */
  callSucceeded: boolean;
  loserIds: string[];
  loserNames: string[];
  /** playerId → dice, for every player who held dice this round */
  revealedDice: Record<string, number[]>;
  eliminatedIds: string[];
  eliminatedNames: string[];
  winnerId: string | null;
  winnerName: string | null;
}

export interface RoomPublic {
  code: string;
  status: RoomStatus;
  settings: RoomSettings;
  roundNumber: number;
  currentTurn: string | null; // player id
  currentBid: Bid | null;
  bids: BidRecord[]; // current round history
  lastResult: RevealResult | null;
  turnDeadline: number | null; // epoch ms
  version: number;
  players: PlayerPublic[];
  winnerId: string | null;
}

/** Public room state plus the caller's private view. */
export interface RoomSync {
  room: RoomPublic;
  me: { playerId: string; dice: number[] } | null;
}

export type GameError =
  | "ROOM_NOT_FOUND"
  | "ROOM_FULL"
  | "NOT_IN_ROOM"
  | "NOT_HOST"
  | "NOT_YOUR_TURN"
  | "BID_TOO_LOW"
  | "BID_INVALID"
  | "BID_FACE_WILD"
  | "NO_BID_TO_CALL"
  | "CANNOT_CALL_OWN_BID"
  | "SPOT_ON_DISABLED"
  | "WRONG_STATUS"
  | "NOT_ENOUGH_PLAYERS"
  | "STALE_VERSION"
  | "NAME_REQUIRED"
  | "SPECTATOR";
