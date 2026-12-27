import { useEffect, useMemo, useState } from "react";
import { supabase } from "../supabaseClient";
import { useAppData } from "../context/AppDataContext";
import { useUi } from "../context/UiContext";
import { useT } from "../i18n";
import { useOnline } from "../hooks/useOnline";
import { getPlan } from "../plan";
import { readCache, writeCache } from "../cache";
import { formatTZS, formatDate, formatTime } from "../utils";
import { paymentMethodLabel } from "../paymentMethods";
import AiInsights from "../components/AiInsights";

const PERIODS = [
  { days: 7, label: "Last 7 days" },
  { days: 30, label: "Last 30 days" },
  { days: 90, label: "Last 90 days" },
];

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDay(date) {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function dayKey(date) {
  const d = new Date(date);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}

function shortMoney(value) {
  const n = Number(value) || 0;
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return (n / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1) + "M";
  if (abs >= 1_000) return Math.round(n / 1_000) + "k";
  return String(Math.round(n));
}

function percentDelta(current, previous) {
  if (!Number.isFinite(previous) || previous === 0) return null;
  return Math.round(((current - previous) / Math.abs(previous)) * 100);
}

function buildBuckets(transactions, days) {
  const today = startOfDay(new Date());
  const buckets = [];
  const weekly = days === 90;
  const count = weekly ? 13 : days;

  for (let i = count - 1; i >= 0; i -= 1) {
    let start;
    let end;
    if (weekly) {
      end = new Date(today.getTime() + DAY_MS);
      end.setDate(end.getDate() + 1 - i * 7);
      start = new Date(end.getTime() - 7 * DAY_MS);
    } else {
      start = new Date(today);
      start.setDate(start.getDate() - i);
      end = new Date(start);
      end.setDate(end.getDate() + 1);
    }
    buckets.push({
      start,
      end,
      label: weekly
        ? formatDate(dayKey(start))
        : start.toLocaleDateString("en-US", { weekday: "short" }),
      fullLabel: weekly
        ? formatDate(dayKey(start))
        : start.toLocaleDateString("en-GB", {
            day: "numeric",
            month: "short",
          }),
      sales: 0,
      expenses: 0,
    });
  }

  transactions.forEach((tx) => {
    const created = new Date(tx.created_at);
    if (Number.isNaN(created.getTime())) return;
    const bucket = buckets.find((b) => created >= b.start && created < b.end);
    if (!bucket) return;
    if (tx.type === "sale") bucket.sales += Number(tx.amount) || 0;
    else if (tx.type === "expense") bucket.expenses += Number(tx.amount) || 0;
  });

  return buckets;
}

function SalesExpenseChart({ buckets }) {
  const t = useT();
  const width = 660;
  const height = 230;
  const padLeft = 46;
  const padRight = 10;
  const padTop = 14;
  const padBottom = 30;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;
  const max = Math.max(
    ...buckets.map((b) => Math.max(b.sales, b.expenses)),
    1,
  );
  const slot = innerW / Math.max(buckets.length, 1);
  const barW = Math.max(2, Math.min(12, slot * 0.28));
  const labelEvery = buckets.length > 14 ? Math.ceil(buckets.length / 8) : 1;

  return (
    <div className="chart-wrap">
      <div className="chart-legend">
        <span className="legend-item">
          <span className="legend-swatch sales" />
          {t("Sales")}
        </span>
        <span className="legend-item">
          <span className="legend-swatch expenses" />
          {t("Expenses")}
        </span>
      </div>
      <svg
        className="chart-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={t("Sales vs expenses")}
      >
        {[0, 0.5, 1].map((ratio) => {
          const y = padTop + innerH * (1 - ratio);
          return (
            <g key={ratio}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                className="chart-grid"
              />
              <text x={padLeft - 6} y={y + 4} className="chart-axis" textAnchor="end">
                {shortMoney(max * ratio)}
              </text>
            </g>
          );
        })}
        {buckets.map((bucket, index) => {
          const x = padLeft + index * slot + slot / 2;
          const salesH = (bucket.sales / max) * innerH;
          const expH = (bucket.expenses / max) * innerH;
          const showLabel =
            index % labelEvery === 0 || index === buckets.length - 1;
          return (
            <g key={index}>
              <rect
                x={x - barW - 1}
                y={padTop + innerH - salesH}
                width={barW}
                height={salesH}
                rx="1.5"
                className="bar-sales"
              >
                <title>
                  {bucket.fullLabel}: {t("Sales")} {formatTZS(bucket.sales)}
                </title>
              </rect>
              <rect
                x={x + 1}
                y={padTop + innerH - expH}
                width={barW}
                height={expH}
                rx="1.5"
                className="bar-expenses"
              >
                <title>
                  {bucket.fullLabel}: {t("Expenses")} {formatTZS(bucket.expenses)}
                </title>
              </rect>
              {showLabel && (
                <text x={x} y={height - 10} className="chart-axis" textAnchor="middle">
                  {bucket.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function KpiCard({ label, value, delta, tone }) {
  const t = useT();
  let deltaText = t("No previous data");
  let deltaClass = "kpi-delta neutral";
  if (delta !== null) {
    const sign = delta > 0 ? "+" : "";
    deltaText = sign + delta + "% " + t("vs previous period");
    deltaClass =
      "kpi-delta " +
      (delta > 0 ? "up" : delta < 0 ? "down" : "neutral");
  }
  return (
    <div className={"kpi-card " + (tone || "")}>
      <div className="stat-lab">{label}</div>
      <div className="kpi-value">{value}</div>
      <div className={deltaClass}>{deltaText}</div>
    </div>
  );
}

function Analytics() {
  const { business, loading, error: businessError, refreshBusiness } =
    useAppData();
  const t = useT();
  const { openUpgrade } = useUi();
  const online = useOnline();
  const [periodDays, setPeriodDays] = useState(7);
  const [transactions, setTransactions] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [fromCache, setFromCache] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  const cachedName = "analytics_" + periodDays;

  useEffect(() => {
    if (!business) return;
    let cancelled = false;

    async function load() {
      setIsLoading(true);
      setLoadError("");
      const cached = readCache(business.id, cachedName, null);
      if (!online) {
        if (cached && Array.isArray(cached)) {
          setTransactions(cached);
          setFromCache(true);
          setLoadError("");
        } else {
          setTransactions([]);
          setFromCache(false);
          setLoadError(
            "You are offline and this period has not been saved on this device yet.",
          );
        }
        setIsLoading(false);
        return;
      }

      const since = new Date();
      since.setHours(0, 0, 0, 0);
      since.setDate(since.getDate() - (periodDays * 2 - 1));

      const { data, error } = await supabase
        .from("transactions")
        .select("id, type, amount, quantity, product_id, item_name, created_at, payment_method, products(name)")
        .eq("business_id", business.id)
        .gte("created_at", since.toISOString())
        .order("created_at", { ascending: false })
        .limit(2000);

      if (cancelled) return;

      if (error) {
        console.error(error);
        if (cached && Array.isArray(cached)) {
          setTransactions(cached);
          setFromCache(true);
          setLoadError("");
        } else {
          setLoadError(
            "Couldn't load stats. Check your connection and try again.",
          );
        }
      } else {
        const rows = data || [];
        setTransactions(rows);
        setFromCache(false);
        writeCache(business.id, cachedName, rows);
      }
      setIsLoading(false);
    }

    const timer = setTimeout(() => load(), 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [business, periodDays, reloadToken, online, cachedName]);

  const model = useMemo(() => {
    const now = new Date();
    const currentStart = startOfDay(now);
    currentStart.setDate(currentStart.getDate() - (periodDays - 1));
    const previousStart = new Date(currentStart);
    previousStart.setDate(previousStart.getDate() - periodDays);

    const current = transactions.filter((tx) => {
      const d = new Date(tx.created_at);
      return d >= currentStart && d <= now;
    });
    const previous = transactions.filter((tx) => {
      const d = new Date(tx.created_at);
      return d >= previousStart && d < currentStart;
    });

    function totals(rows) {
      let sales = 0;
      let expenses = 0;
      rows.forEach((tx) => {
        const amount = Number(tx.amount) || 0;
        if (tx.type === "sale") sales += amount;
        else if (tx.type === "expense") expenses += amount;
      });
      const profit = sales - expenses;
      const margin = sales > 0 ? Math.round((profit / sales) * 100) : 0;
      return { sales, expenses, profit, margin };
    }

    const cur = totals(current);
    const prev = totals(previous);
    const buckets = buildBuckets(current, periodDays);

    const productTotals = new Map();
    current.forEach((tx) => {
      if (tx.type !== "sale") return;
      const name = tx.item_name || tx.products?.name || "Sale";
      const qty = Number(tx.quantity) || 0;
      const amount = Number(tx.amount) || 0;
      const entry = productTotals.get(name) || { name, qty: 0, revenue: 0 };
      entry.qty += qty;
      entry.revenue += amount;
      productTotals.set(name, entry);
    });
    const topProducts = [...productTotals.values()]
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);

    const methodTotals = new Map();
    current.forEach((tx) => {
      if (tx.type !== "sale") return;
      const key = tx.payment_method || "unrecorded";
      methodTotals.set(key, (methodTotals.get(key) || 0) + (Number(tx.amount) || 0));
    });
    const paymentMethods = [...methodTotals.entries()]
      .map(([id, amount]) => ({
        id,
        label: id === "unrecorded" ? "Not recorded" : paymentMethodLabel(id),
        amount,
      }))
      .sort((a, b) => b.amount - a.amount);

    let bestDay = null;
    buckets.forEach((bucket) => {
      const profit = bucket.sales - bucket.expenses;
      if (!bestDay || profit > bestDay.profit) {
        bestDay = { label: bucket.fullLabel, profit, hasData: bucket.sales > 0 || bucket.expenses > 0 };
      }
    });
    if (bestDay && !bestDay.hasData) bestDay = null;

    const days = periodDays;
    const avgDailyProfit = cur.profit / days;

    return {
      cur,
      prev,
      buckets,
      topProducts,
      paymentMethods,
      bestDay,
      avgDailyProfit,
      hasData: current.length > 0,
    };
  }, [transactions, periodDays]);

  const aiStats = useMemo(
    () => ({
      currency: "TZS",
      periodDays,
      sales: model.cur.sales,
      expenses: model.cur.expenses,
      profit: model.cur.profit,
      profitMarginPercent: model.cur.margin,
      previousPeriod: {
        sales: model.prev.sales,
        expenses: model.prev.expenses,
        profit: model.prev.profit,
      },
      averageDailyProfit: Math.round(model.avgDailyProfit),
      bestDay: model.bestDay,
      topProducts: model.topProducts.map((p) => ({
        name: p.name,
        quantity: p.qty,
        revenue: p.revenue,
      })),
      paymentMethods: model.paymentMethods,
      trend: model.buckets.map((b) => ({
        period: b.fullLabel,
        sales: Math.round(b.sales),
        expenses: Math.round(b.expenses),
      })),
    }),
    [model, periodDays],
  );

  if (loading) {
    return (
      <div className="analytics">
        <div className="empty-state">{t("Loading...")}</div>
      </div>
    );
  }

  if (!business && businessError) {
    return (
      <div className="analytics">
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
      <div className="analytics">
        <div className="empty-state">
          {t("Your business isn't set up yet. Finish setup to see weekly stats.")}
        </div>
      </div>
    );
  }

  const plan = getPlan(business);

  return (
    <div className="analytics">
      <div className="topbar">
        <div className="topbar-left">
          <div>
            <div className="greet">{t("Stats")}</div>
            <div className="biz-name">{business.name}</div>
          </div>
        </div>
        <div className="topbar-right">
          <select
            className="sort-select"
            value={periodDays}
            onChange={(event) => setPeriodDays(Number(event.target.value))}
            aria-label={t("This period")}
          >
            {PERIODS.map((p) => (
              <option key={p.days} value={p.days}>
                {t(p.label)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {plan.trialActive && (
        <div className="trial-strip">
          <span>
            {t("{n}-day free trial", { n: plan.trialDays })} ·{" "}
            {plan.trialLastDay
              ? plan.trialEndsToday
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
                    })
              : t("{n} day(s) left in your free trial", {
                  n: plan.trialDaysLeft,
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

      {fromCache && (
        <div className="offline-banner" role="status">
          <div className="offline-banner-text">
            {t(
              "Showing saved data from this device. Connect to the internet to refresh.",
            )}
          </div>
        </div>
      )}

      {isLoading && <div className="empty-state">{t("Loading...")}</div>}

      {!isLoading && loadError && (
        <div className="inline-error" role="alert">
          {loadError}
          <button
            type="button"
            className="text-btn"
            onClick={() => setReloadToken((n) => n + 1)}
          >
            {t("Try again")}
          </button>
        </div>
      )}

      {!isLoading && !loadError && (
        <>
          <div className="kpi-grid">
            <KpiCard
              label={t("Sales")}
              value={formatTZS(model.cur.sales)}
              delta={percentDelta(model.cur.sales, model.prev.sales)}
              tone="sales"
            />
            <KpiCard
              label={t("Expenses")}
              value={formatTZS(model.cur.expenses)}
              delta={percentDelta(model.cur.expenses, model.prev.expenses)}
              tone="expenses"
            />
            <KpiCard
              label={t("Profit")}
              value={formatTZS(model.cur.profit)}
              delta={percentDelta(model.cur.profit, model.prev.profit)}
              tone="profit"
            />
            <KpiCard
              label={t("Profit margin")}
              value={model.cur.margin + "%"}
              delta={percentDelta(model.cur.margin, model.prev.margin)}
              tone="neutral"
            />
          </div>

          <div className="stats-grid">
            <div className="panel stats-chart-panel">
              <div className="panel-head">
                <h3>{t("Sales vs expenses")}</h3>
                <span className="panel-sub">
                  {t(
                    PERIODS.find((p) => p.days === periodDays)?.label ||
                      "Last 7 days",
                  )}
                </span>
              </div>
              {model.hasData ? (
                <SalesExpenseChart buckets={model.buckets} />
              ) : (
                <div className="empty-state">
                  {t("No transactions in this period.")}
                </div>
              )}
            </div>

            <div className="panel stats-side-panel">
              <div className="mini-stat">
                <div className="stat-lab">{t("Average daily profit")}</div>
                <div className="mini-stat-value">
                  {formatTZS(model.avgDailyProfit)}
                </div>
              </div>
              <div className="mini-stat">
                <div className="stat-lab">{t("Best day")}</div>
                <div className="mini-stat-value">
                  {model.bestDay
                    ? model.bestDay.label + " · " + formatTZS(model.bestDay.profit)
                    : t("No data")}
                </div>
              </div>
              <div className="mini-stat">
                <div className="stat-lab">{t("Estimated profit (sales − expenses)")}</div>
                <div className="mini-stat-value">
                  {formatTZS(model.cur.profit)}
                </div>
              </div>
              <p className="debt-note">
                {t(
                  "Cost of goods sold is not tracked yet, so this is sales minus recorded expenses.",
                )}
              </p>
            </div>
          </div>

          <div className="stats-grid two">
            <div className="panel stats-list-panel">
              <div className="panel-head">
                <h3>{t("Top products")}</h3>
              </div>
              {model.topProducts.length === 0 ? (
                <div className="empty-state">
                  {t("No product sales in this period.")}
                </div>
              ) : (
                <div className="ranking-list">
                  {model.topProducts.map((item, index) => {
                    const maxRevenue = model.topProducts[0].revenue || 1;
                    return (
                      <div key={item.name} className="ranking-row">
                        <span className="rank-number">#{index + 1}</span>
                        <div className="ranking-main">
                          <div className="ranking-top">
                            <span className="rank-name">{item.name}</span>
                            <span className="rank-amount">
                              {formatTZS(item.revenue)}
                            </span>
                          </div>
                          <div className="rank-bar-track" aria-hidden="true">
                            <div
                              className="rank-bar"
                              style={{
                                width: Math.max(
                                  4,
                                  (item.revenue / maxRevenue) * 100,
                                ) + "%",
                              }}
                            />
                          </div>
                        </div>
                        <span className="rank-qty">
                          {item.qty > 0 ? item.qty + " " + t("sold") : ""}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="panel stats-list-panel">
              <div className="panel-head">
                <h3>{t("Payment methods")}</h3>
              </div>
              {model.paymentMethods.length === 0 ? (
                <div className="empty-state">
                  {t("No transactions in this period.")}
                </div>
              ) : (
                <div className="method-list">
                  {model.paymentMethods.map((method) => {
                    const total = model.cur.sales || 1;
                    const share = Math.round((method.amount / total) * 100);
                    return (
                      <div key={method.id} className="method-row">
                        <div className="method-top">
                          <span>
                            {method.id === "unrecorded"
                              ? t("Not recorded")
                              : t(method.label)}
                          </span>
                          <span className="method-amount">
                            {formatTZS(method.amount)} · {share}%
                          </span>
                        </div>
                        <div className="rank-bar-track" aria-hidden="true">
                          <div
                            className="rank-bar"
                            style={{ width: Math.max(3, share) + "%" }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <AiInsights business={business} stats={aiStats} />
        </>
      )}
    </div>
  );
}

export default Analytics;
