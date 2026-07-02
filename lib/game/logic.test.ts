import { describe, expect, it } from "vitest";
import {
  adjudicateChallenge,
  adjudicateSpotOn,
  countFace,
  findWinner,
  minimalAutoBid,
  nextAlivePlayer,
  nextOpener,
  rollDice,
  totalDiceInPlay,
  validateBid,
} from "./logic";

const wild = { wildOnes: true };
const noWild = { wildOnes: false };

describe("validateBid", () => {
  it("allows any legal bid as the first bid of a round", () => {
    expect(validateBid(null, { quantity: 1, face: 2 }, wild, 20)).toBeNull();
    expect(validateBid(null, { quantity: 20, face: 6 }, wild, 20)).toBeNull();
  });

  it("requires strictly higher quantity, or equal quantity and higher face", () => {
    const prev = { quantity: 4, face: 3 };
    expect(validateBid(prev, { quantity: 4, face: 5 }, wild, 20)).toBeNull();
    expect(validateBid(prev, { quantity: 5, face: 2 }, wild, 20)).toBeNull();
    expect(validateBid(prev, { quantity: 4, face: 2 }, wild, 20)).toBe("BID_TOO_LOW");
    expect(validateBid(prev, { quantity: 4, face: 3 }, wild, 20)).toBe("BID_TOO_LOW");
    expect(validateBid(prev, { quantity: 3, face: 6 }, wild, 20)).toBe("BID_TOO_LOW");
  });

  it("rejects bidding on 1s when ones are wild", () => {
    expect(validateBid(null, { quantity: 2, face: 1 }, wild, 20)).toBe("BID_FACE_WILD");
    expect(validateBid(null, { quantity: 2, face: 1 }, noWild, 20)).toBeNull();
  });

  it("rejects out-of-range and non-integer bids", () => {
    expect(validateBid(null, { quantity: 0, face: 3 }, wild, 20)).toBe("BID_INVALID");
    expect(validateBid(null, { quantity: 21, face: 3 }, wild, 20)).toBe("BID_INVALID");
    expect(validateBid(null, { quantity: 2, face: 7 }, wild, 20)).toBe("BID_INVALID");
    expect(validateBid(null, { quantity: 2, face: 0 }, wild, 20)).toBe("BID_INVALID");
    expect(validateBid(null, { quantity: 2.5, face: 3 }, wild, 20)).toBe("BID_INVALID");
  });

  it("caps quantity at total dice in play", () => {
    expect(validateBid(null, { quantity: 5, face: 3 }, wild, 5)).toBeNull();
    expect(validateBid(null, { quantity: 6, face: 3 }, wild, 5)).toBe("BID_INVALID");
  });
});

describe("countFace", () => {
  const hands = [
    [3, 3, 1, 5],
    [1, 2, 3],
    [6, 6],
  ];

  it("counts exact face matches without wilds", () => {
    expect(countFace(hands, 3, false)).toBe(3);
    expect(countFace(hands, 6, false)).toBe(2);
    expect(countFace(hands, 4, false)).toBe(0);
  });

  it("counts 1s as wild when enabled", () => {
    expect(countFace(hands, 3, true)).toBe(5); // three 3s + two 1s
    expect(countFace(hands, 4, true)).toBe(2); // just the wilds
  });

  it("does not double-count 1s when the bid face is 1", () => {
    expect(countFace(hands, 1, true)).toBe(2);
    expect(countFace(hands, 1, false)).toBe(2);
  });

  it("handles empty hands", () => {
    expect(countFace([], 3, true)).toBe(0);
    expect(countFace([[]], 3, true)).toBe(0);
  });
});

describe("adjudicateChallenge", () => {
  it("challenger loses when the count meets or exceeds the bid", () => {
    expect(adjudicateChallenge(5, 5)).toBe("challenger");
    expect(adjudicateChallenge(5, 9)).toBe("challenger");
  });

  it("bidder loses when the count falls short", () => {
    expect(adjudicateChallenge(5, 4)).toBe("bidder");
    expect(adjudicateChallenge(1, 0)).toBe("bidder");
  });
});

