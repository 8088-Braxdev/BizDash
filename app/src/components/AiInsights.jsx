import { useMemo, useState } from "react";
import { supabase } from "../supabaseClient";
import { useI18n, useT } from "../i18n";
import { useOnline } from "../hooks/useOnline";

const SUGGESTIONS = [
  "What should I restock?",
  "How can I raise profit?",
  "Where am I losing money?",
  "I need help using BizDash",
];

function isNotConfigured(error) {
  const message = String(error?.message || "").toLowerCase();
  const status = error?.context?.status || error?.status;
  return (
    status === 404 ||
    status === 503 ||
    /not configured|not found|ai_not_configured|failed to send|edge function/i.test(
      message,
    )
  );
}

function renderInline(text) {
  const parts = String(text).split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.filter(Boolean).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return <code key={index}>{part.slice(1, -1)}</code>;
    }
    return part;
  });
}

// The AI returns light markdown (**bold**, bullets, short headings). Parse it
// into clean blocks so the card never shows raw asterisks.
function parseAnswer(text) {
  const lines = String(text || "")
    .replace(/\r\n/g, "\n")
    .split("\n");
  const blocks = [];
  let list = null;

  function pushList() {
    if (list) {
      blocks.push({ type: "list", items: list });
      list = null;
    }
  }

  lines.forEach((raw) => {
    let line = raw.trim();
    if (!line) {
      pushList();
      return;
    }
    line = line.replace(/^#{1,6}\s*/, "");

    const bullet = line.match(/^[-*•]\s+(.*)$/);
    if (bullet) {
      const content = bullet[1].trim();
      if (/^\*\*[^*]+\*\*:?$/.test(content) && content.length < 60) {
        pushList();
        blocks.push({
          type: "heading",
          text: content.replace(/\*\*/g, "").replace(/:$/, ""),
        });
      } else {
        if (!list) list = [];
        list.push(content);
      }
      return;
    }

    const numbered = line.match(/^\d+[.)]\s+(.*)$/);
    if (numbered) {
      if (!list) list = [];
      list.push(numbered[1].trim());
      return;
    }

    pushList();
    if (/^\*\*[^*]+\*\*:?$/.test(line) && line.length < 60) {
      blocks.push({
        type: "heading",
        text: line.replace(/\*\*/g, "").replace(/:$/, ""),
      });
      return;
    }
    blocks.push({ type: "paragraph", text: line });
  });
  pushList();
  return blocks;
}

function RichAnswer({ text }) {
  const blocks = useMemo(() => parseAnswer(text), [text]);
  return (
    <div className="ai-rich">
      {blocks.map((block, index) => {
        if (block.type === "heading") {
          return (
            <h4 key={index} className="ai-rich-heading">
              {renderInline(block.text)}
            </h4>
          );
        }
        if (block.type === "list") {
          return (
            <ul key={index} className="ai-rich-list">
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>{renderInline(item)}</li>
              ))}
            </ul>
          );
        }
        return (
          <p key={index} className="ai-rich-p">
            {renderInline(block.text)}
          </p>
        );
      })}
    </div>
  );
}

function SparkleIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"
        fill="currentColor"
      />
      <path
        d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z"
        fill="currentColor"
        opacity="0.7"
      />
    </svg>
  );
}

function LoadingCard({ label }) {
  return (
    <div className="ai-answer-card ai-loading-card" role="status" aria-live="polite">
      <div className="ai-answer-label">
        <span className="ai-dot" aria-hidden="true" />
        {label}
      </div>
      <div className="ai-skeleton" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
    </div>
  );
}

