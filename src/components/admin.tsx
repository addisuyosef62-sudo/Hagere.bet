import React from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import Context, { login, socket } from "../context";
import { supabase } from "../supabase";

interface Profile {
  id: string;
  username: string;
  role: "player" | "admin";
  balance: number;
  created_at: string;
}

interface WalletRequest {
  id: number;
  user_id: string;
  type: string;
  amount: number;
  status: string;
  payment_method: string | null;
  receipt_reference: string | null;
  destination: string | null;
  created_at: string;
}

interface GameSettings {
  min_bet: number;
  max_bet: number;
  max_multiplier: number;
  betting_enabled: boolean;
  cashouts_enabled: boolean;
}

type PaymentMethodType = "deposit" | "withdrawal";

interface PaymentMethod {
  id: string;
  method_type: PaymentMethodType;
  name: string;
  destination: string;
  instructions: string;
  enabled: boolean;
  sort_order: number;
}

interface Coupon {
  code: string;
  amount: number;
  redemption_limit: number;
  redemption_count: number;
  created_at: string;
}

interface LivePlayerBet {
  side: string;
  amount: number;
  status: string;
  cashoutAt: number | null;
}

interface LivePlayer {
  userId: string;
  name: string;
  bets: LivePlayerBet[];
}

const adminSections = [
  { path: "requests", label: "Wallet requests" },
  { path: "live", label: "Live players" },
  { path: "game", label: "Game settings" },
  { path: "coupons", label: "Coupons" },
  { path: "payments", label: "Payment methods" },
  { path: "users", label: "Users" },
] as const;

function normalizePhone(value: string) {
  const trimmed = value.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("+")) return `+${digits}`;
  if (digits.length === 10) return `+91${digits}`;
  return digits ? `+${digits}` : "";
}

