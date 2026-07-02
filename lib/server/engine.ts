// Server-side game engine. Every public function takes a Room, validates the
// action against current state, and mutates it (callers hold the store lock).
// Clients never touch this — it runs only in Route Handlers.

import {
  adjudicateChallenge,
  adjudicateSpotOn,
  countFace,
  findWinner,
  minimalAutoBid,
  nextAlivePlayer,
  nextOpener,
  rollDice,
  totalDiceInPlay,
  validateBid,
} from "@/lib/game/logic";
import {
  DEFAULT_SETTINGS,
  type Bid,
  type BidRecord,
  type GameError,
  type RevealKind,
  type RevealResult,
  type RoomPublic,
  type RoomSettings,
  type RoomStatus,
} from "@/lib/game/types";

export interface ServerPlayer {
  id: string;
  name: string;
  seat: number;
  tokenHash: string;
  diceCount: number;
  isHost: boolean;
  isSpectator: boolean;
  connected: boolean;
  disconnectedAt: number | null;
}

export interface Room {
  id: string;
  code: string;
  status: RoomStatus;
  settings: RoomSettings;
  roundNumber: number;
  currentTurn: string | null;
  currentBid: Bid | null;
  bids: BidRecord[];
  lastResult: RevealResult | null;
  turnDeadline: number | null;
  version: number;
  createdAt: number;
  lastActionAt: number;
  players: ServerPlayer[];
  dice: Record<string, number[]>; // 🔒 secret — never serialized to clients wholesale
  winnerId: string | null;
}

export class EngineError extends Error {
  constructor(public code: GameError) {
    super(code);
  }
}

function fail(code: GameError): never {
  throw new EngineError(code);
}

const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ2345"; // 28 symbols, no 0/O/1/I

export function randomRoomCode(rng: () => number = Math.random): string {
  return Array.from(
    { length: 4 },
    () => ROOM_CODE_ALPHABET[Math.floor(rng() * ROOM_CODE_ALPHABET.length)],
  ).join("");
}

export function createRoom(id: string, code: string): Room {
  const now = Date.now();
  return {
    id,
    code,
    status: "lobby",
    settings: { ...DEFAULT_SETTINGS },
    roundNumber: 0,
    currentTurn: null,
    currentBid: null,
    bids: [],
    lastResult: null,
    turnDeadline: null,
    version: 0,
    createdAt: now,
    lastActionAt: now,
    players: [],
    dice: {},
    winnerId: null,
  };
}

function touch(room: Room) {
  room.version += 1;
  room.lastActionAt = Date.now();
}

export function toPublic(room: Room): RoomPublic {
  return {
    code: room.code,
    status: room.status,
    settings: room.settings,
    roundNumber: room.roundNumber,
    currentTurn: room.currentTurn,
    currentBid: room.currentBid,
    bids: room.bids,
    lastResult: room.lastResult,
    turnDeadline: room.turnDeadline,
    version: room.version,
    winnerId: room.winnerId,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      seat: p.seat,
      diceCount: p.diceCount,
      isHost: p.isHost,
      isSpectator: p.isSpectator,
      connected: p.connected,
    })),
  };
}

export function findPlayerByToken(room: Room, tokenHash: string): ServerPlayer | null {
  return room.players.find((p) => p.tokenHash === tokenHash) ?? null;
}

function requirePlayer(room: Room, tokenHash: string): ServerPlayer {
  return findPlayerByToken(room, tokenHash) ?? fail("NOT_IN_ROOM");
}

function requireHost(room: Room, tokenHash: string): ServerPlayer {
  const player = requirePlayer(room, tokenHash);
  if (!player.isHost) fail("NOT_HOST");
  return player;
}

function uniqueName(room: Room, rawName: string): string {
  const base = rawName.trim().slice(0, 24);
  if (!base) fail("NAME_REQUIRED");
  let name = base;
  for (let n = 2; room.players.some((p) => p.name === name); n++) {
    name = `${base} ${n}`;
  }
  return name;
}

