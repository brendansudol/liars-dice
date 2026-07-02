# Liar's Dice — Product & Technical Spec

**Version:** 1.0 (draft) · **Status:** Proposal · **Platform:** Mobile-first web app

---

## 1. Overview

A free, no-signup, mobile-first web app for playing Liar's Dice with friends or coworkers. One person creates a room and shares a link or 4-letter code; everyone else joins by entering a display name. The game runs in real time in the browser with no accounts, no app install, and no money — just dice, bluffing, and a "LIAR!" button.

**Target audience:** Small groups (2–8 people) who are physically together or on a call, playing on their phones. Secondary: desktop browser users.

**Design principle:** The phone replaces the dice cup. Everything else — table talk, trash talk, celebration — happens between the humans. The app should be fast to join (< 15 seconds from link tap to seated in a lobby), impossible to cheat through, and resilient to someone's phone locking mid-game.

### Goals

Instant join via link/code with just a name. Server-authoritative gameplay so hidden dice stay hidden. Feels great on a phone: big touch targets, one-handed play, satisfying reveal moments. Survives refreshes, locked screens, and flaky office Wi-Fi. Cheap to run (free tiers) and simple to maintain.

### Non-goals (v1)

No accounts, profiles, friends lists, or persistent stats. No matchmaking with strangers. No in-app chat or voice (players are assumed to be talking already). No native apps (PWA install is a nice-to-have). No monetization.

---

## 2. Game Rules

The app implements standard Liar's Dice (common bidding variant), with a couple of popular options as room settings.

### Core loop

Each player starts with **5 dice** (configurable: 3–6). Every round, all remaining dice are secretly and simultaneously rolled — each player sees only their own.

Starting with the round's opening player, players take turns clockwise (seat order). On your turn you either:

1. **Bid** — claim there are _at least N dice showing face F_ across **all** players' hidden dice combined (e.g., "five 4s"). Each bid must be strictly higher than the previous one: a bid is higher if the **quantity is greater**, or the **quantity is equal and the face is higher**. (So after "four 3s": "four 5s" ✓, "five 2s" ✓, "four 2s" ✗.)
2. **Call "Liar!"** — challenge the previous bid. All dice are revealed and counted.

On a challenge: if the actual count of the bid face is **≥ the bid quantity**, the bid was good and the **challenger loses a die**; if the count is **less**, the bidder was lying and the **bidder loses a die**. The player who lost the die opens the next round (if eliminated, the next surviving player clockwise opens).

A player with zero dice is **eliminated** (they remain in the room as a spectator). Last player with dice **wins**.

The very first bid of a round has no minimum — any quantity/face is legal. Calling "Liar" is only available once a bid exists.

### Room settings (host-configurable in lobby)

| Setting              | Options         | Default | Notes                                                                                                                                                                                         |
| -------------------- | --------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Starting dice        | 3 / 4 / 5 / 6   | 5       | Fewer dice = faster games                                                                                                                                                                     |
| Ones are wild        | on / off        | **on**  | 1s count toward any bid face. When on, you may not _bid_ on face 1 (keeps rules simple; full Perudo aces rules deferred to v1.1)                                                              |
| Spot on (exact call) | on / off        | off     | On your turn, instead of raising or calling Liar, declare the bid _exactly_ right. If the count equals the quantity exactly, **every other player loses a die**; otherwise **you lose a die** |
| Turn timer           | off / 30s / 60s | off     | On expiry: if no bid exists yet, a minimal auto-bid is placed for the player; otherwise the player auto-calls "Liar." Prevents stalled games at work                                          |
| Max players          | 2–8             | 8       |                                                                                                                                                                                               |

Deferred variants (v1.1+): full Perudo aces bidding, Palifico rounds (player down to their last die), losers-rejoin casual mode.

---

## 3. User Flows

### Create & share

1. Home screen → enter name (persisted in localStorage) → **Create game**.
2. Lands in lobby as host. Room gets a 4-character code (e.g., `WXKQ`) and a share URL `liarsdice.app/r/WXKQ`.
3. Host taps **Share** (native share sheet on mobile, copy-link fallback) or shows the QR code on screen for coworkers to scan.

### Join

