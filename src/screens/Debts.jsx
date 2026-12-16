import { useState, useEffect, useMemo } from "react";
import { supabase } from "../supabaseClient";
import { useAppData } from "../context/AppDataContext";
import { formatTZS, formatDate, formatTimestamp } from "../utils";

const METHODS = [
  { id: "cash", label: "Cash" },
  { id: "mpesa", label: "M-Pesa" },
  { id: "mixx", label: "Mixx by Yas" },
  { id: "airtel", label: "Airtel Money" },
  { id: "halopesa", label: "HaloPesa" },
  { id: "bank", label: "Bank transfer" },
  { id: "other", label: "Other" },
];

const STATUS_LABEL = {
  unpaid: "Unpaid",
  partial: "Part-paid",
  overdue: "Overdue",
  paid: "Paid",
};

function methodLabel(id) {
  const found = METHODS.find((m) => m.id === id);
  return found ? found.label : "Payment";
}

function todayForInput() {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 10);
}

function Debts() {
  const { business, loading } = useAppData();

  const [debts, setDebts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [filter, setFilter] = useState("outstanding");
  const [expandedId, setExpandedId] = useState(null);
  const [history, setHistory] = useState({});
  const [historyLoading, setHistoryLoading] = useState(false);

  // Record-a-debt form
  const [showAdd, setShowAdd] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [principal, setPrincipal] = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [savingDebt, setSavingDebt] = useState(false);

  // Record-a-payment form
  const [payingDebt, setPayingDebt] = useState(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("cash");
  const [payDate, setPayDate] = useState(todayForInput());
  const [payNote, setPayNote] = useState("");
  const [payKey, setPayKey] = useState("");
  const [savingPayment, setSavingPayment] = useState(false);

  const [toast, setToast] = useState(null);

  useEffect(() => {
    if (!business) return;
    let cancelled = false;

    async function loadDebts() {
      const [debtResult, customerResult] = await Promise.all([
        supabase
          .from("debt_balances")
          .select(
            "id, business_id, customer_id, principal_amount, paid_amount, balance, status, description, due_date, created_at",
          )
          .eq("business_id", business.id)
          .order("created_at", { ascending: false }),
        supabase
          .from("customers")
          .select("id, name, phone")
          .eq("business_id", business.id)
          .eq("is_active", true)
          .order("name"),
      ]);

      if (cancelled) return;

      if (debtResult.error) {
        console.error(debtResult.error);
        setLoadError("Couldn't load debts — check your connection and try again.");
      } else {
        setDebts(debtResult.data || []);
        setLoadError(null);
      }

      if (customerResult.error) {
        console.error(customerResult.error);
      } else {
        setCustomers(customerResult.data || []);
      }

      setIsLoading(false);
    }

    loadDebts();
    return () => {
      cancelled = true;
    };
  }, [business, reloadToken]);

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
    setTimeout(() => setToast(null), 3000);
  }

  function nameOf(debt) {
    const customer = customerById.get(debt.customer_id);
    return customer ? customer.name : "this customer";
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
    // One key per opened form: double taps and retries reuse it, so the
    // database can ignore a duplicate instead of recording the payment twice.
    setPayKey(crypto.randomUUID());
  }

  function closePaymentForm() {
    setPayingDebt(null);
  }

  async function handleSaveDebt() {
    const name = customerName.trim();
    const amount = Number(principal);
    if (!business || !name || !(amount > 0)) return;

    setSavingDebt(true);
    try {
      // 1. Reuse the customer if this business already has that name,
      //    otherwise create them.
      let customer = customers.find(
        (c) => c.name.trim().toLowerCase() === name.toLowerCase(),
      );

      if (!customer) {
        const { data, error } = await supabase
          .from("customers")
          .insert({
            business_id: business.id,
            name: name,
            phone: customerPhone.trim() || null,
          })
          .select("id, name, phone")
          .single();

        if (error) throw error;
        customer = data;
      }

      // 2. The principal. This row is never updated afterwards, so the amount
      //    the customer was told can't drift.
      const { error: debtError } = await supabase.from("debts").insert({
        business_id: business.id,
        customer_id: customer.id,
        principal_amount: amount,
        description: description.trim() || null,
        due_date: dueDate || null,
      });

      if (debtError) throw debtError;

      setShowAdd(false);
      setFilter("outstanding");
      setReloadToken((t) => t + 1);
      showToast("Debt recorded", "success");
    } catch (err) {
      console.error(err);
      showToast("Couldn't save the debt — try again", "error");
    } finally {
      setSavingDebt(false);
    }
  }

  async function handleSavePayment() {
    const amount = Number(payAmount);
    if (!payingDebt || !(amount > 0)) return;

    setSavingPayment(true);
    const { error } = await supabase.rpc("record_debt_payment", {
      p_debt_id: payingDebt.id,
      p_amount: amount,
      p_method: payMethod,
      // Noon on the chosen day, so a date-only input can't slip into the
      // previous day through timezone conversion.
      p_paid_at: new Date(payDate + "T12:00:00").toISOString(),
      p_note: payNote.trim() || null,
      p_idempotency_key: payKey,
    });
    setSavingPayment(false);

    if (error) {
      console.error(error);
      const friendly = /exceeds/i.test(error.message)
        ? "That is more than the remaining balance."
        : "Couldn't record the payment — try again";
      showToast(friendly, "error");
      return;
    }

    const debtId = payingDebt.id;
    setPayingDebt(null);
    setHistory((prev) => {
      const next = { ...prev };
      delete next[debtId];
      return next;
    });
    setReloadToken((t) => t + 1);
    showToast("Payment recorded", "success");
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
      .order("paid_at", { ascending: false });
    setHistoryLoading(false);

    if (error) {
      console.error(error);
      showToast("Couldn't load payment history", "error");
      return;
    }

    setHistory((prev) => ({ ...prev, [debt.id]: data || [] }));
  }

  async function handleDeleteDebt(debt) {
    const ok = window.confirm(
      'Delete the debt for "' +
        nameOf(debt) +
        '"? Its payment history will be deleted too, and this cannot be undone.',
    );
    if (!ok) return;

    const { error } = await supabase.from("debts").delete().eq("id", debt.id);

    if (error) {
      console.error(error);
      showToast("Couldn't delete the debt — try again", "error");
      return;
    }

    setExpandedId(null);
    setReloadToken((t) => t + 1);
    showToast("Debt deleted", "success");
  }

  if (loading) {
    return (
      <div className="debts">
        <div className="topbar">
          <div className="biz-name">Debts</div>
        </div>
        <div className="empty-state">Loading...</div>
      </div>
    );
  }

  if (!business) {
    return (
      <div className="debts">
        <div className="topbar">
          <div className="biz-name">Debts</div>
        </div>
        <div className="empty-state">
          Your business isn't set up yet. Finish setup to start tracking debts.
        </div>
      </div>
    );
  }

  return (
    <div className="debts">
      <div className="topbar">
        <div className="biz-name">Debts</div>
      </div>

      <div className="glass-card debt-summary">
        <div className="debt-total-row">
          <div>
            <div className="stat-lab">Outstanding</div>
            <div className="debt-total">{formatTZS(totalOutstanding)}</div>
          </div>
          <div className="debt-summary-side">
            <div className="stat-lab">Overdue</div>
            <div
              className={
                overdueCount > 0 ? "debt-overdue-count on" : "debt-overdue-count"
              }
            >
              {overdueCount} {overdueCount === 1 ? "debt" : "debts"}
            </div>
          </div>
        </div>
        <p className="debt-note">
          Debt payments are tracked here only — they never change your sales or
          expense totals.
        </p>
      </div>

      <div className="section-head">
        <h3>Customers who owe you</h3>
      </div>

      {isLoading && <div className="empty-state">Loading your debts...</div>}

      {!isLoading && loadError && (
        <div className="empty-state">{loadError}</div>
      )}

      {!isLoading && !loadError && debts.length === 0 && (
        <div className="empty-state">
          No debts recorded yet. Tap + to record money a customer owes you.
        </div>
      )}

      {!isLoading && !loadError && debts.length > 0 && (
        <div className="sort-row">
          <span className="sort-label">Show</span>
          <select
            className="sort-select"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="outstanding">Outstanding</option>
            <option value="overdue">Overdue</option>
            <option value="paid">Paid</option>
            <option value="all">All</option>
          </select>
        </div>
      )}

      {!isLoading &&
        !loadError &&
        debts.length > 0 &&
        visibleDebts.length === 0 && (
          <div className="empty-state">Nothing to show in this view.</div>
        )}

      {visibleDebts.map((debt) => {
        const isOpen = expandedId === debt.id;
        const payments = history[debt.id];

        return (
          <div key={debt.id} className="glass-card debt-item">
            <div className="debt-head" onClick={() => toggleHistory(debt)}>
              <div className="debt-head-main">
                <div className="debt-customer">{nameOf(debt)}</div>
                <div className="debt-sub">
                  Owed {formatTZS(debt.principal_amount)} · Paid{" "}
                  {formatTZS(debt.paid_amount)}
                </div>
                <div className="debt-sub">
                  {debt.description ? debt.description + " · " : ""}
                  {debt.due_date
                    ? "Due " + formatDate(debt.due_date)
                    : "No due date"}
                </div>
              </div>
              <div className="debt-amounts">
                <div className="debt-balance">{formatTZS(debt.balance)}</div>
                <span className={"status-pill status-" + debt.status}>
                  {STATUS_LABEL[debt.status] || debt.status}
                </span>
              </div>
            </div>

            <div className="debt-actions">
              {debt.status !== "paid" && (
                <button
                  className="debt-btn primary"
                  onClick={() => openPaymentForm(debt)}
                >
                  Record payment
                </button>
              )}
              <button className="debt-btn" onClick={() => toggleHistory(debt)}>
                {isOpen ? "Hide history" : "History"}
              </button>
              <button
                className="debt-btn danger"
                onClick={() => handleDeleteDebt(debt)}
              >
                Delete
              </button>
            </div>

            {isOpen && (
              <div className="debt-history">
                {historyLoading && !payments && (
                  <div className="debt-sub">Loading payments...</div>
                )}

                {payments && payments.length === 0 && (
                  <div className="debt-sub">No payments recorded yet.</div>
                )}

                {(payments || []).map((payment) => (
                  <div key={payment.id} className="debt-history-row">
                    <div>
                      <div className="debt-sub strong">
                        {methodLabel(payment.method)}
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

      <button className="fab" onClick={openAddForm} aria-label="Record a debt">
        +
      </button>

      {showAdd && (
        <div className="modal-overlay" onClick={closeAddForm}>
          <div
            className="glass-card modal-card debt-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <h3>Record a debt</h3>

            <input
              className="modal-input"
              list="debt-customer-names"
              placeholder="Customer name"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
            />
            <datalist id="debt-customer-names">
              {customers.map((c) => (
                <option key={c.id} value={c.name} />
              ))}
            </datalist>

            <input
              className="modal-input"
              type="tel"
              placeholder="Phone (optional)"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
            />

            <input
              className="modal-input"
              type="number"
              inputMode="numeric"
              min="1"
              placeholder="Amount owed (TZS)"
              value={principal}
              onChange={(e) => setPrincipal(e.target.value)}
            />

            <input
              className="modal-input"
              placeholder="Reason or reference (optional)"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />

            <label className="field-label" htmlFor="debt-due-date">
              Due date (optional)
            </label>
            <input
              id="debt-due-date"
              className="modal-input"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />

            <button
              className="big-btn"
              disabled={!customerName.trim() || !(Number(principal) > 0) || savingDebt}
              onClick={handleSaveDebt}
            >
              {savingDebt ? "Saving..." : "Save debt"}
            </button>
            <button className="cancel-btn" onClick={closeAddForm}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {payingDebt && (
        <div className="modal-overlay" onClick={closePaymentForm}>
          <div
            className="glass-card modal-card debt-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <h3>Record payment</h3>
            <p className="debt-sub">
              {nameOf(payingDebt)} still owes {formatTZS(payingDebt.balance)} of{" "}
              {formatTZS(payingDebt.principal_amount)}.
            </p>

            <input
              className="modal-input"
              type="number"
              inputMode="numeric"
              min="1"
              placeholder="Amount paid (TZS)"
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
            />

            <label className="field-label" htmlFor="debt-pay-method">
              Payment method
            </label>
            <select
              id="debt-pay-method"
              className="modal-input"
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value)}
            >
              {METHODS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>

            <label className="field-label" htmlFor="debt-pay-date">
              Date paid
            </label>
            <input
              id="debt-pay-date"
              className="modal-input"
              type="date"
              value={payDate}
              onChange={(e) => setPayDate(e.target.value)}
            />

            <input
              className="modal-input"
              placeholder="Note (optional)"
              value={payNote}
              onChange={(e) => setPayNote(e.target.value)}
            />

            <button
              className="big-btn"
              disabled={!(Number(payAmount) > 0) || savingPayment}
              onClick={handleSavePayment}
            >
              {savingPayment ? "Saving..." : "Save payment"}
            </button>
            <button className="cancel-btn" onClick={closePaymentForm}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {toast && <div className={"toast toast-" + toast.type}>{toast.message}</div>}
    </div>
  );
}

export default Debts;
