import React from "react";
import "./main.scss";
import History from "./history";
import Crash from "../crash/index";
import Bet from "./bet";
import Context from "../../context";

export default function Main() {
  const { bettingEnabled, cashoutsEnabled, fairness } = React.useContext(Context);
  const [addBetPanel, setAddBetPanel] = React.useState(true);
  return (
    <div className="game-play">
      {(!bettingEnabled || !cashoutsEnabled) && (
        <div className="game-control-notice" role="status">
          {!bettingEnabled
            ? "Betting is paused by the administrator."
            : "New bets are paused while in-game cash-outs are disabled. Existing bets can still be cashed out."}
        </div>
      )}
      <div className="result-history">
        <History />
      </div>
      <div className="stage-board">
        <div className="play-board-wrapper">
          <div className="stage-canvas">
            <Crash />
            {(fairness.current || fairness.previous) && (
              <details className="fairness-proof">
                <summary>Provably fair</summary>
                <p>{fairness.algorithm}</p>
                {fairness.current && (
                  <div>
                    <strong>Current round commitment</strong>
                    <small>Round {fairness.current.roundId} · maximum {fairness.current.maxMultiplier.toFixed(2)}x</small>
                    <code>{fairness.current.serverSeedHash}</code>
                  </div>
                )}
                {fairness.previous && (
                  <div>
                    <strong>Previous round proof</strong>
                    <small>Round {fairness.previous.roundId} · crash {fairness.previous.crashPoint.toFixed(2)}x · maximum {fairness.previous.maxMultiplier.toFixed(2)}x</small>
                    <code>Seed: {fairness.previous.serverSeed}</code>
                    <code>Commit: {fairness.previous.serverSeedHash}</code>
                  </div>
                )}
              </details>
            )}
          </div>
          {/* <div className="dom-container">
            <div className="fun-mode">FUN MODE</div>
          </div> */}
        </div>
      </div>
      <div className="bet-controls">
        <div className="controls">
          <Bet index={"f"} add={addBetPanel} setAdd={setAddBetPanel} />
          {addBetPanel &&
            <Bet index={"s"} add={addBetPanel} setAdd={setAddBetPanel} />
          }
        </div>
      </div>
    </div>
  );
}
