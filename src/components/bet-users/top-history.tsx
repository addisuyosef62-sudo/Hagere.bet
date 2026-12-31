import React, { useEffect } from "react";
import MoonLoader from "react-spinners/MoonLoader";
import "./bets.scss";
import { config } from "../../config";
import defaultAvatar from "../../assets/images/avatar1.png";

type HistoryPeriod = "day" | "month" | "year";

interface TopHistoryItem {
  name: string;
  betAmount: number;
  cashoutAt: number;
  payout: number;
}

const TopHistory = () => {
  const [type, setType] = React.useState<HistoryPeriod>("day");
  const [history, setHistory] = React.useState<TopHistoryItem[]>([]);
  const [loadingEffect, setLoadingEffect] = React.useState(true);
  const [loadError, setLoadError] = React.useState("");

  const callDate = async (period: HistoryPeriod) => {
    try {
      setLoadingEffect(true);
      setLoadError("");
      const response = await fetch(`${config.api}/get-${period}-history`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const result = await response.json();
      if (!result.status || !Array.isArray(result.data)) {
        throw new Error("The server returned invalid top-history data.");
      }
      setHistory(result.data);
    } catch (error) {
      console.error("Unable to load top history:", error);
      setHistory([]);
      setLoadError("Unable to load top history.");
    } finally {
      setLoadingEffect(false);
    }
  };

  useEffect(() => {
    void callDate("day");
  }, []);

  const selectPeriod = (period: HistoryPeriod) => {
    setType(period);
    void callDate(period);
  };

  return (
    <>
      <div className="navigation-switcher-wrapper">
        <div className="navigation-switcher">
          <div
            className="slider"
            style={{ transform: `translate(${100 * ["day", "month", "year"].indexOf(type)}px)` }}
          ></div>
          <button onClick={() => selectPeriod("day")} className={`tab ${type === "day" ? "active" : ""}`}>
            Day
          </button>
          <button onClick={() => selectPeriod("month")} className={`tab ${type === "month" ? "active" : ""}`}>
            Month
          </button>
          <button onClick={() => selectPeriod("year")} className={`tab ${type === "year" ? "active" : ""}`}>
            Year
          </button>
        </div>
      </div>
      <div className="top-list-wrapper">
        <div className="top-items-list scroll-y h-100">
          {loadingEffect ? (
            <div className="flex items-center justify-center top-14">
              <MoonLoader color="red" size={35} data-testid="loader" />
            </div>
          ) : loadError ? (
            <div className="no-bets">{loadError}</div>
          ) : history.length === 0 ? (
            <div className="no-bets">No winning bets for this period.</div>
          ) : (
            history.map((item, index) => (
              <div key={`${item.name}-${index}`} className="bet-item">
                <div className="main">
                  <div className="icon">
                    <img className="avatar" alt="Player avatar" src={defaultAvatar}></img>
                    <div className="username">{item.name}</div>
                  </div>
                  <div className="score">
                    <div className="flex">
                      <div>
                        <span>Bet, ETB:&nbsp;</span>
                      </div>
                      <span className="amount">{Number(item.betAmount).toFixed(2)}</span>
                    </div>
                    <div className="flex">
                      <div>
                        <span>Cashed out:&nbsp;</span>
                      </div>
                      <span className="amount cashout">{Number(item.cashoutAt).toFixed(2)}x</span>
                    </div>
                    <div className="flex">
                      <div>
                        <span>Win, ETB:&nbsp;</span>
                      </div>
                      <span className="amount">{Number(item.payout).toFixed(2)}</span>
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </>
  );
};

export default TopHistory;
