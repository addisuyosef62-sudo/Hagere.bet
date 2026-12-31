import React from "react";
import Header from "./components/header";
import BetsUsers from "./components/bet-users";
import Main from "./components/Main";
// import { useCrashContext } from "./components/Main/context";
import propeller from "./assets/images/propeller.png";

import Context from "./context";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { login, logout, signup, socket } from "./context";
import { supabase } from "./supabase";
import "./components/auth.scss";
import WalletPage from "./components/wallet";
import AdminPage from "./components/admin";
import "./components/global-theme.scss";
import profileIcon from "./assets/images/user.svg";
import couponCodeImage from "./assets/images/coupon-code.png";
import shamoCoinImage from "./assets/images/shamo-coin.png";
import vipCrownImage from "./assets/images/vip-crown.png";
// import "./App.scss";

function App() {
  const location = useLocation();
  const { unityReadyToUnmount } = React.useContext(Context);
  const [renderedPath, setRenderedPath] = React.useState(location.pathname);

  React.useEffect(() => {
    if (renderedPath === "/game" && location.pathname !== "/game" && !unityReadyToUnmount) {
      return;
    }
    setRenderedPath(location.pathname);
  }, [location.pathname, renderedPath, unityReadyToUnmount]);

  const isGame = renderedPath === "/game";
  const isAuth = renderedPath === "/login" || renderedPath === "/signup";
  const isWallet = renderedPath === "/wallet";
  const isAdmin = renderedPath.startsWith("/admin");
  const isInvite = renderedPath === "/invite";
  const isCoupon = renderedPath === "/coupon";

  if (renderedPath === "/") {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className={`main-container ${isAuth ? "auth-shell" : isGame ? "game-shell" : "site-shell"}`}>
      {isGame && <Header />}
      {isAuth ? <AuthPage /> : isGame ? <GameView /> : isWallet ? <WalletPage /> : isAdmin ? <AdminPage /> : isInvite ? <InvitePage /> : isCoupon ? <CouponPage /> : <SitePage />}
      {!isAuth && !isAdmin && <FooterNavigation />}
    </div>
  );
}

function GameView() {
  const { unityLoading, currentProgress, rechargeState } = React.useContext(Context);
  return (
    <>
      <Link className="game-home-back" to="/home" aria-label="Back to home">
        <span aria-hidden="true">‹</span> Home
      </Link>
      {!unityLoading && (
        <div className="myloading">
          <div className="loading-container">
            <div className="rotation">
              <img alt="propeller" src={propeller}></img>
            </div>
            <div className="waiting">
              <div
                style={{ width: `${currentProgress * 1.111 + 0.01}%` }}
              ></div>
            </div>
            <p>{Number(currentProgress * 1.111 + 0.01).toFixed(2)}%</p>
          </div>
        </div>
      )}
      {rechargeState && (
        <div className="recharge">
          <div className="recharge-body">
            <div className="recharge-body-font">
              Insufficient balance amount
            </div>
            <span>Tap your balance in the game header to open Wallet.</span>
          </div>
        </div>
      )}
      <div className="game-container">
        <BetsUsers />
        <Main />
      </div>
    </>
  );
}

function AuthPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const isSignup = location.pathname === "/signup";
  const [method, setMethod] = React.useState<"email" | "phone">("email");
  const [identifier, setIdentifier] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [message, setMessage] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const requestedNext = new URLSearchParams(location.search).get("next");
  const redirectTo = requestedNext === "/game" || requestedNext === "/wallet" || requestedNext === "/coupon" ? requestedNext : "/home";

  const normalizePhone = (value: string) => {
    const trimmed = value.trim();
    const digits = trimmed.replace(/\D/g, "");
    if (trimmed.startsWith("+")) return `+${digits}`;
    if (digits.length === 10) return `+91${digits}`;
    return digits ? `+${digits}` : "";
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setMessage("");
    setSubmitting(true);
    try {
      const credential = method === "phone" ? normalizePhone(identifier) : identifier.trim();
      if (method === "phone" && (!credential || credential.length < 9 || credential.length > 16)) {
        throw new Error("Enter a valid phone number with country code.");
      }
      if (isSignup) {
        const signedIn = await signup(credential, password, method);
        if (!signedIn) {
          setMessage(method === "email"
            ? "Check your email for the confirmation link, then sign in."
            : "Check your phone for the confirmation code, then sign in.");
          return;
        }
      } else {
        await login(credential, password, method);
      }
      navigate(redirectTo, { replace: true });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Authentication failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-page">
      <section className="auth-panel">
        <header className="auth-header">
          <div className="auth-brand">GAME<br />ANYWHERE</div>
          <nav aria-label="Account navigation">
            <Link to={isSignup ? `/login${location.search}` : `/signup${location.search}`}>
              {isSignup ? "SIGN IN" : "JOIN"}
            </Link>
            <span>{isSignup ? "JOIN" : "SIGN IN"}</span>
          </nav>
          <span className="auth-language">EN</span>
        </header>
        <div className="auth-layout">
          <div className="auth-form-side">
            <span className="auth-kicker">START FOR FREE</span>
            <h1>{isSignup ? "CREATE ACCOUNT" : "SIGN IN"}</h1>
            <p className="auth-switch">
              {isSignup ? "Already a member?" : "Don't have an account?"}{" "}
              <Link to={isSignup ? `/login${location.search}` : `/signup${location.search}`}>
                {isSignup ? "Log in" : "Create one"}
              </Link>
            </p>
            <form className="auth-form" onSubmit={submit}>
              <div className="auth-method-selector" role="group" aria-label="Sign-in method">
                <button
                  type="button"
                  aria-pressed={method === "email"}
                  onClick={() => {
                    setMethod("email");
                    setIdentifier("");
                    setMessage("");
                  }}
                >
                  Email
                </button>
                <button
                  type="button"
                  aria-pressed={method === "phone"}
                  onClick={() => {
                    setMethod("phone");
                    setIdentifier("");
                    setMessage("");
                  }}
                >
                  Phone
                </button>
              </div>
              <label htmlFor="auth-identifier">{method === "email" ? "Email" : "Phone number"}</label>
              <input
                id="auth-identifier"
                type={method === "email" ? "email" : "tel"}
                inputMode={method === "phone" ? "tel" : undefined}
                placeholder={method === "email" ? "you@example.com" : "+91 98765 43210"}
                value={identifier}
                onChange={(event) => setIdentifier(event.target.value)}
                autoComplete={method === "email" ? "email" : "tel"}
                required
              />
              {method === "phone" && (
                <p className="auth-method-note">Phone authentication requires a configured SMS provider.</p>
              )}
              <label htmlFor="auth-password">Password</label>
              <input
                id="auth-password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete={isSignup ? "new-password" : "current-password"}
                required
              />
              <button type="submit" disabled={submitting}>{submitting ? "PLEASE WAIT..." : isSignup ? "CREATE ACCOUNT" : "LOGIN"}</button>
              {message && <p className="auth-message" role="alert">{message}</p>}
            </form>
          </div>
          <aside className="auth-art" aria-hidden="true">
            <div className="auth-art-glow"></div>
            <div className="auth-art-orbit"></div>
            <div className="auth-art-character">
              <span className="auth-art-head"></span>
              <span className="auth-art-body"></span>
              <span className="auth-art-leg left"></span>
              <span className="auth-art-leg right"></span>
              <span className="auth-art-gamepad">✦</span>
            </div>
            <div className="auth-art-caption">YOUR NEXT<br />ADVENTURE<br /><strong>STARTS HERE</strong></div>
          </aside>
        </div>
      </section>
    </main>
  );
}

function FooterNavigation() {
  const location = useLocation();
  const links = [
    { to: "/home", label: "Home", icon: "home" },
    { to: "/game", label: "Game", icon: "game" },
    { to: "/profile", label: "Profile", icon: "profile" },
    { to: "/wallet", label: "Wallet", icon: "wallet" },
    { to: "/invite", label: "Invite", icon: "invite" },
  ] as const;

  return (
    <nav className="bottom-navigation" aria-label="Main navigation">
      {links.map(({ to, label, icon }) => (
        <Link
          key={to}
          to={to}
          className={location.pathname === to ? "active" : ""}
          aria-current={location.pathname === to ? "page" : undefined}
        >
          <span className="bottom-navigation-icon" aria-hidden="true">
            <FooterNavigationIcon icon={icon} />
          </span>
          <span>{label}</span>
        </Link>
      ))}
    </nav>
  );
}

type FooterIconName = "home" | "game" | "profile" | "wallet" | "invite";

