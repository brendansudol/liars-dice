"use client";

// Room page: name prompt (if not yet seated) → lobby → game table.

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { getSavedName, saveName } from "@/lib/client/identity";
import { useRoom } from "@/lib/client/useRoom";
import { GameTable } from "@/components/GameTable";
import { Lobby } from "@/components/Lobby";

export default function RoomPage({ params }: { params: Promise<{ code: string }> }) {
  const { code: rawCode } = use(params);
  const code = rawCode.toUpperCase();
  const roomState = useRoom(code);
  const { room, myPlayerId, myDice, notFound, busy } = roomState;

  const [name, setName] = useState("");
  const [autoJoinTried, setAutoJoinTried] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  useEffect(() => {
    setName(getSavedName());
  }, []);

  const seated = room !== null && myPlayerId !== null && room.players.some((p) => p.id === myPlayerId);

  // Returning players with a saved name join silently (spec §3: pre-filled
  // name → seated). First-timers get the name prompt.
  useEffect(() => {
    if (!room || seated || autoJoinTried) return;
    setAutoJoinTried(true);
    const saved = getSavedName();
    if (saved) {
      void roomState.join(saved).then((err) => {
        if (err) setJoinError(err === "ROOM_FULL" ? "This room is full" : "Couldn't join");
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room, seated, autoJoinTried]);

  if (notFound) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-4xl">🫥</p>
        <h1 className="text-2xl font-bold">Room {code} doesn&apos;t exist</h1>
        <p className="text-sm text-muted">It may have expired — rooms close after 24h idle.</p>
        <Link href="/" className="mt-2 rounded-xl bg-accent px-6 py-3 font-bold text-background">
          Start a new game
        </Link>
      </main>
    );
  }

  if (!room) {
    return (
      <main className="flex flex-1 items-center justify-center">
        <p className="animate-pulse text-muted">Joining table…</p>
      </main>
    );
  }

  if (!seated) {
    return (
      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-4 p-6">
        <header className="text-center">
          <p className="text-5xl" aria-hidden="true">
            🎲
          </p>
          <h1 className="mt-2 text-2xl font-black">Join room {code}</h1>
          {room.status !== "lobby" && (
            <p className="mt-1 text-sm text-gold">
              Game in progress — you&apos;ll spectate until the next rematch
            </p>
          )}
        </header>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={24}
          placeholder="Your name"
          aria-label="your name"
          autoFocus
          className="h-13 rounded-xl border border-edge bg-surface px-4 text-lg outline-none focus:border-accent"
          onKeyDown={(e) => e.key === "Enter" && name.trim() && submitJoin()}
        />
        <button
          type="button"
          disabled={busy || !name.trim()}
          onClick={submitJoin}
          className="h-14 rounded-2xl bg-accent text-lg font-bold text-background active:bg-accent-dim disabled:opacity-40"
        >
          Take a seat
        </button>
        {joinError && (
          <p role="alert" className="text-center text-sm font-medium text-danger">
            {joinError}
          </p>
        )}
      </main>
    );
  }

  function submitJoin() {
    saveName(name);
    setJoinError(null);
    void roomState.join(name).then((err) => {
      if (err) setJoinError(err === "ROOM_FULL" ? "This room is full" : "Couldn't join");
    });
  }

  if (room.status === "lobby") {
    return (
      <Lobby
        room={room}
        myPlayerId={myPlayerId}
        busy={busy}
        onUpdateSettings={(patch) => void roomState.updateSettings(patch)}
        onStart={() => void roomState.start()}
        onKick={(id) => void roomState.kick(id)}
      />
    );
  }

  return (
    <GameTable
      room={room}
      myPlayerId={myPlayerId}
      myDice={myDice}
      busy={busy}
      onBid={(q, f) => void roomState.bid(q, f)}
      onChallenge={() => void roomState.challenge()}
      onSpotOn={() => void roomState.spotOn()}
      onRematch={() => void roomState.rematch()}
    />
  );
}
