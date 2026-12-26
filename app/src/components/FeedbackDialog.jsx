import { useEffect, useState } from "react";
import { useI18n, useT } from "../i18n";

// Feedback goes to the BizDash inbox by email. FormSubmit relays the message
// (no API key is kept in the browser). The first send sends an activation
// email to this address; open it and click the link once.
const FEEDBACK_EMAIL = "braxtonbruzzzy@gmail.com";
const FEEDBACK_ENDPOINT = "https://formsubmit.co/ajax/" + FEEDBACK_EMAIL;
const CATEGORIES = ["Problem", "Idea", "Praise", "Other"];
const MESSAGE_MAX = 1000;

// Feedback dialog shaped like the ones in phone apps: star rating, a topic
// chip and a message box. Sending delivers the message to our email inbox.
export default function FeedbackDialog({ onClose, business }) {
  const t = useT();
  const { lang } = useI18n();
  const [rating, setRating] = useState(0);
  const [category, setCategory] = useState("Idea");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    function onKey(event) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function feedbackLines() {
    const clean = message.trim().slice(0, MESSAGE_MAX);
    return [
      t("Feedback") + " — BizDash",
      ...(rating > 0
        ? [
            t("Rating") +
              ": " +
              "★".repeat(rating) +
              "☆".repeat(5 - rating) +
              " (" +
              rating +
              "/5)",
          ]
        : []),
      t("Topic") + ": " + t(category),
      t("Message") + ": " + clean,
      ...(business?.name ? [t("Business") + ": " + business.name] : []),
      t("Language") + ": " + (lang === "sw" ? "Kiswahili" : "English"),
    ];
  }

  function mailtoLink() {
    const subject = "BizDash feedback";
    const body = feedbackLines().join("\n");
    return (
      "mailto:" +
      FEEDBACK_EMAIL +
      "?subject=" +
      encodeURIComponent(subject) +
      "&body=" +
      encodeURIComponent(body)
    );
  }

  async function send() {
    if (sending) return;
    const clean = message.trim().slice(0, MESSAGE_MAX);
    if (!clean) {
      setError(t("Enter your feedback first"));
      return;
    }
    setError("");
    setSending(true);
    try {
      const response = await fetch(FEEDBACK_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          _subject: "BizDash feedback — " + t(category),
          _template: "table",
          _captcha: "false",
          _honey: "",
          Feedback: feedbackLines().join("\n"),
        }),
      });
      if (!response.ok) throw new Error("Feedback request failed");
      setSent(true);
    } catch (sendError) {
      console.error("Could not send feedback", sendError);
      setError(t("Couldn't send feedback. Check your internet and try again."));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="panel modal-card feedback-card"
        role="dialog"
        aria-modal="true"
        aria-label={t("Send feedback")}
        onClick={(e) => e.stopPropagation()}
      >
        {sent ? (
          <div className="feedback-done" role="status">
            <div className="feedback-done-icon" aria-hidden="true">
              ✓
            </div>
            <h3>{t("Thank you! Your feedback was sent.")}</h3>
            <button type="button" className="big-btn" onClick={onClose}>
              {t("Close")}
            </button>
          </div>
        ) : (
          <>
            <h3>{t("Send feedback")}</h3>
            <p className="debt-note">
              {t("Your feedback helps us make BizDash better.")}
            </p>

            <div
              className="feedback-stars"
              role="group"
              aria-label={t("Tap a star to rate")}
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  type="button"
                  key={n}
                  className={rating >= n ? "feedback-star on" : "feedback-star"}
                  onClick={() => setRating(rating === n ? 0 : n)}
                  aria-label={t("Rate {n} of 5", { n })}
                  aria-pressed={rating >= n}
                >
                  ★
                </button>
              ))}
            </div>

            <div
              className="plan-chips feedback-chips"
              role="group"
              aria-label={t("What is this about?")}
            >
              {CATEGORIES.map((item) => (
                <button
                  type="button"
                  key={item}
                  className={category === item ? "chip chip-active" : "chip"}
                  onClick={() => setCategory(item)}
                  aria-pressed={category === item}
                >
                  {t(item)}
                </button>
              ))}
            </div>

            <label className="field-label" htmlFor="feedback-message">
              {t("Write your feedback")}
            </label>
            <textarea
              id="feedback-message"
              className="modal-input feedback-text"
              rows={4}
              maxLength={MESSAGE_MAX}
              placeholder={t(
                "Tell us what works, what is confusing, or what you want next.",
              )}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                if (error) setError("");
              }}
            />

            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}

            <p className="debt-note feedback-note">
              {t("Feedback is sent to the BizDash team by email.")}
            </p>

            {error && message.trim() && (
              <a className="feedback-mailto" href={mailtoLink()}>
                {t("Send with your email app")}
              </a>
            )}

            <button
              type="button"
              className="big-btn"
              onClick={send}
              disabled={sending}
              aria-busy={sending}
            >
              {sending ? t("Sending...") : t("Send")}
            </button>
            <button type="button" className="cancel-btn" onClick={onClose}>
              {t("Cancel")}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
