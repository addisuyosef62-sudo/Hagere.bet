import React from "react";
// import { useCrashContext } from "../Main/context";
import Context from "../../context";

const MyBets = () => {
    const { state } = React.useContext(Context);
    const bets = state.myBets;

    return (
        <>
            <div className="legend">
                <div className="date">Date</div>
                <div className="bet-100">
                    <span className="bet">Bet, ETB</span>
                    <span>X</span>
                    <span className="cash-out"> Cash out, ETB </span>
                </div>
                <div className="tools"></div>
            </div>
            <div className="cdk-virtual-scroll-viewport">
                <div className="cdk-virtual-scroll-content-wrapper">
                    {bets.length === 0 && <div className="no-bets">No bets yet.</div>}
                    {bets.map((user) => (
                        <div className={`bet-item pr-2 ${user.status === "cashed_out" ? "celebrated" : ""}`} key={user._id}>
                            <div className="user">
                                <div className="username">{new Date(user.date).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>
                            </div>
                            <div className="bet">
                                {Number(user.betAmount).toFixed(2)}
                            </div>
                            {user.cashoutAt !== null &&
                                <div className="multiplier-block">
                                    <div className="bubble">{Number(user.cashoutAt).toFixed(2)}</div>
                                </div>
                            }
                            <div className="cash-out">
                                {user.status === "cashed_out"
                                    ? Number(user.payout).toFixed(2)
                                    : user.status === "lost" ? "Lost" : "Active"}
                            </div>
                            <div className="tools">
                                <div className="fairness-i"></div>
                                <div className="share-i"></div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </>
    )
}

export default MyBets;