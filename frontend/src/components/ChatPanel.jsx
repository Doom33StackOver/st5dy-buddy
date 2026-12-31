import { useState } from "react";
import MarkdownAnswer from "./MarkdownAnswer.jsx";
import SourceCards from "./SourceCards.jsx";

const MAX_QUESTION_CHARS = 2000;

export default function ChatPanel({
  units,
  selectedUnit,
  onUnitChange,
  messages,
  sending,
  chatError,
  onSend,
}) {
  const [question, setQuestion] = useState("");
  const [localError, setLocalError] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    if (sending) return;

    const trimmed = question.trim();
    if (!trimmed) {
      setLocalError("Please enter a question.");
      return;
    }
    if (trimmed.length > MAX_QUESTION_CHARS) {
      setLocalError(
        `Questions must be ${MAX_QUESTION_CHARS} characters or fewer.`
      );
      return;
    }

    setLocalError("");
    const ok = await onSend(trimmed);
    if (ok) {
      setQuestion("");
    }
  }

  const displayError = localError || chatError;

  return (
    <section className="panel chat-panel" aria-labelledby="chat-heading">
      <div className="panel-header">
        <h2 id="chat-heading">Ask Your Notes</h2>
        <label className="unit-filter">
          <span>Filter unit</span>
          <select
            value={selectedUnit === null ? "" : String(selectedUnit)}
            onChange={(e) => {
              const val = e.target.value;
              onUnitChange(val === "" ? null : Number(val));
            }}
            disabled={sending}
          >
            <option value="">All units</option>
            <option value="0">Unassigned (0)</option>
            {units.map((u) => (
              <option key={u.number} value={String(u.number)}>
                Unit {u.number}: {u.title}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="chat-messages" aria-live="polite">
        {messages.length === 0 && (
          <p className="muted empty-chat">
            Upload your syllabus and PDF notes, then ask a question here. Answers
            come only from your notes with page citations.
          </p>
        )}

        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`chat-message ${
              msg.role === "user" ? "chat-user" : "chat-assistant"
            }`}
          >
            <div className="chat-role">
              {msg.role === "user" ? "You" : "Study Assistant"}
            </div>
            {msg.role === "user" ? (
              <p className="chat-user-text">{msg.content}</p>
            ) : (
              <>
                <MarkdownAnswer text={msg.content} />
                {msg.found && <SourceCards sources={msg.sources} />}
              </>
            )}
          </div>
        ))}

        {sending && <p className="muted">Searching your notes…</p>}
      </div>

      {displayError && (
        <p className="banner banner-error" role="alert">
          {displayError}
        </p>
      )}

      <form className="chat-form" onSubmit={handleSubmit}>
        <textarea
          rows={2}
          aria-label="Ask a question"
          placeholder="Ask a question about your notes…"
          value={question}
          onChange={(e) => {
            setLocalError("");
            setQuestion(e.target.value);
          }}
          disabled={sending}
        />
        <div className="chat-form-footer">
          <span
            className={
              question.length > MAX_QUESTION_CHARS ? "char-over" : "muted"
            }
          >
            {question.length} / {MAX_QUESTION_CHARS}
          </span>
          <button type="submit" className="btn-primary" disabled={sending}>
            {sending ? "Sending…" : "Send"}
          </button>
        </div>
      </form>
    </section>
  );
}
