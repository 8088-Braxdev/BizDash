import { useEffect, useState } from "react";
import { useI18n, useT } from "../i18n";
import { whatsappLink } from "../whatsapp";

// Feedback goes to the BizDash inbox by email (FormSubmit relay, no API key
// in the browser) or on WhatsApp (a wa.me chat with the support number).
const FEEDBACK_EMAIL = "braxtonbruzzzy@gmail.com";
const FEEDBACK_ENDPOINT = "https://formsubmit.co/ajax/" + FEEDBACK_EMAIL;
const SUPPORT_WHATSAPP = "255618811359";
const CATEGORIES = ["Problem", "Idea", "Praise", "Other"];
const MESSAGE_MAX = 1000;

// Feedback dialog shaped like the ones in phone apps: star rating, a topic
// chip, a message box and two ways to send it.
export default function FeedbackDialog({ onClose, business }) {
  const t = useT();
  const { lang } = useI18n();
  const [rating, setRating] = useState(0);
  const [category, setCategory] = useState("Idea");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [sentVia, setSentVia] = useState("");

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

  function validate() {
    if (!message.trim().slice(0, MESSAGE_MAX)) {
      setError(t("Enter your feedback first"));
      return false;
    }
    setError("");
    return true;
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

  function whatsappHref() {
    return whatsappLink(SUPPORT_WHATSAPP, feedbackLines().join("\n"));
  }

  async function sendEmail() {
    if (sending) return;
    if (!validate()) return;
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
      setSentVia("email");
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
        {sentVia ? (
          <div className="feedback-done" role="status">
            <div className="feedback-done-icon" aria-hidden="true">
              ✓
            </div>
            <h3>
              {sentVia === "whatsapp"
                ? t("WhatsApp is opening. Press send there to finish.")
                : t("Thank you! Your feedback was sent.")}
            </h3>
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
              {t("Choose how to send your feedback: by email or on WhatsApp.")}
            </p>

            {error && message.trim() && (
              <a className="feedback-mailto" href={mailtoLink()}>
                {t("Send with your email app")}
              </a>
            )}

            <div className="feedback-actions">
              <button
                type="button"
                className="big-btn"
                onClick={sendEmail}
                disabled={sending}
                aria-busy={sending}
              >
                {sending ? t("Sending...") : t("Send with email")}
              </button>
              <a
                className="feedback-wa-btn"
                href={whatsappHref()}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(event) => {
                  if (sending || !validate()) {
                    event.preventDefault();
                    return;
                  }
                  setSentVia("whatsapp");
                }}
              >
                {t("Send on WhatsApp")}
              </a>
            </div>
            <button type="button" className="cancel-btn" onClick={onClose}>
              {t("Cancel")}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
