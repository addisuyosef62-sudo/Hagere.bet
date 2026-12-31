require("dotenv").config({ path: ".env.local" });

const http = require("http");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const { Server } = require("socket.io");
const { createClient } = require("@supabase/supabase-js");
const {
  calculateCrashPoint,
  createServerSeed,
  hashServerSeed,
} = require("./server/game-fairness");

const IS_PRODUCTION = process.env.NODE_ENV === "production";
const PORT = Number(process.env.PORT || process.env.GAME_SERVER_PORT || 4001);
const FRONTEND_PORT = Number(process.env.FRONTEND_PORT || 4000);
const BUILD_DIRECTORY = path.join(__dirname, "build");
const SUPABASE_URL = process.env.SUPABASE_URL || process.env.REACT_APP_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || process.env.REACT_APP_SUPABASE_ANON_KEY;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (IS_PRODUCTION && !fs.existsSync(path.join(BUILD_DIRECTORY, "index.html"))) {
  throw new Error("Build the frontend before starting the production server.");
}

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  throw new Error("Set SUPABASE_URL and SUPABASE_ANON_KEY in the server environment.");
}

const supabaseAuth = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

function clientForToken(accessToken) {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

const supabaseAdmin = SUPABASE_SERVICE_ROLE_KEY
  ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
  : null;

const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".gif": "image/gif",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".unityweb": "application/octet-stream",
  ".wasm": "application/wasm",
  ".webmanifest": "application/manifest+json",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

function serveFrontend(request, response, pathname) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.statusCode = 405;
    response.end("Method not allowed");
    return;
  }

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    response.statusCode = 400;
    response.end("Bad request");
    return;
  }

  const filePath = path.resolve(BUILD_DIRECTORY, `.${decodedPath}`);
  if (filePath !== BUILD_DIRECTORY && !filePath.startsWith(`${BUILD_DIRECTORY}${path.sep}`)) {
    response.statusCode = 404;
    response.end("Not found");
    return;
  }

  const sendFile = (target) => {
    response.setHeader("Content-Type", contentTypes[path.extname(target).toLowerCase()] || "application/octet-stream");
    response.setHeader("Cache-Control", "no-cache");
    if (request.method === "HEAD") {
      response.end();
      return;
    }

    const stream = fs.createReadStream(target);
    stream.on("error", (error) => {
      console.error("Unable to serve frontend asset.", error);
      if (!response.headersSent) {
        response.statusCode = 500;
        response.end("Unable to serve asset");
      }
    });
    stream.pipe(response);
  };

  fs.stat(filePath, (error, stats) => {
    if (!error && stats.isFile()) {
      sendFile(filePath);
      return;
    }

    if (!path.extname(decodedPath)) {
      sendFile(path.join(BUILD_DIRECTORY, "index.html"));
      return;
    }

    response.statusCode = 404;
    response.end("Not found");
  });
}

const httpServer = http.createServer((request, response) => {
  const pathname = new URL(request.url || "/", "http://localhost").pathname;
  if (pathname.startsWith("/socket.io/")) return;

  response.setHeader("Access-Control-Allow-Origin", "*");
  response.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (request.method === "OPTIONS") {
    response.statusCode = 204;
    return response.end();
  }

  if (request.method === "POST" && request.url === "/api/my-info") {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      let name = "";
      try {
        name = JSON.parse(body).name || "";
      } catch (_) {}
      const bets = myBets.filter((bet) => bet.name === name);
      response.setHeader("Content-Type", "application/json");
      response.end(JSON.stringify({ status: true, data: bets }));
    });
    return;
  }

  const topHistoryMatch = request.method === "GET" && request.url
    ? new URL(request.url, "http://localhost").pathname.match(/^\/api\/get-(day|month|year)-history$/)
    : null;
  if (topHistoryMatch) {
    if (!supabaseAdmin) {
      response.statusCode = 503;
      response.setHeader("Content-Type", "application/json");
      response.end(JSON.stringify({ status: false, message: "Top history is unavailable." }));
      return;
    }

    void loadTopHistory(topHistoryMatch[1])
      .then((data) => {
        response.setHeader("Content-Type", "application/json");
        response.end(JSON.stringify({ status: true, data }));
      })
      .catch((error) => {
        console.error("Unable to load top history:", error);
        response.statusCode = 500;
        response.setHeader("Content-Type", "application/json");
        response.end(JSON.stringify({ status: false, message: "Unable to load top history." }));
      });
    return;
  }

  if (IS_PRODUCTION && !pathname.startsWith("/api/")) {
    serveFrontend(request, response, pathname);
    return;
  }

  response.setHeader("Content-Type", "application/json");
  response.end(JSON.stringify({ status: true, service: "aviator-local-game" }));
});

