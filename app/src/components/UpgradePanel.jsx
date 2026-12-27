import { useState } from "react";
import { useT } from "../i18n";
import { PAY_NUMBER, PAY_NAME, WHATSAPP_NUMBER } from "../paymentInfo";

const PLANS = [
  { id: "monthly", label: "1 Month", price: 5000 },
  { id: "quarterly", label: "3 Months", price: 13500 },
  { id: "biannual", label: "6 Months", price: 24000 },
  { id: "annual", label: "1 Year", price: 42000 },
];

function UpgradePanel({ business, onClose }) {
  const t = useT();
  const [selectedPlan, setSelectedPlan] = useState(null);

  function buildPaymentMessage() {
    const name = business ? business.name : "my business";
    return (
      "Hi Braxton, I have paid for the " +
      selectedPlan.label +
      " plan (TZS " +
      selectedPlan.price +
      ') for "' +
      name +
      '" on BizDash.'
    );
  }

  function notifyWhatsApp() {
    const text = encodeURIComponent(buildPaymentMessage());
    window.open(
      "https://wa.me/" + WHATSAPP_NUMBER + "?text=" + text,
      "_blank",
      "noopener,noreferrer",
    );
  }

  function notifySMS() {
    const text = encodeURIComponent(buildPaymentMessage());
    window.location.href = "sms:" + WHATSAPP_NUMBER + "?body=" + text;
  }

  function notifyCall() {
    window.location.href = "tel:" + WHATSAPP_NUMBER;
  }

  return (
    <div className="upgrade-panel">
      <div className="upgrade-panel-title">{t("Pick a plan")}</div>
      <div className="plan-chips">
        {PLANS.map((item) => (
          <button
            type="button"
            key={item.id}
            className={
              selectedPlan && selectedPlan.id === item.id
                ? "chip chip-active"
                : "chip"
            }
            onClick={() => setSelectedPlan(item)}
            aria-pressed={Boolean(selectedPlan) && selectedPlan.id === item.id}
          >
            {t(item.label)} — TZS {item.price}
          </button>
        ))}
      </div>

      {selectedPlan && (
        <div className="notify-options">
          <p className="notify-hint">
            {t("Send {price} to {number} ({name}), then notify me:", {
              price: "TZS " + selectedPlan.price,
              number: PAY_NUMBER,
              name: PAY_NAME,
            })}
          </p>
          <button
            type="button"
            className="notify-btn whatsapp"
            onClick={notifyWhatsApp}
          >
            {t("I've Paid — WhatsApp")}
          </button>
          <button
            type="button"
            className="notify-btn sms"
            onClick={notifySMS}
          >
            {t("I've Paid — SMS")}
          </button>
          <button
            type="button"
            className="notify-btn call"
            onClick={notifyCall}
          >
            {t("Call Braxton")}
          </button>
        </div>
      )}

      {onClose && (
        <button type="button" className="cancel-btn" onClick={onClose}>
          {t("Cancel")}
        </button>
      )}
    </div>
  );
}

export default UpgradePanel;
