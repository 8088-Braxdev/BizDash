import { useAppData } from "../context/AppDataContext";
import { useUi } from "../context/UiContext";
import { getPlan } from "../plan";
import { formatDate } from "../utils";
import { useT } from "../i18n";
import { CheckIcon } from "./Icons";

const PREMIUM_PERKS = [
  "Debts",
  "Receipts & invoices",
  "Full stats & reports",
  "AI business insights",
  "Customer, supplier & staff records",
];

// Wraps a Premium screen. Trial users and paid users get the screen; after the
// 7-day trial (or an expired plan) they see a clear lock card with upgrade CTA.
export default function PremiumGate({ feature, children }) {
  const { business, loading } = useAppData();
  const { openUpgrade } = useUi();
  const t = useT();

  if (loading && !business) {
    return (
      <div className="premium-gate">
        <div className="empty-state">{t("Loading...")}</div>
      </div>
    );
  }

  const plan = getPlan(business);
  if (!business || plan.hasAccess) return children;

  const trialEndsAt = plan.trialEndsAt;

  return (
    <div className="premium-gate">
      <div className="premium-gate-card">
        <div className="premium-badge">Premium</div>
        <h2>{t("{feature} is a Premium feature", { feature: t(feature) })}</h2>
        {plan.trialExpired ? (
          <p className="premium-gate-text">
            {t(
              "Your trial ended on {date}. Upgrade to unlock Debts, Receipts, Invoices, Stats and AI.",
              { date: formatDate(trialEndsAt) },
            )}
          </p>
        ) : (
          <p className="premium-gate-text">
            {t("Upgrade in Settings to unlock this feature.")}
          </p>
        )}

        <div className="premium-perks">
          <div className="premium-perks-title">
            {t("What you get with Premium")}
          </div>
          {PREMIUM_PERKS.map((perk) => (
            <div key={perk} className="premium-perk">
              <CheckIcon size={15} />
              <span>{t(perk)}</span>
            </div>
          ))}
        </div>

        <button
          type="button"
          className="big-btn premium-cta"
          onClick={openUpgrade}
        >
          {t("Upgrade to Premium")}
        </button>
        <p className="premium-gate-small">
          {t(
            "After the 7-day trial, Debts, Receipts, Invoices, Stats and AI need Premium.",
          )}
        </p>
      </div>
    </div>
  );
}
