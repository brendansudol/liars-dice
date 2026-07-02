// Thin fetch wrapper for the game API. Every call carries the device token.

import type { GameError, RoomSettings, RoomSync } from "@/lib/game/types";
import { getDeviceToken } from "./identity";

export class ApiError extends Error {
  constructor(
    public code: GameError | "NETWORK",
    public status: number,
  ) {
    super(code);
  }
}

async function call(path: string, method: string, body?: unknown): Promise<RoomSync> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: {
        Authorization: `Bearer ${getDeviceToken()}`,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError("NETWORK", 0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(data?.error ?? "NETWORK", res.status);
  return data as RoomSync;
}

export const api = {
  createRoom: (name: string) => call("/api/rooms", "POST", { name }),
  join: (code: string, name: string) => call(`/api/rooms/${code}/join`, "POST", { name }),
  sync: (code: string) => call(`/api/rooms/${code}`, "GET"),
  updateSettings: (code: string, patch: Partial<RoomSettings>) =>
    call(`/api/rooms/${code}/settings`, "PATCH", patch),
  start: (code: string) => call(`/api/rooms/${code}/start`, "POST"),
  bid: (code: string, quantity: number, face: number, version: number) =>
    call(`/api/rooms/${code}/bid`, "POST", { quantity, face, version }),
  challenge: (code: string, version: number) =>
    call(`/api/rooms/${code}/challenge`, "POST", { version }),
  spotOn: (code: string, version: number) =>
    call(`/api/rooms/${code}/spot-on`, "POST", { version }),
  rematch: (code: string) => call(`/api/rooms/${code}/rematch`, "POST"),
  kick: (code: string, playerId: string) =>
    call(`/api/rooms/${code}/kick`, "POST", { playerId }),
};
