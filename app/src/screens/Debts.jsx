import { useState, useEffect, useMemo } from "react";
import { supabase } from "../supabaseClient";
import { useAppData } from "../context/AppDataContext";
import {
  formatTZS,
  formatDate,
  formatTimestamp,
  parsePositiveAmount,
  isMissingSchemaError,
} from "../utils";
import { PAYMENT_METHODS, paymentMethodLabel } from "../paymentMethods";
import { AlertIcon, PlusIcon } from "../components/Icons";
import { openWhatsApp } from "../whatsapp";
import { logAudit, actorNameFor, deleteAuditEntries } from "../audit";
import { useT } from "../i18n";
import { readCache, writeCache } from "../cache";
import ConfirmDialog from "../components/ConfirmDialog";

const STATUS_LABEL = {
  unpaid: "Unpaid",
  partial: "Part-paid",
  overdue: "Overdue",
  paid: "Paid",
};

const NAME_MAX = 120;
const PHONE_MAX = 30;
const NOTE_MAX = 500;

function todayForInput() {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 10);
}

function normalizeName(value) {
  return value.normalize("NFKC").trim().toLowerCase();
}

function Debts({ onOpenPeople }) {
  const { business, loading, error: businessError, refreshBusiness } = useAppData();
  const t = useT();
  const [debts, setDebts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [filter, setFilter] = useState("outstanding");
  const [expandedId, setExpandedId] = useState(null);
  const [history, setHistory] = useState({});
  const [historyLoading, setHistoryLoading] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [principal, setPrincipal] = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [savingDebt, setSavingDebt] = useState(false);
  const [payingDebt, setPayingDebt] = useState(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("cash");
  const [payDate, setPayDate] = useState(todayForInput());
  const [payNote, setPayNote] = useState("");
  const [payKey, setPayKey] = useState("");
  const [savingPayment, setSavingPayment] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletingDebt, setDeletingDebt] = useState(false);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    if (!business) return;
    let cancelled = false;

    async function loadDebts() {
      setIsLoading(true);
      const cached = readCache(business.id, "debts", null);
      try {
        const [debtResult, customerResult] = await Promise.all([
          supabase
            .from("debt_balances")
            .select(
              "id, business_id, customer_id, principal_amount, paid_amount, balance, status, description, due_date, created_at",
            )
            .eq("business_id", business.id)
            .order("created_at", { ascending: false })
            .limit(100),
          supabase
            .from("customers")
            .select("id, name, phone")
            .eq("business_id", business.id)
            .eq("is_active", true)
            .order("name")
            .limit(100),
        ]);

        if (cancelled) return;

        const loadFailure = debtResult.error || customerResult.error;
        if (loadFailure) {
          if (!isMissingSchemaError(loadFailure)) console.error(loadFailure);
          if (cached && !isMissingSchemaError(loadFailure)) {
            setDebts(cached.debts || []);
            setCustomers(cached.customers || []);
            setLoadError(null);
          } else {
            setLoadError(
              isMissingSchemaError(loadFailure)
                ? t(
                    "Debts could not load right now. Please try again later. If it continues, contact support.",
                  )
                : t("Couldn't load debts — check your connection and try again."),
            );
          }
        } else {
          const nextDebts = debtResult.data || [];
          const nextCustomers = customerResult.data || [];
          setDebts(nextDebts);
          setCustomers(nextCustomers);
          writeCache(business.id, "debts", {
            debts: nextDebts,
            customers: nextCustomers,
          });
          setLoadError(null);
        }
      } catch (error) {
        console.error(error);
        if (cancelled) return;
        if (cached) {
          setDebts(cached.debts || []);
          setCustomers(cached.customers || []);
          setLoadError(null);
        } else {
          setLoadError(t("Couldn't load debts — check your connection and try again."));
        }
      }

      setIsLoading(false);
    }

    loadDebts();
    return () => {
      cancelled = true;
    };
  }, [business, reloadToken, t]);

  const customerById = useMemo(() => {
    const map = new Map();
    customers.forEach((c) => map.set(c.id, c));
    return map;
  }, [customers]);

  const visibleDebts = useMemo(() => {
    return debts.filter((debt) => {
      if (filter === "all") return true;
      if (filter === "outstanding") return debt.status !== "paid";
      return debt.status === filter;
    });
  }, [debts, filter]);

  const totalOutstanding = debts
    .filter((debt) => debt.status !== "paid")
    .reduce((sum, debt) => sum + Number(debt.balance), 0);

  const overdueCount = debts.filter((debt) => debt.status === "overdue").length;

  function showToast(message, type) {
    setToast({ message: message, type: type });
    setTimeout(() => setToast(null), 3500);
  }

  function nameOf(debt) {
    const customer = customerById.get(debt.customer_id);
    return customer ? customer.name : t("this customer");
  }

  function sendReminder(debt) {
    const customer = customerById.get(debt.customer_id);
    if (!customer || !customer.phone) {
      showToast(t("Add a phone number for this customer in People first"), "error");
      return;
    }
    const businessName = business?.name || "BizDash";
    const due = debt.due_date ? " Due " + formatDate(debt.due_date) + "." : "";
    const message =
      "Hello " +
      customer.name +
      ", reminder from " +
      businessName +
      ": your outstanding balance is TZS " +
      Number(debt.balance).toLocaleString("en-US") +
      "." +
      due +
      " Thank you.";
    openWhatsApp(customer.phone, message);
  }

  function openAddForm() {
    setCustomerName("");
    setCustomerPhone("");
    setPrincipal("");
    setDescription("");
    setDueDate("");
    setShowAdd(true);
  }

  function closeAddForm() {
    setShowAdd(false);
  }

  function openPaymentForm(debt) {
    setPayingDebt(debt);
    setPayAmount(String(debt.balance));
    setPayMethod("cash");
    setPayDate(todayForInput());
    setPayNote("");
    setPayKey(crypto.randomUUID());
  }

  function closePaymentForm() {
    setPayingDebt(null);
  }

  async function handleSaveDebt() {
    if (savingDebt || !business) return;

    const name = customerName.normalize("NFKC").trim().slice(0, NAME_MAX);
    const phone = customerPhone.trim().slice(0, PHONE_MAX);
    const note = description.trim().slice(0, NOTE_MAX);
    const amount = parsePositiveAmount(principal);

    if (!name) {
      showToast(t("Enter the customer's name"), "error");
      return;
    }
    if (amount === null) {
      showToast(t("Enter an amount greater than 0"), "error");
      return;
    }
    if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
      showToast(t("Choose a valid due date"), "error");
      return;
    }

    setSavingDebt(true);
    try {
      const wanted = normalizeName(name);
      let customer = customers.find(
        (c) => normalizeName(String(c.name)) === wanted,
      );

      if (!customer) {
        const { data, error } = await supabase
          .from("customers")
          .insert({
            business_id: business.id,
            name: name,
            phone: phone || null,
          })
          .select("id, name, phone")
          .single();

        if (error) throw error;
        customer = data;
      }

      const { error: debtError } = await supabase.from("debts").insert({
        business_id: business.id,
        customer_id: customer.id,
        principal_amount: amount,
        description: note || null,
        due_date: dueDate || null,
      });

      if (debtError) throw debtError;

      await logAudit(business.id, {
        actorName: actorNameFor(business),
        action: "Debt recorded",
        entity: "debt",
        detail: name + " · " + formatTZS(amount),
      });

      setShowAdd(false);
      setFilter("outstanding");
      setReloadToken((t) => t + 1);
      showToast(t("Debt recorded"), "success");
    } catch (err) {
      console.error(err);
      showToast(t("Couldn't save the debt — try again"), "error");
    } finally {
      setSavingDebt(false);
    }
  }

  async function handleSavePayment() {
    if (savingPayment || !payingDebt) return;

    const amount = parsePositiveAmount(payAmount);
    if (amount === null) {
      showToast(t("Enter an amount greater than 0"), "error");
      return;
    }
    if (amount > Number(payingDebt.balance)) {
      showToast(t("That is more than the remaining balance."), "error");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(payDate)) {
      showToast(t("Choose a valid payment date"), "error");
      return;
    }
    if (payNote.trim().length > NOTE_MAX) {
      showToast(t("Keep the note under 500 characters"), "error");
      return;
    }

    setSavingPayment(true);
    try {
      const { error } = await supabase.rpc("record_debt_payment", {
        p_debt_id: payingDebt.id,
        p_amount: amount,
        p_method: payMethod,
        p_paid_at: new Date(payDate + "T12:00:00").toISOString(),
        p_note: payNote.trim() || null,
        p_idempotency_key: payKey,
      });

      if (error) {
        console.error(error);
        const friendly = /exceeds/i.test(error.message)
          ? t("That is more than the remaining balance.")
          : t("Couldn't record the payment — try again");
        showToast(friendly, "error");
        return;
      }

      const debtId = payingDebt.id;
      await logAudit(business.id, {
        actorName: actorNameFor(business),
        action: "Debt payment recorded",
        entity: "debt_payment",
        detail: nameOf(payingDebt) + " · " + formatTZS(amount),
      });
      setPayingDebt(null);
      setHistory((prev) => {
        const next = { ...prev };
        delete next[debtId];
        return next;
      });
      setReloadToken((t) => t + 1);
      showToast(t("Payment recorded"), "success");
    } catch (payError) {
      console.error(payError);
      showToast(t("Couldn't record the payment — try again"), "error");
    } finally {
      setSavingPayment(false);
    }
  }

  async function toggleHistory(debt) {
    if (expandedId === debt.id) {
      setExpandedId(null);
      return;
    }

    setExpandedId(debt.id);
    if (history[debt.id]) return;

    setHistoryLoading(true);
    const { data, error } = await supabase
      .from("debt_payments")
      .select("id, amount, method, paid_at, note")
      .eq("debt_id", debt.id)
      .order("paid_at", { ascending: false })
      .limit(100);
    setHistoryLoading(false);

    if (error) {
      console.error(error);
      showToast(t("Couldn't load payment history"), "error");
      return;
    }

    setHistory((prev) => ({ ...prev, [debt.id]: data || [] }));
  }

  async function confirmDeleteDebt() {
    if (!business || !deleteTarget || deletingDebt) return;
    const debt = deleteTarget;
    setDeletingDebt(true);

    const { data, error } = await supabase
      .from("debts")
      .delete()
      .eq("id", debt.id)
      .eq("business_id", business.id)
      .select("id");

    if (error || !data || data.length === 0) {
      console.error(error || "Debt was not deleted");
      setDeletingDebt(false);
      setDeleteTarget(null);
      showToast(t("Couldn't delete the debt — try again"), "error");
      return;
    }

    setDeletingDebt(false);
    setDeleteTarget(null);
    setExpandedId(null);
    await deleteAuditEntries(business.id, nameOf(debt));
    await logAudit(business.id, {
      actorName: actorNameFor(business),
      action: "Debt deleted",
      entity: "debt",
      detail: nameOf(debt),
    });
    setReloadToken((t) => t + 1);
    showToast(t("Debt deleted"), "success");
  }

  if (loading) {
    return (
      <div className="debts">
        <div className="topbar">
          <div className="biz-name">{t("Debts")}</div>
        </div>
        <div className="empty-state">{t("Loading...")}</div>
      </div>
    );
  }

  if (!business && businessError) {
    return (
      <div className="debts">
        <div className="topbar">
          <div className="biz-name">{t("Debts")}</div>
        </div>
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
      <div className="debts">
        <div className="topbar">
          <div className="biz-name">{t("Debts")}</div>
        </div>
        <div className="empty-state">
          {t("Your business isn't set up yet. Finish setup to start tracking debts.")}
        </div>
      </div>
    );
  }

  return (
    <div className="debts">
      <div className="topbar">
        <div className="biz-name">{t("Debts")}</div>
        <div className="topbar-right">
          <button type="button" className="text-btn" onClick={onOpenPeople}>
            {t("People")}
          </button>
        </div>
      </div>

      <section className="debt-summary" aria-label="Debt summary">
        <div className="debt-total-row">
          <div>
            <div className="stat-lab">{t("Outstanding")}</div>
            <div className="debt-total">{formatTZS(totalOutstanding)}</div>
          </div>
          <div className="debt-summary-side">
            <div className="stat-lab">{t("Overdue")}</div>
            <div
              className={
                overdueCount > 0 ? "debt-overdue-count on" : "debt-overdue-count"
              }
            >
              {overdueCount > 0 && (
                <AlertIcon size={13} className="inline-icon" />
              )}
              {overdueCount} {overdueCount === 1 ? t("debt") : t("debts")}
            </div>
          </div>
        </div>
        <p className="debt-note">
          {t("Debt payments are tracked here only — they never change your sales or expense totals.")}
        </p>
      </section>

      <div className="section-head">
        <h3>{t("Customers who owe you")}</h3>
      </div>

      {isLoading && <div className="empty-state">{t("Loading...")}</div>}

      {!isLoading && loadError && (
        <div className="inline-error" role="alert">
          {loadError}
                    <button type="button" className="text-btn" onClick={() => setReloadToken((n) => n + 1)}>
            {t("Try again")}
          </button>
        </div>
      )}

      {!isLoading && !loadError && debts.length === 0 && (
        <div className="empty-state">
          {t("No debts recorded yet. Tap + to record money a customer owes you.")}
        </div>
      )}

      {!isLoading && !loadError && debts.length > 0 && (
        <div className="sort-row">
          <span className="sort-label">{t("Show")}</span>
          <select
            className="sort-select"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            aria-label={t("Debts")}
          >
            <option value="outstanding">{t("Outstanding")}</option>
            <option value="overdue">{t("Overdue")}</option>
            <option value="paid">{t("Paid")}</option>
            <option value="all">{t("All")}</option>
          </select>
        </div>
      )}

      {!isLoading && !loadError && debts.length > 0 && visibleDebts.length === 0 && (
        <div className="empty-state">{t("Nothing to show in this view.")}</div>
      )}

      <div className="list">
        {!isLoading &&
          !loadError &&
          visibleDebts.map((debt) => {
            const isOpen = expandedId === debt.id;
            const payments = history[debt.id];

            return (
              <div key={debt.id} className="debt-item">
                <div
                  className="debt-head"
                  role="button"
                  tabIndex={0}
                  aria-expanded={isOpen}
                  onClick={() => toggleHistory(debt)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      toggleHistory(debt);
                    }
                  }}
                >
                  <div className="debt-head-main">
                    <div className="debt-customer">{nameOf(debt)}</div>
                    <div className="debt-sub">
                      {t("Owed {amount} · Paid {paid}", {
                        amount: formatTZS(debt.principal_amount),
                        paid: formatTZS(debt.paid_amount),
                      })}
                    </div>
                    <div className="debt-sub">
                      {debt.description ? debt.description + " · " : ""}
                      {debt.due_date
                        ? t("Due {date}", { date: formatDate(debt.due_date) })
                        : t("No due date")}
                    </div>
                  </div>
                  <div className="debt-amounts">
                    <div className="debt-balance">{formatTZS(debt.balance)}</div>
                    <span className={"status-pill status-" + debt.status}>
                      {debt.status === "overdue" && (
                        <AlertIcon size={11} className="inline-icon" />
                      )}
                      {t(STATUS_LABEL[debt.status] || debt.status)}
                    </span>
                  </div>
                </div>

                <div className="debt-actions">
                  {debt.status !== "paid" && (
                    <button
                      type="button"
                      className="debt-btn primary"
                      onClick={() => openPaymentForm(debt)}
                    >
                      {t("Record payment")}
                    </button>
                  )}
                  <button
                    type="button"
                    className="debt-btn"
                    onClick={() => toggleHistory(debt)}
                  >
                    {isOpen ? t("Hide history") : t("History")}
                  </button>
                  {debt.status !== "paid" && (
                    <button
                      type="button"
                      className="debt-btn"
                      onClick={() => sendReminder(debt)}
                    >
                      {t("WhatsApp reminder")}
                    </button>
                  )}
                  <button
                    type="button"
                    className="debt-btn danger"
                    onClick={() => setDeleteTarget(debt)}
                  >
                    {t("Delete")}
                  </button>
                </div>

                {isOpen && (
                  <div className="debt-history">
                    {historyLoading && !payments && (
                      <div className="debt-sub">{t("Loading payments...")}</div>
                    )}

                    {payments && payments.length === 0 && (
                      <div className="debt-sub">
                        {t("No payments recorded yet.")}
                      </div>
                    )}

                    {(payments || []).map((payment) => (
                      <div key={payment.id} className="debt-history-row">
                        <div>
                          <div className="debt-sub strong">
                            {t(paymentMethodLabel(payment.method))}
                          </div>
                          {payment.note && (
                            <div className="debt-sub">{payment.note}</div>
                          )}
                          <div className="tx-time">
                            {formatTimestamp(payment.paid_at)}
                          </div>
                        </div>
                        <div className="debt-history-amount">
                          {formatTZS(payment.amount)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
      </div>

      <button
        type="button"
        className="fab"
        onClick={openAddForm}
        aria-label={t("Record a debt")}
      >
        <PlusIcon />
      </button>

      {showAdd && (
        <div className="modal-overlay" onClick={closeAddForm}>
          <div
            className="panel modal-card debt-modal"
            role="dialog"
            aria-modal="true"
            aria-label={t("Record a debt")}
            onClick={(e) => e.stopPropagation()}
          >
            <h3>{t("Record a debt")}</h3>

            <label className="field-label" htmlFor="debt-customer">
              {t("Customer name")}
            </label>
            <input
              id="debt-customer"
              className="modal-input"
              list="debt-customer-names"
              placeholder={t("Customer name")}
              maxLength={NAME_MAX}
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
            />
            <datalist id="debt-customer-names">
              {customers.map((c) => (
                <option key={c.id} value={c.name} />
              ))}
            </datalist>

            <label className="field-label" htmlFor="debt-phone">
              {t("Phone (optional)")}
            </label>
            <input
              id="debt-phone"
              className="modal-input"
              type="tel"
              placeholder={t("Phone (optional)")}
              maxLength={PHONE_MAX}
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
            />

            <label className="field-label" htmlFor="debt-amount">
              {t("Amount owed (TZS)")}
            </label>
            <input
              id="debt-amount"
              className="modal-input"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              placeholder={t("Amount owed (TZS)")}
              value={principal}
              onChange={(e) => setPrincipal(e.target.value)}
            />

            <label className="field-label" htmlFor="debt-description">
              {t("Reason or reference (optional)")}
            </label>
            <input
              id="debt-description"
              className="modal-input"
              placeholder={t("Reason or reference (optional)")}
              maxLength={NOTE_MAX}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />

            <label className="field-label" htmlFor="debt-due-date">
              {t("Due date (optional)")}
            </label>
            <input
              id="debt-due-date"
              className="modal-input"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />

            <button
              type="button"
              className="big-btn"
              disabled={
                !customerName.trim() ||
                parsePositiveAmount(principal) === null ||
                savingDebt
              }
              onClick={handleSaveDebt}
            >
              {savingDebt ? t("Saving...") : t("Save debt")}
            </button>
            <button type="button" className="cancel-btn" onClick={closeAddForm}>
              {t("Cancel")}
            </button>
          </div>
        </div>
      )}

      {payingDebt && (
        <div className="modal-overlay" onClick={closePaymentForm}>
          <div
            className="panel modal-card debt-modal"
            role="dialog"
            aria-modal="true"
            aria-label={t("Record payment")}
            onClick={(e) => e.stopPropagation()}
          >
            <h3>{t("Record payment")}</h3>
            <p className="debt-sub">
              {nameOf(payingDebt)}:{" "}
              {t("Still owes {balance} of {principal}.", {
                balance: formatTZS(payingDebt.balance),
                principal: formatTZS(payingDebt.principal_amount),
              })}
            </p>

            <label className="field-label" htmlFor="debt-pay-amount">
              {t("Amount paid (TZS)")}
            </label>
            <input
              id="debt-pay-amount"
              className="modal-input"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              placeholder={t("Amount paid (TZS)")}
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
            />

            <label className="field-label" htmlFor="debt-pay-method">
              {t("Payment method")}
            </label>
            <select
              id="debt-pay-method"
              className="modal-input"
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value)}
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m.id} value={m.id}>
                  {t(m.label)}
                </option>
              ))}
            </select>

            <label className="field-label" htmlFor="debt-pay-date">
              {t("Date paid")}
            </label>
            <input
              id="debt-pay-date"
              className="modal-input"
              type="date"
              value={payDate}
              onChange={(e) => setPayDate(e.target.value)}
            />

            <label className="field-label" htmlFor="debt-pay-note">
              {t("Note (optional)")}
            </label>
            <input
              id="debt-pay-note"
              className="modal-input"
              placeholder={t("Note (optional)")}
              maxLength={NOTE_MAX}
              value={payNote}
              onChange={(e) => setPayNote(e.target.value)}
            />

            <button
              type="button"
              className="big-btn"
              disabled={parsePositiveAmount(payAmount) === null || savingPayment}
              onClick={handleSavePayment}
            >
              {savingPayment ? t("Saving...") : t("Save payment")}
            </button>
            <button
              type="button"
              className="cancel-btn"
              onClick={closePaymentForm}
            >
              {t("Cancel")}
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={t("Delete")}
        message={
          deleteTarget
            ? t(
                'Delete the debt for "{name}"? Its payment history will be deleted too, and this cannot be undone.',
                { name: nameOf(deleteTarget) },
              )
            : ""
        }
        confirmLabel={t("Delete")}
        busy={deletingDebt}
        onConfirm={confirmDeleteDebt}
        onCancel={() => setDeleteTarget(null)}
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

export default Debts;
