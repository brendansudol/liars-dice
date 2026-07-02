# Architecture Notes

How the code actually fits together, and the invariants that must survive any
refactor. Read [spec.md](../spec.md) first — this documents where the
implementation matches it, and where and why it deviates.

## The one rule

**All game mutations go through Route Handlers; clients never hold or write
authoritative state.** Hidden dice exist only in `Room.dice` on the server and
are returned only to their owner via the authenticated `GET /api/rooms/[code]`
sync. If you ever find yourself serializing `room.dice` into a broadcast or
the public snapshot, stop — that's the cheat channel the whole design exists
to prevent. The guard lives in `toPublic()` in
[lib/server/engine.ts](../lib/server/engine.ts), which is the *only* place a
`Room` is converted for clients, and the integration suite asserts the public
payload contains no dice arrays and no token material.

## Layers

```
lib/game/        pure logic + types. No I/O, no Date.now, no randomness except
                 rollDice(rng). Shared by server AND client (client uses it
                 only for optimistic UI, e.g. disabling illegal bids).
lib/server/      engine.ts  — authoritative state machine, throws EngineError
                 store.ts   — room storage + pub/sub (THE swap seam, see below)
                 api.ts     — auth resolution, error→HTTP mapping, the
                              mutate→broadcast→respond cycle (withRoomAction)
                 token.ts   — device-token hashing (SHA-256, raw never stored)
app/api/rooms/   thin route handlers; each ~10 lines delegating to the engine
lib/client/      identity.ts (localStorage token+name), api.ts (fetch wrapper),
                 useRoom.ts (the ONE hook owning SSE + sync + actions)
components/      presentational; GameTable orchestrates reveal playback
```

Keep route handlers thin. All validation and mutation belongs in the engine so
it stays testable without HTTP.

## The store seam (in-memory vs Supabase)

The spec calls for Supabase Postgres + Realtime. This build uses an in-memory
store ([lib/server/store.ts](../lib/server/store.ts)) because it was built and
verified on a machine without Docker/Supabase credentials. Consequences:

- **Works**: local dev, and any single-process Node host (`next start` on a
  VPS, Fly, Railway, etc.).
- **Does NOT work**: Vercel/serverless — per-invocation memory means players
  would land on different "universes". Do not deploy there until the store is
  swapped.
- The production schema + RLS policies are ready in
  [supabase/migrations/0001_init.sql](../supabase/migrations/0001_init.sql).
- To swap: reimplement `createNewRoom/getRoom/notifyRoom/subscribeRoom` (plus
  a write-back after mutations) against Postgres, run each action inside an
  RPC with the `version` optimistic lock (`WHERE version = $expected`), and
  replace the SSE endpoint with Supabase Realtime subscriptions client-side.
  `useRoom.ts` treats pushes as cache-invalidation hints, so the client
  contract barely changes.
- The store survives Next dev-mode hot reloads by stashing on `globalThis`
  (`__liarsDiceStore`). That's deliberate; don't "clean it up".

## Concurrency model (in-memory flavor)

Node's single-threaded event loop makes each engine action atomic — there are
no `await`s inside engine mutations, so no interleaving. The `version` check
(`STALE_VERSION` → HTTP 409) exists for *client-side* races: double-taps and
two players acting on the same state. Clients respond to any 409 by silently
re-syncing (see `act()` in [lib/client/useRoom.ts](../lib/client/useRoom.ts)).
If you add an `await` inside an engine mutation (e.g. a DB call), the
atomicity assumption breaks — that's exactly when you need the Postgres RPC
transaction from the spec.

## Realtime & presence

`GET /api/rooms/[code]/events` is an SSE stream of **public** snapshots.
Details that matter:

- EventSource can't set headers, so the device token rides in the query
  string *for this endpoint only*. Acceptable for local/dev; in production
  Supabase Realtime replaces this endpoint entirely.
- The open stream doubles as presence: connect → `connected=true`,
  disconnect → `connected=false` + `disconnectedAt` timestamp. Presence is
  cosmetic only and must never gate game logic (spec §7).
- A 10s heartbeat comment keeps proxies from killing the stream AND gives the
  server a tick to enforce lazy rules while everyone is idle.
- The client can't get its own dice from the broadcast (it's public data
  only), so `useRoom` follows any round-number change with an authenticated
  sync. If dice ever seem "stale after a reveal", look there.

## Lazy rules (turn timer, host transfer)

There are no background workers. `applyLazyRules()` runs at the top of every
read/action (and on the SSE heartbeat): expired turn deadline → minimal
auto-bid if no bid exists, else auto-challenge as the current player; host
disconnected >60s → crown passes to next-seated connected player. When adding
a new endpoint, route it through `withRoomAction` (or call `applyLazyRules`
yourself) or timers will silently stop working on that path.

## Reveal playback

`REVEAL` is not a server state. The challenge/spot-on endpoint resolves
everything (decrement, elimination, win-or-deal-next-round) in one action and
stores the full payload in `room.lastResult`. Clients *play back* the reveal
locally (overlay in `GameTable`) while the next round already exists
underneath. Two subtleties encoded in the `seenReveal` ref in
[components/GameTable.tsx](../components/GameTable.tsx):

1. On first mount, mark the current `lastResult` as seen — otherwise a page
   refresh replays the previous reveal.
2. When `lastResult` goes null (start/rematch), reset the counter — round
   numbers restart at 1, and without the reset every reveal in game two would
   be suppressed. (Both were real bugs caught during the build.)