/** Join a room, or rejoin if this token already has a seat. */
export function joinRoom(
  room: Room,
  tokenHash: string,
  rawName: string,
  playerId: string,
): ServerPlayer {
  const existing = findPlayerByToken(room, tokenHash);
  if (existing) return existing; // rejoin: same seat, no state change

  const activePlayers = room.players.filter((p) => !p.isSpectator);
  const asSpectator = room.status !== "lobby";
  if (!asSpectator && activePlayers.length >= room.settings.maxPlayers) fail("ROOM_FULL");

  const player: ServerPlayer = {
    id: playerId,
    name: uniqueName(room, rawName),
    seat: room.players.length ? Math.max(...room.players.map((p) => p.seat)) + 1 : 0,
    tokenHash,
    diceCount: 0,
    isHost: room.players.length === 0,
    isSpectator: asSpectator,
    connected: true,
    disconnectedAt: null,
  };
  room.players.push(player);
  touch(room);
  return player;
}

export function updateSettings(
  room: Room,
  tokenHash: string,
  patch: Partial<RoomSettings>,
): void {
  requireHost(room, tokenHash);
  if (room.status !== "lobby") fail("WRONG_STATUS");

  const s = { ...room.settings };
  if (patch.startingDice !== undefined) {
    if (![3, 4, 5, 6].includes(patch.startingDice)) fail("BID_INVALID");
    s.startingDice = patch.startingDice;
  }
  if (patch.wildOnes !== undefined) s.wildOnes = Boolean(patch.wildOnes);
  if (patch.spotOn !== undefined) s.spotOn = Boolean(patch.spotOn);
  if (patch.turnTimerSeconds !== undefined) {
    if (![0, 30, 60].includes(patch.turnTimerSeconds)) fail("BID_INVALID");
    s.turnTimerSeconds = patch.turnTimerSeconds;
  }
  if (patch.maxPlayers !== undefined) {
    if (!Number.isInteger(patch.maxPlayers) || patch.maxPlayers < 2 || patch.maxPlayers > 8) {
      fail("BID_INVALID");
    }
    if (room.players.filter((p) => !p.isSpectator).length > patch.maxPlayers) fail("ROOM_FULL");
    s.maxPlayers = patch.maxPlayers;
  }
  room.settings = s;
  touch(room);
}

function dealRound(room: Room, openerId: string) {
  room.roundNumber += 1;
  room.currentBid = null;
  room.bids = [];
  room.currentTurn = openerId;
  room.dice = {};
  for (const p of room.players) {
    if (!p.isSpectator && p.diceCount > 0) {
      room.dice[p.id] = rollDice(p.diceCount).sort((a, b) => a - b);
    }
  }
  armTurnTimer(room);
}

function armTurnTimer(room: Room) {
  room.turnDeadline = room.settings.turnTimerSeconds
    ? Date.now() + room.settings.turnTimerSeconds * 1000
    : null;
}

export function startGame(room: Room, tokenHash: string): void {
  requireHost(room, tokenHash);
  if (room.status !== "lobby") fail("WRONG_STATUS");
  const active = room.players.filter((p) => !p.isSpectator);
  if (active.length < 2) fail("NOT_ENOUGH_PLAYERS");

  room.status = "playing";
  room.winnerId = null;
  room.lastResult = null;
  room.roundNumber = 0;
  for (const p of active) p.diceCount = room.settings.startingDice;
  const opener = active.slice().sort((a, b) => a.seat - b.seat)[0];
  dealRound(room, opener.id);
  touch(room);
}

function requireTurn(room: Room, tokenHash: string): ServerPlayer {
  if (room.status !== "playing") fail("WRONG_STATUS");
  const player = requirePlayer(room, tokenHash);
  if (player.isSpectator) fail("SPECTATOR");
  if (room.currentTurn !== player.id) fail("NOT_YOUR_TURN");
  return player;
}

