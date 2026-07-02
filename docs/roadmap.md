# Roadmap / What's Left vs. the Spec

Status: M1 and M2 are done; M3 is mostly done. Verified working end-to-end on
2026-07-02 (26 unit tests, 50 integration checks, manual browser pass on
desktop + 375px mobile viewport).

## Before any real deployment (blocking)

1. **Swap the in-memory store for Supabase** (spec §5/§7). The schema + RLS
   are in `supabase/migrations/0001_init.sql`; the seam is
   `lib/server/store.ts`. Required for Vercel/serverless — see
   [architecture.md](./architecture.md) for the exact swap surface. Move
   action bodies into Postgres RPCs with the `version` optimistic lock, and
   replace the SSE endpoint with Supabase Realtime + presence.
2. **Rate limiting** (spec §6/§11): per-IP caps on room creation (~10/hour)
   and join attempts. Vercel middleware or an Upstash counter. Currently
   there is none.
3. **PWA icons**: `public/icon.svg` exists and the manifest references it,
   but iOS wants PNG `apple-touch-icon` sizes. Generate 180/192/512px PNGs.

## Spec items not yet implemented

- **Playwright happy-path test** (spec §12): three browser contexts through a
  full 3-player game. The integration suite covers the API thoroughly, but
  nothing exercises the real UI automatically.
- **Manual device matrix** (spec §12): iOS Safari, Android Chrome untested —
  wake lock, `navigator.share`, `vibrate`, and SSE behavior on phone lock are
  the risk areas. The recover-on-`visibilitychange` path is implemented but
  only desktop-verified.
- **Reveal polish** (spec §3 wants ~4s of drama): the overlay exists with
  staggered per-player rows, matching-dice highlights, and tap-to-skip, but
  the "count up one by one" animation is not done.
- **Sound effects** (M4, default off), **per-room win tally / office
  leaderboard** (M4), **Perudo aces & Palifico** (v1.1 variants, M4).

## Known trade-offs (accepted for v1, revisit if they hurt)

- Clearing browser storage mid-game orphans a seat; mitigation is host-kick
  (implemented) and the turn timer (implemented).
- Mid-game kick removes the player's dice from play and can end the game
  immediately if only one player remains — announced via the normal state
  push, but there's no dedicated "player removed, odds changed" banner yet.
- The turn timer's auto-action runs lazily (next request or SSE heartbeat,
  ≤10s late worst-case). Fine in practice; a real scheduler is only needed if
  rooms go fully idle with no subscribers, which can't happen while anyone
  has the page open.
- Duplicate-name suffixing plus the 24-char trim could theoretically collide
  at pathological lengths (`…very-long-name 2` vs `…very-long-name 2`); the
  suffix loop guarantees uniqueness because it compares the *final* name, so
  this is fine — noted only so nobody "optimizes" the loop away.

## Open questions from the spec (§14), as currently answered

1. Ones-wild default: **on** (matches spec proposal).
2. Reveal shows who held what: **yes, everything** (spec's proposal).
3. Turn timer default: **off** (spec's proposal). No "work mode" preset yet.
4. Domain: undecided; nothing in the code assumes one.