export default function AdminPage() {
  const { state } = React.useContext(Context);
  const location = useLocation();
  const [profiles, setProfiles] = React.useState<Profile[]>([]);
  const [requests, setRequests] = React.useState<WalletRequest[]>([]);
  const [coupons, setCoupons] = React.useState<Coupon[]>([]);
  const [livePlayers, setLivePlayers] = React.useState<LivePlayer[]>([]);
  const [couponAmount, setCouponAmount] = React.useState("50");
  const [couponRedemptionLimit, setCouponRedemptionLimit] = React.useState("1");
  const [generatedCouponCode, setGeneratedCouponCode] = React.useState("");
  const [paymentMethods, setPaymentMethods] = React.useState<PaymentMethod[]>([]);
  const [editingPaymentMethodId, setEditingPaymentMethodId] = React.useState("");
  const [paymentMethodType, setPaymentMethodType] = React.useState<PaymentMethodType>("deposit");
  const [paymentMethodName, setPaymentMethodName] = React.useState("");
  const [paymentMethodDestination, setPaymentMethodDestination] = React.useState("");
  const [paymentMethodInstructions, setPaymentMethodInstructions] = React.useState("");
  const [paymentMethodEnabled, setPaymentMethodEnabled] = React.useState(true);
  const [settings, setSettings] = React.useState<GameSettings>({
    min_bet: 1,
    max_bet: 1000,
    max_multiplier: 20,
    betting_enabled: true,
    cashouts_enabled: true,
  });
  const [adjustmentUser, setAdjustmentUser] = React.useState("");
  const [adjustment, setAdjustment] = React.useState("");
  const [adjustmentNote, setAdjustmentNote] = React.useState("");
  const [reviewNote, setReviewNote] = React.useState("");
  const [message, setMessage] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [loginMethod, setLoginMethod] = React.useState<"email" | "phone">("email");
  const [loginIdentifier, setLoginIdentifier] = React.useState("");
  const [loginPassword, setLoginPassword] = React.useState("");

  const refresh = React.useCallback(async () => {
    const [profilesResult, requestsResult, settingsResult, paymentMethodsResult, couponsResult] = await Promise.all([
      supabase.from("profiles").select("id, username, role, balance, created_at").order("created_at", { ascending: false }),
      supabase.from("wallet_transactions").select("id, user_id, type, amount, status, payment_method, receipt_reference, destination, created_at").in("type", ["deposit", "withdrawal"]).order("created_at", { ascending: false }).limit(200),
      supabase.from("game_settings").select("min_bet, max_bet, max_multiplier, betting_enabled, cashouts_enabled").eq("id", 1).single(),
      supabase.from("wallet_payment_methods").select("id, method_type, name, destination, instructions, enabled, sort_order").order("sort_order", { ascending: true }).order("name", { ascending: true }),
      supabase.from("coupons").select("code, amount, redemption_limit, redemption_count, created_at").order("created_at", { ascending: false }).limit(100),
    ]);
    if (profilesResult.error) throw profilesResult.error;
    if (requestsResult.error) throw requestsResult.error;
    if (settingsResult.error) throw settingsResult.error;
    if (paymentMethodsResult.error) throw paymentMethodsResult.error;
    if (couponsResult.error) throw couponsResult.error;
    setProfiles(profilesResult.data || []);
    setRequests(requestsResult.data || []);
    setSettings(settingsResult.data);
    setPaymentMethods((paymentMethodsResult.data || []) as PaymentMethod[]);
    setCoupons((couponsResult.data || []) as Coupon[]);
  }, []);

  React.useEffect(() => {
    if (!state.userInfo.userType) return;
    const onLivePlayers = (players: LivePlayer[]) => setLivePlayers(players);
    socket.on("adminLivePlayers", onLivePlayers);
    socket.emit("getAdminLivePlayers");
    return () => {
      socket.off("adminLivePlayers", onLivePlayers);
    };
  }, [state.userInfo.userType]);

  const syncGameSettings = () => new Promise<void>((resolve, reject) => {
    socket.emit("syncGameSettings", (result: { error?: string }) => {
      if (result?.error) reject(new Error(result.error));
      else resolve();
    });
  });

  React.useEffect(() => {
    if (!state.userInfo.userType) return;
    void refresh().catch((error: unknown) => {
      setMessage(error instanceof Error ? error.message : "Unable to load admin data.");
    });
  }, [refresh, state.userInfo.userType]);

  const runAction = async (action: () => Promise<void>, successMessage: string): Promise<boolean> => {
    setBusy(true);
    setMessage("");
    try {
      await action();
      await refresh();
      setMessage(successMessage);
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The admin action failed.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const clearPaymentMethodForm = () => {
    setEditingPaymentMethodId("");
    setPaymentMethodType("deposit");
    setPaymentMethodName("");
    setPaymentMethodDestination("");
    setPaymentMethodInstructions("");
    setPaymentMethodEnabled(true);
  };

  const editPaymentMethod = (method: PaymentMethod) => {
    setEditingPaymentMethodId(method.id);
    setPaymentMethodType(method.method_type);
    setPaymentMethodName(method.name);
    setPaymentMethodDestination(method.destination);
    setPaymentMethodInstructions(method.instructions);
    setPaymentMethodEnabled(method.enabled);
  };

  const savePaymentMethod = (event: React.FormEvent) => {
    event.preventDefault();
    if (paymentMethodType === "deposit" && !paymentMethodDestination.trim()) {
      setMessage("Enter the destination details for this deposit method.");
      return;
    }

    const currentMethod = paymentMethods.find((method) => method.id === editingPaymentMethodId);
    const values = {
      method_type: paymentMethodType,
      name: paymentMethodName.trim(),
      destination: paymentMethodDestination.trim(),
      instructions: paymentMethodInstructions.trim(),
      enabled: paymentMethodEnabled,
      sort_order: currentMethod?.sort_order ?? paymentMethods.length,
    };

    void runAction(async () => {
      const result = editingPaymentMethodId
        ? await supabase.from("wallet_payment_methods").update(values).eq("id", editingPaymentMethodId)
        : await supabase.from("wallet_payment_methods").insert(values);
      if (result.error) throw result.error;
    }, editingPaymentMethodId ? "Payment method updated." : "Payment method added.")
      .then((succeeded) => {
        if (succeeded) clearPaymentMethodForm();
      });
  };

  const togglePaymentMethod = (method: PaymentMethod) =>
    runAction(async () => {
      const { error } = await supabase
        .from("wallet_payment_methods")
        .update({ enabled: !method.enabled })
        .eq("id", method.id);
      if (error) throw error;
    }, `Payment method ${method.enabled ? "disabled" : "enabled"}.`);

  const reviewRequest = (requestId: number, decision: "approve" | "reject") =>
    runAction(async () => {
      const { error } = await supabase.rpc("admin_review_wallet_request", {
        p_transaction_id: requestId,
        p_decision: decision,
        p_note: reviewNote,
      });
      if (error) throw error;
    }, `Wallet request ${decision}d.`);

  const createCoupon = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    setGeneratedCouponCode("");
    try {
      const { data, error } = await supabase.rpc("admin_create_coupon", {
        p_amount: Number(couponAmount),
        p_redemption_limit: Number(couponRedemptionLimit),
      });
      if (error) throw error;
      const code = String(data?.code || "");
      if (!/^\d{6}$/.test(code)) throw new Error("The server returned an invalid coupon code.");
      setGeneratedCouponCode(code);
      setCouponAmount("50");
      setCouponRedemptionLimit("1");
      setMessage(`Coupon created: ETB ${Number(data.amount).toFixed(2)} per account, up to ${data.redemption_limit} accounts.`);
      await refresh().catch((error: unknown) => {
        setMessage(`Coupon ${code} was created, but the list could not refresh: ${error instanceof Error ? error.message : "unknown error"}`);
      });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to create the coupon.");
    } finally {
      setBusy(false);
    }
  };

  const copyGeneratedCoupon = async () => {
    try {
      await navigator.clipboard.writeText(generatedCouponCode);
      setMessage("Coupon code copied.");
    } catch {
      setMessage("Copy was unavailable. Select the code and copy it manually.");
    }
  };

  const submitAdminLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    setMessage("");
    setBusy(true);
    try {
      const identifier = loginMethod === "phone" ? normalizePhone(loginIdentifier) : loginIdentifier.trim();
      if (loginMethod === "phone" && (!identifier || identifier.length < 9 || identifier.length > 16)) {
        throw new Error("Enter a valid phone number with country code.");
      }
      await login(identifier, loginPassword, loginMethod);
      setMessage("Signed in. Checking administrator access...");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to sign in.");
    } finally {
      setBusy(false);
    }
  };

  if (!state.userInfo.userType) {
    return (
      <main className="site-page">
        <section className="page-card">
          <span className="eyebrow">SECURE CONTROLS</span>
          <h1>Admin sign in</h1>
          <p>
            {state.userInfo.userName
              ? "Your current account does not have administrator access. Sign in with an administrator account."
              : "Sign in with the email or phone and password for your administrator account."}
          </p>
          <form className="admin-form admin-sign-in-form" onSubmit={submitAdminLogin}>
            <label htmlFor="admin-login-method">Sign in with
              <select
                id="admin-login-method"
                value={loginMethod}
                onChange={(event) => {
                  setLoginMethod(event.target.value === "phone" ? "phone" : "email");
                  setLoginIdentifier("");
                  setMessage("");
                }}
              >
                <option value="email">Email</option>
                <option value="phone">Phone</option>
              </select>
            </label>
            <label htmlFor="admin-login-identifier">{loginMethod === "email" ? "Email" : "Phone number"}
              <input
                id="admin-login-identifier"
                type={loginMethod === "email" ? "email" : "tel"}
                inputMode={loginMethod === "phone" ? "tel" : undefined}
                autoComplete={loginMethod === "email" ? "email" : "tel"}
                placeholder={loginMethod === "email" ? "you@example.com" : "+91 98765 43210"}
                value={loginIdentifier}
                onChange={(event) => setLoginIdentifier(event.target.value)}
                required
              />
            </label>
            <label htmlFor="admin-login-password">Password
              <input
                id="admin-login-password"
                type="password"
                autoComplete="current-password"
                value={loginPassword}
                onChange={(event) => setLoginPassword(event.target.value)}
                required
              />
            </label>
            <button type="submit" className="primary-action" disabled={busy}>
              {busy ? "SIGNING IN..." : "SIGN IN"}
            </button>
          </form>
          {loginMethod === "phone" && <p>Phone sign-in requires a configured SMS provider in Supabase.</p>}
          {message && <p className="admin-message" role="alert">{message}</p>}
        </section>
      </main>
    );
  }

  const userNames = new Map(profiles.map((profile) => [profile.id, profile.username]));
  const paymentMethodNames = new Map(paymentMethods.map((method) => [method.id, method.name]));
  const pendingRequests = requests.filter((request) => request.status === "pending");
  const section = location.pathname.split("/")[2];
  const activeSection = adminSections.find((item) => item.path === section);

  if (!section) return <Navigate to="/admin/requests" replace />;
  if (!activeSection) return <Navigate to="/admin/requests" replace />;

  return (
    <main className="admin-layout">
      <aside className="admin-sidebar">
        <Link className="admin-brand" to="/admin/requests">ADMIN</Link>
        <nav aria-label="Admin pages">
          {adminSections.map((item) => (
            <Link
              key={item.path}
              to={`/admin/${item.path}`}
              className={activeSection.path === item.path ? "active" : ""}
              aria-current={activeSection.path === item.path ? "page" : undefined}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <Link className="admin-back-link" to="/home">Back to player site</Link>
      </aside>

      <div className="admin-content">
        <header className="admin-heading">
          <div><span className="eyebrow">SECURE CONTROLS</span><h1>{activeSection.label}</h1></div>
          <button className="secondary-action" onClick={() => void refresh().catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Refresh failed."))}>Refresh</button>
        </header>
        {message && <p className="admin-message" role="status">{message}</p>}

        {activeSection.path === "requests" && (
          <section className="page-card admin-card">
            <h2>Pending wallet requests ({pendingRequests.length})</h2>
            <label htmlFor="review-note">Review note</label>
            <input id="review-note" value={reviewNote} onChange={(event) => setReviewNote(event.target.value)} maxLength={300} />
            {pendingRequests.length === 0 ? <p>No pending requests.</p> : pendingRequests.map((request) => (
              <article className="admin-request" key={request.id}>
                <div>
                  <strong>{request.type} · ETB {Number(request.amount).toFixed(2)}</strong>
                  <span>{userNames.get(request.user_id) || request.user_id}</span>
                  <span>{paymentMethodNames.get(request.payment_method || "") || request.payment_method || request.destination || "—"} · {request.receipt_reference || "No receipt reference"}</span>
                  <small>{new Date(request.created_at).toLocaleString()}</small>
                </div>
                <div className="admin-actions">
                  <button className="primary-action" disabled={busy} onClick={() => void reviewRequest(request.id, "approve")}>Approve</button>
                  <button className="secondary-action" disabled={busy} onClick={() => void reviewRequest(request.id, "reject")}>Reject</button>
                </div>
              </article>
            ))}
          </section>
        )}

        {activeSection.path === "live" && (
          <section className="page-card admin-card">
            <h2>Players online ({livePlayers.length})</h2>
            <p className="admin-control-note">Updates live when players connect, place bets, cash out, or disconnect.</p>
            {livePlayers.length === 0 ? <p>No signed-in players are online.</p> : livePlayers.map((player) => (
              <article className="admin-request" key={player.userId}>
                <div>
                  <strong>{player.name}</strong>
                  {player.bets.length === 0
                    ? <span>Online · no bets this round</span>
                    : player.bets.map((bet) => (
                      <span key={bet.side}>
                        {bet.side === "f" ? "Bet 1" : "Bet 2"} · ETB {bet.amount.toFixed(2)} · {bet.status}
                        {bet.cashoutAt !== null ? ` at ${bet.cashoutAt.toFixed(2)}x` : ""}
                      </span>
                    ))}
                </div>
              </article>
            ))}
          </section>
        )}

        {activeSection.path === "game" && (
          <>
            <section className="page-card admin-card">
              <h2>Game settings</h2>
              <form className="admin-form" onSubmit={(event) => {
                event.preventDefault();
                void runAction(async () => {
                  const { error } = await supabase.rpc("admin_update_game_settings", {
                    p_min_bet: Number(settings.min_bet),
                    p_max_bet: Number(settings.max_bet),
                    p_max_multiplier: 20,
                  });
                  if (error) throw error;
                }, "Game settings saved.");
              }}>
                <label>Minimum bet<input type="number" min="0.01" step="0.01" value={settings.min_bet} onChange={(event) => setSettings({ ...settings, min_bet: Number(event.target.value) })} /></label>
                <label>Maximum bet<input type="number" min="0.01" step="0.01" value={settings.max_bet} onChange={(event) => setSettings({ ...settings, max_bet: Number(event.target.value) })} /></label>
                <p className="admin-control-note">Crash outcomes are generated automatically and capped at 20x. The maximum cannot be changed by an operator.</p>
                <button className="primary-action" disabled={busy}>Save settings</button>
              </form>
            </section>

            <section className="page-card admin-card">
              <h2>Game availability</h2>
              <form className="admin-form admin-controls-form" onSubmit={(event) => {
                event.preventDefault();
                void runAction(async () => {
                  const { error } = await supabase.rpc("admin_update_game_controls", {
                    p_betting_enabled: settings.betting_enabled,
                    p_cashouts_enabled: settings.cashouts_enabled,
                  });
                  if (error) throw error;
                  await syncGameSettings();
                }, "Game availability updated.");
              }}>
                <label className="admin-toggle">
                  <input
                    type="checkbox"
                    checked={settings.betting_enabled}
                    onChange={(event) => setSettings({ ...settings, betting_enabled: event.target.checked })}
                  />
                  <span>Enable betting</span>
                </label>
                <label className="admin-toggle">
                  <input
                    type="checkbox"
                    checked={settings.cashouts_enabled}
                    onChange={(event) => setSettings({ ...settings, cashouts_enabled: event.target.checked })}
                  />
                  <span>Enable in-game cash-outs</span>
                </label>
                <p className="admin-control-note">
                  If cash-outs are disabled, new bets are paused. Already placed bets can still be cashed out.
                </p>
                <button className="primary-action" disabled={busy}>Save availability</button>
              </form>
            </section>
          </>
        )}

        {activeSection.path === "coupons" && (
          <>
            <section className="page-card admin-card">
              <h2>Create a coupon</h2>
              <form className="admin-form" onSubmit={createCoupon}>
                <label>Credit per account (ETB)
                  <input type="number" min="1" max="100000" step="0.01" value={couponAmount} onChange={(event) => setCouponAmount(event.target.value)} required />
                </label>
                <label>Maximum unique accounts
                  <input type="number" min="1" max="10000" step="1" value={couponRedemptionLimit} onChange={(event) => setCouponRedemptionLimit(event.target.value)} required />
                </label>
                <button className="primary-action" disabled={busy}>{busy ? "Creating..." : "Generate 6-digit code"}</button>
              </form>
              {generatedCouponCode && (
                <div className="generated-coupon">
                  <strong>{generatedCouponCode}</strong>
                  <button type="button" className="secondary-action" onClick={() => void copyGeneratedCoupon()}>Copy code</button>
                </div>
              )}
              <p className="admin-control-note">Each account can redeem a code once. Codes are limited to the number of accounts set above.</p>
            </section>
            <section className="page-card admin-card">
              <h2>Created coupons ({coupons.length})</h2>
              {coupons.length === 0 ? <p>No coupons created yet.</p> : coupons.map((coupon) => (
                <article className="admin-request" key={coupon.code}>
                  <div>
                    <strong>{coupon.code} · ETB {Number(coupon.amount).toFixed(2)} per account</strong>
                    <span>{coupon.redemption_count} / {coupon.redemption_limit} accounts credited</span>
                    <small>{new Date(coupon.created_at).toLocaleString()}</small>
                  </div>
                </article>
              ))}
            </section>
          </>
        )}

        {activeSection.path === "payments" && (
          <>
            <section className="page-card admin-card">
              <h2>{editingPaymentMethodId ? "Edit payment method" : "Add payment method"}</h2>
              <form className="admin-form admin-controls-form" onSubmit={savePaymentMethod}>
                <label>Method type
                  <select
                    value={paymentMethodType}
                    onChange={(event) => {
                      const nextType = event.target.value === "withdrawal" ? "withdrawal" : "deposit";
                      setPaymentMethodType(nextType);
                      if (nextType === "withdrawal") setPaymentMethodDestination("");
                    }}
                  >
                    <option value="deposit">Deposit</option>
                    <option value="withdrawal">Withdrawal</option>
                  </select>
                </label>
                <label>Method name
                  <input value={paymentMethodName} onChange={(event) => setPaymentMethodName(event.target.value)} minLength={2} maxLength={60} required />
                </label>
                {paymentMethodType === "deposit" && (
                  <label>Payment destination shown to users
                    <input value={paymentMethodDestination} onChange={(event) => setPaymentMethodDestination(event.target.value)} maxLength={180} required />
                  </label>
                )}
                <label>Instructions shown to users
                  <input value={paymentMethodInstructions} onChange={(event) => setPaymentMethodInstructions(event.target.value)} maxLength={300} />
                </label>
                <label className="admin-toggle">
                  <input type="checkbox" checked={paymentMethodEnabled} onChange={(event) => setPaymentMethodEnabled(event.target.checked)} />
                  <span>Available to users</span>
                </label>
                <p className="admin-control-note">Users transfer funds outside the app. Verify deposit receipts and process approved payouts manually; no payment gateway or automatic verification is connected.</p>
                <div className="admin-actions">
                  <button className="primary-action" disabled={busy}>{editingPaymentMethodId ? "Save changes" : "Add method"}</button>
                  {editingPaymentMethodId && <button type="button" className="secondary-action" onClick={clearPaymentMethodForm}>Cancel</button>}
                </div>
              </form>
            </section>

            <section className="page-card admin-card">
              <h2>Configured payment methods ({paymentMethods.length})</h2>
              {paymentMethods.length === 0 ? <p>No methods configured yet.</p> : paymentMethods.map((method) => (
                <article className="admin-request" key={method.id}>
                  <div>
                    <strong>{method.name} · {method.method_type === "deposit" ? "Deposit" : "Withdrawal"}</strong>
                    <span>{method.enabled ? "Available to users" : "Disabled"}</span>
                    {method.destination && <span>{method.destination}</span>}
                    {method.instructions && <small>{method.instructions}</small>}
                  </div>
                  <div className="admin-actions">
                    <button className="secondary-action" disabled={busy} onClick={() => editPaymentMethod(method)}>Edit</button>
                    <button className={method.enabled ? "secondary-action" : "primary-action"} disabled={busy} onClick={() => void togglePaymentMethod(method)}>
                      {method.enabled ? "Disable" : "Enable"}
                    </button>
                  </div>
                </article>
              ))}
            </section>
          </>
        )}

        {activeSection.path === "users" && (
          <section className="page-card admin-card">
            <h2>Users ({profiles.length})</h2>
            <form className="admin-form" onSubmit={(event) => {
              event.preventDefault();
              void runAction(async () => {
                const { error } = await supabase.rpc("admin_adjust_balance", {
                  p_user_id: adjustmentUser,
                  p_delta: Number(adjustment),
                  p_note: adjustmentNote,
                });
                if (error) throw error;
                setAdjustment("");
                setAdjustmentNote("");
              }, "Balance adjustment saved.");
            }}>
              <label>User<select value={adjustmentUser} onChange={(event) => setAdjustmentUser(event.target.value)} required>
                <option value="">Select a user</option>
                {profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.username} · ETB {Number(profile.balance).toFixed(2)}</option>)}
              </select></label>
              <label>Balance change<input type="number" step="0.01" value={adjustment} onChange={(event) => setAdjustment(event.target.value)} required /></label>
              <label>Reason<input value={adjustmentNote} onChange={(event) => setAdjustmentNote(event.target.value)} minLength={3} maxLength={300} required /></label>
              <button className="primary-action" disabled={busy}>Apply adjustment</button>
            </form>
            <div className="admin-user-list">
              {profiles.map((profile) => (
                <article className="admin-request" key={profile.id}>
                  <div><strong>{profile.username}</strong><span>ETB {Number(profile.balance).toFixed(2)} · {profile.role}</span></div>
                  <select aria-label={`Role for ${profile.username}`} value={profile.role} disabled={busy || profile.id === state.userInfo.userId} onChange={(event) => {
                    void runAction(async () => {
                      const { error } = await supabase.rpc("admin_update_user_role", { p_user_id: profile.id, p_role: event.target.value });
                      if (error) throw error;
                    }, "User role updated.");
                  }}>
                    <option value="player">Player</option><option value="admin">Admin</option>
                  </select>
                </article>
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
