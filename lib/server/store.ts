// In-memory room store with change notification (powers the SSE realtime feed).
//
// This fills the role Supabase Postgres + Realtime play in the production
// architecture (see spec.md §5/§7 and supabase/migrations/). The interface is
// deliberately narrow so a Postgres-backed implementation can drop in: get a
// room, mutate it under a lock, notify subscribers.

import { createRoom, randomRoomCode, type Room } from "./engine";

type Listener = () => void;

interface StoreState {
  rooms: Map<string, Room>;
  listeners: Map<string, Set<Listener>>;
}

// Survive Next.js dev-mode module reloads by stashing on globalThis.
const globalStore = globalThis as unknown as { __liarsDiceStore?: StoreState };

function state(): StoreState {
  if (!globalStore.__liarsDiceStore) {
    globalStore.__liarsDiceStore = { rooms: new Map(), listeners: new Map() };
  }
  return globalStore.__liarsDiceStore;
}

const ROOM_TTL_MS = 24 * 60 * 60 * 1000;

function sweepExpired() {
  const { rooms } = state();
  const now = Date.now();
  for (const [code, room] of rooms) {
    if (now - room.lastActionAt > ROOM_TTL_MS) rooms.delete(code);
  }
}

export function createNewRoom(): Room {
  sweepExpired();
  const { rooms } = state();
  let code = randomRoomCode();
  while (rooms.has(code)) code = randomRoomCode();
  const room = createRoom(crypto.randomUUID(), code);
  rooms.set(code, room);
  return room;
}

export function getRoom(code: string): Room | null {
  return state().rooms.get(code.toUpperCase()) ?? null;
}

/** Notify all subscribers that a room's public state changed. */
export function notifyRoom(code: string): void {
  const listeners = state().listeners.get(code.toUpperCase());
  if (!listeners) return;
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // A broken subscriber must not break the rest.
    }
  }
}

export function subscribeRoom(code: string, listener: Listener): () => void {
  const key = code.toUpperCase();
  const { listeners } = state();
  if (!listeners.has(key)) listeners.set(key, new Set());
  listeners.get(key)!.add(listener);
  return () => {
    const set = listeners.get(key);
    set?.delete(listener);
    if (set && set.size === 0) listeners.delete(key);
  };
}
