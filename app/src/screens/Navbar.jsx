import {
  HomeIcon,
  PlusIcon,
  StockIcon,
  DebtsIcon,
  ReceiptIcon,
  StatsIcon,
  SettingsIcon,
} from "../components/Icons";
import { useAppData } from "../context/AppDataContext";
import { useUi } from "../context/UiContext";
import { getPlan } from "../plan";
import { useT } from "../i18n";

const NAV_ITEMS = [
  { id: "dashboard", label: "Home", Icon: HomeIcon },
  { id: "log", label: "Log", Icon: PlusIcon },
  { id: "inventory", label: "Stock", Icon: StockIcon },
  { id: "debts", label: "Debts", Icon: DebtsIcon, premium: true },
  { id: "receipts", label: "Receipts", Icon: ReceiptIcon, premium: true },
  { id: "analytics", label: "Stats", Icon: StatsIcon, premium: true },
  { id: "settings", label: "Settings", Icon: SettingsIcon },
];

// Sidebar panel icon, like the menu toggle in Gemini.
function PanelIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <path d="M9 4v16" />
    </svg>
  );
}

function TourIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9a2.5 2.5 0 1 1 3.8 2.1c-.8.5-1.3 1-1.3 1.9" />
      <circle cx="12" cy="17" r="0.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

function Navbar({ activeScreen, onNavigate, collapsed, onToggleSidebar }) {
  const { business } = useAppData();
  const { restartTour } = useUi();
  const t = useT();
  const plan = getPlan(business);
  const toggleLabel = collapsed ? t("Open menu") : t("Close menu");

  return (
    <nav className="navbar" aria-label={t("Main navigation")} data-tour="nav">
      <div className="nav-head">
        <button
          type="button"
          className="nav-brand"
          onClick={() => onNavigate("dashboard")}
          aria-label="BizDash"
        >
          <span className="nav-brand-logo">
            <img src="/logo.png" alt="" />
          </span>
          <span className="nav-brand-text">
            <strong>BizDash</strong>
            <small>
              {plan.premiumActive
                ? "Premium"
                : plan.trialActive
                  ? t("Trial")
                  : t("Free")}
            </small>
          </span>
        </button>
        <button
          type="button"
          className="sidebar-toggle"
          onClick={onToggleSidebar}
          aria-label={toggleLabel}
          aria-expanded={!collapsed}
          title={toggleLabel}
        >
          <PanelIcon />
        </button>
      </div>

      {NAV_ITEMS.map((item) => {
        const Icon = item.Icon;
        const isActive = activeScreen === item.id;
        const locked = item.premium && business && !plan.hasAccess;
        return (
          <button
            type="button"
            key={item.id}
            className={`nav-btn ${isActive ? "active" : ""} ${locked ? "locked" : ""}`}
            onClick={() => onNavigate(item.id)}
            aria-current={isActive ? "page" : undefined}
            aria-label={collapsed ? t(item.label) : undefined}
            data-tip={t(item.label)}
            data-tour={`nav-${item.id}`}
          >
            <span className="nav-icon">
              <Icon />
              {locked && <span className="nav-lock-dot" aria-hidden="true" />}
            </span>
            <span className="nav-label">{t(item.label)}</span>
            {locked && <span className="nav-premium-tag">Premium</span>}
          </button>
        );
      })}

      <button
        type="button"
        className="nav-btn nav-tour-btn"
        onClick={restartTour}
        aria-label={collapsed ? t("App tour") : undefined}
        data-tip={t("App tour")}
        data-tour="nav-tour"
      >
        <span className="nav-icon">
          <TourIcon />
        </span>
        <span className="nav-label">{t("App tour")}</span>
      </button>
    </nav>
  );
}

export default Navbar;