describe("adjudicateSpotOn", () => {
  it("succeeds only on an exact match", () => {
    expect(adjudicateSpotOn(5, 5)).toBe(true);
    expect(adjudicateSpotOn(5, 4)).toBe(false);
    expect(adjudicateSpotOn(5, 6)).toBe(false);
  });
});

function seat(id: string, seatNo: number, diceCount: number, isSpectator = false) {
  return { id, seat: seatNo, diceCount, isSpectator };
}

describe("nextAlivePlayer", () => {
  const players = [seat("a", 0, 3), seat("b", 1, 0), seat("c", 2, 2), seat("d", 3, 1)];

  it("skips eliminated players", () => {
    expect(nextAlivePlayer(players, "a")).toBe("c");
  });

  it("wraps around the table", () => {
    expect(nextAlivePlayer(players, "d")).toBe("a");
  });

  it("advances from an eliminated player's seat", () => {
    expect(nextAlivePlayer(players, "b")).toBe("c");
  });

  it("skips spectators", () => {
    const withSpec = [seat("a", 0, 3), seat("s", 1, 5, true), seat("c", 2, 2)];
    expect(nextAlivePlayer(withSpec, "a")).toBe("c");
  });

  it("returns null for an unknown player or empty table", () => {
    expect(nextAlivePlayer(players, "zzz")).toBeNull();
    expect(nextAlivePlayer([seat("a", 0, 0)], "a")).toBeNull();
  });
});

describe("nextOpener", () => {
  it("is the loser when they still have dice", () => {
    const players = [seat("a", 0, 3), seat("b", 1, 2)];
    expect(nextOpener(players, "b")).toBe("b");
  });

  it("is the next surviving player clockwise when the loser was eliminated", () => {
    const players = [seat("a", 0, 3), seat("b", 1, 0), seat("c", 2, 2)];
    expect(nextOpener(players, "b")).toBe("c");
  });

  it("wraps when the eliminated loser was in the last seat", () => {
    const players = [seat("a", 0, 3), seat("b", 1, 2), seat("c", 2, 0)];
    expect(nextOpener(players, "c")).toBe("a");
  });
});

describe("findWinner", () => {
  it("returns the last player with dice", () => {
    const players = [seat("a", 0, 0), seat("b", 1, 4), seat("c", 2, 0)];
    expect(findWinner(players)).toBe("b");
  });

  it("returns null while multiple players remain", () => {
    const players = [seat("a", 0, 1), seat("b", 1, 4)];
    expect(findWinner(players)).toBeNull();
  });

  it("ignores spectators even if they carry a dice count", () => {
    const players = [seat("a", 0, 2), seat("s", 1, 5, true)];
    expect(findWinner(players)).toBe("a");
  });
});

describe("minimalAutoBid", () => {
  it("avoids the wild face when ones are wild", () => {
    expect(minimalAutoBid(wild)).toEqual({ quantity: 1, face: 2 });
    expect(minimalAutoBid(noWild)).toEqual({ quantity: 1, face: 1 });
  });
});

describe("rollDice", () => {
  it("produces n dice in 1..6", () => {
    const dice = rollDice(1000);
    expect(dice).toHaveLength(1000);
    expect(dice.every((d) => Number.isInteger(d) && d >= 1 && d <= 6)).toBe(true);
    // All six faces should appear across 1000 rolls.
    expect(new Set(dice).size).toBe(6);
  });
});

describe("totalDiceInPlay", () => {
  it("sums non-spectator dice", () => {
    expect(
      totalDiceInPlay([seat("a", 0, 3), seat("b", 1, 0), seat("s", 2, 5, true)]),
    ).toBe(3);
  });
});
