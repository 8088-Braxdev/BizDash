import { useCallback, useEffect, useState } from "react";
import { useT } from "../i18n";
import { markTourDone } from "../tour";

const STEPS = [
  {
    target: null,
    title: "Welcome to BizDash",
    body: "BizDash helps you run your business from your phone: record sales and expenses, manage stock, track debts, make receipts and invoices, see stats and get AI advice. This tour shows you each part. It takes about a minute.",
  },
  {
    target: '[data-tour="nav"]',
    title: "Your menu",
    body: "Use this menu to move around: Home (Nyumbani), Log (Andika), Stock (Bidhaa), Debts (Madeni), Receipts (Risiti), Stats (Takwimu) and Settings (Mipangilio). Locked items need Premium. On a computer, the menu button at the top of the sidebar hides or shows the menu, and the App tour button is at the bottom of the sidebar. On a phone, open the tour in Settings.",
  },
  {
    target: '[data-tour="hero"]',
    title: "Home: today at a glance",
    body: "Home shows today's profit (sales minus recorded expenses), today's sales and expenses, cash close, recent activity, low-stock items and outstanding debts. The bell at the top shows your notifications.",
  },
  {
    target: '[data-tour="nav-log"]',
    title: "Log: sales and expenses",
    body: "Record a sale or an expense in seconds. Pick the payment method, link a product for sales, and add a date. Sales and expenses are saved on this device when you are offline and sync when internet returns.",
  },
  {
    target: '[data-tour="nav-inventory"]',
    title: "Stock: products and alerts",
    body: "Add products with the unit you sell in and the unit you count stock in (for example, sell Bottles but count Cartons). BizDash asks how many pieces are inside one Carton, converts your count, and shows the total stock value. You can set your own unit name, add a low-stock alert, and see reorder suggestions from the last 30 days of sales. Free accounts can save up to 10 products.",
  },
  {
    target: '[data-tour="nav-debts"]',
    title: "Debts: money customers owe you",
    body: "Record a debt with the customer's name, amount and due date. Add payments as they come in, see the payment history, send a WhatsApp reminder, and delete a debt when it is a mistake. Debts never change your sales or expense totals.",
  },
  {
    target: '[data-tour="nav-debts"]',
    title: "People: customers, suppliers and staff",
    body: "Open Debts, then tap People. Keep your customers, suppliers and staff in one place. You can add supplier bills, record payments, archive people you no longer use, show them again later, or delete a person for good. Deleting a person also removes their debts or bills and related activity entries.",
  },
  {
    target: '[data-tour="nav-receipts"]',
    title: "Receipts and invoices",
    body: "Every sale gets a receipt you can view, share to any app on your device (WhatsApp, SMS, email, copy and more) or print right here. Create invoices with items, mark them paid, share or print them, and delete an invoice if you make a mistake.",
  },
  {
    target: '[data-tour="nav-analytics"]',
    title: "Stats and AI advice",
    body: "See sales, expenses, profit, profit margin, best day, best-selling products and payment methods for 7, 30 or 90 days. Ask the AI advisor questions about your business numbers or how to use BizDash, and get short, practical advice in your language.",
  },
  {
    target: '[data-tour="nav-settings"]',
    title: "Settings: your account and data",
    body: "Change your name, business name and language, manage your Premium plan, turn on push notifications, download your data (CSV or full backup), open the activity log, send feedback and chat with support. On a phone you can replay this tour here any time; on a computer the tour button is in the sidebar.",
  },
  {
    target: null,
    title: "You are ready",
    body: "Start by logging today's sales and expenses. Your 7-day free trial unlocks Debts, Receipts, Invoices, Stats and AI. After the trial, logging sales and expenses stays free.",
  },
];

const TOOLTIP_WIDTH = 340;
const TOOLTIP_EST_HEIGHT = 300;

function computePlacement(rect) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  if (!rect) {
    return {
      top: Math.max(16, vh / 2 - TOOLTIP_EST_HEIGHT / 2),
      left: Math.max(12, vw / 2 - TOOLTIP_WIDTH / 2),
    };
  }

  // Tall element (desktop sidebar): put the card next to it.
  if (rect.height > vh * 0.45) {
    const preferRight = rect.right + TOOLTIP_WIDTH + 24 < vw;
    const left = preferRight
      ? rect.right + 16
      : Math.max(12, rect.left - TOOLTIP_WIDTH - 16);
    return {
      top: Math.max(16, Math.min(vh - TOOLTIP_EST_HEIGHT - 16, vh / 2 - 100)),
      left: Math.min(left, vw - TOOLTIP_WIDTH - 12),
    };
  }

  const belowTop = rect.bottom + 12;
  const fitsBelow = belowTop + TOOLTIP_EST_HEIGHT < vh;
  const top = fitsBelow
    ? belowTop
    : Math.max(12, rect.top - TOOLTIP_EST_HEIGHT - 12);
  const centered = rect.left + rect.width / 2 - TOOLTIP_WIDTH / 2;
  const left = Math.max(
    12,
    Math.min(centered, vw - Math.min(TOOLTIP_WIDTH, vw - 24) - 12),
  );
  return { top, left };
}

export default function AppTour({ onClose }) {
  const t = useT();
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState(null);
  const [, setViewportTick] = useState(0);
  const step = STEPS[stepIndex];
  const isLast = stepIndex === STEPS.length - 1;

  const measure = useCallback(() => {
    if (!step.target) {
      setRect(null);
      return;
    }
    const el = document.querySelector(step.target);
    if (!el) {
      setRect(null);
      return;
    }
    const r = el.getBoundingClientRect();
    setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
  }, [step]);

  useEffect(() => {
    const raf = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(raf);
  }, [measure]);

  useEffect(() => {
    const onResize = () => {
      measure();
      setViewportTick((n) => n + 1);
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", measure, true);
    };
  }, [measure]);

  useEffect(() => {
    function onKey(event) {
      if (event.key === "Escape") {
        markTourDone();
        onClose();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function finish() {
    markTourDone();
    onClose();
  }

  function next() {
    if (isLast) finish();
    else setStepIndex((i) => Math.min(i + 1, STEPS.length - 1));
  }

  function back() {
    setStepIndex((i) => Math.max(i - 1, 0));
  }

  const placement = computePlacement(rect);
  const width = Math.min(TOOLTIP_WIDTH, window.innerWidth - 24);

  return (
    <div className="tour-root" role="dialog" aria-modal="true" aria-label={t("App tour")}>
      <div className="tour-blocker" />
      {rect && (
        <div
          className="tour-spotlight"
          style={{
            top: rect.top - 6,
            left: rect.left - 6,
            width: rect.width + 12,
            height: rect.height + 12,
          }}
        />
      )}
      <div
        className="tour-card"
        style={{ top: placement.top, left: placement.left, width }}
      >
        <div className="tour-head">
          <span className="tour-step">
            {t("Step {n} of {m}", { n: stepIndex + 1, m: STEPS.length })}
          </span>
          <button type="button" className="tour-skip" onClick={finish}>
            {t("Skip tour")}
          </button>
        </div>
        <h3>{t(step.title)}</h3>
        <p>{t(step.body)}</p>
        <div className="tour-actions">
          {stepIndex > 0 ? (
            <button type="button" className="cancel-btn" onClick={back}>
              {t("Back")}
            </button>
          ) : (
            <span />
          )}
          <button type="button" className="debt-btn primary" onClick={next}>
            {isLast ? t("Done") : stepIndex === 0 ? t("Start tour") : t("Next")}
          </button>
        </div>
      </div>
    </div>
  );
}
