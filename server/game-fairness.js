const crypto = require("crypto");

const SAMPLE_BITS = 52;
const HOUSE_EDGE = 0.01;

function createServerSeed() {
  return crypto.randomBytes(32).toString("hex");
}

function hashServerSeed(serverSeed) {
  if (!/^[0-9a-f]{64}$/i.test(serverSeed)) {
    throw new Error("Server seed must be 32 bytes encoded as hexadecimal.");
  }
  return crypto.createHash("sha256").update(Buffer.from(serverSeed, "hex")).digest("hex");
}

function calculateCrashPoint(serverSeed, roundId, maxMultiplier) {
  if (!/^[0-9a-f]{64}$/i.test(serverSeed)) {
    throw new Error("Server seed must be 32 bytes encoded as hexadecimal.");
  }
  if (typeof roundId !== "string" || !roundId) {
    throw new Error("Round ID is required.");
  }
  if (!Number.isFinite(maxMultiplier) || maxMultiplier < 1.01 || maxMultiplier > 20) {
    throw new Error("Maximum multiplier must be between 1.01 and 20.");
  }

  const digest = crypto
    .createHmac("sha256", Buffer.from(serverSeed, "hex"))
    .update(roundId)
    .digest("hex");
  const sample = Number(BigInt(`0x${digest.slice(0, SAMPLE_BITS / 4)}`)) / (2 ** SAMPLE_BITS);
  const uncapped = Math.max(1, Math.floor((1 - HOUSE_EDGE) / (1 - sample) * 100) / 100);
  return Math.min(maxMultiplier, uncapped);
}

function verifyRound(proof) {
  if (!proof || typeof proof !== "object") return false;
  try {
    return hashServerSeed(proof.serverSeed) === proof.serverSeedHash
      && calculateCrashPoint(proof.serverSeed, proof.roundId, proof.maxMultiplier) === Number(proof.crashPoint);
  } catch {
    return false;
  }
}

module.exports = {
  calculateCrashPoint,
  createServerSeed,
  hashServerSeed,
  verifyRound,
};