export function placeBid(
  room: Room,
  tokenHash: string,
  quantity: number,
  face: number,
  expectedVersion?: number,
): void {
  if (expectedVersion !== undefined && expectedVersion !== room.version) fail("STALE_VERSION");
  const player = requireTurn(room, tokenHash);
  applyBid(room, player, quantity, face);
  touch(room);
}

function applyBid(room: Room, player: ServerPlayer, quantity: number, face: number) {
  const err = validateBid(
    room.currentBid,
    { quantity, face },
    room.settings,
    totalDiceInPlay(room.players),
  );
  if (err) fail(err);
  room.currentBid = { quantity, face, playerId: player.id };
  room.bids.push({ quantity, face, playerId: player.id, playerName: player.name });
  room.currentTurn = nextAlivePlayer(room.players, player.id);
  armTurnTimer(room);
}

/**
 * Resolve a reveal (challenge or spot-on): decrement dice, handle elimination
 * and win, store the reveal payload, and deal the next round immediately.
 */
function resolveReveal(
  room: Room,
  kind: RevealKind,
  caller: ServerPlayer,
  loserIds: string[],
  actualCount: number,
  callSucceeded: boolean,
) {
  const bid = room.currentBid!;
  const bidder = room.players.find((p) => p.id === bid.playerId)!;
  const revealedDice = { ...room.dice };

  const eliminated: ServerPlayer[] = [];
  for (const id of loserIds) {
    const p = room.players.find((pl) => pl.id === id)!;
    p.diceCount -= 1;
    if (p.diceCount === 0) eliminated.push(p);
  }

  const winnerId = findWinner(room.players);
  const winner = winnerId ? room.players.find((p) => p.id === winnerId)! : null;
  const byId = (id: string) => room.players.find((p) => p.id === id)!;

  room.lastResult = {
    kind,
    roundNumber: room.roundNumber,
    bid,
    bidderName: bidder.name,
    callerId: caller.id,
    callerName: caller.name,
    actualCount,
    callSucceeded,
    loserIds,
    loserNames: loserIds.map((id) => byId(id).name),
    revealedDice,
    eliminatedIds: eliminated.map((p) => p.id),
    eliminatedNames: eliminated.map((p) => p.name),
    winnerId,
    winnerName: winner?.name ?? null,
  };

  if (winnerId) {
    room.status = "finished";
    room.winnerId = winnerId;
    room.currentTurn = null;
    room.currentBid = null;
    room.turnDeadline = null;
    room.dice = {};
  } else {
    // Primary loser (first in the list) opens the next round.
    const opener = nextOpener(room.players, loserIds[0])!;
    dealRound(room, opener);
  }
}

export function challenge(
  room: Room,
  tokenHash: string,
  expectedVersion?: number,
): void {
  if (expectedVersion !== undefined && expectedVersion !== room.version) fail("STALE_VERSION");
  const player = requireTurn(room, tokenHash);
  applyChallenge(room, player, "challenge");
  touch(room);
}

function applyChallenge(room: Room, caller: ServerPlayer, kind: RevealKind) {
  const bid = room.currentBid;
  if (!bid) fail("NO_BID_TO_CALL");
  if (bid.playerId === caller.id) fail("CANNOT_CALL_OWN_BID");

  const actual = countFace(Object.values(room.dice), bid.face, room.settings.wildOnes);
  const loser = adjudicateChallenge(bid.quantity, actual);
  const loserId = loser === "challenger" ? caller.id : bid.playerId;
  resolveReveal(room, kind, caller, [loserId], actual, loser === "challenger");
}

