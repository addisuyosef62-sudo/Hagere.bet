import React from "react";
import { Link } from "react-router-dom";
import Context, { socket } from "../context";
import "./chat.scss";

interface ChatMessage {
  id: string;
  name: string;
  text: string;
  sentAt: number;
}

interface GameChatProps {
  onClose: () => void;
}

export default function GameChat({ onClose }: GameChatProps) {
  const { state } = React.useContext(Context);
  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  const [draft, setDraft] = React.useState("");
  const [error, setError] = React.useState("");
  const [sending, setSending] = React.useState(false);
  const messagesRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const handleHistory = (history: ChatMessage[]) => setMessages(history);
    const handleMessage = (message: ChatMessage) => {
      setMessages((current) => [...current, message].slice(-100));
    };
    socket.on("chatHistory", handleHistory);
    socket.on("chatMessage", handleMessage);
    socket.emit("getChatHistory");
    return () => {
      socket.off("chatHistory", handleHistory);
      socket.off("chatMessage", handleMessage);
    };
  }, []);

  React.useEffect(() => {
    const element = messagesRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [messages]);

  const submitMessage = (event: React.FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    if (!state.userInfo.userName) {
      setError("Sign in to send a chat message.");
      return;
    }

    setError("");
    setSending(true);
    socket.emit("sendChatMessage", text, (result: { error?: string }) => {
      setSending(false);
      if (result?.error) {
        setError(result.error);
        return;
      }
      setDraft("");
    });
  };

  return (
    <section className="game-chat-panel" role="dialog" aria-label="Live game chat">
      <header className="game-chat-header">
        <div>
          <strong>Live chat</strong>
          <span>Messages are visible to players in this game.</span>
        </div>
        <button type="button" className="game-chat-close" onClick={onClose} aria-label="Close chat">×</button>
      </header>
      <div className="game-chat-messages" ref={messagesRef} aria-live="polite">
        {messages.length === 0 ? (
          <p className="game-chat-empty">No messages yet. Start the conversation.</p>
        ) : messages.map((message) => (
          <article className="game-chat-message" key={message.id}>
            <div><strong>{message.name}</strong><time>{new Date(message.sentAt).toLocaleTimeString()}</time></div>
            <p>{message.text}</p>
          </article>
        ))}
      </div>
      {state.userInfo.userName ? (
        <form className="game-chat-form" onSubmit={submitMessage}>
          <label className="visually-hidden" htmlFor="game-chat-input">Message</label>
          <input
            id="game-chat-input"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={300}
            placeholder="Write a message..."
            autoComplete="off"
          />
          <button type="submit" disabled={!draft.trim() || sending}>{sending ? "…" : "Send"}</button>
        </form>
      ) : (
        <div className="game-chat-signin">
          <span>Sign in to join the chat.</span>
          <Link to="/login?next=/game">Sign in</Link>
        </div>
      )}
      {error && <p className="game-chat-error" role="alert">{error}</p>}
    </section>
  );
}
