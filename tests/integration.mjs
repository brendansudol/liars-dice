// End-to-end API integration test: drives full Liar's Dice games through the
// running dev server, playing all seats so every reveal can be checked
// against the actual hidden hands.

const BASE = process.env.BASE ?? "http://localhost:3000";
let passed = 0;
let failed = 0;

function assert(cond, label, extra = "") {
  if (cond) {
    passed++;
    console.log(`  ✓ ${label}`);
  } else {
    failed++;
    console.error(`  ✗ ${label} ${extra}`);
  }
}

function player(name) {
  return { name, token: crypto.randomUUID(), id: null };
}

async function call(p, path, method, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${p.token}`,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

const sync = (p, code) => call(p, `/api/rooms/${code}`, "GET");

function countFace(hands, face, wild) {
  let n = 0;
  for (const hand of hands) for (const d of hand) if (d === face || (wild && d === 1 && face !== 1)) n++;
  return n;
}

async function allHands(players, code) {
  const hands = {};
  for (const p of players) {
    const { data } = await sync(p, code);
    if (data.me && data.me.dice.length) hands[data.me.playerId] = data.me.dice;
  }
  return hands;
}

// ---------------------------------------------------------------------------
console.log("— Room creation & joining");

const maya = player("Maya");
const sam = player("Sam");
const sam2 = player("Sam"); // duplicate name
const priya = player("Priya");

let r = await call(maya, "/api/rooms", "POST", { name: "Maya" });
assert(r.status === 200, "create room", JSON.stringify(r.data));
const code = r.data.room.code;
assert(/^[A-Z2-9]{4}$/.test(code) && !/[01OI]/.test(code), `room code format (${code})`);
maya.id = r.data.me.playerId;
assert(r.data.room.players[0].isHost === true, "creator is host");

r = await call(sam, `/api/rooms/${code}/join`, "POST", { name: "Sam" });
sam.id = r.data.me.playerId;
assert(r.status === 200 && r.data.room.players.length === 2, "second player joined");

r = await call(sam2, `/api/rooms/${code}/join`, "POST", { name: "Sam" });
sam2.id = r.data.me.playerId;
assert(
  r.data.room.players.find((p) => p.id === sam2.id)?.name === "Sam 2",
  "duplicate name gets suffix",
);

r = await call(sam, `/api/rooms/${code}/join`, "POST", { name: "Sam" });
assert(
  r.data.me.playerId === sam.id && r.data.room.players.length === 3,
  "rejoin with same token returns existing seat",
);

r = await call(player("Nobody"), `/api/rooms/ZZZZ/join`, "POST", { name: "X" });
assert(r.status === 404 && r.data.error === "ROOM_NOT_FOUND", "joining unknown room 404s");

// ---------------------------------------------------------------------------
console.log("— Settings & start authorization");

r = await call(sam, `/api/rooms/${code}/settings`, "PATCH", { startingDice: 3 });
assert(r.status === 403 && r.data.error === "NOT_HOST", "non-host cannot change settings");

r = await call(maya, `/api/rooms/${code}/settings`, "PATCH", {
  startingDice: 3,
  spotOn: true,
  wildOnes: true,
});
assert(
  r.status === 200 && r.data.room.settings.startingDice === 3 && r.data.room.settings.spotOn,
  "host updates settings",
);

r = await call(maya, `/api/rooms/${code}/settings`, "PATCH", { startingDice: 9 });
assert(r.status === 400, "invalid setting rejected");

r = await call(sam, `/api/rooms/${code}/start`, "POST");
assert(r.status === 403 && r.data.error === "NOT_HOST", "non-host cannot start");

r = await call(maya, `/api/rooms/${code}/start`, "POST");
assert(r.status === 200 && r.data.room.status === "playing", "host starts game");
assert(r.data.room.roundNumber === 1, "round 1 dealt");
assert(
  r.data.room.players.filter((p) => !p.isSpectator).every((p) => p.diceCount === 3),
  "everyone has 3 dice",
);
assert(r.data.me.dice.length === 3, "host sees own dice");
assert(r.data.room.currentTurn === maya.id, "seat 0 opens round 1");

r = await call(maya, `/api/rooms/${code}/start`, "POST");
assert(r.status === 409 && r.data.error === "WRONG_STATUS", "cannot start twice");

// Hidden-information check: the public snapshot must never contain dice.
{
  const raw = await fetch(`${BASE}/api/rooms/${code}`); // no auth header
  const pub = await raw.json();
  assert(pub.me === null, "unauthenticated sync has no private data");
  const json = JSON.stringify(pub.room);
  assert(!json.includes("dice\":["), "public room state contains no dice arrays");
  assert(!json.includes("token"), "public room state contains no tokens");
}

// ---------------------------------------------------------------------------
console.log("— Turn & bid enforcement");

r = await call(sam, `/api/rooms/${code}/bid`, "POST", { quantity: 1, face: 2 });
assert(r.status === 409 && r.data.error === "NOT_YOUR_TURN", "out-of-turn bid rejected");

r = await call(maya, `/api/rooms/${code}/challenge`, "POST", {});
assert(r.data.error === "NO_BID_TO_CALL", "cannot call liar with no bid");

r = await call(maya, `/api/rooms/${code}/bid`, "POST", { quantity: 1, face: 1 });
assert(r.data.error === "BID_FACE_WILD", "cannot bid on wild 1s");

let v = (await sync(maya, code)).data.room.version;
r = await call(maya, `/api/rooms/${code}/bid`, "POST", { quantity: 2, face: 3, version: v });
assert(r.status === 200 && r.data.room.currentBid.quantity === 2, "opening bid accepted");
assert(r.data.room.currentTurn === sam.id, "turn advanced clockwise");

r = await call(sam, `/api/rooms/${code}/bid`, "POST", { quantity: 2, face: 3, version: v });
assert(r.status === 409 && r.data.error === "STALE_VERSION", "stale version rejected");

r = await call(sam, `/api/rooms/${code}/bid`, "POST", { quantity: 2, face: 2 });
assert(r.data.error === "BID_TOO_LOW", "equal-quantity lower face rejected");
r = await call(sam, `/api/rooms/${code}/bid`, "POST", { quantity: 1, face: 6 });
assert(r.data.error === "BID_TOO_LOW", "lower quantity rejected");

r = await call(maya, `/api/rooms/${code}/challenge`, "POST", {});
assert(r.data.error === "NOT_YOUR_TURN", "bidder cannot challenge own bid out of turn");

// ---------------------------------------------------------------------------
console.log("— Full game to completion (reveals checked against real hands)");

const seats = [maya, sam, sam2];
const byId = Object.fromEntries(seats.map((p) => [p.id, p]));
let revealsChecked = 0;
let games = 0;

async function playUntilFinished() {
  for (let step = 0; step < 500; step++) {
    const { data } = await sync(maya, code);
    const room = data.room;
    if (room.status === "finished") return room;

    const turn = byId[room.currentTurn];
    const hands = await allHands(seats, code);
    const totalDice = room.players.filter((p) => !p.isSpectator).reduce((n, p) => n + p.diceCount, 0);
    const bid = room.currentBid;

    if (bid) {
      const actual = countFace(Object.values(hands), bid.face, room.settings.wildOnes);
      const shouldChallenge = actual < bid.quantity || bid.quantity >= totalDice;
      if (shouldChallenge) {
        const before = Object.fromEntries(room.players.map((p) => [p.id, p.diceCount]));
        const res = await call(turn, `/api/rooms/${code}/challenge`, "POST", {});
        if (res.status !== 200) {
          assert(false, `challenge failed: ${JSON.stringify(res.data)}`);
          return null;
        }
        const result = res.data.room.lastResult;
        // Verify the server's reveal math against the hands we know.
        if (result.actualCount !== actual) {
          assert(false, `reveal count mismatch: server ${result.actualCount}, expected ${actual}`);
        }
        const expectedLoser = actual >= bid.quantity ? turn.id : bid.playerId;
        if (result.loserIds[0] !== expectedLoser) {
          assert(false, "wrong player lost the die");
        }
        const after = Object.fromEntries(res.data.room.players.map((p) => [p.id, p.diceCount]));
        if (res.data.room.status !== "finished" && after[expectedLoser] !== before[expectedLoser] - 1) {
          assert(false, "loser dice count did not decrement");
        }
        // Loser (or next alive) opens the new round.
        if (res.data.room.status === "playing") {
          const loserNow = res.data.room.players.find((p) => p.id === expectedLoser);
          if (loserNow.diceCount > 0 && res.data.room.currentTurn !== expectedLoser) {
            assert(false, "surviving loser should open next round");
          }
        }
        revealsChecked++;
        continue;
      }
      // Raise minimally.
      const next = bid.face < 6 ? { quantity: bid.quantity, face: bid.face + 1 } : { quantity: bid.quantity + 1, face: 2 };
      const res = await call(turn, `/api/rooms/${code}/bid`, "POST", next);
      if (res.status !== 200) {
        assert(false, `legal raise rejected: ${JSON.stringify(res.data)} for ${JSON.stringify(next)}`);
        return null;
      }
    } else {
      // Open with an honest-ish bid on our most common face.
      const mine = hands[turn.id] ?? [];
      const face = mine.find((d) => d !== 1) ?? 2;
      const res = await call(turn, `/api/rooms/${code}/bid`, "POST", { quantity: 1, face });
      if (res.status !== 200) {
        assert(false, `opening bid rejected: ${JSON.stringify(res.data)}`);
        return null;
      }
    }
  }
  return null;
}

let finished = await playUntilFinished();
games++;
assert(finished !== null, "game ran to completion");
if (finished) {
  const alive = finished.players.filter((p) => !p.isSpectator && p.diceCount > 0);
  assert(alive.length === 1 && finished.winnerId === alive[0].id, `winner is last player with dice (${alive[0]?.name})`);
  assert(finished.currentTurn === null && finished.currentBid === null, "no turn/bid after game over");
}
assert(revealsChecked >= 2, `reveals verified against real hands (${revealsChecked})`);

// ---------------------------------------------------------------------------
console.log("— Mid-game join → spectator → rematch deals them in");

r = await call(priya, `/api/rooms/${code}/join`, "POST", { name: "Priya" });
priya.id = r.data.me.playerId;
assert(
  r.data.room.players.find((p) => p.id === priya.id)?.isSpectator === true,
  "mid-game joiner is a spectator",
);

r = await call(sam, `/api/rooms/${code}/rematch`, "POST");
assert(r.status === 200 && r.data.room.status === "playing", "any player can trigger rematch");
assert(
  r.data.room.players.find((p) => p.id === priya.id)?.isSpectator === false,
  "spectator dealt in on rematch",
);
assert(
  r.data.room.players.every((p) => p.isSpectator || p.diceCount === 3),
  "all players back to full dice",
);
r = await sync(priya, code);
assert(r.data.me.dice.length === 3, "new player sees their dice");

// Play the rematch to completion too (4 players now).
seats.push(priya);
byId[priya.id] = priya;
finished = await playUntilFinished();
games++;
assert(finished !== null, "rematch ran to completion");

// ---------------------------------------------------------------------------
console.log("— Kick & spot-on");

// Fresh room for kick + spot-on mechanics.
const host2 = player("Host");
const guestA = player("A");
const guestB = player("B");
r = await call(host2, "/api/rooms", "POST", { name: "Host" });
const code2 = r.data.room.code;
host2.id = r.data.me.playerId;
r = await call(guestA, `/api/rooms/${code2}/join`, "POST", { name: "A" });
guestA.id = r.data.me.playerId;
r = await call(guestB, `/api/rooms/${code2}/join`, "POST", { name: "B" });
guestB.id = r.data.me.playerId;

r = await call(guestA, `/api/rooms/${code2}/kick`, "POST", { playerId: guestB.id });
assert(r.status === 403 && r.data.error === "NOT_HOST", "non-host cannot kick");
r = await call(host2, `/api/rooms/${code2}/kick`, "POST", { playerId: guestB.id });
assert(r.status === 200 && r.data.room.players.length === 2, "host kicks in lobby");
r = await call(guestB, `/api/rooms/${code2}/join`, "POST", { name: "B" });
assert(r.status === 200, "kicked player can rejoin lobby");

await call(host2, `/api/rooms/${code2}/settings`, "PATCH", { spotOn: true, startingDice: 3 });
r = await call(host2, `/api/rooms/${code2}/start`, "POST");
assert(r.status === 200, "second room starts");

// Spot-on: host opens with a bid; next player calls spot-on. Verify outcome
// against real hands.
{
  const players2 = [host2, guestA, guestB];
  const hands = await allHands(players2, code2);
  const wild = r.data.room.settings.wildOnes;
  // Host bids exactly the true count of 2s (or 1 if zero) so we can predict.
  const actual2s = countFace(Object.values(hands), 2, wild);
  const q = Math.max(1, actual2s);
  await call(host2, `/api/rooms/${code2}/bid`, "POST", { quantity: q, face: 2 });
  const order = (await sync(host2, code2)).data.room;
  const caller = players2.find((p) => p.id === order.currentTurn);
  const res = await call(caller, `/api/rooms/${code2}/spot-on`, "POST", {});
  assert(res.status === 200, "spot-on accepted");
  const result = res.data.room.lastResult;
  assert(result.kind === "spot-on", "reveal kind is spot-on");
  const exact = actual2s === q;
  assert(result.callSucceeded === exact, `spot-on adjudicated correctly (exact=${exact})`);
  if (exact) {
    assert(
      !result.loserIds.includes(caller.id) && result.loserIds.length === 2,
      "everyone but the caller loses a die",
    );
  } else {
    assert(
      result.loserIds.length === 1 && result.loserIds[0] === caller.id,
      "wrong spot-on: caller loses a die",
    );
  }
}

// Spot-on rejected when disabled.
{
  const h = player("H");
  const g = player("G");
  let rr = await call(h, "/api/rooms", "POST", { name: "H" });
  const c3 = rr.data.room.code;
  await call(g, `/api/rooms/${c3}/join`, "POST", { name: "G" });
  await call(h, `/api/rooms/${c3}/start`, "POST");
  await call(h, `/api/rooms/${c3}/bid`, "POST", { quantity: 1, face: 2 });
  rr = await call(g, `/api/rooms/${c3}/spot-on`, "POST", {});
  assert(rr.data.error === "SPOT_ON_DISABLED", "spot-on rejected when disabled");
}

// ---------------------------------------------------------------------------
console.log("— Turn timer (lazy enforcement)");
{
  const h = player("T1");
  const g = player("T2");
  let rr = await call(h, "/api/rooms", "POST", { name: "T1" });
  const c = rr.data.room.code;
  await call(g, `/api/rooms/${c}/join`, "POST", { name: "T2" });
  await call(h, `/api/rooms/${c}/settings`, "PATCH", { turnTimerSeconds: 30 });
  rr = await call(h, `/api/rooms/${c}/start`, "POST");
  assert(rr.data.room.turnDeadline !== null, "turn deadline set when timer on");
  // We can't wait 30s in a test; verify the deadline is ~30s out instead.
  const delta = rr.data.room.turnDeadline - Date.now();
  assert(delta > 25000 && delta <= 31000, `deadline ≈30s away (${Math.round(delta / 1000)}s)`);
}

console.log(`\n${passed} passed, ${failed} failed (${games} full games simulated, ${revealsChecked} reveals verified)`);
process.exit(failed ? 1 : 0);