const io = new Server(httpServer, {
  cors: { origin: "*", methods: ["GET", "POST"] },
});

const users = new Map();
const myBets = [];
const history = [1.24, 3.18, 1.02, 8.42, 1.71, 2.09, 1.11, 12.8, 4.56];
const chatMessages = [];
let gameState = "BET";
let phaseStartedAt = Date.now();
let activeRoundId = String(phaseStartedAt);
let crashAt = 1;
let roundNonce = 0;
let activeServerSeed = "";
let activeServerSeedHash = "";
let roundCommitted = false;
let latestFairnessProof = null;
let phaseTimer;
let previousHand = [];
let gameSettings = {
  minBet: 1,
  maxBet: 1000,
  maxMultiplier: 20,
  bettingEnabled: true,
  cashoutsEnabled: true,
};
async function loadTopHistory(period) {
  const now = new Date();
  let start;
  if (period === "day") {
    start = new Date(now);
    start.setUTCHours(0, 0, 0, 0);
  } else if (period === "month") {
    start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  } else {
    start = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
  }

  const { data, error } = await supabaseAdmin
    .from("game_bets")
    .select("bet_amount, cashout_at, payout, created_at, profiles(username)")
    .eq("status", "cashed_out")
    .gte("created_at", start.toISOString())
    .order("payout", { ascending: false })
    .limit(50);
  if (error) throw error;

  return (data || []).flatMap((bet) => {
    const betAmount = Number(bet.bet_amount);
    const cashoutAt = Number(bet.cashout_at);
    const payout = Number(bet.payout);
    if (!Number.isFinite(betAmount) || !Number.isFinite(cashoutAt) || !Number.isFinite(payout)) return [];

    const profile = Array.isArray(bet.profiles) ? bet.profiles[0] : bet.profiles;
    const username = typeof profile?.username === "string" ? profile.username.trim() : "";
    const name = username ? `${username[0]}***${username.slice(-1)}` : "Player";
    return [{ name, betAmount, cashoutAt, payout, date: bet.created_at }];
  });
}

function createUser(socketId) {
  return {
    socketId,
    userId: "",
    supabase: null,
    balance: 0,
    userType: false,
    img: "",
    userName: "",
    f: { auto: false, betted: false, pending: false, pendingAmount: 0, cashouted: false, cashAmount: 0, cashoutAt: null, betAmount: 20, target: 2, betId: null },
    s: { auto: false, betted: false, pending: false, pendingAmount: 0, cashouted: false, cashAmount: 0, cashoutAt: null, betAmount: 20, target: 2, betId: null },
  };
}

function publicUser(user) {
  return {
    userId: user.userId,
    balance: user.balance,
    userType: user.userType,
    img: user.img,
    userName: user.userName,
    f: { ...user.f },
    s: { ...user.s },
  };
}

function liveMultiplier(elapsedSeconds) {
  return Math.min(gameSettings.maxMultiplier, Math.pow(1.08, Math.max(0, elapsedSeconds)));
}

async function loadGameSettings() {
  const { data, error } = await supabaseAuth
    .from("game_settings")
    .select("min_bet, max_bet, max_multiplier, betting_enabled, cashouts_enabled")
    .eq("id", 1)
    .single();
  if (error) throw error;
  gameSettings = {
    minBet: Number(data.min_bet),
    maxBet: Number(data.max_bet),
    maxMultiplier: 20,
    bettingEnabled: data.betting_enabled,
    cashoutsEnabled: data.cashouts_enabled,
  };
}

function liveBets() {
  const bets = [];
  for (const user of users.values()) {
    if (!user.supabase || !user.userName) continue;
    for (const side of ["f", "s"]) {
      const bet = user[side];
      if (!bet.betted && !bet.cashouted) continue;
      bets.push({
        name: maskPlayerName(user.userName),
        betAmount: Number(bet.betAmount),
        cashOut: bet.cashouted ? Number(bet.cashAmount) : 0,
        cashouted: bet.cashouted,
        target: Number(bet.cashoutAt || bet.target),
        img: user.img,
        bot: false,
      });
    }
  }
  return bets;
}