export function spotOn(room: Room, tokenHash: string, expectedVersion?: number): void {
  if (expectedVersion !== undefined && expectedVersion !== room.version) fail("STALE_VERSION");
  if (!room.settings.spotOn) fail("SPOT_ON_DISABLED");
  const player = requireTurn(room, tokenHash);
  const bid = room.currentBid;
  if (!bid) fail("NO_BID_TO_CALL");
  if (bid.playerId === player.id) fail("CANNOT_CALL_OWN_BID");

  const actual = countFace(Object.values(room.dice), bid.face, room.settings.wildOnes);
  const exact = adjudicateSpotOn(bid.quantity, actual);
  const loserIds = exact
    ? room.players
        .filter((p) => !p.isSpectator && p.diceCount > 0 && p.id !== player.id)
        .sort((a, b) => a.seat - b.seat)
        .map((p) => p.id)
    : [player.id];
  resolveReveal(room, "spot-on", player, loserIds, actual, exact);
  touch(room);
}

export function rematch(room: Room, tokenHash: string): void {
  requirePlayer(room, tokenHash); // any seated player or spectator may trigger a rematch
  if (room.status !== "finished") fail("WRONG_STATUS");

  room.status = "playing";
  room.winnerId = null;
  room.lastResult = null;
  room.roundNumber = 0;
  // Deal spectators in, up to max players.
  for (const p of room.players.sort((a, b) => a.seat - b.seat)) {
    if (p.isSpectator && room.players.filter((q) => !q.isSpectator).length < room.settings.maxPlayers) {
      p.isSpectator = false;
    }
  }
  for (const p of room.players) {
    if (!p.isSpectator) p.diceCount = room.settings.startingDice;
  }
  const opener = room.players
    .filter((p) => !p.isSpectator)
    .sort((a, b) => a.seat - b.seat)[0];
  dealRound(room, opener.id);
  touch(room);
}

export function kickPlayer(room: Room, tokenHash: string, targetId: string): void {
  requireHost(room, tokenHash);
  const idx = room.players.findIndex((p) => p.id === targetId);
  if (idx === -1) fail("NOT_IN_ROOM");
  const target = room.players[idx];
  if (target.isHost) fail("BID_INVALID");
  // Mid-round kicks are only allowed while it's not resolving into weirdness:
  // spec allows lobby or between rounds; we also allow mid-round for
  // disconnected players, removing their dice from play.
  if (room.status === "playing" && !target.isSpectator) {
    delete room.dice[target.id];
    if (room.currentTurn === target.id) {
      room.currentTurn = nextAlivePlayer(room.players, target.id);
      armTurnTimer(room);
    }
    room.players.splice(idx, 1);
    // If their departure leaves a winner, finish the game.
    const winnerId = findWinner(room.players);
    if (winnerId) {
      room.status = "finished";
      room.winnerId = winnerId;
      room.currentTurn = null;
      room.currentBid = null;
      room.turnDeadline = null;
      room.dice = {};
    }
  } else {
    room.players.splice(idx, 1);
  }
  touch(room);
}

/** Host auto-transfer + lazy turn-timer enforcement. Called before serving any read/action. */
export function applyLazyRules(room: Room): boolean {
  let changed = false;

  // Turn timer expiry: minimal auto-bid if no bid exists, else auto-challenge.
  if (
    room.status === "playing" &&
    room.turnDeadline !== null &&
    Date.now() > room.turnDeadline &&
    room.currentTurn
  ) {
    const player = room.players.find((p) => p.id === room.currentTurn);
    if (player) {
      if (!room.currentBid) {
        const auto = minimalAutoBid(room.settings);
        applyBid(room, player, auto.quantity, auto.face);
      } else {
        applyChallenge(room, player, "timeout-challenge");
      }
      touch(room);
      changed = true;
    }
  }

  // Host transfer: after 60s of host absence, pass the crown to the
  // next-seated connected non-spectator.
  const host = room.players.find((p) => p.isHost);
  if (
    host &&
    !host.connected &&
    host.disconnectedAt !== null &&
    Date.now() - host.disconnectedAt > 60_000
  ) {
    const heir = room.players
      .filter((p) => p.connected && !p.isSpectator && p.id !== host.id)
      .sort((a, b) => a.seat - b.seat)[0];
    if (heir) {
      host.isHost = false;
      heir.isHost = true;
      touch(room);
      changed = true;
    }
  }

  return changed;
}
