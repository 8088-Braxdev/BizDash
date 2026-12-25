import { useEffect, useState } from "react";
import { useI18n, useT } from "../i18n";

// Feedback goes to the support WhatsApp number (ends with 59).
const WHATSAPP_NUMBER = "255618811359";
const CATEGORIES = ["Problem", "Idea", "Praise", "Other"];
const MESSAGE_MAX = 1000;

// Feedback dialog shaped like the ones in phone apps: star rating, a topic
// chip and a message box. Sending opens WhatsApp with the message ready.
export default function FeedbackDialog({ onClose, business }) {
  const t = useT();
  const { lang } = useI18n();
  const [rating, setRating] = useState(0);
  const [category, setCategory] = useState("Idea");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    function onKey(event) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function send() {
    const clean = message.trim().slice(0, MESSAGE_MAX);
    if (!clean) {
      setError(t("Enter your feedback first"));
      return;
    }
    const lines = [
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
    const url =
      "https://wa.me/" +
      WHATSAPP_NUMBER +
      "?text=" +
      encodeURIComponent(lines.join("\n"));
    window.open(url, "_blank", "noopener,noreferrer");
    onClose();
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
        <h3>{t("Send feedback")}</h3>
        <p className="debt-note">{t("Your feedback helps us make BizDash better.")}</p>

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
          {t("Feedback is sent to our WhatsApp.")}
        </p>

        <button type="button" className="big-btn" onClick={send}>
          {t("Send on WhatsApp")}
        </button>
        <button type="button" className="cancel-btn" onClick={onClose}>
          {t("Cancel")}
        </button>
      </div>
    </div>
  );
}
