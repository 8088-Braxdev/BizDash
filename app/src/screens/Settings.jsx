import { useState, useEffect, useRef } from "react";
import { supabase } from "../supabaseClient";
import { useAppData } from "../context/AppDataContext";
import { useUi } from "../context/UiContext";
import { useI18n, useT } from "../i18n";
import { BUSINESS_TYPES } from "../businessTypes";
import { ChevronRightIcon } from "../components/Icons";
import ConfirmDialog from "../components/ConfirmDialog";
import FeedbackDialog from "../components/FeedbackDialog";
import { exportBackupJson, exportSalesCsv } from "../export";
import { logAudit, actorNameFor } from "../audit";
import { getPlan } from "../plan";
import { formatDate } from "../utils";
import {
  enablePush,
  disablePush,
  getPushSubscriptionState,
  pushPermission,
  pushSupported,
} from "../push";

const PLANS = [
  { id: "monthly", label: "1 Month", price: 5000 },
  { id: "quarterly", label: "3 Months", price: 13500 },
  { id: "biannual", label: "6 Months", price: 24000 },
  { id: "annual", label: "1 Year", price: 42000 },
];

const FAQS = [
  {
    q: "How do I upgrade to Premium?",
    a: "Pick a plan at the top of Settings. Pay to the HaloPesa number shown, then send proof on WhatsApp, SMS or call.",
  },
  {
    q: "What currency does BizDash use?",
    a: "BizDash shows all amounts in TZS.",
  },
  {
    q: "How long does it take to activate Premium?",
    a: "Usually a few hours after you send proof of payment.",
  },
  {
    q: "Can I download my data?",
    a: "Yes. Use Data & backup in Settings to download a CSV of sales or a full JSON backup. Keep the file private — it contains your sales and customer details.",
  },
  {
    q: "What is included in the free trial?",
    a: "Every new account gets 7 days of Premium features free: Debts, Receipts, Invoices, full Stats, AI insights and offline mode for every feature. After 7 days these need Premium; logging sales and expenses stays free.",
  },
];

const PAY_NUMBER = "HALOPESA 255618811359";
const PAY_NAME = "VENANCE TILLYA";
const WHATSAPP_NUMBER = "255618811359";
const NAME_MAX = 120;