function FooterNavigationIcon({ icon }: { icon: FooterIconName }) {
  if (icon === "profile") return <img src={profileIcon} alt="" />;

  const iconProps = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    viewBox: "0 0 24 24",
  };

  if (icon === "home") {
    return (
      <svg {...iconProps}>
        <path d="m3.5 10 8.5-7 8.5 7" />
        <path d="M5.5 9v11h13V9M9 20v-6h6v6" />
      </svg>
    );
  }

  if (icon === "game") {
    return (
      <svg {...iconProps}>
        <circle cx="12" cy="12" r="9" />
        <path d="m10 8.5 5.5 3.5-5.5 3.5z" fill="currentColor" stroke="none" />
      </svg>
    );
  }

  if (icon === "wallet") {
    return (
      <svg {...iconProps}>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="M3 9h18" />
        <circle cx="17.5" cy="14" r="1" fill="currentColor" stroke="none" />
      </svg>
    );
  }

  return (
    <svg {...iconProps}>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 20c0-3.3 2.7-5 6-5 2.2 0 4.1.7 5.2 2" />
      <path d="M19 11v6m-3-3h6" />
    </svg>
  );
}

function SitePage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { state } = React.useContext(Context);
  const [transactions, setTransactions] = React.useState<any[]>([]);

  React.useEffect(() => {
    const onTransactions = (items: any[]) => setTransactions(items);
    socket.on("transactions", onTransactions);
    socket.emit("getTransactions");
    return () => {
      socket.off("transactions", onTransactions);
    };
  }, [location.pathname, state.userInfo.userName]);

  if (location.pathname === "/profile") {
    return (
      <main className="site-page profile-page">
        <section className="page-card">
          <span className="eyebrow">PLAYER ACCOUNT</span>
          <h1>{state.userInfo.userName ? "Phone account" : "Guest Player"}</h1>
          <p>{state.userInfo.userName ? "Signed in to Aviator" : "Login or sign up to use your player account."}</p>
          <div className="profile-grid">
            <div><span>Balance</span><strong>ETB {Number(state.userInfo.balance).toFixed(2)}</strong></div>
            <div><span>Player status</span><strong>{state.userInfo.userName ? "Active" : "Guest"}</strong></div>
          </div>
          <button className="primary-action" onClick={() => navigate(state.userInfo.userName ? "/wallet" : "/login?next=/wallet")}>Manage Wallet</button>
          {state.userInfo.userType && <button className="primary-action" onClick={() => navigate("/admin")}>Admin dashboard</button>}
          {state.userInfo.userName ? (
            <button className="primary-action" onClick={() => {
              void logout().then(() => navigate("/login")).catch((error: unknown) => {
                console.error("Unable to sign out.", error);
              });
            }}>Log out</button>
          ) : (
            <button className="primary-action" onClick={() => navigate("/login")}>Login / Sign Up</button>
          )}
        </section>
      </main>
    );
  }

  if (location.pathname === "/coupon") {
    return <CouponPage />;
  }

  if (location.pathname === "/transactions") {
    return (
      <main className="site-page transactions-page">
        <section className="page-card wide-card">
          <div className="page-heading">
            <div><span className="eyebrow">ACCOUNT HISTORY</span><h1>Transactions</h1></div>
            <button className="secondary-action" onClick={() => socket.emit("getTransactions")}>Refresh</button>
          </div>
          {transactions.length ? (
            <div className="transaction-list">
              {transactions.map((item, index) => (
                <div className="transaction-row" key={`${item.date}-${index}`}>
                  <div>
                    <strong>{item.type}</strong>
                    <span>{new Date(item.date).toLocaleString()}</span>
                    {item.receiptReference && <span>Receipt: {item.receiptReference}</span>}
                  </div>
                  <b className={item.amount >= 0 ? "positive" : "negative"}>{item.amount >= 0 ? "+" : ""}{Number(item.amount).toFixed(2)} ETB</b>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-state">No transactions yet</div>
          )}
        </section>
      </main>
    );
  }

  return (
    <main className="site-page home-page">
      <section className="hero-card">
        <div className="hero-copy">
          <span className="eyebrow">WELCOME</span>
          <h1>Ready to <span>play?</span></h1>
          <p>Open the game whenever you’re ready for your next round.</p>
          <button className="play-button" onClick={() => navigate("/game")}>
            <span>PLAY NOW</span><b>›</b>
          </button>
        </div>
      </section>
      <section className="home-promos" aria-label="Rewards and promotions">
        <button type="button" className="home-promo-card" onClick={() => navigate("/coupon")}>
          <img src={couponCodeImage} alt="" />
          <span><strong>Coupon code</strong><small>Redeem a code</small></span>
        </button>
        <button type="button" className="home-promo-card" disabled>
          <img src={shamoCoinImage} alt="" />
          <span><strong>SHAMO</strong><small>Coming soon</small></span>
        </button>
        <button type="button" className="home-promo-card" disabled>
          <img src={vipCrownImage} alt="" />
          <span><strong>VIP Club</strong><small>Coming soon</small></span>
        </button>
      </section>
      <section className="quick-links">
        <Link to="/game"><strong>Game</strong><span>Open game</span></Link>
        <Link to="/profile"><strong>Profile</strong><span>Account and balance</span></Link>
        <Link to="/transactions"><strong>Transactions</strong><span>Deposits and bets</span></Link>
      </section>
    </main>
  );
}

function CouponPage() {
  const { state, update } = React.useContext(Context);
  const [code, setCode] = React.useState("");
  const [message, setMessage] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const redeem = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!state.userInfo.userName) {
      setMessage("Sign in before redeeming a coupon.");
      return;
    }

    setSubmitting(true);
    setMessage("");
    try {
      const { data, error } = await supabase.rpc("redeem_coupon", { p_code: code.trim() });
      if (error) throw error;
      if (!data?.success) {
        setMessage(data?.message || "Unable to redeem this coupon.");
        return;
      }

      const amount = Number(data.amount);
      const balance = Number(data.balance);
      if (!Number.isFinite(amount) || !Number.isFinite(balance)) {
        throw new Error("The coupon response was invalid. Contact support before retrying.");
      }
      update({ userInfo: { ...state.userInfo, balance } });
      setCode("");
      setMessage(`ETB ${amount.toFixed(2)} was added to your balance.`);
      socket.emit("getTransactions");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to redeem this coupon.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="site-page profile-page">
      <section className="page-card coupon-card">
        <span className="eyebrow">PLAYER REWARD</span>
        <h1>Redeem a coupon</h1>
        {state.userInfo.userName ? (
          <>
            <p>Enter your six-digit code. Each code can be used once per account while redemptions remain.</p>
            <form className="coupon-form" onSubmit={redeem}>
              <label htmlFor="coupon-code">Coupon code</label>
              <input
                id="coupon-code"
                inputMode="numeric"
                pattern="[0-9]{6}"
                autoComplete="off"
                maxLength={6}
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="000000"
                required
              />
              <button className="primary-action" disabled={submitting || code.length !== 6}>
                {submitting ? "Redeeming..." : "Redeem code"}
              </button>
            </form>
          </>
        ) : (
          <>
            <p>Sign in to redeem a coupon to your player balance.</p>
            <Link className="primary-action" to="/login?next=/coupon">Sign in</Link>
          </>
        )}
        {message && <p className="coupon-message" role="status">{message}</p>}
      </section>
    </main>
  );
}

function InvitePage() {
  const inviteLink = `${window.location.origin}/signup`;
  const [feedback, setFeedback] = React.useState("");

  const copyInviteLink = async () => {
    if (!navigator.clipboard?.writeText) {
      setFeedback("Copy isn't available in this browser. Select the link above to copy it.");
      return;
    }

    try {
      await navigator.clipboard.writeText(inviteLink);
      setFeedback("Invite link copied.");
    } catch (error) {
      console.error("Unable to copy the invite link.", error);
      setFeedback("Couldn't copy automatically. Select the link above to copy it.");
    }
  };

  return (
    <main className="site-page profile-page">
      <section className="page-card invite-card">
        <span className="eyebrow">PLAY TOGETHER</span>
        <h1>Invite a friend</h1>
        <p>Share this link so your friends can create an account and join the game.</p>
        <label className="invite-link-label" htmlFor="invite-link">Your invite link</label>
        <input id="invite-link" className="invite-link-input" readOnly value={inviteLink} onFocus={(event) => event.currentTarget.select()} />
        <button className="primary-action" onClick={copyInviteLink}>Copy invite link</button>
        {feedback && <p className="invite-feedback" role="status">{feedback}</p>}
      </section>
    </main>
  );
}

export default App;
