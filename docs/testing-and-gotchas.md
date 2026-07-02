# Testing & Gotchas

## How to verify changes

```bash
npm test                                      # 26 unit tests on lib/game/logic.ts
npm run dev                                   # then, in another shell:
BASE=http://localhost:3000 node tests/integration.mjs   # 50 API checks
npx tsc --noEmit                              # strict; keep it clean
npm run build                                 # catches route/type regressions
```

The integration suite ([tests/integration.mjs](../tests/integration.mjs)) is
the workhorse: it plays entire games through the real HTTP API while
controlling **all** seats, so it knows every hidden hand and can verify each
reveal's count/loser/opener against ground truth. It also covers auth
boundaries (non-host settings/start/kick), bid legality, stale-version 409s,
duplicate-name suffixing, rejoin idempotency, spectator→rematch deal-in,
spot-on adjudication, and that the public payload leaks no dice/tokens. If you
touch the engine, run it. It needs a running dev server and creates throwaway
rooms; rooms self-expire after 24h so there's nothing to clean up.

Anything with dice randomness is testable because `rollDice(n, rng)` takes an
injectable RNG — pass a deterministic function in unit tests rather than
seeding globals.

**Not yet covered:** no Playwright multi-context browser test (spec §12 wants
one 3-player happy path); SSE reconnect/presence has only been verified
manually; turn-timer *expiry* is asserted only as "deadline ≈30s out" because
the suite won't wait 30s — if you change `applyLazyRules`, test expiry by
temporarily setting a 1–2s deadline.

## Gotchas that already bit once

- **Reveal playback vs rematch/refresh** — see the end of
  [architecture.md](./architecture.md). Don't simplify the `seenReveal` logic
  in `GameTable.tsx` without re-testing: refresh mid-game (no replay) and
  reveals in a second game after rematch (must still appear).
- **React same-tick taps**: the LIAR! confirm works because the second click
  in the same event-loop tick still sees `confirmLiar === false` (state
  updates are async). That's the fat-thumb protection working, but it also
  means automated tests must put a real delay (~150ms+) between the two taps.
- **Next.js 16**: route-handler `params` is a `Promise` — always
  `const { code } = await ctx.params`. Client pages receive `params` as a
  promise too (unwrap with `React.use`).
- **Bid quantity cap**: `validateBid` caps quantity at total dice in play, and
  the UI stepper mirrors it. If a "legal raise rejected" error appears in the
  integration suite, it's usually a bid crossing that cap after eliminations,
  not an ordering bug — challenge is the only legal move once
  `quantity ≥ totalDice` and the face is 6.
- **`spot-on` exact call**: *all* other alive players lose a die
  simultaneously; the "primary loser" for next-opener purposes is
  `loserIds[0]` (lowest seat). Multi-elimination (several players on 1 die)
  and even multi-player game-over are possible in one reveal —
  `findWinner` handles it, but keep it in mind for UI changes.
- **Names**: `uniqueName()` trims to 24 chars *then* suffixes (`Sam`,
  `Sam 2`). Name changes on rejoin are intentionally ignored — a token that
  already has a seat gets that seat back unchanged.
- **Dice are sorted** ascending when dealt (`dealRound`). The reveal UI and
  tests rely on nothing about order, but players like it; don't "fix" it.
- **Dev server port**: `.claude/launch.json` has `autoPort: true` because
  port 3000 is often occupied on this machine. Nothing in the app assumes a
  port; share links use `window.location.origin`.
- **`npm audit`** reports 2 moderate advisories in scaffold dev-dependencies
  (not runtime). Re-check before any production push.

## Where the bodies aren't buried

Things that look suspicious but are intentional:

- `store.ts` stashes state on `globalThis` — survives dev hot-reload.
- The SSE route bumps `room.version` directly on connect/disconnect (presence
  isn't an engine action; it deliberately bypasses `touch()`'s
  `lastActionAt` update so idle-watching doesn't keep a room alive forever).
- `EngineError` codes double as both HTTP status keys (`lib/server/api.ts`)
  and client behavior switches — add new codes to `GameError` in
  `lib/game/types.ts` and the `ERROR_STATUS` map together.
- A few engine validations reuse `BID_INVALID` for "malformed input"
  (settings out of range, kicking the host). Fine for now; split into a
  dedicated code if the client ever needs to distinguish.