1. Tap shared link → name prompt (pre-filled if returning) → seated in lobby. Or from home: **Join game** → enter code → name → lobby.
2. Duplicate names get an automatic suffix (`Sam`, `Sam 2`).
3. Joining a room that's mid-game: enters as a **spectator** (sees public state, no dice) and is dealt in on the next rematch.

### Play

1. Host configures settings, taps **Start** (enabled at 2+ players). Seats lock in join order.
2. Round begins: everyone's dice roll with a brief shake animation; your dice appear in your tray. A banner announces whose turn it is.
3. On your turn: adjust quantity/face steppers and **Bid**, or slam **LIAR!** (with a confirm to prevent fat-thumb tragedies), or **Spot on** if enabled.
4. On a challenge: full-screen reveal — every player's dice flip face-up grouped by player, matching dice highlight and count up one by one to a verdict ("14 × ⚄ — the bid was good! Maya loses a die"). ~4 seconds of drama, skippable by tap.
5. Next round auto-starts after the reveal.
6. Eliminations get a moment ("Priya is out! 🎲💀"); the winner gets a proper victory screen with final standings and a **Rematch** button (any player can trigger; same room, same settings, everyone back to full dice).

### Recover

Refresh, accidental close, or phone-lock → reopening the URL restores your seat and dice automatically (identity via device token, see §6). No "reconnecting…" purgatory: the app resubscribes and re-fetches state on `visibilitychange`/focus.

---

## 4. UX / Screens (mobile-first)

**General:** Portrait-first layout, dark theme default (felt-table green/charcoal), large type, 44px+ touch targets, all primary actions in the bottom thumb zone. Subtle haptics (`navigator.vibrate`) on your-turn and reveal. Screen Wake Lock API during active games so phones don't sleep mid-round. Installable PWA (manifest + icons) so it can live on a home screen for the office regulars.

### Home

Name field, two big buttons (Create / Join), and a collapsible "How to play" primer. Nothing else.

### Lobby

Player list with host crown and connection dots, settings panel (host-editable, others see read-only), share row (copy link · share sheet · QR), and a fat **Start game** button pinned to the bottom for the host.

### Game table

- **Top — opponents:** a horizontal row of player chips: name, dice-count pips (●●●○○), a ring highlight on the active player, a dimmed style for eliminated players, and a gray dot for disconnected ones.
- **Middle — the bid:** the current bid rendered huge ("5 × ⚃ — Maya") with the round number and a small history button that opens a bottom-sheet log of this round's bids.
- **Bottom — your tray:** your dice (always visible, face-up, with numerals as well as pips for accessibility), and the action area. When it's your turn: quantity stepper, face selector (six dice icons), **Bid** button, and **LIAR!** button (visually distinct, red, confirm-on-tap). When it's not your turn: the controls show the pending state ("Waiting for Jordan…") but your dice stay visible for scheming.
- **Reveal overlay:** described in §3; the emotional peak of the game, worth real animation budget.

**Accessibility:** dice always paired with numerals, `aria-live="polite"` announcements for turn changes and reveals, full keyboard operability on desktop, color-blind-safe highlight (shape + color).

---

## 5. Architecture & Stack Recommendation

**Recommended: Next.js (App Router, TypeScript) on Vercel + Supabase (Postgres + Realtime).** This matches your preferred stack, and it happens to be a genuinely good fit — with one important architectural rule:

> **All game mutations go through the server. Clients never write game state directly.**

Liar's Dice is a hidden-information game. If clients held or wrote authoritative state, anyone could open dev tools and read everyone's dice. So the design is:

- **Next.js Route Handlers** (`/app/api/...`) are the game server. They hold the Supabase **service-role** key, validate every action (is it your turn? is the bid legal?), run the dice RNG, and write state to Postgres in a transaction.
- **Supabase Postgres** stores all state. Secret dice live in a table with **no client read access at all**.
- **Supabase Realtime** pushes public state to clients: each room is one channel; clients subscribe with the anon key under RLS policies that expose only public tables. Presence on the same channel powers the connected/disconnected dots.
- **Your own dice** are never broadcast. They're returned only from an API call authenticated by your per-player secret token.

### Why not the alternatives

