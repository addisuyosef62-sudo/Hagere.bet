import React from "react";
import { Link } from "react-router-dom";
import Context from "../context";
import { deposit, socket } from "../context";
import { supabase } from "../supabase";
import "./wallet.scss";

type WalletTab = "deposit" | "withdraw";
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

interface WalletTransaction {
  type: string;
  amount: number;
  date: number;
  receiptReference?: string;
}

export default function WalletPage() {
  const { state } = React.useContext(Context);
  const [tab, setTab] = React.useState<WalletTab>("deposit");
  const [step, setStep] = React.useState(1);
  const [amount, setAmount] = React.useState("100");
  const [paymentMethods, setPaymentMethods] = React.useState<PaymentMethod[]>([]);
  const [paymentMethodsLoading, setPaymentMethodsLoading] = React.useState(true);
  const [method, setMethod] = React.useState("");
  const [receiptReference, setReceiptReference] = React.useState("");
  const [destination, setDestination] = React.useState("");
  const [withdrawMethod, setWithdrawMethod] = React.useState("");
  const [timeLeft, setTimeLeft] = React.useState(600);
  const [message, setMessage] = React.useState("");
  const [copied, setCopied] = React.useState(false);
  const [completed, setCompleted] = React.useState(false);
  const [transactions, setTransactions] = React.useState<WalletTransaction[]>([]);
  const [submitting, setSubmitting] = React.useState(false);
  const sessionExpired = timeLeft === 0;

  React.useEffect(() => {
    const onTransactions = (items: WalletTransaction[]) => setTransactions(items);
    const onError = (error: { message: string }) => {
      setMessage(error.message);
      setSubmitting(false);
    };
    const onDepositComplete = () => {
      setCompleted(true);
      setSubmitting(false);
      socket.emit("getTransactions");
    };
    const onWithdrawalComplete = () => {
      setCompleted(true);
      setSubmitting(false);
      socket.emit("getTransactions");
    };
    socket.on("transactions", onTransactions);
    socket.on("error", onError);
    socket.on("depositComplete", onDepositComplete);
    socket.on("withdrawalComplete", onWithdrawalComplete);
    socket.emit("getTransactions");
    return () => {
      socket.off("transactions", onTransactions);
      socket.off("error", onError);
      socket.off("depositComplete", onDepositComplete);
      socket.off("withdrawalComplete", onWithdrawalComplete);
    };
  }, [state.userInfo.userName]);

  React.useEffect(() => {
    if (!state.userInfo.userName) {
      setPaymentMethods([]);
      setPaymentMethodsLoading(false);
      return;
    }

    let cancelled = false;

    const loadPaymentMethods = async () => {
      setPaymentMethodsLoading(true);
      const { data, error } = await supabase
        .from("wallet_payment_methods")
        .select("id, method_type, name, destination, instructions, enabled, sort_order")
        .eq("enabled", true)
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true });
      if (error) throw error;
      if (cancelled) return;

      const availableMethods = (data || []) as PaymentMethod[];
      const deposits = availableMethods.filter((item) => item.method_type === "deposit");
      const withdrawals = availableMethods.filter((item) => item.method_type === "withdrawal");
      setPaymentMethods(availableMethods);
      setMethod((current) => deposits.some((item) => item.id === current) ? current : deposits[0]?.id || "");
      setWithdrawMethod((current) => withdrawals.some((item) => item.id === current) ? current : withdrawals[0]?.id || "");
      setPaymentMethodsLoading(false);
    };

    void loadPaymentMethods().catch((error: unknown) => {
      if (!cancelled) {
        setPaymentMethodsLoading(false);
        setMessage(error instanceof Error ? `Unable to load payment methods: ${error.message}` : "Unable to load payment methods.");
      }
    });

    return () => {
      cancelled = true;
    };
  }, [state.userInfo.userName]);

  React.useEffect(() => {
    if (tab !== "deposit" || (step !== 3 && step !== 4) || sessionExpired) return;
    const timer = window.setInterval(() => {
      setTimeLeft((remaining) => Math.max(remaining - 1, 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [tab, step, sessionExpired]);

  if (!state.userInfo.userName) {
    return (
      <main className="wallet-page">
        <section className="wallet-card wallet-guest">
          <h1>Wallet</h1>
          <p>Sign in to manage your demo balance.</p>
          <Link className="wallet-primary" to="/login?next=/wallet">Login</Link>
        </section>
      </main>
    );
  }

  const depositMethods = paymentMethods.filter((item) => item.method_type === "deposit");
  const withdrawalMethods = paymentMethods.filter((item) => item.method_type === "withdrawal");
  const selectedMethod = depositMethods.find((item) => item.id === method);
  const selectedWithdrawalMethod = withdrawalMethods.find((item) => item.id === withdrawMethod);
  const numericAmount = Number(amount);
  const formattedTime = `${String(Math.floor(timeLeft / 60)).padStart(2, "0")}:${String(timeLeft % 60).padStart(2, "0")}`;

  const startDeposit = () => {
    if (!Number.isFinite(numericAmount) || numericAmount < 10 || numericAmount > 100000) {
      setMessage("Enter an amount between ETB 10 and ETB 100,000.");
      return;
    }
    setMessage("");
    setCompleted(false);
    setCopied(false);
    setTimeLeft(600);
    setStep(2);
  };

  const copyPaymentDetails = async () => {
    if (!selectedMethod?.destination) return;
    try {
      await navigator.clipboard.writeText(selectedMethod.destination);
      setCopied(true);
      setMessage("");
    } catch {
      setMessage("Copy was unavailable. Select the demo account text and copy it manually.");
    }
  };

  const submitDeposit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedMethod) {
      setMessage("No deposit payment method is currently available.");
      return;
    }
    if (!receiptReference.trim()) {
      setMessage("Enter a demo receipt/reference to continue.");
      return;
    }
    setMessage("");
    setSubmitting(true);
    deposit(numericAmount, selectedMethod.id, receiptReference.trim());
  };

  const submitWithdrawal = (event: React.FormEvent) => {
    event.preventDefault();
    if (!Number.isFinite(numericAmount) || numericAmount < 10) {
      setMessage("Enter a withdrawal amount of at least ETB 10.");
      return;
    }
    if (!selectedWithdrawalMethod) {
      setMessage("No withdrawal method is currently available.");
      return;
    }
    if (!destination.trim()) {
      setMessage("Enter a demo destination.");
      return;
    }
    setMessage("");
    setCompleted(false);
    setSubmitting(true);
    socket.emit("withdraw", {
      amount: numericAmount,
      method: selectedWithdrawalMethod.id,
      destination: destination.trim(),
    });
  };

  const chooseTab = (nextTab: WalletTab) => {
    setTab(nextTab);
    setMessage("");
    setCompleted(false);
    setSubmitting(false);
    setStep(1);
  };

  return (
    <main className="wallet-page">
      <section className="wallet-wrap">
        <header className="wallet-heading">
          <div>
            <span className="wallet-eyebrow">PLAYER WALLET · DEMO</span>
            <h1>Wallet</h1>
            <p>Manage simulated funds. No real payments or payouts are processed.</p>
          </div>
          <div className="wallet-balance">
            <span>AVAILABLE BALANCE</span>
            <strong>ETB {Number(state.userInfo.balance).toFixed(2)}</strong>
          </div>
        </header>

        <div className="wallet-card">
          <div className="wallet-tabs" role="tablist" aria-label="Wallet actions">
            <button className={tab === "deposit" ? "selected" : ""} onClick={() => chooseTab("deposit")} role="tab" aria-selected={tab === "deposit"}>
              Deposit
            </button>
            <button className={tab === "withdraw" ? "selected" : ""} onClick={() => chooseTab("withdraw")} role="tab" aria-selected={tab === "withdraw"}>
              Withdraw
            </button>
          </div>

          {tab === "deposit" ? (
            <div className="wallet-flow">
              <ol className="wallet-steps" aria-label="Deposit steps">
                {["Amount", "Method", "Payment details", "Receipt"].map((label, index) => (
                  <li key={label} className={step >= index + 1 ? "active" : ""} aria-current={step === index + 1 ? "step" : undefined}>
                    <span>{index + 1}</span>{label}
                  </li>
                ))}
              </ol>

              {completed ? (
                <div className="wallet-complete">
                  <div className="wallet-check">✓</div>
                  <h2>Deposit request submitted</h2>
                  <p>ETB {numericAmount.toFixed(2)} will be added to your demo balance only after admin review.</p>
                  <p>Receipt reference: <strong>{receiptReference}</strong></p>
                  <button className="wallet-primary" onClick={() => { setCompleted(false); setStep(1); setReceiptReference(""); }}>
                    Make another deposit
                  </button>
                </div>
              ) : (
                <>
                  {step === 1 && (
                    <div className="wallet-step-content">
                      <h2>Set deposit amount</h2>
                      <label htmlFor="deposit-amount">Amount (ETB)</label>
                      <div className="wallet-amount-input">
                        <span>ETB</span>
                        <input id="deposit-amount" type="number" min="10" max="100000" value={amount} onChange={(event) => setAmount(event.target.value)} />
                      </div>
                      <p className="wallet-hint">Demo amount range: ETB 10 to ETB 100,000.</p>
                      <button className="wallet-primary" onClick={startDeposit}>Continue</button>
                    </div>
                  )}

                  {step === 2 && (
                    <div className="wallet-step-content">
                      <h2>Choose payment method</h2>
                      <div className="wallet-methods">
                        {depositMethods.map((item) => (
                          <button key={item.id} className={method === item.id ? "chosen" : ""} onClick={() => setMethod(item.id)}>
                            <span className="wallet-radio">{method === item.id ? "●" : "○"}</span>
                            <span><strong>{item.name}</strong><small>{item.instructions}</small></span>
                          </button>
                        ))}
                      </div>
                      {!paymentMethodsLoading && !depositMethods.length && (
                        <p className="wallet-hint" role="status">No deposit methods are available right now. Please contact the administrator.</p>
                      )}
                      <div className="wallet-actions">
                        <button className="wallet-secondary" onClick={() => setStep(1)}>Back</button>
                        <button className="wallet-primary" disabled={paymentMethodsLoading || !selectedMethod} onClick={() => { setTimeLeft(600); setStep(3); }}>Continue</button>
                      </div>
                    </div>
                  )}

                  {step === 3 && (
                    <div className="wallet-step-content">
                      <div className="wallet-timer">
                        <span>DEMO SESSION EXPIRES IN</span>
                        <strong>{formattedTime}</strong>
                      </div>
                      <h2>{selectedMethod?.name || "Payment details"}</h2>
                      <p className="wallet-warning">Demo request only — no payment is processed automatically. Your deposit is credited after administrator review.</p>
                      <label htmlFor="demo-account">Payment details</label>
                      <div className="wallet-copy-row">
                        <input id="demo-account" value={selectedMethod?.destination || "No destination configured"} readOnly onFocus={(event) => event.currentTarget.select()} />
                        <button className="wallet-secondary" onClick={copyPaymentDetails} disabled={!selectedMethod?.destination}>{copied ? "Copied" : "Copy"}</button>
                      </div>
                      {selectedMethod?.instructions && <p className="wallet-hint">{selectedMethod.instructions}</p>}
                      <p className="wallet-hint">Requested amount: ETB {numericAmount.toFixed(2)}.</p>
                      {timeLeft === 0 ? (
                        <div className="wallet-actions">
                          <p className="wallet-error">Session expired. Start the deposit steps again.</p>
                          <button className="wallet-primary" onClick={() => { setStep(1); setTimeLeft(600); }}>Restart</button>
                        </div>
                      ) : (
                        <div className="wallet-actions">
                          <button className="wallet-secondary" onClick={() => setStep(2)}>Back</button>
                          <button className="wallet-primary" onClick={() => setStep(4)}>Continue to receipt</button>
                        </div>
                      )}
                    </div>
                  )}

                  {step === 4 && (
                    <form className="wallet-step-content" onSubmit={submitDeposit}>
                      <div className="wallet-timer">
                        <span>DEMO SESSION EXPIRES IN</span>
                        <strong>{formattedTime}</strong>
                      </div>
                      <h2>Enter receipt reference</h2>
                      <p className="wallet-warning">This is a simulated receipt reference only. Nothing is sent to or verified by a bank.</p>
                      <label htmlFor="receipt-reference">Receipt / reference ID</label>
                      <input id="receipt-reference" value={receiptReference} onChange={(event) => setReceiptReference(event.target.value)} maxLength={100} required />
                      <div className="wallet-actions">
                        <button type="button" className="wallet-secondary" onClick={() => setStep(3)}>Back</button>
                        {timeLeft === 0 ? (
                          <button type="button" className="wallet-primary" onClick={() => { setStep(1); setTimeLeft(600); }}>
                            Restart deposit
                          </button>
                        ) : (
                          <button type="submit" className="wallet-primary" disabled={submitting}>{submitting ? "Processing..." : "Submit demo receipt"}</button>
                        )}
                      </div>
                    </form>
                  )}
                  {message && <p className="wallet-error" role="alert">{message}</p>}
                </>
              )}
            </div>
          ) : (
            <form className="wallet-step-content wallet-withdraw-form" onSubmit={submitWithdrawal}>
              {completed ? (
                <div className="wallet-complete">
                  <div className="wallet-check">✓</div>
                  <h2>Demo withdrawal request recorded</h2>
                  <p>No payout was made. This request is for simulation only.</p>
                  <button type="button" className="wallet-primary" onClick={() => setCompleted(false)}>New withdrawal</button>
                </div>
              ) : (
                <>
                  <h2>Request a demo withdrawal</h2>
                  <p className="wallet-warning">Simulated request only. No real money is paid out.</p>
                  <label htmlFor="withdraw-amount">Amount (ETB)</label>
                  <div className="wallet-amount-input">
                    <span>ETB</span>
                    <input id="withdraw-amount" type="number" min="10" max={state.userInfo.balance} value={amount} onChange={(event) => setAmount(event.target.value)} />
                  </div>
                  <label htmlFor="withdraw-method">Payout method</label>
                  <select id="withdraw-method" value={withdrawMethod} onChange={(event) => setWithdrawMethod(event.target.value)}>
                    {!withdrawalMethods.length && <option value="">No payout methods available</option>}
                    {withdrawalMethods.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                  {selectedWithdrawalMethod?.instructions && <p className="wallet-hint">{selectedWithdrawalMethod.instructions}</p>}
                  <label htmlFor="withdraw-destination">Destination (demo)</label>
                  <input id="withdraw-destination" value={destination} onChange={(event) => setDestination(event.target.value)} maxLength={120} required />
                  <button type="submit" className="wallet-primary" disabled={submitting || !selectedWithdrawalMethod}>{submitting ? "Submitting..." : "Submit demo request"}</button>
                </>
              )}
              {message && <p className="wallet-error" role="alert">{message}</p>}
            </form>
          )}
        </div>

        {!!transactions.length && (
          <section className="wallet-recent">
            <h2>Recent wallet activity</h2>
            {transactions.slice(0, 5).map((transaction, index) => (
              <div className="wallet-activity-row" key={`${transaction.date}-${index}`}>
                <span>
                  {transaction.type}
                  <small>{new Date(transaction.date).toLocaleString()}</small>
                  {transaction.receiptReference && <small>Receipt: {transaction.receiptReference}</small>}
                </span>
                <strong className={transaction.amount >= 0 ? "credit" : "debit"}>{transaction.amount >= 0 ? "+" : ""}{Number(transaction.amount).toFixed(2)} ETB</strong>
              </div>
            ))}
          </section>
        )}
      </section>
    </main>
  );
}