function maskPlayerName(name) {
  if (name.length <= 1) return "*";
  return `${name[0]}***${name[name.length - 1]}`;
}

function livePlayersForAdmin() {
  return Array.from(users.values())
    .filter((user) => user.supabase && user.userName && !user.userType)
    .map((user) => {
      const bets = ["f", "s"]
        .map((side) => {
          const bet = user[side];
          if (!bet.pending && !bet.betted && !bet.cashouted) return null;
          return {
            side,
            amount: Number(bet.pending ? bet.pendingAmount : bet.betAmount),
            status: bet.pending ? "Placing" : bet.cashouted ? "Cashed out" : "In round",
            cashoutAt: bet.cashouted ? Number(bet.cashoutAt) : null,
          };
        })
        .filter(Boolean);
      return { userId: user.userId, name: user.userName, bets };
    });
}

function fairnessState() {
  return {
    current: roundCommitted
      ? {
          roundId: activeRoundId,
          nonce: roundNonce,
          serverSeedHash: activeServerSeedHash,
          maxMultiplier: gameSettings.maxMultiplier,
        }
      : null,
    previous: latestFairnessProof,
    algorithm: "sample = first 52 HMAC bits / 2^52; crash = min(max, max(1, floor(0.99 / (1 - sample) * 100) / 100)).",
  };
}

function emitAdminLivePlayers() {
  const players = livePlayersForAdmin();
  for (const [socketId, user] of users) {
    if (user.userType) {
      io.to(socketId).emit("adminLivePlayers", players);
    }
  }
}

function emitLiveBets() {
  io.emit("bettedUserInfo", liveBets());
  emitAdminLivePlayers();
}

function emitGameControls() {
  io.emit("gameControls", {
    bettingEnabled: gameSettings.bettingEnabled,
    cashoutsEnabled: gameSettings.cashoutsEnabled,
    maxMultiplier: gameSettings.maxMultiplier,
  });
  io.emit("getBetLimits", { min: gameSettings.minBet, max: gameSettings.maxBet });
}

function emitGame() {
  emitGameControls();
  io.emit("gameState", {
    currentNum: gameState === "GAMEEND" ? crashAt : 1,
    currentSecondNum: 0,
    GameState: gameState,
    time: phaseStartedAt,
  });
  emitLiveBets();
  io.emit("fairness", fairnessState());
  io.emit("history", history);
  io.emit("previousHand", previousHand);
}

async function endRound() {
  clearInterval(startPlayingPhase.liveTimer);
  previousHand = liveBets();
  gameState = "GAMEEND";
  roundCommitted = false;
  phaseStartedAt = Date.now();
  if (crashAt >= 1.1) history.unshift(crashAt);
  else history.unshift(crashAt);
  history.splice(123);

  for (const user of users.values()) {
    for (const side of ["f", "s"]) {
      const bet = user[side];
      if (bet.betted && !bet.cashouted) {
        if (user.supabase && bet.betId) {
          user.supabase.rpc("submit_game_loss", { p_bet_id: bet.betId })
            .then(({ error }) => {
              if (error) console.error("Unable to mark the game bet as lost:", error.message);
            });
        }
        bet.betted = false;
        bet.cashouted = false;
        bet.cashAmount = 0;
        bet.betId = null;
      } else if (bet.cashouted) {
        bet.betted = false;
        bet.cashouted = false;
        bet.cashAmount = 0;
        bet.betId = null;
      }
    }
  }

  const proof = {
    roundId: activeRoundId,
    nonce: roundNonce,
    serverSeed: activeServerSeed,
    serverSeedHash: activeServerSeedHash,
    maxMultiplier: gameSettings.maxMultiplier,
    crashPoint: crashAt,
  };
  if (supabaseAdmin) {
    try {
      const { error } = await supabaseAdmin
        .from("game_rounds")
        .update({
          server_seed: proof.serverSeed,
          crash_point: proof.crashPoint,
          revealed_at: new Date().toISOString(),
        })
        .eq("round_id", proof.roundId)
        .is("server_seed", null);
      if (error) console.error("Unable to persist the revealed fairness proof:", error.message);
    } catch (error) {
      console.error("Unable to persist the revealed fairness proof:", error.message);
    }
  }
  latestFairnessProof = proof;
  activeServerSeed = "";

  io.emit("gameState", {
    currentNum: crashAt,
    currentSecondNum: 0,
    GameState: "GAMEEND",
    time: phaseStartedAt,
  });
  io.emit("history", history);
  io.emit("previousHand", previousHand);
  io.emit("fairness", fairnessState());
  emitLiveBets();

  for (const [socketId, user] of users) {
    const socket = io.sockets.sockets.get(socketId);
    if (socket) {
      socket.emit("finishGame", publicUser(user));
      socket.emit("myBetState", publicUser(user));
    }
  }

  phaseTimer = setTimeout(startBetPhase, 2500);
}

