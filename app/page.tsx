"use client";

// Home: name field, Create / Join, and a collapsible how-to-play primer.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "@/lib/client/api";
import { getSavedName, saveName } from "@/lib/client/identity";

export default function Home() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [joining, setJoining] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setName(getSavedName());
  }, []);

  const create = async () => {
    if (!name.trim()) return setError("Enter a name first");
    setBusy(true);
    setError(null);
    try {
      saveName(name);
      const sync = await api.createRoom(name);
      router.push(`/r/${sync.room.code}`);
    } catch {
      setError("Couldn't create a room — try again");
      setBusy(false);
    }
  };

  const join = async () => {
    if (!name.trim()) return setError("Enter a name first");
    if (code.trim().length !== 4) return setError("Room codes are 4 letters");
    setBusy(true);
    setError(null);
    try {
      saveName(name);
      const roomCode = code.trim().toUpperCase();
      await api.join(roomCode, name);
      router.push(`/r/${roomCode}`);
    } catch (err) {
      setError(
        err instanceof ApiError && err.code === "ROOM_NOT_FOUND"
          ? "No room with that code"
          : "Couldn't join — try again",
      );
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 p-6">
      <header className="text-center">
        <p className="text-6xl" aria-hidden="true">
          🎲
        </p>
        <h1 className="mt-2 text-4xl font-black">Liar&apos;s Dice</h1>
        <p className="mt-1 text-sm text-muted">Bluff your friends. No signup, no app.</p>
      </header>

      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-muted">Your name</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={24}
          autoComplete="nickname"
          placeholder="e.g. Maya"
          className="h-13 rounded-xl border border-edge bg-surface px-4 text-lg outline-none focus:border-accent"
        />
      </label>

      {!joining ? (
        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={create}
            disabled={busy}
            className="h-14 rounded-2xl bg-accent text-lg font-bold text-background active:bg-accent-dim disabled:opacity-40"
          >
            Create game
          </button>
          <button
            type="button"
            onClick={() => setJoining(true)}
            disabled={busy}
            className="h-14 rounded-2xl border-2 border-edge text-lg font-bold disabled:opacity-40"
          >
            Join game
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            maxLength={4}
            placeholder="CODE"
            autoCapitalize="characters"
            autoCorrect="off"
            aria-label="room code"
            className="h-14 rounded-xl border border-edge bg-surface text-center font-mono text-3xl font-bold tracking-[0.4em] uppercase outline-none focus:border-accent"
            onKeyDown={(e) => e.key === "Enter" && join()}
          />
          <button
            type="button"
            onClick={join}
            disabled={busy}
            className="h-14 rounded-2xl bg-accent text-lg font-bold text-background active:bg-accent-dim disabled:opacity-40"
          >
            Join
          </button>
          <button
            type="button"
            onClick={() => setJoining(false)}
            className="text-sm text-muted underline underline-offset-4"
          >
            back
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="text-center text-sm font-medium text-danger">
          {error}
        </p>
      )}

      <details className="rounded-2xl border border-edge bg-surface p-4 text-sm text-muted">
        <summary className="cursor-pointer font-semibold text-foreground">How to play</summary>
        <div className="mt-2 flex flex-col gap-2">
          <p>Everyone secretly rolls their dice. You only see your own.</p>
          <p>
            On your turn, bid on how many dice of one face exist across <em>all</em> hands
            (&ldquo;five 4s&rdquo;), raising the previous bid — or call <strong>LIAR!</strong> on it.
          </p>
          <p>
            On a call, all dice are revealed. If the bid was good, the challenger loses a die;
            if not, the bidder does. Ones count as any face when wild. Run out of dice and
            you&apos;re out — last player standing wins.
          </p>
        </div>
      </details>
    </main>
  );
}
