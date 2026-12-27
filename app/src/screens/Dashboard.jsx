import { useState, useEffect } from "react";
import { supabase } from "../supabaseClient";
import { useAppData } from "../context/AppDataContext";
import { useT } from "../i18n";
import {
  formatTimestamp,
  formatTZS,
  formatDate,
  formatTime,
  parseNonNegativeAmount,
  lowStockThreshold,
  isMissingSchemaError,
} from "../utils";
import { PAYMENT_METHODS, paymentMethodLabel } from "../paymentMethods";
import { AlertIcon, HandIcon } from "../components/Icons";
import NotificationBell from "../components/NotificationBell";
import { useUi } from "../context/UiContext";
import { getPlan } from "../plan";
import { PAY_NUMBER, PAY_NAME, WHATSAPP_NUMBER } from "../paymentInfo";
import { readCache, writeCache } from "../cache";

function todayString() {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 10);
}

function Dashboard() {
  const { business, loading, error: businessError, refreshBusiness } =
    useAppData();
  const t = useT();
  const { openUpgrade } = useUi();
  const [transactions, setTransactions] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadToken, setReloadToken] = useState(0);
  const [avatarUrl, setAvatarUrl] = useState("");
  const firstName = business?.owner_name
    ? business.owner_name.split(" ")[0]
    : "";
  const [sortBy, setSortBy] = useState("newest");
  const [fromCache, setFromCache] = useState(false);

  // End-of-day cash close
  const [latestClose, setLatestClose] = useState(null);
  const [closeUnavailable, setCloseUnavailable] = useState(false);
  const [showClose, setShowClose] = useState(false);
  const [openingCash, setOpeningCash] = useState("");
  const [countedCash, setCountedCash] = useState("");
  const [closeNote, setCloseNote] = useState("");
  const [savingClose, setSavingClose] = useState(false);
  const [closeToken, setCloseToken] = useState(0);
  const [toast, setToast] = useState(null);
  const [briefing, setBriefing] = useState({
    loading: true,
    products: null,
    debts: null,
    paymentsToday: null,
  });

  const plan = getPlan(business);

  function getSortedTransactions() {
    const sorted = [...transactions];
    if (sortBy === "amount") {
      sorted.sort((a, b) => Number(b.amount) - Number(a.amount));
    }
    return sorted;
  }

  const sortedTransactions = getSortedTransactions();

  const totalSales = transactions
    .filter((tx) => tx.type === "sale")
    .reduce((sum, tx) => sum + Number(tx.amount), 0);

  const totalExpenses = transactions
    .filter((tx) => tx.type === "expense")
    .reduce((sum, tx) => sum + Number(tx.amount), 0);

  const netProfit = totalSales - totalExpenses;

  const methodTotals = Object.create(null);
  transactions.forEach((tx) => {
    const key = tx.payment_method || "unrecorded";
    if (!methodTotals[key]) methodTotals[key] = { sales: 0, expenses: 0 };
    if (tx.type === "sale") {
      methodTotals[key].sales += Number(tx.amount) || 0;
    } else {
      methodTotals[key].expenses += Number(tx.amount) || 0;
    }
  });
  const methodsWithData = [...PAYMENT_METHODS.map((m) => m.id), "unrecorded"]
    .filter((id) => methodTotals[id]);
  const cashTotals = methodTotals.cash || { sales: 0, expenses: 0 };
  const cashMovement = cashTotals.sales - cashTotals.expenses;

  const productNames = new Map(
    (briefing.products || []).map((product) => [product.id, product.name]),
  );
  const lowStockItems = (briefing.products || [])
    .filter((product) => Number(product.stock) <= lowStockThreshold(product))
    .sort((a, b) => Number(a.stock) - Number(b.stock));
  const debtCollectedToday =
    briefing.paymentsToday === null
      ? null
      : briefing.paymentsToday.reduce(
          (sum, payment) => sum + Number(payment.amount || 0),
          0,
        );
  const debtOutstanding =
    briefing.debts === null
      ? null
      : briefing.debts.reduce(
          (sum, debt) => sum + Number(debt.balance || 0),
          0,
        );

  function getBestSellerToday() {
    const totals = new Map();
    transactions.forEach((tx) => {
      if (tx.type !== "sale" || !tx.product_id) return;
      const qty = Number(tx.quantity) || 0;
      if (qty <= 0) return;
      const name = tx.item_name || productNames.get(tx.product_id) || "Product sale";
      totals.set(name, (totals.get(name) || 0) + qty);
    });
    let best = null;
    totals.forEach((qty, name) => {
      if (!best || qty > best.qty) best = { name, qty };
    });
    return best;
  }

  const bestSellerToday = getBestSellerToday();
  let briefingMessage =
    "No low-stock alerts today. Keep logging sales to see your briefing.";
  if (debtOutstanding === null) {
    briefingMessage =
      "Debt summary could not load right now. Please try again later.";
  } else if (lowStockItems.length > 0) {
    briefingMessage =
      lowStockItems.length === 1
        ? "1 item is low on stock — open Stock to reorder."
        : lowStockItems.length + " items are low on stock — open Stock to reorder.";
  } else if (totalSales === 0) {
    briefingMessage =
      "No sales logged yet today. Log your first sale when it happens.";
  } else if (bestSellerToday) {
    briefingMessage =
      "Best seller today: " +
      bestSellerToday.name +
      " (" +
      bestSellerToday.qty +
      " sold).";
  } else if (debtOutstanding > 0) {
    briefingMessage =
      "Outstanding debts: " +
      formatTZS(debtOutstanding) +
      ". Open Debts to follow up.";
  }

  function showToast(message, type) {
    setToast({ message: message, type: type });
    setTimeout(() => setToast(null), 3000);
  }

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

  useEffect(() => {
    if (!business) return;
    let cancelled = false;

    async function loadTransactions() {
      setIsLoading(true);
      const cached = readCache(business.id, "dashboard_tx", null);
      try {
        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);

        const { data, error } = await supabase
          .from("transactions")
          .select("*")
          .eq("business_id", business.id)
          .gte("created_at", startOfToday.toISOString())
          .order("created_at", { ascending: false })
          .limit(100);

        if (cancelled) return;

        if (error) {
          console.error(error);
          if (cached && Array.isArray(cached)) {
            setTransactions(cached);
            setFromCache(true);
            setLoadError("");
          } else {
            setLoadError(
              "Couldn't load today's transactions. Check your connection and try again.",
            );
          }
        } else {
          setTransactions(data || []);
          writeCache(business.id, "dashboard_tx", data || []);
          setLoadError("");
        }
      } catch (error) {
        console.error(error);
        if (cancelled) return;
        if (cached && Array.isArray(cached)) {
          setTransactions(cached);
          setFromCache(true);
          setLoadError("");
        } else {
          setLoadError(
            "Couldn't load today's transactions. Check your connection and try again.",
          );
        }
      }
      setIsLoading(false);
    }

    loadTransactions();
    return () => {
      cancelled = true;
    };
  }, [business, reloadToken]);

  useEffect(() => {
    if (!business) return;
    let cancelled = false;

    async function loadBriefing() {
      setBriefing((prev) => ({ ...prev, loading: true }));
      const cached = readCache(business.id, "dashboard_briefing", null);
      try {
        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);

        const [productsResult, debtsResult, paymentsResult] =
          await Promise.all([
            supabase
              .from("products")
              .select("*")
              .eq("business_id", business.id)
              .order("stock", { ascending: true })
              .limit(100),
            supabase
              .from("debt_balances")
              .select("balance, status")
              .eq("business_id", business.id)
              .neq("status", "paid")
              .limit(500),
            supabase
              .from("debt_payments")
              .select("amount")
              .eq("business_id", business.id)
              .gte("paid_at", startOfToday.toISOString())
              .limit(500),
          ]);

        if (cancelled) return;

        [productsResult, debtsResult, paymentsResult].forEach((result) => {
          if (result.error && !isMissingSchemaError(result.error)) {
            console.error(result.error);
          }
        });

        const allFailed =
          productsResult.error && debtsResult.error && paymentsResult.error;
        if (allFailed && cached) {
          setBriefing({ loading: false, ...cached });
          setFromCache(true);
          return;
        }

        const next = {
          products: productsResult.error ? null : productsResult.data || [],
          debts: debtsResult.error ? null : debtsResult.data || [],
          paymentsToday: paymentsResult.error
            ? null
            : paymentsResult.data || [],
        };
        setBriefing({ loading: false, ...next });
        if (!productsResult.error && !debtsResult.error && !paymentsResult.error) {
          writeCache(business.id, "dashboard_briefing", next);
        }
      } catch (error) {
        console.error(error);
        if (cancelled) return;
        if (cached) {
          setBriefing({ loading: false, ...cached });
          setFromCache(true);
        } else {
          setBriefing({
            loading: false,
            products: null,
            debts: null,
            paymentsToday: null,
          });
        }
      }
    }

    loadBriefing();
    return () => {
      cancelled = true;
    };
  }, [business, reloadToken]);

  useEffect(() => {
    if (!business) return;
    let cancelled = false;

    async function loadClose() {
      const cached = readCache(business.id, "dashboard_close", null);
      try {
        const { data, error } = await supabase
          .from("cash_closes")
          .select("*")
          .eq("business_id", business.id)
          .eq("close_date", todayString())
          .order("created_at", { ascending: false })
          .limit(1);

        if (cancelled) return;

        if (error) {
          console.error(error);
          if (cached) {
            setLatestClose(cached);
          } else {
            setCloseUnavailable(true);
          }
        } else {
          const row = data && data[0] ? data[0] : null;
          setLatestClose(row);
          writeCache(business.id, "dashboard_close", row);
          setCloseUnavailable(false);
        }
      } catch (error) {
        console.error(error);
        if (cancelled) return;
        if (cached) setLatestClose(cached);
      }
    }

    loadClose();
    return () => {
      cancelled = true;
    };
  }, [business, closeToken]);

  function openCloseForm() {
    setOpeningCash(latestClose ? String(latestClose.counted_cash) : "0");
    setCountedCash("");
    setCloseNote("");
    setShowClose(true);
  }

  function getExpectedCash() {
    const opening = parseNonNegativeAmount(openingCash) ?? 0;
    return Math.round((opening + cashMovement) * 100) / 100;
  }

  async function handleSaveClose() {
    if (!business || savingClose) return;
    const opening = parseNonNegativeAmount(openingCash);
    const counted = parseNonNegativeAmount(countedCash);

    if (opening === null || counted === null) {
      showToast(t("Enter valid cash amounts (0 or more)"), "error");
      return;
    }

    const expected = Math.round((opening + cashMovement) * 100) / 100;
    if (expected < 0) {
      showToast(t("Expected cash can't be negative. Check the opening cash."), "error");
      return;
    }
    if (closeNote.trim().length > 200) {
      showToast(t("Keep the note under 200 characters"), "error");
      return;
    }

    setSavingClose(true);
    const { error } = await supabase.from("cash_closes").insert({
      business_id: business.id,
      close_date: todayString(),
      opening_cash: opening,
      expected_cash: expected,
      counted_cash: counted,
      note: closeNote.trim() || null,
    });
    setSavingClose(false);

    if (error) {
      console.error(error);
      showToast(t("Couldn't save the day close — try again"), "error");
      return;
    }

    setShowClose(false);
    setCloseToken((token) => token + 1);
    showToast(t("Day closed"), "success");
  }

  if (loading) {
    return (
      <div className="dashboard">
        <div className="empty-state">{t("Loading...")}</div>
      </div>
    );
  }

  if (!business && businessError) {
    return (
      <div className="dashboard">
        <div className="inline-error" role="alert">
          {businessError}
          <button type="button" className="text-btn" onClick={refreshBusiness}>
            {t("Try again")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="dashboard">
      <div className="topbar">
        <div className="topbar-left">
          <div className="logo-chip">
            <img src="/logo.png" alt="" />
          </div>
          <div>
            <div className="greet">
              {t("Hi")}
              {firstName ? ", " + firstName : ""}
              <HandIcon className="greet-icon" size={16} />
            </div>
            <div className="biz-name">
              {business ? business.name : t("Your Business")}
            </div>
          </div>
        </div>
        <div className="topbar-right">
          <NotificationBell />
          <div className="avatar">
            {avatarUrl ? (
              <img src={avatarUrl} alt={t("Profile")} className="avatar-img1" />
            ) : (
              "?"
            )}
          </div>
        </div>
      </div>

      {fromCache && (
        <div className="offline-banner" role="status">
          <div className="offline-banner-text">
            {t(
              "Showing saved data from this device. Connect to the internet to refresh.",
            )}
          </div>
        </div>
      )}

      {plan.trialActive && plan.trialLastDay && (
        <div className="trial-strip trial trial-last-day" role="status">
          <span className="trial-last-text">
            <strong>
              {plan.trialEndsToday
                ? t("Your free trial ends today at {time}.", {
                    time: formatTime(plan.trialEndsAt),
                  })
                : plan.trialEndsTomorrow
                  ? t("Your free trial ends tomorrow at {time}.", {
                      time: formatTime(plan.trialEndsAt),
                    })
                  : t("Your free trial ends on {date} at {time}.", {
                      date: formatDate(plan.trialEndsAt),
                      time: formatTime(plan.trialEndsAt),
                    })}
            </strong>
            <span>
              {t(
                "To keep Premium, pay TZS 5,000 or more to {number} ({name}), then send proof on WhatsApp {phone}.",
                {
                  number: PAY_NUMBER,
                  name: PAY_NAME,
                  phone: "+" + WHATSAPP_NUMBER,
                },
              )}
            </span>
          </span>
          <button
            type="button"
            className="debt-btn primary"
            onClick={openUpgrade}
          >
            {t("Upgrade to Premium")}
          </button>
        </div>
      )}
      {plan.trialActive && !plan.trialLastDay && (
        <div className="trial-strip trial" role="status">
          <span>
            {t("{n} day(s) left in your free trial", { n: plan.trialDaysLeft })}{" "}
            ·{" "}
            {t("Trial ends on {date} at {time}", {
              date: formatDate(plan.trialEndsAt),
              time: formatTime(plan.trialEndsAt),
            })}
          </span>
          <button
            type="button"
            className="debt-btn primary"
            onClick={openUpgrade}
          >
            {t("Upgrade to Premium")}
          </button>
        </div>
      )}
      {!plan.hasAccess && (
        <div className="trial-strip expired" role="status">
          <span>
            {plan.trialExpired
              ? t("Your free trial has ended")
              : t("Free tier")}
          </span>
          <button
            type="button"
            className="debt-btn primary"
            onClick={openUpgrade}
          >
            {t("Upgrade to Premium")}
          </button>
        </div>
      )}

      <div className="dash-grid">
        <div className="dash-col dash-main">
          <section
            className="hero-card"
            aria-label={t("Estimated profit today (sales minus recorded expenses)")}
            data-tour="hero"
          >
            <div className="hero-label">
              {t("Estimated profit today (sales minus recorded expenses)")}
            </div>
            <div className="hero-amount">{formatTZS(netProfit)}</div>
          </section>

          <div className="stat-row">
            <div className="stat-card">
              <div className="stat-lab">{t("Sales")}</div>
              <div className="stat-val sales">{formatTZS(totalSales)}</div>
            </div>
            <div className="stat-card">
              <div className="stat-lab">{t("Expenses")}</div>
              <div className="stat-val expenses">{formatTZS(totalExpenses)}</div>
            </div>
          </div>

          <div className="section-head">
            <h3>{t("Recent activity")}</h3>
          </div>

          {isLoading && (
            <div className="empty-state">{t("Loading your transactions...")}</div>
          )}
          {!isLoading && loadError && (
            <div className="inline-error" role="alert">
              {loadError}
              <button
                type="button"
                className="text-btn"
                onClick={() => setReloadToken((token) => token + 1)}
              >
                {t("Try again")}
              </button>
            </div>
          )}
          {!isLoading && !loadError && transactions.length === 0 && (
            <div className="empty-state">
              {t("No transactions yet today. Log a sale or expense to see it here.")}
            </div>
          )}
          {!isLoading && !loadError && transactions.length > 0 && (
            <div className="sort-row">
              <span className="sort-label">{t("Sort by")}</span>
              <select
                className="sort-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                aria-label={t("Sort by")}
              >
                <option value="newest">{t("Newest")}</option>
                <option value="amount">{t("Highest amount")}</option>
              </select>
            </div>
          )}

          <div className="list">
            {!loadError &&
              sortedTransactions.map((tx) => (
                <div key={tx.id} className="tx-item">
                  <div className="tx-main">
                    <span
                      className={tx.type === "sale" ? "tx-sale" : "tx-expense"}
                    >
                      {tx.type === "sale" ? t("Sales") : t("Expenses")}
                    </span>
                    {tx.payment_method && (
                      <span className="tx-method">
                        {" · "}
                        {t(paymentMethodLabel(tx.payment_method))}
                      </span>
                    )}
                    <div className="tx-time">
                      {formatTimestamp(tx.created_at)}
                    </div>
                  </div>
                  <div className="tx-amount">{formatTZS(tx.amount)}</div>
                </div>
              ))}
          </div>
        </div>

        <div className="dash-col dash-side">
          <div className="section-head">
            <h3>{t("Daily briefing")}</h3>
          </div>
          <div className="panel briefing-panel" aria-label={t("Daily briefing")}>
            <div className="summary-row">
              <span>{t("Debt collected today")}</span>
              <span>
                {briefing.loading
                  ? t("Loading...")
                  : debtCollectedToday === null
                    ? t("Not available")
                    : formatTZS(debtCollectedToday)}
              </span>
            </div>
            <div className="summary-row">
              <span>{t("Outstanding debts")}</span>
              <span>
                {briefing.loading
                  ? t("Loading...")
                  : debtOutstanding === null
                    ? t("Not available")
                    : formatTZS(debtOutstanding)}
              </span>
            </div>
            <div className="summary-row">
              <span>{t("Low-stock items")}</span>
              <span>
                {briefing.loading
                  ? t("Loading...")
                  : briefing.products === null
                    ? t("Not available")
                    : lowStockItems.length}
              </span>
            </div>
            <div className="summary-row">
              <span>{t("Best seller today")}</span>
              <span>
                {briefing.loading
                  ? t("Loading...")
                  : bestSellerToday
                    ? bestSellerToday.name + " (" + bestSellerToday.qty + ")"
                    : t("No product sales yet")}
              </span>
            </div>
            <p className="debt-note briefing-note">
              {briefing.loading ? t("Loading...") : briefingMessage}
            </p>
            {!briefing.loading &&
              (debtOutstanding === null ||
                briefing.products === null ||
                briefing.paymentsToday === null) && (
                <p className="debt-note">
                  {t(
                    "Some details could not load right now. Please try again later.",
                  )}
                </p>
              )}
          </div>

          <div className="section-head">
            <h3>{t("Payment methods today")}</h3>
          </div>
          <div className="summary-card">
            {methodsWithData.length === 0 && (
              <div className="summary-row">
                <span>{t("No sales or expenses yet today")}</span>
              </div>
            )}
            {methodsWithData.map((id) => {
              const totals = methodTotals[id];
              return (
                <div key={id} className="summary-row">
                  <span>
                    {id === "unrecorded"
                      ? t("Not recorded")
                      : t(paymentMethodLabel(id))}
                  </span>
                  <span>{formatTZS(totals.sales - totals.expenses)}</span>
                </div>
              );
            })}
            {methodsWithData.length > 0 && (
              <p className="debt-note">
                {t("Net amount per method today (sales minus expenses).")}
              </p>
            )}
          </div>

          {!closeUnavailable && (
            <>
              <div className="section-head">
                <h3>{t("Cash close")}</h3>
              </div>
              {latestClose ? (
                <div className="close-card">
                  <div className="summary-row">
                    <span>{t("Counted cash")}</span>
                    <span>{formatTZS(latestClose.counted_cash)}</span>
                  </div>
                  <div className="summary-row">
                    <span>{t("Expected cash")}</span>
                    <span>{formatTZS(latestClose.expected_cash)}</span>
                  </div>
                  <div className="summary-row net-profit">
                    <span>
                      {Number(latestClose.difference) === 0
                        ? t("Balanced")
                        : t("Difference")}
                    </span>
                    <span
                      className={
                        Number(latestClose.difference) === 0
                          ? "close-ok"
                          : "close-off"
                      }
                    >
                      {Number(latestClose.difference) !== 0 && (
                        <AlertIcon size={14} className="inline-icon" />
                      )}
                      {formatTZS(latestClose.difference)}
                    </span>
                  </div>
                  <button type="button" className="debt-btn" onClick={openCloseForm}>
                    {t("Close again")}
                  </button>
                </div>
              ) : (
                <div className="close-card">
                  <p className="debt-note">
                    {t(
                      "Cash movement today: {amount} (cash sales minus cash expenses).",
                      { amount: formatTZS(cashMovement) },
                    )}
                  </p>
                  <button
                    type="button"
                    className="debt-btn primary"
                    onClick={openCloseForm}
                  >
                    {t("Close today's cash")}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {showClose && (
        <div className="modal-overlay" onClick={() => setShowClose(false)}>
          <div
            className="panel modal-card debt-modal"
            role="dialog"
            aria-modal="true"
            aria-label={t("Close today's cash")}
            onClick={(e) => e.stopPropagation()}
          >
            <h3>{t("Close today's cash")}</h3>
            <p className="debt-sub">
              {t("Cash sales: {sales} · Cash expenses: {expenses}", {
                sales: formatTZS(cashTotals.sales),
                expenses: formatTZS(cashTotals.expenses),
              })}
            </p>

            <label className="field-label" htmlFor="opening-cash">
              {t("Opening cash (cash you started with)")}
            </label>
            <input
              id="opening-cash"
              className="modal-input"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={openingCash}
              onChange={(e) => setOpeningCash(e.target.value)}
            />

            <div className="summary-row close-preview">
              <span>{t("Expected cash")}</span>
              <span>{formatTZS(getExpectedCash())}</span>
            </div>

            <label className="field-label" htmlFor="counted-cash">
              {t("Counted cash (cash in the till now)")}
            </label>
            <input
              id="counted-cash"
              className="modal-input"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={countedCash}
              onChange={(e) => setCountedCash(e.target.value)}
            />

            {countedCash !== "" &&
              parseNonNegativeAmount(countedCash) !== null && (
                <div className="summary-row close-preview">
                  <span>{t("Difference")}</span>
                  <span
                    className={
                      (parseNonNegativeAmount(countedCash) ?? 0) -
                        getExpectedCash() ===
                      0
                        ? "close-ok"
                        : "close-off"
                    }
                  >
                    {formatTZS(
                      (parseNonNegativeAmount(countedCash) ?? 0) -
                        getExpectedCash(),
                    )}
                  </span>
                </div>
              )}

            <input
              className="modal-input"
              placeholder={t("Note (optional)")}
              aria-label={t("Note (optional)")}
              maxLength={200}
              value={closeNote}
              onChange={(e) => setCloseNote(e.target.value)}
            />

            <button
              type="button"
              className="big-btn"
              disabled={countedCash === "" || savingClose}
              onClick={handleSaveClose}
            >
              {savingClose ? t("Saving...") : t("Save day close")}
            </button>
            <button
              type="button"
              className="cancel-btn"
              onClick={() => setShowClose(false)}
            >
              {t("Cancel")}
            </button>
          </div>
        </div>
      )}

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

export default Dashboard;