function Settings({ onOpenActivity, autoOpenUpgrade, onUpgradeOpened }) {
  const { business, loading, error: businessError, refreshBusiness } =
    useAppData();
  const { lang, setLanguage } = useI18n();
  const { restartTour } = useUi();
  const t = useT();
  const planAnchorRef = useRef(null);

  const [displayName, setDisplayName] = useState(null);
  const shownName = displayName ?? business?.owner_name ?? "";
  const [editingName, setEditingName] = useState(false);
  const [savingName, setSavingName] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState("");

  const [showUpgrade, setShowUpgrade] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState(null);

  const [editingBusiness, setEditingBusiness] = useState(false);
  const [bizName, setBizName] = useState("");
  const [bizType, setBizType] = useState("");
  const [savingBiz, setSavingBiz] = useState(false);
  const [exporting, setExporting] = useState(null);
  const [toast, setToast] = useState(null);

  const [pushState, setPushState] = useState({
    supported: pushSupported(),
    subscribed: false,
    permission: pushPermission(),
  });
  const [pushBusy, setPushBusy] = useState(false);
  const [pushMessage, setPushMessage] = useState("");
  const [pushError, setPushError] = useState("");
  const [testBusy, setTestBusy] = useState(false);
  const [testMessage, setTestMessage] = useState("");
  const [testError, setTestError] = useState("");

  const [openFAQ, setOpenFAQ] = useState(null);
  const [showFAQPanel, setShowFAQPanel] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);

  const plan = getPlan(business);

  useEffect(() => {
    let active = true;
    function refreshPush() {
      getPushSubscriptionState().then((state) => {
        if (active) setPushState(state);
      });
    }
    refreshPush();
    return () => {
      active = false;
    };
  }, [business]);

  useEffect(() => {
    if (!autoOpenUpgrade) return;
    const timer = setTimeout(() => {
      setShowUpgrade(true);
      if (onUpgradeOpened) onUpgradeOpened();
      if (planAnchorRef.current) {
        planAnchorRef.current.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [autoOpenUpgrade, onUpgradeOpened]);

  useEffect(() => {
    let cancelled = false;

    async function loadUser() {
      try {
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();
        if (cancelled) return;
        if (userError) {
          console.error("Could not load the profile photo", userError);
          return;
        }
        if (user) {
          const photo =
            user.user_metadata.avatar_url ||
            user.user_metadata.picture ||
            (user.identities &&
            user.identities[0] &&
            user.identities[0].identity_data
              ? user.identities[0].identity_data.avatar_url
              : "");
          setAvatarUrl(photo || "");
        }
      } catch (userError) {
        console.error("Could not load the profile photo", userError);
      }
    }
    loadUser();
    return () => {
      cancelled = true;
    };
  }, []);

  function showToast(message, type) {
    setToast({ message: message, type: type });
    setTimeout(() => setToast(null), 3500);
  }

  async function signOut() {
    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        console.error(error);
        showToast(t("Couldn't sign out — try again"), "error");
      }
    } catch (signOutError) {
      console.error(signOutError);
      showToast(t("Couldn't sign out — try again"), "error");
    }
  }

  async function saveDisplayName() {
    if (!business || savingName) return;
    const nextName = String(shownName ?? "").trim();
    if (nextName.length > NAME_MAX) {
      showToast(t("Keep your name under 120 characters"), "error");
      return;
    }

    setSavingName(true);
    try {
      const { error } = await supabase
        .from("businesses")
        .update({ owner_name: nextName })
        .eq("id", business.id);

      if (error) {
        console.error(error);
        showToast(t("Couldn't save name — try again"), "error");
        return;
      }
      logAudit(business.id, {
        actorName: actorNameFor(business),
        action: "Owner name updated",
        entity: "business",
      });
      const refreshed = await refreshBusiness();
      setEditingName(false);
      showToast(
        refreshed
          ? t("Name saved")
          : t("Name saved, but it couldn't reload. Refresh the app."),
        refreshed ? "success" : "error",
      );
    } catch (saveError) {
      console.error(saveError);
      showToast(t("Couldn't save name — try again"), "error");
    } finally {
      setSavingName(false);
    }
  }

  async function saveBusinessProfile() {
    if (!business || savingBiz) return;
    const nextBizName = bizName.trim();
    if (!nextBizName || nextBizName.length > NAME_MAX) {
      showToast(t("Enter a business name (up to 120 characters)"), "error");
      return;
    }
    if (!bizType || bizType.length > 80) {
      showToast(t("Choose a business type"), "error");
      return;
    }

    setSavingBiz(true);
    try {
      const { error } = await supabase
        .from("businesses")
        .update({ name: nextBizName, business_type: bizType })
        .eq("id", business.id);

      if (error) {
        console.error(error);
        showToast(t("Couldn't save business profile — try again"), "error");
        return;
      }
      logAudit(business.id, {
        actorName: actorNameFor(business),
        action: "Business profile updated",
        entity: "business",
        detail: nextBizName + " · " + bizType,
      });
      const refreshed = await refreshBusiness();
      setEditingBusiness(false);
      showToast(
        refreshed
          ? t("Business profile updated")
          : t(
              "Business profile saved, but it couldn't reload. Refresh the app.",
            ),
        refreshed ? "success" : "error",
      );
    } catch (saveError) {
      console.error(saveError);
      showToast(t("Couldn't save business profile — try again"), "error");
    } finally {
      setSavingBiz(false);
    }
  }

  function openBusinessEdit() {
    if (!business) return;
    setBizName(business.name || "");
    setBizType(business.business_type || "");
    setEditingBusiness(true);
  }

  function openUpgradePanel() {
    setSelectedPlan(null);
    setShowUpgrade(true);
  }

  function cancelUpgrade() {
    setSelectedPlan(null);
    setShowUpgrade(false);
  }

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

  function requestAccountDeletion() {
    setConfirmDeleteAccount(true);
  }

  function confirmAccountDeletion() {
    setConfirmDeleteAccount(false);
    const name = business ? business.name : "my business";
    const text = encodeURIComponent(
      'Hi Braxton, please delete my BizDash account and all my data. Business: "' +
        name +
        '".',
    );
    window.open(
      "https://wa.me/" + WHATSAPP_NUMBER + "?text=" + text,
      "_blank",
      "noopener,noreferrer",
    );
  }

  function chatSupportWhatsApp() {
    const name = business ? business.name : "my business";
    const text = encodeURIComponent(
      'Hi Braxton, I need support with BizDash for "' + name + '".',
    );
    window.open(
      "https://wa.me/" + WHATSAPP_NUMBER + "?text=" + text,
      "_blank",
      "noopener,noreferrer",
    );
  }

  async function handleExportSales() {
    if (!business || exporting) return;
    setExporting("sales");
    try {
      const result = await exportSalesCsv(supabase, business);
      const rowLabel = t("rows");
      if (result.truncated) {
        showToast(
          t("Sales CSV downloaded") +
            " (first " +
            result.count +
            " " +
            rowLabel +
            ")",
          "success",
        );
      } else {
        showToast(
          result.count > 0
            ? t("Sales CSV downloaded") + " (" + result.count + " " + rowLabel + ")"
            : t("Sales CSV downloaded") + " — 0",
          "success",
        );
      }
    } catch (exportError) {
      console.error(exportError);
      showToast(t("Couldn't export sales — try again"), "error");
    } finally {
      setExporting(null);
    }
  }

  async function handleExportBackup() {
    if (!business || exporting) return;
    setExporting("backup");
    try {
      const result = await exportBackupJson(supabase, business);
      if (result.warnings.length > 0) {
        showToast(
          t(
            "Backup downloaded, but some data could not be read. Please try again later.",
          ),
          "error",
        );
      } else if (result.truncated.length > 0) {
        showToast(
          t("Backup downloaded (up to 20000 rows per table)."),
          "success",
        );
      } else {
        showToast(t("Backup downloaded"), "success");
      }
    } catch (exportError) {
      console.error(exportError);
      showToast(t("Couldn't download the backup — try again"), "error");
    } finally {
      setExporting(null);
    }
  }

  async function refreshPushState() {
    const state = await getPushSubscriptionState();
    setPushState(state);
  }

  async function handleEnablePush() {
    if (pushBusy || !business) return;
    setPushBusy(true);
    setPushMessage("");
    setPushError("");
    setTestMessage("");
    setTestError("");
    const result = await enablePush(supabase, business);
    setPushBusy(false);
    await refreshPushState();
    if (result.ok) {
      setPushMessage(t("Push notifications are on for this device."));
      return;
    }
    if (result.reason === "no-vapid-key") {
      setPushError(
        t("Push notifications are not available right now. Please try again later."),
      );
    } else if (result.reason === "denied") {
      setPushError(
        t("Push notifications are blocked in your browser settings."),
      );
    } else if (result.reason === "unsupported") {
      setPushError(t("This browser does not support push notifications."));
    } else {
      setPushError(t("Couldn't turn on push notifications — try again."));
    }
  }

  async function handleDisablePush() {
    if (pushBusy) return;
    setPushBusy(true);
    setPushMessage("");
    setPushError("");
    setTestMessage("");
    setTestError("");
    const result = await disablePush(supabase);
    setPushBusy(false);
    await refreshPushState();
    if (result.ok) setPushMessage(t("Push notifications are off."));
    else setPushError(t("Couldn't turn off push notifications — try again."));
  }

  // Sends a real Web Push to this account's devices through the
  // trial-reminders function (it checks the signed-in user on the server).
  async function handleTestPush() {
    if (testBusy || !business) return;
    setTestBusy(true);
    setTestMessage("");
    setTestError("");
    try {
      const { data, error: invokeError } = await supabase.functions.invoke(
        "trial-reminders",
        {
          body: { test: true, businessId: business.id, lang },
        },
      );
      if (invokeError) {
        let body = null;
        try {
          if (invokeError.context?.json) body = await invokeError.context.json();
        } catch {
          body = null;
        }
        console.error("Test push failed", invokeError, body);
        if (body?.code === "no_device") {
          setTestError(
            t(
              "No device is subscribed yet. Turn push notifications off and on, then try again.",
            ),
          );
        } else if (
          body?.code === "no_vapid" ||
          invokeError.context?.status === 503
        ) {
          setTestError(
            t(
              "Push notifications are not available right now. Please try again later.",
            ),
          );
        } else {
          setTestError(
            t("Couldn't send the test notification. Please try again later."),
          );
        }
        return;
      }
      if (data?.ok) {
        setTestMessage(t("Test notification sent. Check your device."));
      } else if (data?.code === "no_device") {
        setTestError(
          t(
            "No device is subscribed yet. Turn push notifications off and on, then try again.",
          ),
        );
      } else if (data?.code === "no_vapid") {
        setTestError(
          t(
            "Push notifications are not available right now. Please try again later.",
          ),
        );
      } else {
        setTestError(
          t("Couldn't send the test notification. Please try again later."),
        );
      }
    } catch (testFailure) {
      console.error("Test push failed", testFailure);
      setTestError(
        t("Couldn't send the test notification. Please try again later."),
      );
    } finally {
      setTestBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="settings">
        <div className="empty-state">{t("Loading...")}</div>
      </div>
    );
  }

  if (!business && businessError) {
    return (
      <div className="settings">
        <div className="inline-error" role="alert">
          {businessError}
          <button type="button" className="text-btn" onClick={refreshBusiness}>
            {t("Try again")}
          </button>
        </div>
      </div>
    );
  }

  if (!business) {
    return (
      <div className="settings">
        <div className="empty-state">
          {t("Your business isn't set up yet. Finish setup to manage settings.")}
        </div>
      </div>
    );
  }

  return (
    <div className="settings">
      <div className="topbar">
        <div className="biz-name">{t("Settings")}</div>
      </div>

      <section
        className="panel plan-card"
        aria-label={t("Current plan")}
        ref={planAnchorRef}
      >
        <div className="plan-head">
          <div>
            <div className="plan-label">{t("Current plan")}</div>
            <div className="plan-name">
              {plan.premiumActive
                ? t("Premium")
                : plan.trialActive
                  ? t("Free trial")
                  : t("Free tier")}
            </div>
          </div>
          <span
            className={
              "plan-pill " +
              (plan.premiumActive ? "active" : plan.trialActive ? "trial" : "free")
            }
          >
            {plan.premiumActive
              ? t("Active")
              : plan.trialActive
                ? t("Trial")
                : plan.trialExpired
                  ? t("Expired")
                  : t("Free")}
          </span>
        </div>

        {plan.premiumActive && (
          <div className="expiry-note">
            {t("Expires on {date}", { date: formatDate(plan.premiumExpiresAt) })}
            {" · "}
            {t("Expires in {n} day(s)", { n: plan.premiumDaysLeft })}
          </div>
        )}

        {plan.trialActive && (
          <div className="expiry-note">
            {t("{n} day(s) left in your free trial", {
              n: plan.trialDaysLeft,
            })}
            {" · "}
            {t("Trial ends on {date}", { date: formatDate(plan.trialEndsAt) })}
          </div>
        )}

        {!plan.hasAccess && (
          <div className="expiry-note">
            {plan.trialExpired
              ? t(
                  "Your trial ended on {date}. Upgrade to unlock Debts, Receipts, Invoices, Stats and AI.",
                  { date: formatDate(plan.trialEndsAt) },
                )
              : t(
                  "After the 7-day trial, Debts, Receipts, Invoices, Stats and AI need Premium.",
                )}
          </div>
        )}

        {!showUpgrade && (
          <button
            type="button"
            className="upgrade-btn"
            onClick={openUpgradePanel}
          >
            {plan.premiumActive
              ? t("Renew Premium")
              : t("Upgrade to Premium")}
          </button>
        )}

        {plan.trialActive && (
          <p className="plan-small">
            {t(
              "During your trial you can use every Premium feature free.",
            )}
          </p>
        )}

        {showUpgrade && (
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
                  aria-pressed={
                    Boolean(selectedPlan) && selectedPlan.id === item.id
                  }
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

            <button type="button" className="cancel-btn" onClick={cancelUpgrade}>
              {t("Cancel")}
            </button>
          </div>
        )}

        <p className="plan-includes">
          {t(
            "Includes: Debts, Receipts, Invoices, full Stats, AI insights and offline mode for every feature.",
          )}
        </p>
      </section>

      <div className="settings-cols">
        <div className="settings-col">
          <div className="section-head">
            <h3>{t("Profile")}</h3>
          </div>
          <div className="set-item name-item">
            {avatarUrl && (
              <img src={avatarUrl} alt={t("Profile")} className="avatar-img" />
            )}
            {editingName ? (
              <>
                <input
                  type="text"
                  value={shownName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="name-input1"
                  aria-label={t("Your name")}
                  maxLength={NAME_MAX}
                />
                <button
                  type="button"
                  onClick={saveDisplayName}
                  disabled={savingName}
                >
                  {savingName ? t("Saving...") : t("Save")}
                </button>
              </>
            ) : (
              <>
                <span>{shownName || t("Add your name")}</span>
                <button
                  type="button"
                  onClick={() => {
                    setDisplayName(shownName);
                    setEditingName(true);
                  }}
                >
                  {t("Edit")}
                </button>
              </>
            )}
          </div>

          <div className="section-head">
            <h3>{t("Business")}</h3>
          </div>

          {editingBusiness ? (
            <div className="panel business-edit-panel">
              <label className="field-label" htmlFor="business-name">
                {t("Business name")}
              </label>
              <input
                id="business-name"
                type="text"
                value={bizName}
                onChange={(e) => setBizName(e.target.value)}
                className="name-input"
                placeholder={t("Business name")}
                maxLength={NAME_MAX}
              />
              <div className="plan-chips" role="group" aria-label={t("Business")}>
                {BUSINESS_TYPES.map((type) => (
                  <button
                    type="button"
                    key={type}
                    className={bizType === type ? "chip chip-active" : "chip"}
                    onClick={() => setBizType(type)}
                    aria-pressed={bizType === type}
                  >
                    {t(type)}
                  </button>
                ))}
              </div>
              <div className="business-edit-actions">
                <button
                  type="button"
                  onClick={saveBusinessProfile}
                  disabled={savingBiz}
                >
                  {savingBiz ? t("Saving...") : t("Save")}
                </button>
                <button
                  type="button"
                  className="cancel-btn"
                  onClick={() => setEditingBusiness(false)}
                >
                  {t("Cancel")}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="set-item clickable"
              onClick={openBusinessEdit}
            >
              <span className="set-item-main">
                <span>{business.name || t("Business")}</span>
                <span className="set-item-sub">{business.business_type || ""}</span>
              </span>
              <ChevronRightIcon size={18} className="chev" />
            </button>
          )}

          <div className="set-item">
            {t("Currency")} — {business.currency || "TZS"}
          </div>

          <div className="section-head">
            <h3>{t("Language")}</h3>
          </div>
          <div className="panel setting-card">
            <div className="plan-chips" role="group" aria-label={t("Language")}>
              <button
                type="button"
                className={lang === "en" ? "chip chip-active" : "chip"}
                onClick={() => setLanguage("en")}
                aria-pressed={lang === "en"}
              >
                {t("English")}
              </button>
              <button
                type="button"
                className={lang === "sw" ? "chip chip-active" : "chip"}
                onClick={() => setLanguage("sw")}
                aria-pressed={lang === "sw"}
              >
                {t("Kiswahili")}
              </button>
            </div>
          </div>

          <div className="section-head">
            <h3>{t("Push notifications")}</h3>
          </div>
          <div className="panel setting-card">
            <p className="debt-note">
              {t(
                "Get alerts when a payment is confirmed, when your trial or Premium is about to end, and when you have been away for a while.",
              )}
            </p>
            {!pushState.supported ? (
              <p className="debt-note">
                {t("This browser does not support push notifications.")}
              </p>
            ) : (
              <>
                <div className="push-status">
                  <span
                    className={
                      pushState.subscribed
                        ? "health-ok"
                        : "push-status-off"
                    }
                  >
                    {pushState.subscribed
                      ? t("Push notifications are on for this device.")
                      : t("Push notifications are off for this device.")}
                  </span>
                </div>
                {pushState.subscribed ? (
                  <div className="push-actions">
                    <button
                      type="button"
                      className="debt-btn primary"
                      onClick={handleTestPush}
                      disabled={testBusy}
                    >
                      {testBusy
                        ? t("Sending...")
                        : t("Send test notification")}
                    </button>
                    <button
                      type="button"
                      className="debt-btn"
                      onClick={handleDisablePush}
                      disabled={pushBusy}
                    >
                      {pushBusy
                        ? t("Saving...")
                        : t("Turn off push notifications")}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="debt-btn primary"
                    onClick={handleEnablePush}
                    disabled={pushBusy}
                  >
                    {pushBusy
                      ? t("Saving...")
                      : t("Enable push notifications")}
                  </button>
                )}
                {testMessage && (
                  <p className="health-ok" role="status">
                    {testMessage}
                  </p>
                )}
                {testError && (
                  <p className="form-error" role="alert">
                    {testError}
                  </p>
                )}
                {pushMessage && (
                  <p className="health-ok" role="status">
                    {pushMessage}
                  </p>
                )}
                {pushError && (
                  <p className="form-error" role="alert">
                    {pushError}
                  </p>
                )}
              </>
            )}
          </div>

          <div className="settings-tour-block">
            <div className="section-head">
              <h3>{t("App tour")}</h3>
            </div>
            <div className="panel setting-card">
              <p className="debt-note">{t("Learn where every feature is.")}</p>
              <button
                type="button"
                className="debt-btn"
                onClick={restartTour}
              >
                {t("Show app tour again")}
              </button>
            </div>
          </div>
        </div>

        <div className="settings-col">
          <div className="section-head">
            <h3>{t("Data & backup")}</h3>
          </div>
          <div className="panel backup-panel">
            <p className="debt-note">
              {t(
                "Download a copy of your business data. Keep the file private — it contains your sales and customer details.",
              )}
            </p>
            <div className="backup-actions">
              <button
                type="button"
                className="debt-btn"
                onClick={handleExportSales}
                disabled={exporting !== null}
              >
                {exporting === "sales"
                  ? t("Preparing...")
                  : t("Export sales (CSV)")}
              </button>
              <button
                type="button"
                className="debt-btn"
                onClick={handleExportBackup}
                disabled={exporting !== null}
              >
                {exporting === "backup"
                  ? t("Preparing...")
                  : t("Download backup (JSON)")}
              </button>
            </div>
          </div>

          <div className="section-head">
            <h3>{t("Support")}</h3>
          </div>
          <button
            type="button"
            className="set-item clickable"
            onClick={onOpenActivity}
          >
            <span>{t("Activity log")}</span>
            <ChevronRightIcon size={18} className="chev" />
          </button>
          <button
            type="button"
            className="set-item clickable"
            onClick={chatSupportWhatsApp}
          >
            <span>{t("Chat with us on WhatsApp")}</span>
            <ChevronRightIcon size={18} className="chev" />
          </button>
          <button
            type="button"
            className="set-item clickable"
            onClick={() => setShowFeedback(true)}
          >
            <span>{t("Send feedback")}</span>
            <ChevronRightIcon size={18} className="chev" />
          </button>
          <button
            type="button"
            className="set-item clickable"
            onClick={() => setShowFAQPanel((wasOpen) => !wasOpen)}
            aria-expanded={showFAQPanel}
          >
            <span>{t("Help center")}</span>
            <ChevronRightIcon size={18} className="chev" />
          </button>

          {showFAQPanel && (
            <div className="faq-panel">
              {FAQS.map((item, index) => (
                <div key={item.q} className="faq-item">
                  <button
                    type="button"
                    className="faq-question"
                    onClick={() => setOpenFAQ(openFAQ === index ? null : index)}
                    aria-expanded={openFAQ === index}
                  >
                    <span>{t(item.q)}</span>
                    <ChevronRightIcon
                      size={16}
                      className={openFAQ === index ? "chev chev-open" : "chev"}
                    />
                  </button>
                  {openFAQ === index && (
                    <div className="faq-answer">{t(item.a)}</div>
                  )}
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            className="set-item clickable danger"
            onClick={requestAccountDeletion}
          >
            <span>{t("Delete my account")}</span>
            <ChevronRightIcon size={18} className="chev" />
          </button>
          <button type="button" className="signout-btn" onClick={signOut}>
            {t("Sign out")}
          </button>
        </div>
      </div>

      {showFeedback && (
        <FeedbackDialog
          onClose={() => setShowFeedback(false)}
          business={business}
        />
      )}

      <ConfirmDialog
        open={confirmDeleteAccount}
        title={t("Delete my account")}
        message={t(
          "Ask us to permanently delete your account and all your business data?",
        )}
        confirmLabel={t("Delete my account")}
        onConfirm={confirmAccountDeletion}
        onCancel={() => setConfirmDeleteAccount(false)}
      />

      {toast && (
        <div
          className={"toast toast-" + toast.type}
          role={toast.type === "error" ? "alert" : "status"}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}

export default Settings;
