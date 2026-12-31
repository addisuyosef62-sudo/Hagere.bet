# Aviator Crash Game ✈️

**Aviator Crash Game** is an exciting and dynamic multiplayer betting game where players test their luck and timing to win big! With a sleek, responsive interface and real-time gameplay powered by cutting-edge technologies, this game offers an engaging experience for users.

## 📞 Contact

For inquiries, collaborations, or support, feel free to reach out:

- 🎮 Discord: `cashblaze129`
- 📱 Telegram: @cashblaze129
- 💼 LinkedIn: [Keyvel Bitcoin Solana](https://www.linkedin.com/in/keyvel-bitcoin-solana)

## 🌟 Features

### 🎮 Game Mechanics

- **Place Bets**: Choose your bet amount and join the game.
- **Real-Time Multiplier**: Watch the multiplier increase as the plane takes off.
- **Cash Out**: Withdraw your winnings before the plane crashes.
- **Unpredictable Crashes**: Adds excitement and keeps players on edge.

### 📈 Core Highlights

- **Real-Time Updates**: Powered by WebSocket for seamless gameplay.
- **Provably Fair System**: Transparent and verifiable fairness for every round.
- **User-Friendly UI**: Designed with Tailwind CSS for a smooth, responsive experience.
- **Leaderboards**: Track top players and compare performances.

### 🔒 Security & Transparency

- Secure login and gameplay.
- Provably fair crash algorithm ensures trustworthiness.

## 🛠️ Tech Stack

### Frontend

- **React.js**: For building a dynamic and responsive UI.
- **TypeScript:** Ensures robust and scalable code.
- **Tailwind CSS**: Provides a sleek and modern design.
- **Socket.IO**: Enables real-time communication between players and the server.

### Backend

- **Node.js**: High-performance server-side logic.
- **TypeScript**: For type safety and maintainability.
- **Socket.IO**: Real-time communication.
- **MongoDB**: Efficient database for managing user data and game states.

## 📂 Project Structure

```
aviator-crash-game/
├── aviator-front/
│   ├── src/
│   │   ├── @types/
│   │   ├── components/
│   │   ├── assets/
│   │   ├── utils/
├── aviator-back/
│   ├── src/
│   │   ├── controllers/
│   │   ├── models/
│   │   ├── routes/
│   │   ├── services/
│   │   └── utils/
```

---

## Local setup

The app uses Supabase Auth and Postgres for accounts and wallet history. The
workspace's ignored `.env.local` contains the project URL and publishable key.
Keep `SUPABASE_SERVICE_ROLE_KEY` server-only: add it to `.env.local` without a
`REACT_APP_` prefix to enable server-verified game cashouts. Never place that
secret in client code or a deployed frontend environment.

Install dependencies and run the local API, socket server, and React app:

```
npm install --legacy-peer-deps
npm start
```

New accounts may require email confirmation, depending on the Supabase Auth
settings. Wallet transfers are manual: users pay to the configured account and
submit a receipt reference for administrator review. Approved withdrawals are
also processed manually; no payment gateway or automatic verification is
connected.

Administrators can generate six-digit coupons with a fixed ETB credit per
account and a maximum number of unique redemptions. Each account can redeem a
coupon once; failed code attempts are rate limited.

Crash rounds use a generated 32-byte server seed. The SHA-256 commitment and
20x maximum are published before bets open; after the round, the seed and crash
result are revealed. The result is derived from HMAC-SHA256 of the server seed
and round ID. Let `sample` be the first 52 HMAC bits divided by `2^52`; the
uncapped result is `max(1, floor(0.99 / (1 - sample) * 100) / 100)`. The
published 20x maximum is then applied. Operators cannot choose live crash
points. Round proofs are retained for verification.

## Render deployment

Create a Blueprint from this repository using `render.yaml`. The service builds
the React frontend and serves it from the same Node process as the API and
Socket.IO game server.

Set these Render environment variables when prompted:

- `REACT_APP_SUPABASE_URL`
- `REACT_APP_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server-only secret)

The frontend connects to the same Render service automatically. The free web
service can sleep while idle and is intended for testing, not production use.

## 🎉 How to Play

- Sign up or log in to your account.
- Place your bet and wait for the round to begin.
- Watch the multiplier increase and decide when to cash out.
- Win big if you cash out before the crash!

## 📜 Provably Fair

Each game round is provably fair, ensuring that the outcome is random and cannot be tampered with.