// AI business advisor. Aggregated numbers from the selected period are sent to
// the `ai-insights` Supabase Edge Function, which checks Premium access on the
// server, follows the app language, and calls the AI provider with the
// server-side key. The key never reaches the browser.
export default function AiInsights({ business, stats }) {
  const t = useT();
  const { lang } = useI18n();
  const online = useOnline();
  const [insight, setInsight] = useState("");
  const [insightError, setInsightError] = useState("");
  const [loadingInsight, setLoadingInsight] = useState(false);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [askError, setAskError] = useState("");
  const [asking, setAsking] = useState(false);
  const [copied, setCopied] = useState("");
  const [insightLeft, setInsightLeft] = useState(null);
  const [askLeft, setAskLeft] = useState(null);

  async function callAi(mode, text) {
    if (!business) return { answer: "" };
    const { data, error } = await supabase.functions.invoke("ai-insights", {
      body: {
        mode,
        question: text || "",
        businessId: business.id,
        lang: lang === "sw" ? "sw" : "en",
        stats,
      },
    });
    if (error) {
      let detail = "";
      let code = "";
      try {
        const context = error?.context;
        if (context && typeof context.clone === "function") {
          const body = await context.clone().json();
          if (body && typeof body.error === "string") detail = body.error;
          if (body && typeof body.code === "string") code = body.code;
        }
      } catch {
        // Keep the original error when the body cannot be read.
      }
      const wrapped = new Error(detail || error.message || "AI request failed");
      wrapped.status = error?.context?.status || error?.status;
      wrapped.code = code;
      throw wrapped;
    }
    if (!data || typeof data.answer !== "string") {
      throw new Error(data?.error || "empty answer");
    }
    return data;
  }

  function handleError(error, setError, mode) {
    console.error("AI request failed", error);
    const message = String(error?.message || "");
    if (error?.status === 429 || error?.code === "rate_limited") {
      if (mode === "ask") {
        setAskLeft(0);
        setError(t("You've used all questions for today. Try again tomorrow."));
      } else {
        setInsightLeft(0);
        setError(t("You've used all insights for today. Try again tomorrow."));
      }
    } else if (error?.status === 403 || /premium required/i.test(message)) {
      setError(t("Your trial has ended. Upgrade to keep using this feature."));
    } else if (isNotConfigured(error)) {
      setError(
        t(
          "AI is not available yet. Add the AI key and deploy the ai-insights function.",
        ),
      );
    } else {
      setError(t("AI could not answer right now. Try again."));
    }
  }

  async function copyText(text, target) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(target);
      window.setTimeout(() => setCopied(""), 1600);
    } catch {
      // Clipboard can be blocked by the browser; ignore quietly.
    }
  }

  async function generate() {
    if (loadingInsight) return;
    setInsightError("");
    if (!online) {
      setInsightError(t("You need internet for AI insights."));
      return;
    }
    setLoadingInsight(true);
    try {
      const result = await callAi("summary");
      setInsight(result.answer);
      if (typeof result.remaining === "number") setInsightLeft(result.remaining);
    } catch (error) {
      handleError(error, setInsightError, "summary");
    } finally {
      setLoadingInsight(false);
    }
  }

  async function runAsk(raw) {
    const clean = String(raw || "")
      .trim()
      .slice(0, 400);
    if (!clean || asking) return;
    setAskError("");
    if (!online) {
      setAskError(t("You need internet for AI insights."));
      return;
    }
    setAsking(true);
    setAnswer("");
    try {
      const result = await callAi("ask", clean);
      setAnswer(result.answer);
      if (typeof result.remaining === "number") setAskLeft(result.remaining);
    } catch (error) {
      handleError(error, setAskError, "ask");
    } finally {
      setAsking(false);
    }
  }

  function ask(event) {
    event.preventDefault();
    runAsk(question);
  }

  function askSuggestion(text) {
    // Use the same translated text the button shows, so the input and the
    // question sent to the AI follow the app language.
    const localized = t(text);
    setQuestion(localized);
    runAsk(localized);
  }

  return (
    <section className="ai-panel panel" aria-labelledby="ai-panel-title">
      <div className="ai-hero">
        <div className="ai-hero-head">
          <div className="ai-title-wrap">
            <span className="ai-badge" aria-hidden="true">
              <SparkleIcon />
            </span>
            <div>
              <div className="status-label">{t("Premium")}</div>
              <h3 id="ai-panel-title">{t("AI business advisor")}</h3>
            </div>
          </div>
          <span className="ai-chip">AI</span>
        </div>
        <p className="debt-note">
          {t(
            "AI looks at your sales, expenses, profit and top products for the selected period and gives short, practical advice.",
          )}
        </p>
        <p className="debt-note ai-limit-note">
          {t("You get 4 insights and 10 questions per day.")}
        </p>
      </div>

      <div className="ai-body">
        <div className="ai-summary-row">
          <button
            type="button"
            className="debt-btn primary ai-generate"
            onClick={generate}
            disabled={loadingInsight}
          >
            <SparkleIcon />
            {loadingInsight ? t("Generating...") : t("Generate insights")}
          </button>
          {insight && !loadingInsight && (
            <button
              type="button"
              className="ai-copy-btn"
              onClick={() => copyText(insight, "insight")}
            >
              {copied === "insight" ? t("Copied") : t("Copy")}
            </button>
          )}
        </div>

        {insightLeft !== null && (
          <p className="debt-note ai-quota">
            {t("Insights left today: {n}", { n: insightLeft })}
          </p>
        )}

        {insightError && (
          <div className="inline-error" role="alert">
            {insightError}
          </div>
        )}

        {loadingInsight && <LoadingCard label={t("AI is reading your numbers...")} />}

        {!loadingInsight && insight && (
          <div className="ai-answer-card" aria-live="polite">
            <div className="ai-answer-top">
              <span className="ai-answer-label">
                <span className="ai-dot" aria-hidden="true" />
                {t("AI summary")}
              </span>
            </div>
            <RichAnswer text={insight} />
          </div>
        )}

        <div className="ai-divider" />

        <form className="ai-form" onSubmit={ask}>
          <label className="field-label" htmlFor="ai-question">
            {t("Ask a question about your business")}
          </label>
          <div className="ai-ask-row">
            <input
              id="ai-question"
              className="modal-input"
              placeholder={t("e.g. What should I restock?")}
              maxLength={400}
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
            />
            <button
              type="submit"
              className="debt-btn primary"
              disabled={asking || !question.trim()}
            >
              {asking ? t("Thinking...") : t("Ask AI")}
            </button>
          </div>
        </form>

        {askLeft !== null && (
          <p className="debt-note ai-quota">
            {t("Questions left today: {n}", { n: askLeft })}
          </p>
        )}

        <div className="ai-suggestions">
          <span className="ai-suggest-label">{t("Quick questions")}</span>
          <div className="ai-chips">
            {SUGGESTIONS.map((text) => (
              <button
                key={text}
                type="button"
                className="ai-suggest"
                onClick={() => askSuggestion(text)}
                disabled={asking}
              >
                {t(text)}
              </button>
            ))}
          </div>
        </div>

        {askError && (
          <div className="inline-error" role="alert">
            {askError}
          </div>
        )}

        {asking && <LoadingCard label={t("Thinking...")} />}

        {!asking && answer && (
          <div className="ai-answer-card" aria-live="polite">
            <div className="ai-answer-top">
              <span className="ai-answer-label">
                <span className="ai-dot" aria-hidden="true" />
                {t("AI answer")}
              </span>
              <button
                type="button"
                className="ai-copy-btn"
                onClick={() => copyText(answer, "answer")}
              >
                {copied === "answer" ? t("Copied") : t("Copy")}
              </button>
            </div>
            <RichAnswer text={answer} />
          </div>
        )}
      </div>
    </section>
  );
}