_Firebase (RTDB/Firestore + Cloud Functions):_ absolutely workable and its realtime sync is excellent, but hiding per-player dice via security rules effectively forces Anonymous Auth and rule gymnastics, and turn validation pushes you into Cloud Functions anyway — at which point you've rebuilt the same server-authoritative shape with less pleasant tooling and no SQL. Since you already like Supabase, there's no win here.

_PartyKit / Cloudflare Durable Objects:_ arguably the _purest_ primitive for room-based realtime games (one stateful object per room, WebSockets built in). Worth knowing about, but it adds a second platform and a less familiar mental model for a game this small. Postgres-as-truth is simpler to debug and hand to coworkers.

_Dedicated game server (Colyseus, custom WS):_ overkill; you'd take on hosting, scaling, and reconnect logic that Supabase Realtime gives you for free.

**Concurrency:** every action endpoint runs a single Postgres function (RPC) that re-validates against current state and applies the change atomically, using a `version` column on the room row (optimistic lock — the update includes `WHERE version = $expected`, and bumps it). Double-taps and races between two players acting simultaneously resolve cleanly: one wins, the other gets a 409 and the client just re-syncs. Supabase Edge Functions are _not_ needed; Route Handlers on Vercel are sufficient and keep everything in one repo.

**Scale envelope:** Supabase free tier allows ~200 concurrent Realtime connections — dozens of simultaneous office games. Vercel free tier is similarly comfortable. Cost at this usage: $0.

### High-level diagram

```
┌──────────┐   POST /api/... (player token)   ┌─────────────────────┐
│  Client   │ ───────────────────────────────▶ │ Next.js Route       │
│ (Next.js  │                                  │ Handlers (Vercel)   │
│  React)   │ ◀─── own dice, action results ── │ service-role key    │
└─────┬─────┘                                  └──────────┬──────────┘
      │  subscribe (anon key, RLS)                        │ SQL (RPC, tx)
      ▼                                                   ▼
┌───────────────────┐      postgres_changes      ┌────────────────────┐
│ Supabase Realtime │ ◀───────────────────────── │ Supabase Postgres  │
│ (room channel +   │                            │ rooms/players/...  │
│  presence)        │                            │ player_dice 🔒     │
└───────────────────┘                            └────────────────────┘
```

---

## 6. Identity Without Auth

On first visit the client generates a random **device token** (UUID v4) kept in `localStorage`. Joining a room binds that token to a player row (the server stores a **SHA-256 hash** of it, never the raw token). Every API call sends the token in an `Authorization: Bearer` header; the server resolves it to a player and room.