function startPlayingPhase() {
  if (!roundCommitted || !activeServerSeed) {
    gameState = "GAMEEND";
    phaseStartedAt = Date.now();
    io.emit("error", { message: "The next round is not ready. Please wait." });
    phaseTimer = setTimeout(startBetPhase, 5000);
    return;
  }
  gameState = "PLAYING";
  phaseStartedAt = Date.now();
  crashAt = calculateCrashPoint(activeServerSeed, activeRoundId, gameSettings.maxMultiplier);
  emitGame();

  const estimatedSeconds = Math.log(crashAt) / Math.log(1.08);
  phaseTimer = setTimeout(endRound, estimatedSeconds * 1000);
  clearInterval(startPlayingPhase.liveTimer);
  startPlayingPhase.liveTimer = setInterval(() => {
    if (gameState !== "PLAYING") return;
    const elapsed = (Date.now() - phaseStartedAt) / 1000;
    const current = liveMultiplier(elapsed);
    io.emit("gameState", {
      currentNum: current,
      currentSecondNum: 0,
      GameState: "PLAYING",
      time: phaseStartedAt,
    });
  }, 50);
}

async function startBetPhase() {
  gameState = "BET";
  roundCommitted = false;
  crashAt = 1;
  try {
    await loadGameSettings();
    if (!supabaseAdmin) {
      throw new Error("The fairness database is unavailable. Configure SUPABASE_SERVICE_ROLE_KEY.");
    }
    const { data: previousRound, error: previousRoundError } = await supabaseAdmin
      .from("game_rounds")
      .select("round_id, nonce, server_seed, server_seed_hash, max_multiplier, crash_point")
      .not("server_seed", "is", null)
      .order("revealed_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (previousRoundError) throw previousRoundError;
    if (previousRound) {
      latestFairnessProof = {
        roundId: previousRound.round_id,
        nonce: Number(previousRound.nonce),
        serverSeed: previousRound.server_seed,
        serverSeedHash: previousRound.server_seed_hash,
        maxMultiplier: Number(previousRound.max_multiplier),
        crashPoint: Number(previousRound.crash_point),
      };
    }

    roundNonce += 1;
    activeRoundId = crypto.randomUUID();
    activeServerSeed = createServerSeed();
    activeServerSeedHash = hashServerSeed(activeServerSeed);
    const { error: commitError } = await supabaseAdmin.from("game_rounds").insert({
      round_id: activeRoundId,
      nonce: roundNonce,
      server_seed_hash: activeServerSeedHash,
      max_multiplier: gameSettings.maxMultiplier,
    });
    if (commitError) throw commitError;
    roundCommitted = true;
  } catch (error) {
    console.error("Unable to prepare a fair round:", error.message);
    io.emit("error", { message: "The next round is unavailable. Please try again later." });
    phaseTimer = setTimeout(startBetPhase, 5000);
    return;
  }
  phaseStartedAt = Date.now();
  emitGame();
  phaseTimer = setTimeout(startPlayingPhase, 5000);
}

function emitOperationError(socket, error, index) {
  const message = error instanceof Error ? error.message : "The request could not be completed.";
  console.error("Player operation failed:", message);
  const user = users.get(socket.id);
  if (user?.supabase) {
    socket.emit("myInfo", publicUser(user));
    socket.emit("myBetState", publicUser(user));
  }
  socket.emit("error", { message, index });
}

async function refreshUser(user, socket) {
  const { data, error } = await user.supabase
    .from("profiles")
    .select("username, role, balance")
    .eq("id", user.userId)
    .single();
  if (error) throw error;
  user.userName = data.username;
  user.userType = data.role === "admin";
  user.balance = Number(data.balance);
  socket.emit("myInfo", publicUser(user));
}

io.on("connection", (socket) => {
  socket.on("authenticate", async (accessToken, acknowledge = () => {}) => {
    try {
      if (typeof accessToken !== "string" || !accessToken) throw new Error("Sign in to continue.");
      const { data: authData, error: authError } = await supabaseAuth.auth.getUser(accessToken);
      if (authError || !authData.user) throw new Error("Your session is invalid. Please sign in again.");

      const user = createUser(socket.id);
      user.userId = authData.user.id;
      user.supabase = clientForToken(accessToken);
      users.set(socket.id, user);
      await refreshUser(user, socket);

      const { data: activeBets, error: betsError } = await user.supabase
        .from("game_bets")
        .select("id, round_id, side, bet_amount, target, auto, cashout_at, payout, status")
        .eq("user_id", user.userId)
        .eq("status", "active");
      if (betsError) throw betsError;

      for (const savedBet of activeBets || []) {
        const side = savedBet.side;
        if (savedBet.round_id === activeRoundId && (gameState === "BET" || gameState === "PLAYING")) {
          user[side] = {
            ...user[side],
            auto: savedBet.auto,
            betted: true,
            betAmount: Number(savedBet.bet_amount),
            target: Number(savedBet.target),
            betId: savedBet.id,
          };
        } else {
          const { error } = await user.supabase.rpc("submit_game_loss", { p_bet_id: savedBet.id });
          if (error) throw error;
        }
      }
      if ((activeBets || []).some((bet) => bet.round_id !== activeRoundId || gameState !== "PLAYING")) {
        await refreshUser(user, socket);
      }

      socket.emit("myBetState", publicUser(user));
      emitLiveBets();
      acknowledge({ success: true });
    } catch (error) {
      users.delete(socket.id);
      emitOperationError(socket, error);
      acknowledge({ error: error instanceof Error ? error.message : "Authentication failed." });
    }
  });

  socket.on("getTransactions", async () => {
    const user = users.get(socket.id);
    if (!user?.supabase) {
      socket.emit("transactions", []);
      return;
    }
    try {
      const { data, error } = await user.supabase
        .from("wallet_transactions")
        .select("type, amount, status, payment_method, receipt_reference, destination, metadata, created_at")
        .eq("user_id", user.userId)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      socket.emit("transactions", (data || []).map((item) => ({
        type: `${item.type[0].toUpperCase()}${item.type.slice(1)}${item.status === "pending" ? " (pending)" : item.status === "rejected" ? " (rejected)" : ""}`,
        amount: Number(item.amount),
        date: new Date(item.created_at).getTime(),
        receiptReference: item.receipt_reference || undefined,
      })));
    } catch (error) {
      emitOperationError(socket, error);
    }
  });

  socket.on("getChatHistory", () => {
    socket.emit("chatHistory", chatMessages);
  });

  socket.on("sendChatMessage", (rawMessage, acknowledge = () => {}) => {
    const reply = typeof acknowledge === "function" ? acknowledge : () => {};
    const user = users.get(socket.id);
    if (!user?.supabase) {
      reply({ error: "Sign in to send chat messages." });
      return;
    }

    const text = typeof rawMessage === "string" ? rawMessage.trim() : "";
    if (!text || text.length > 300) {
      reply({ error: "Chat messages must contain 1 to 300 characters." });
      return;
    }

    const now = Date.now();
    if (now - (user.lastChatSentAt || 0) < 1000) {
      reply({ error: "Please wait a moment before sending another message." });
      return;
    }
    user.lastChatSentAt = now;

    const message = {
      id: `${now}-${socket.id}`,
      name: user.userName || "Player",
      text,
      sentAt: now,
    };
    chatMessages.push(message);
    if (chatMessages.length > 100) chatMessages.shift();
    io.emit("chatMessage", message);
    reply({ success: true });
  });

  socket.on("syncGameSettings", async (acknowledge = () => {}) => {
    const reply = typeof acknowledge === "function" ? acknowledge : () => {};
    const user = users.get(socket.id);
    if (!user?.supabase || !user.userType) {
      reply({ error: "Administrator access required." });
      return;
    }
    try {
      await loadGameSettings();
      emitGameControls();
      reply({ success: true });
    } catch (error) {
      console.error("Unable to synchronize game settings:", error.message);
      reply({ error: "Unable to synchronize game settings with the server." });
    }
  });

  socket.on("logout", () => {
    users.delete(socket.id);
    socket.emit("myInfo", publicUser(createUser(socket.id)));
    emitLiveBets();
  });

  socket.on("deposit", async (data) => {
    const payload = data && typeof data === "object" ? data : {};
    const user = users.get(socket.id);
    if (!user?.supabase) {
      socket.emit("error", { message: "Please login or sign up first" });
      return;
    }
    const amount = Number(payload.amount);
    try {
      const { error } = await user.supabase.rpc("submit_wallet_deposit", {
        p_amount: amount,
        p_payment_method: String(payload.paymentMethod || ""),
        p_receipt_reference: String(payload.receiptReference || "").trim(),
      });
      if (error) throw error;
      socket.emit("depositComplete", { amount, status: "pending" });
      socket.emit("success", "Deposit request submitted and pending admin review");
      socket.emit("getTransactions");
    } catch (error) {
      emitOperationError(socket, error);
    }
  });

  socket.on("withdraw", async (data) => {
    const payload = data && typeof data === "object" ? data : {};
    const user = users.get(socket.id);
    if (!user?.supabase) {
      socket.emit("error", { message: "Please login or sign up first" });
      return;
    }
    const amount = Number(payload.amount);
    try {
      const { data: result, error } = await user.supabase.rpc("submit_wallet_withdrawal", {
        p_amount: amount,
        p_method: String(payload.method || ""),
        p_destination: String(payload.destination || "").trim(),
      });
      if (error) throw error;
      await refreshUser(user, socket);
      socket.emit("withdrawalComplete", { amount, balance: Number(result.balance), status: "pending" });
      socket.emit("success", "Withdrawal request submitted for admin review; approved payouts are processed manually");
      socket.emit("getTransactions");
    } catch (error) {
      emitOperationError(socket, error);
    }
  });

  socket.on("enterRoom", () => {
    if (!users.has(socket.id)) users.set(socket.id, createUser(socket.id));
    const user = users.get(socket.id);
    socket.emit("myInfo", publicUser(user));
    socket.emit("myBetState", publicUser(user));
    socket.emit("getBetLimits", { min: gameSettings.minBet, max: gameSettings.maxBet });
    socket.emit("history", history);
    emitLiveBets();
    socket.emit("previousHand", previousHand);
    socket.emit("gameControls", {
      bettingEnabled: gameSettings.bettingEnabled,
      cashoutsEnabled: gameSettings.cashoutsEnabled,
      maxMultiplier: gameSettings.maxMultiplier,
    });
    socket.emit("gameState", {
      currentNum: gameState === "GAMEEND" ? crashAt : 1,
      currentSecondNum: 0,
      GameState: gameState,
      time: phaseStartedAt,
    });
    socket.emit("fairness", fairnessState());
  });

  socket.on("getAdminLivePlayers", () => {
    const user = users.get(socket.id);
    if (!user?.supabase || !user.userType) {
      socket.emit("error", { message: "Administrator access required." });
      return;
    }
    socket.emit("adminLivePlayers", livePlayersForAdmin());
  });

  socket.on("playBet", async (data) => {
    const user = users.get(socket.id);
    if (!user?.supabase) {
      socket.emit("error", { message: "Please sign in before placing a bet" });
      return;
    }
    const side = data.type === "s" ? "s" : "f";
    if (!supabaseAdmin) {
      emitOperationError(
        socket,
        new Error("Betting and cash-outs are unavailable. Configure SUPABASE_SERVICE_ROLE_KEY on the game server and restart it."),
        side,
      );
      return;
    }
    const bet = user[side];
    const amount = Number(data.betAmount);
    const target = Number(data.target);

    if (gameState !== "BET") {
      socket.emit("error", { index: side, message: "Bets are closed for this round" });
      return;
    }
    if (!roundCommitted) {
      socket.emit("error", { index: side, message: "This round is not ready for bets." });
      return;
    }
    if (!gameSettings.bettingEnabled) {
      socket.emit("error", { index: side, message: "Betting is currently disabled by the administrator." });
      return;
    }
    if (!gameSettings.cashoutsEnabled) {
      socket.emit("error", { index: side, message: "New bets are paused because in-game cash-outs are disabled." });
      return;
    }
    if (!Number.isFinite(amount) || amount < gameSettings.minBet || amount > gameSettings.maxBet) {
      socket.emit("error", { index: side, message: "Invalid bet amount" });
      return;
    }
    if (bet.betted || bet.pending) {
      socket.emit("error", { index: side, message: "You already placed this bet" });
      return;
    }

    const roundId = activeRoundId;
    bet.pending = true;
    bet.pendingAmount = amount;
    try {
      const { data: result, error } = await user.supabase.rpc("submit_game_bet", {
        p_round_id: roundId,
        p_side: side,
        p_amount: amount,
        p_target: Number.isFinite(target) ? target : 2,
        p_auto: Boolean(data.auto),
      });
      if (error) {
        if (error.message.includes("Insufficient balance")) socket.emit("recharge");
        throw error;
      }
      if (roundId !== activeRoundId || gameState !== "BET") {
        const { error: lossError } = await user.supabase.rpc("submit_game_loss", { p_bet_id: result.id });
        if (lossError) throw lossError;
        bet.pending = false;
        bet.pendingAmount = 0;
        await refreshUser(user, socket);
        return;
      }
      bet.pending = false;
      bet.pendingAmount = 0;
      bet.betted = true;
      bet.cashouted = false;
      bet.betAmount = amount;
      bet.target = Number.isFinite(target) ? target : 2;
      bet.cashAmount = 0;
      bet.cashoutAt = null;
      bet.auto = Boolean(data.auto);
      bet.betId = result.id;
      user.balance = Number(result.balance);
      socket.emit("myInfo", publicUser(user));
      socket.emit("myBetState", publicUser(user));
      emitLiveBets();
      socket.emit("success", "Bet placed");
    } catch (error) {
      bet.pending = false;
      bet.pendingAmount = 0;
      socket.emit("myInfo", publicUser(user));
      emitOperationError(socket, error, side);
    }
  });

  socket.on("cashOut", async (data) => {
    const user = users.get(socket.id);
    if (!user?.supabase) return;
    const side = data.type === "s" ? "s" : "f";
    const bet = user[side];

    if (gameState !== "PLAYING" || !bet.betted || bet.cashouted || !bet.betId) return;
    if (!supabaseAdmin) {
      emitOperationError(
        socket,
        new Error("In-game cash-outs are unavailable. Configure SUPABASE_SERVICE_ROLE_KEY on the game server and restart it."),
        side,
      );
      return;
    }

    let cashOutAt = Number(data.endTarget);
    if (!Number.isFinite(cashOutAt) || cashOutAt < 1) cashOutAt = 1;
    if (cashOutAt >= crashAt) cashOutAt = crashAt;

    const elapsedSeconds = (Date.now() - phaseStartedAt) / 1000;
    const liveAtCashOut = liveMultiplier(elapsedSeconds);
    if (liveAtCashOut + 0.01 < cashOutAt) return;

    try {
      const { data: result, error } = await supabaseAdmin.rpc("cash_out_game_bet", {
        p_user_id: user.userId,
        p_bet_id: bet.betId,
        p_cashout_at: cashOutAt,
      });
      if (error) throw error;
      bet.cashouted = true;
      bet.betted = false;
      bet.cashAmount = Number(result.payout);
      bet.cashoutAt = cashOutAt;
      user.balance = Number(result.balance);
      bet.betId = null;

      myBets.unshift({
        _id: Date.now(),
        name: user.userName,
        betAmount: bet.betAmount,
        cashoutAt: cashOutAt,
        cashouted: true,
        date: Date.now(),
      });
      if (myBets.length > 500) myBets.pop();

      socket.emit("myInfo", publicUser(user));
      socket.emit("myBetState", publicUser(user));
      emitLiveBets();
      socket.emit("success", `Cashed out at ${cashOutAt.toFixed(2)}x`);
      socket.emit("getTransactions");
    } catch (error) {
      emitOperationError(socket, error, side);
    }
  });

  socket.on("disconnect", () => {
    users.delete(socket.id);
    emitLiveBets();
  });
});

httpServer.listen(PORT, "0.0.0.0", () => {
  console.log(`Game server running at http://localhost:${PORT}`);
});

let frontend = null;
if (!IS_PRODUCTION) {
  frontend = spawn(
    process.platform === "win32" ? "npx.cmd" : "npx",
    ["react-app-rewired", "start"],
    {
      cwd: __dirname,
      env: {
        ...process.env,
        PORT: String(FRONTEND_PORT),
        REACT_APP_API_URL: `http://localhost:${PORT}`,
        BROWSER: "none",
      },
      stdio: "inherit",
    }
  );
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    if (frontend && !frontend.killed) frontend.kill(signal);
    clearTimeout(phaseTimer);
    httpServer.close(() => process.exit(0));
  });
}

startBetPhase();
