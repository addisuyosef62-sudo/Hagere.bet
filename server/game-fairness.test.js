const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  calculateCrashPoint,
  hashServerSeed,
  verifyRound,
} = require("./game-fairness");

const seed = "a".repeat(64);

test("the same committed seed and round always produce the same result", () => {
  assert.equal(
    calculateCrashPoint(seed, "round-1", 20),
    calculateCrashPoint(seed, "round-1", 20),
  );
  assert.notEqual(
    calculateCrashPoint(seed, "round-1", 20),
    calculateCrashPoint(seed, "round-2", 20),
  );
});

test("round proofs verify only when the seed, round, cap, and result match", () => {
  const proof = {
    serverSeed: seed,
    serverSeedHash: hashServerSeed(seed),
    roundId: "round-1",
    maxMultiplier: 20,
    crashPoint: calculateCrashPoint(seed, "round-1", 20),
  };
  assert.equal(verifyRound(proof), true);
  assert.equal(verifyRound({ ...proof, crashPoint: 1.01 }), false);
  assert.equal(verifyRound({ ...proof, serverSeed: "b".repeat(64) }), false);
});

test("rejects malformed seeds and unsupported multiplier caps", () => {
  assert.throws(() => hashServerSeed("not-a-seed"));
  assert.throws(() => calculateCrashPoint(seed, "round-1", 20.01));
});
