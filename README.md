# 🎲 Liar's Dice

A free, no-signup, mobile-first web app for playing Liar's Dice with friends —
one person creates a room and shares a link or 4-letter code. Built to
[spec.md](./spec.md).

## Run it

```bash
npm install
npm run dev      # http://localhost:3000
npm test         # game-logic unit tests

# API integration suite (needs the dev server running):
BASE=http://localhost:3000 node tests/integration.mjs
```

Open the app, enter a name, **Create game**, then open the share link in other
browsers/devices (or private windows — identity is per-browser-profile via a
localStorage device token).

## Architecture

The spec's core rule holds throughout: **all game mutations go through the
server; clients never hold or write authoritative state.** Hidden dice never
leave the server except to their owner via an authenticated sync.

- `lib/game/` — pure game logic (bid validation, wild counting, adjudication,
  elimination, opener selection). No I/O; unit-tested; shared by server and
  client (the client uses it only for optimistic UI like disabling illegal bids).
- `lib/server/engine.ts` — the authoritative state machine (join/start/bid/
  challenge/spot-on/rematch/kick + lazy turn-timer and host-transfer rules).
- `lib/server/store.ts` — room storage + change notification. **Dev/local:
  in-memory.** Production per the spec is Supabase Postgres + Realtime; the
  schema and RLS policies are ready in `supabase/migrations/`, and this module
  is the single seam to swap.
- `app/api/rooms/…` — Route Handlers implementing the spec §8 API surface,
  with structured errors (`NOT_YOUR_TURN`, `BID_TOO_LOW`, `STALE_VERSION`, …)
  and optimistic-version conflict handling.
- `app/api/rooms/[code]/events` — Server-Sent Events stream of public room
  snapshots (the Supabase Realtime stand-in); the open connection doubles as
  presence for the connected/disconnected dots.
- `lib/client/useRoom.ts` — the one client hook: SSE subscription, full re-sync
  on mount/focus/visibility/409, actions.

### Dev store vs. production

The in-memory store is correct for a single Node process (dev, or any
single-instance host). Deploying to serverless (Vercel) requires the Supabase
store from the spec — per-invocation memory doesn't persist there. The API
surface, engine, and client are already shaped for that swap.

## Features

Rooms with shareable link + QR · join/rejoin by device token (survives
refresh & phone lock) · host-configurable settings (starting dice, wild ones,
spot-on, turn timer, max players) · server-rolled hidden dice · bid/LIAR!/spot-on
with confirm-on-tap · full-table reveal overlay with matching-dice highlights ·
eliminations & victory screen · rematch (spectators dealt in) · turn timer with
lazy server enforcement · host kick · host auto-transfer after 60s absence ·
wake lock + haptics · PWA manifest · accessible (numerals on dice, aria-live
turn announcements, 44px+ touch targets).
