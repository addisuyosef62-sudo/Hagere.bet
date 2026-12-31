import React from "react";

import gameLogo from "../assets/images/hagere-bet-logo.png";
import burger from "../assets/images/burger.svg";
import "../index.scss";
import Context from "../context";
import { useNavigate } from "react-router-dom";
import GameChat from "./chat";

export default function Header() {
  const { state } = React.useContext(Context);
  const navigate = useNavigate();
  const [chatOpen, setChatOpen] = React.useState(false);

  return (
    <div className="header flex-none items-center">
      <div className="header-container">
        <div className="logo-container">
          <img src={gameLogo} alt="Hagere.bet" className="logo" />
        </div>
        <div className="second-block">
          {state.userInfo.userName && (
            <span className="header-balance" aria-label="Account balance">
              {Number(state.userInfo.balance).toFixed(2)} ETB
            </span>
          )}
          <button
            className="deposit-btn"
            onClick={() => state.userInfo.userName ? navigate("/wallet") : navigate("/login?next=/wallet")}
            aria-label={state.userInfo.userName ? "Open wallet" : "Sign in to open wallet"}
          >
            Wallet
          </button>
          <button className="chat-toggle" onClick={() => setChatOpen((open) => !open)} aria-expanded={chatOpen}>
            Chat
          </button>
          <img className="menu-icon" src={burger} alt="" aria-hidden="true" />
        </div>
      </div>
      {chatOpen && <GameChat onClose={() => setChatOpen(false)} />}
    </div>
  );
}
