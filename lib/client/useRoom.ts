"use client";

// Single hook owning all room state on the client: the SSE subscription,
// full-sync fetches (mount, focus, visibility, post-409), and actions.
// Realtime pushes are treated as cache-invalidation hints layered under
// authoritative GET syncs — missed events are harmless (spec §11).

import { useCallback, useEffect, useRef, useState } from "react";
import type { RoomPublic } from "@/lib/game/types";
import { api, ApiError } from "./api";
import { getDeviceToken } from "./identity";

export interface RoomState {
  room: RoomPublic | null;
  myPlayerId: string | null;
  myDice: number[];
  error: string | null;
  notFound: boolean;
}

export function useRoom(code: string) {
  const [state, setState] = useState<RoomState>({
    room: null,
    myPlayerId: null,
    myDice: [],
    error: null,
    notFound: false,
  });
  const [busy, setBusy] = useState(false);
  const versionRef = useRef(-1);

  const applySync = useCallback(
    (sync: { room: RoomPublic; me: { playerId: string; dice: number[] } | null }) => {
      versionRef.current = Math.max(versionRef.current, sync.room.version);
      setState((prev) => ({
        ...prev,
        room:
          prev.room && prev.room.version > sync.room.version ? prev.room : sync.room,
        myPlayerId: sync.me?.playerId ?? prev.myPlayerId,
        myDice: sync.me ? sync.me.dice : prev.myDice,
        error: null,
        notFound: false,
      }));
    },
    [],
  );

  const resync = useCallback(async () => {
    try {
      applySync(await api.sync(code));
    } catch (err) {
      if (err instanceof ApiError && err.code === "ROOM_NOT_FOUND") {
        setState((prev) => ({ ...prev, notFound: true }));
      }
    }
  }, [code, applySync]);

  // SSE subscription: public snapshots pushed on every change. A pushed
  // snapshot can't carry my dice, so when the round advances we follow up
  // with an authenticated sync.
  useEffect(() => {
    let source: EventSource | null = null;
    let closed = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let lastRound = -1;

    const connect = () => {
      if (closed) return;
      source = new EventSource(
        `/api/rooms/${code}/events?token=${encodeURIComponent(getDeviceToken())}`,
      );
      source.onmessage = (ev) => {
        const room = JSON.parse(ev.data) as RoomPublic;
        if (room.version < versionRef.current) return;
        versionRef.current = room.version;
        setState((prev) => ({ ...prev, room, notFound: false }));
        if (room.roundNumber !== lastRound) {
          lastRound = room.roundNumber;
          void resync(); // fetch my new dice for the new round
        }
      };
      source.onerror = () => {
        source?.close();
        if (!closed) retryTimer = setTimeout(connect, 2000);
      };
    };

    connect();
    void resync();

    const onVisible = () => {
      if (document.visibilityState === "visible") void resync();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);

    return () => {
      closed = true;
      if (retryTimer) clearTimeout(retryTimer);
      source?.close();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [code, resync]);

  // Turn timer: when a deadline passes, poke the server (it enforces lazily).
  const deadline = state.room?.turnDeadline ?? null;
  useEffect(() => {
    if (deadline === null) return;
    const ms = deadline - Date.now() + 250;
    const t = setTimeout(() => void resync(), Math.max(ms, 250));
    return () => clearTimeout(t);
  }, [deadline, resync]);

  /** Run a mutating action; on conflict (409-class errors), quietly re-sync. */
  const act = useCallback(
    async (fn: () => Promise<{ room: RoomPublic; me: { playerId: string; dice: number[] } | null }>) => {
      setBusy(true);
      try {
        applySync(await fn());
        return null;
      } catch (err) {
        if (err instanceof ApiError) {
          if (err.status === 409 || err.code === "STALE_VERSION") {
            void resync();
            return null; // races resolve silently (spec §11)
          }
          void resync();
          return err.code;
        }
        return "NETWORK";
      } finally {
        setBusy(false);
      }
    },
    [applySync, resync],
  );

  const version = state.room?.version ?? 0;

  return {
    ...state,
    busy,
    resync,
    join: (name: string) => act(() => api.join(code, name)),
    updateSettings: (patch: Parameters<typeof api.updateSettings>[1]) =>
      act(() => api.updateSettings(code, patch)),
    start: () => act(() => api.start(code)),
    bid: (quantity: number, face: number) => act(() => api.bid(code, quantity, face, version)),
    challenge: () => act(() => api.challenge(code, version)),
    spotOn: () => act(() => api.spotOn(code, version)),
    rematch: () => act(() => api.rematch(code)),
    kick: (playerId: string) => act(() => api.kick(code, playerId)),
  };
}
