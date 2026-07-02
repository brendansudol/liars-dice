// Shared plumbing for Route Handlers: auth resolution, error mapping, and the
// standard "mutate → bump → broadcast → respond with fresh state" cycle.

import { NextResponse } from "next/server";
import type { GameError, RoomSync } from "@/lib/game/types";
import { applyLazyRules, EngineError, findPlayerByToken, toPublic, type Room } from "./engine";
import { getRoom, notifyRoom } from "./store";
import { hashToken, tokenFromRequest } from "./token";

const ERROR_STATUS: Partial<Record<GameError, number>> = {
  ROOM_NOT_FOUND: 404,
  NOT_IN_ROOM: 403,
  NOT_HOST: 403,
  SPECTATOR: 403,
  NOT_YOUR_TURN: 409,
  STALE_VERSION: 409,
  WRONG_STATUS: 409,
  ROOM_FULL: 409,
  NOT_ENOUGH_PLAYERS: 409,
};

export function errorResponse(code: GameError): NextResponse {
  return NextResponse.json({ error: code }, { status: ERROR_STATUS[code] ?? 400 });
}

export function syncFor(room: Room, tokenHash: string | null): RoomSync {
  const me = tokenHash ? findPlayerByToken(room, tokenHash) : null;
  return {
    room: toPublic(room),
    me: me ? { playerId: me.id, dice: room.dice[me.id] ?? [] } : null,
  };
}

/**
 * Resolve room + caller, apply lazy rules (turn timeout, host transfer), run
 * the action, broadcast, and reply with the caller's fresh sync. This is the
 * single write path — the in-memory analogue of the spec's "one Postgres RPC
 * per action" rule. Node's single-threaded event loop makes each action
 * atomic; the version check handles double-taps and racing players.
 */
export async function withRoomAction(
  req: Request,
  code: string,
  action: (room: Room, tokenHash: string) => void | Promise<void>,
): Promise<NextResponse> {
  const token = tokenFromRequest(req);
  if (!token) return errorResponse("NOT_IN_ROOM");
  const tokenHash = hashToken(token);

  const room = getRoom(code);
  if (!room) return errorResponse("ROOM_NOT_FOUND");

  const lazyChanged = applyLazyRules(room);
  try {
    await action(room, tokenHash);
  } catch (err) {
    if (lazyChanged) notifyRoom(room.code);
    if (err instanceof EngineError) return errorResponse(err.code);
    throw err;
  }
  notifyRoom(room.code);
  return NextResponse.json(syncFor(room, tokenHash));
}