This gives us: seat recovery after refresh/close, immunity to seat-stealing (you can't act as someone else without their token), and zero signup friction. Trade-off, accepted for v1: clearing browser storage mid-game orphans your seat (mitigation: the room creator can kick/drop a ghost player from the lobby or between rounds, and the turn timer prevents a vanished player from freezing the game).

Rate limiting on room creation (per-IP, e.g. 10/hour via Vercel middleware) keeps drive-by abuse boring.

---

## 7. Data Model (Postgres)

```sql
create table rooms (
  id            uuid primary key default gen_random_uuid(),
  code          text unique not null,          -- 4 chars, unambiguous alphabet (no 0/O/1/I)
  status        text not null default 'lobby', -- lobby | playing | finished
  settings      jsonb not null default '{}',   -- startingDice, wildOnes, spotOn, turnTimer, maxPlayers
  round_number  int  not null default 0,
  current_turn  uuid,                          -- players.id
  current_bid   jsonb,                         -- { quantity, face, playerId } | null
  last_result   jsonb,                         -- reveal payload of previous round (public)
  version       int  not null default 0,       -- optimistic lock
  created_at    timestamptz not null default now(),
  last_action_at timestamptz not null default now()
);

create table players (
  id          uuid primary key default gen_random_uuid(),
  room_id     uuid not null references rooms(id) on delete cascade,
  name        text not null,
  seat        int  not null,                  -- turn order
  token_hash  text not null,                  -- sha256 of device token; NEVER exposed
  dice_count  int  not null default 5,
  is_host     boolean not null default false,
  is_spectator boolean not null default false,
  unique (room_id, seat)
);

create table player_dice (                     -- 🔒 no anon access whatsoever
  room_id     uuid not null references rooms(id) on delete cascade,
  round_number int not null,
  player_id   uuid not null references players(id) on delete cascade,
  dice        int[] not null,                 -- e.g. {3,3,6,1,4}
  primary key (room_id, round_number, player_id)
);

create table bids (                            -- public history / audit log
  id          bigint generated always as identity primary key,
  room_id     uuid not null references rooms(id) on delete cascade,
  round_number int not null,
  player_id   uuid not null references players(id),
  quantity    int  not null,
  face        int  not null,
  created_at  timestamptz not null default now()
);
```

**RLS:** enabled on everything. `rooms`, `players` (minus `token_hash`, hidden via a column-limited view or `security_invoker` view), and `bids` are `SELECT`-only for the `anon` role, filtered by room. `player_dice` has **no policies for anon** — it is readable only by the service role. There are no client `INSERT/UPDATE/DELETE` policies anywhere; all writes come from Route Handlers.

**Realtime:** clients subscribe to one channel per room with `postgres_changes` on `rooms` and `players` (filter: `room_id=eq.<id>`) plus `bids` inserts. Any change simply triggers the client to merge the new row into local state — the room row itself is the public state snapshot, so there's no event-ordering fragility. Presence (join/leave heartbeats) on the same channel drives connection dots; presence is cosmetic only and never affects game logic.

**Cleanup:** a `pg_cron` job deletes rooms with `last_action_at` older than 24h.

---

## 8. API Surface

All endpoints are Next.js Route Handlers. Player-scoped endpoints require the `Authorization: Bearer <deviceToken>` header. All mutations return the new public room state (so the acting client doesn't wait on Realtime), plus the caller's private data where relevant.

| Method & path                      | Auth  | Purpose                                                                                                         |
| ---------------------------------- | ----- | --------------------------------------------------------------------------------------------------------------- |
| `POST /api/rooms`                  | —     | Create room. Body: `{ name }` → `{ code, playerId }` (binds device token as host)                               |
| `POST /api/rooms/[code]/join`      | token | Join (or **rejoin** — if the token already maps to a player here, return their existing seat). Body: `{ name }` |
| `GET  /api/rooms/[code]`           | token | Full sync: public state + _my_ dice + my player id. Called on load, focus, and after any 409                    |
| `PATCH /api/rooms/[code]/settings` | host  | Update settings (lobby only)                                                                                    |
| `POST /api/rooms/[code]/start`     | host  | Lock seats, deal round 1                                                                                        |
| `POST /api/rooms/[code]/bid`       | token | Body: `{ quantity, face, version }` — validated: your turn, legal raise, room version matches                   |
| `POST /api/rooms/[code]/challenge` | token | Call "Liar." Server reveals, adjudicates, decrements a die, handles elimination/win, deals next round           |
| `POST /api/rooms/[code]/spot-on`   | token | Only if enabled in settings                                                                                     |
| `POST /api/rooms/[code]/rematch`   | token | From `finished`: reset dice counts, deal a fresh game, spectators dealt in                                      |
| `POST /api/rooms/[code]/kick`      | host  | Body: `{ playerId }` — lobby, or between rounds for disconnected players                                        |

Validation errors are structured (`{ error: "NOT_YOUR_TURN" | "BID_TOO_LOW" | "STALE_VERSION" | ... }`) so the UI can respond specifically (usually: quietly re-sync).

**Turn timer** (when enabled): the deadline is stored on the room row and shown as a client countdown. Expiry is enforced lazily and safely — any subsequent request (or the next player's poke) triggers the server to apply the timeout action (minimal auto-bid if no bid exists, otherwise auto-challenge) inside the same transactional machinery. No background workers needed.

## 9. Game State Machine (server-side)

```
LOBBY ──start──▶ ROUND_ACTIVE ──challenge/spot-on──▶ REVEAL ─┬─▶ ROUND_ACTIVE (next round)
  ▲                   │  ▲                                   ├─▶ GAME_OVER ──rematch──▶ ROUND_ACTIVE
  └── create          └──┴── bid (turn advances)             │
                                                  (elimination handled here)
```

`REVEAL` is not a persisted wait-state: the challenge endpoint computes the outcome, stores the full reveal payload in `rooms.last_result` (all dice, counts, verdict), immediately deals the next round, and clients _play back_ the reveal locally before showing the new round. This keeps the server stateless-between-requests and makes the reveal skippable per-client without sync complexity.

The bid/challenge core (bid comparison, wild counting, adjudication, elimination, next-opener selection) is implemented as **pure TypeScript functions in a shared package** — no I/O — so the same code runs in unit tests, on the server, and for optimistic UI checks (e.g., disabling illegal bids in the stepper before the user even taps).

## 10. Project Structure

```
liars-dice/
├─ app/
│  ├─ page.tsx                 # Home (name, create/join)
│  ├─ r/[code]/page.tsx        # Lobby + game table (client component)
│  └─ api/rooms/...            # Route handlers (server-only)
├─ lib/
│  ├─ game/                    # ★ pure game logic + types (unit tested)
│  ├─ supabase/                # server client (service role) / browser client (anon)
│  └─ token.ts                 # device token create/hash
├─ components/                 # DiceTray, BidStepper, PlayerChips, RevealOverlay, ...
└─ supabase/migrations/        # SQL from §7 + RLS policies + pg_cron
```

State on the client: a single `useRoom(code)` hook owning the Realtime subscription, presence, snapshot fetches, and an optimistic-then-reconcile pattern for the acting player. No heavyweight state library needed; a reducer over server snapshots is enough.

---

## 11. Edge Cases & Resilience

**Refresh / phone lock / tab discard:** on mount and on `visibilitychange`→visible, call `GET /api/rooms/[code]` for a full snapshot and resubscribe. Realtime is treated as a _cache-invalidation_ hint, never the source of truth, so missed events are harmless.

**Player vanishes mid-game:** presence marks them disconnected (gray dot) but their seat and dice persist. With the timer on, the game flows past them automatically; with it off, the host can kick them between rounds (their dice are removed from play — announced clearly, since it changes the odds).

**Host vanishes:** host powers auto-transfer to the next-seated connected player after 60s of absence (lobby and between-round actions only; nothing mid-round requires a host).

**Two actions race:** version check → second writer gets `STALE_VERSION` → client silently re-syncs. The UI disables action buttons while a request is in flight.

**Joins after start:** spectator mode, dealt in on rematch (explicitly messaged in the UI so it doesn't feel like a bug).

**2-player games / degenerate bids:** rules hold with no special-casing; max bid is naturally bounded by total dice in play, and the quantity stepper is capped there.

**Abuse:** profanity filter on names is deliberately _not_ included (private rooms among friends); room codes are unguessable enough at 4 chars from a 28-symbol alphabet (~600k combos) with per-IP rate limits on join attempts.

## 12. Testing

Pure game logic gets exhaustive unit tests (bid ordering, wild counting, spot-on adjudication, elimination edge cases, next-opener selection) — this is where correctness bugs would live. API handlers get integration tests against a local Supabase (`supabase start`) covering auth, turn enforcement, and the optimistic-lock path. One Playwright happy-path test drives three browser contexts through a full 3-player game. Manual test matrix: iOS Safari (the strictest), Android Chrome, desktop Chrome/Firefox.

## 13. Milestones

**M1 — Rooms & lobby (est. ~1 day):** schema + RLS, create/join/rejoin, device tokens, Realtime + presence, lobby UI, share link/QR.
**M2 — Core game (est. ~2 days):** shared game-logic package with tests, start/bid/challenge endpoints, game table UI, reveal (unanimated), elimination & win, rematch.
**M3 — Feel (est. ~1–2 days):** reveal animation & dice-roll shake, haptics, wake lock, turn timer, reconnect polish, dark theme pass, PWA manifest, empty/error states.
**M4 — Stretch:** spot-on setting, host-kick UX, sound effects (default off — it's for work), Perudo aces & Palifico variants, per-room win tally ("office leaderboard" that resets with the room).

Ship after M3. Total: roughly a focused week.

## 14. Open Questions

1. Ones-wild default: **on** (proposed) matches how most people learn the game, but purists may want off — confirm with your group.
2. Should the reveal show _who held what_, or only the aggregate count? Proposed: show everything — the schadenfreude is the product.
3. Turn timer default for work rooms: off (proposed) vs. 60s. Could make "work mode" a create-time preset.
4. Domain name. (`liars.dice`? Sadly not a TLD. Yet.)
