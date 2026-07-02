"use client";

// Lobby: player list with host crown + connection dots, host-editable
// settings, share row (copy / share sheet / QR), Start pinned to the bottom.

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import type { PlayerPublic, RoomPublic, RoomSettings } from "@/lib/game/types";

function SettingRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 py-2">
      <span className="text-sm text-muted">{label}</span>
      {children}
    </div>
  );
}

function Choice<T extends string | number | boolean>({
  value,
  options,
  disabled,
  onChange,
}: {
  value: T;
  options: { label: string; value: T }[];
  disabled: boolean;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex gap-1">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          disabled={disabled}
          className={`min-h-9 rounded-lg border px-2.5 text-sm font-medium ${
            o.value === value
              ? "border-accent bg-accent/15 text-accent"
              : "border-edge bg-raised text-muted"
          } ${disabled ? "cursor-default" : ""}`}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Lobby({
  room,
  myPlayerId,
  busy,
  onUpdateSettings,
  onStart,
  onKick,
}: {
  room: RoomPublic;
  myPlayerId: string | null;
  busy: boolean;
  onUpdateSettings: (patch: Partial<RoomSettings>) => void;
  onStart: () => void;
  onKick: (playerId: string) => void;
}) {
  const me = room.players.find((p) => p.id === myPlayerId);
  const isHost = me?.isHost ?? false;
  const [shareUrl, setShareUrl] = useState("");
  const [qr, setQr] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const url = `${window.location.origin}/r/${room.code}`;
    setShareUrl(url);
    QRCode.toDataURL(url, { margin: 1, width: 240, color: { dark: "#101914", light: "#e8f0ea" } })
      .then(setQr)
      .catch(() => setQr(null));
  }, [room.code]);

  const copy = async () => {
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const share = async () => {
    if (navigator.share) {
      await navigator.share({ title: "Liar's Dice", url: shareUrl }).catch(() => {});
    } else {
      await copy();
    }
  };

  const seated = room.players.filter((p) => !p.isSpectator).sort((a, b) => a.seat - b.seat);
  const spectators = room.players.filter((p) => p.isSpectator);
  const s = room.settings;

  return (
    <div className="flex flex-1 flex-col gap-4 p-4 pb-28">
      <header className="text-center">
        <p className="text-sm text-muted">Room code</p>
        <p className="font-mono text-4xl font-black tracking-[0.3em]">{room.code}</p>
      </header>

      <div className="flex justify-center gap-2">
        <button
          type="button"
          onClick={copy}
          className="min-h-11 rounded-xl border border-edge bg-surface px-4 text-sm font-medium"
        >
          {copied ? "Copied ✓" : "Copy link"}
        </button>
        <button
          type="button"
          onClick={share}
          className="min-h-11 rounded-xl border border-edge bg-surface px-4 text-sm font-medium"
        >
          Share
        </button>
        <button
          type="button"
          onClick={() => setShowQr((v) => !v)}
          className="min-h-11 rounded-xl border border-edge bg-surface px-4 text-sm font-medium"
        >
          QR
        </button>
      </div>
      {showQr && qr && (
        <div className="flex justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt={`QR code for ${shareUrl}`} className="rounded-xl" />
        </div>
      )}

      <section className="rounded-2xl border border-edge bg-surface p-4">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">
          Players ({seated.length}/{s.maxPlayers})
        </h2>
        <ul className="divide-y divide-edge">
          {seated.map((p: PlayerPublic) => (
            <li key={p.id} className="flex min-h-11 items-center justify-between py-1.5">
              <span className="flex items-center gap-2">
                <span
                  aria-label={p.connected ? "connected" : "disconnected"}
                  className={`h-2 w-2 rounded-full ${p.connected ? "bg-accent" : "bg-muted/50"}`}
                />
                <span className="font-medium">
                  {p.isHost ? "👑 " : ""}
                  {p.name}
                  {p.id === myPlayerId ? " (you)" : ""}
                </span>
              </span>
              {isHost && !p.isHost && (
                <button
                  type="button"
                  onClick={() => onKick(p.id)}
                  className="min-h-9 rounded-lg px-2 text-xs text-danger"
                >
                  Kick
                </button>
              )}
            </li>
          ))}
        </ul>
        {spectators.length > 0 && (
          <p className="mt-2 text-xs text-muted">
            Watching: {spectators.map((p) => p.name).join(", ")}
          </p>
        )}
      </section>

      <section className="rounded-2xl border border-edge bg-surface p-4">
        <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-muted">
          Settings {!isHost && <span className="normal-case">(host only)</span>}
        </h2>
        <SettingRow label="Starting dice">
          <Choice
            value={s.startingDice}
            disabled={!isHost || busy}
            options={[3, 4, 5, 6].map((n) => ({ label: String(n), value: n }))}
            onChange={(v) => onUpdateSettings({ startingDice: v })}
          />
        </SettingRow>
        <SettingRow label="Ones are wild">
          <Choice
            value={s.wildOnes}
            disabled={!isHost || busy}
            options={[
              { label: "On", value: true },
              { label: "Off", value: false },
            ]}
            onChange={(v) => onUpdateSettings({ wildOnes: v })}
          />
        </SettingRow>
        <SettingRow label="Spot on (exact call)">
          <Choice
            value={s.spotOn}
            disabled={!isHost || busy}
            options={[
              { label: "On", value: true },
              { label: "Off", value: false },
            ]}
            onChange={(v) => onUpdateSettings({ spotOn: v })}
          />
        </SettingRow>
        <SettingRow label="Turn timer">
          <Choice
            value={s.turnTimerSeconds}
            disabled={!isHost || busy}
            options={[
              { label: "Off", value: 0 as const },
              { label: "30s", value: 30 as const },
              { label: "60s", value: 60 as const },
            ]}
            onChange={(v) => onUpdateSettings({ turnTimerSeconds: v })}
          />
        </SettingRow>
        <SettingRow label="Max players">
          <Choice
            value={s.maxPlayers}
            disabled={!isHost || busy}
            options={[2, 4, 6, 8].map((n) => ({ label: String(n), value: n }))}
            onChange={(v) => onUpdateSettings({ maxPlayers: v })}
          />
        </SettingRow>
      </section>

      <div className="fixed inset-x-0 bottom-0 border-t border-edge bg-background/95 p-4 backdrop-blur">
        {isHost ? (
          <button
            type="button"
            className="h-14 w-full rounded-2xl bg-accent text-lg font-bold text-background active:bg-accent-dim disabled:opacity-40"
            disabled={busy || seated.length < 2}
            onClick={onStart}
          >
            {seated.length < 2 ? "Waiting for players…" : "Start game"}
          </button>
        ) : (
          <p className="text-center text-sm text-muted" aria-live="polite">
            Waiting for the host to start…
          </p>
        )}
      </div>
    </div>
  );
}
