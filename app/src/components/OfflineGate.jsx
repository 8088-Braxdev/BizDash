import { useAppData } from "../context/AppDataContext";
import { useUi } from "../context/UiContext";
import { useOnline } from "../hooks/useOnline";
import { getPlan } from "../plan";
import { useT } from "../i18n";

// Offline rules:
// - Free accounts can only log sales and expenses offline (Log screen).
// - Trial and paid accounts can use every feature offline (screens read cache).
export default function OfflineGate({ children }) {
  const { business } = useAppData();
  const { navigate, openUpgrade } = useUi();
  const online = useOnline();
  const t = useT();

  if (online) return children;

  const plan = getPlan(business);
  if (plan.offlineUnlocked) return children;

  return (
    <div className="offline-lock">
      <div className="offline-lock-card">
        <div className="status-label">{t("Offline")}</div>
        <h2>{t("This screen needs internet until you upgrade to Premium.")}</h2>
        <p>
          {t(
            "Offline mode for free accounts works only for logging sales and expenses. Premium unlocks offline for every feature.",
          )}
        </p>
        <div className="offline-lock-actions">
          <button
            type="button"
            className="big-btn"
            onClick={() => navigate("log")}
          >
            {t("Go to Log")}
          </button>
          <button
            type="button"
            className="cancel-btn"
            onClick={openUpgrade}
          >
            {t("Unlock Premium")}
          </button>
        </div>
      </div>
    </div>
  );
}
