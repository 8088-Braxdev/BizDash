import { useState, useEffect, useMemo } from "react";
import { supabase } from "../supabaseClient";
import { useAppData } from "../context/AppDataContext";
import {
  formatTZS,
  formatDate,
  parsePositiveAmount,
  isMissingSchemaError,
} from "../utils";
import { PAYMENT_METHODS, paymentMethodLabel } from "../paymentMethods";
import { openWhatsApp } from "../whatsapp";
import { logAudit, actorNameFor, deleteAuditEntries } from "../audit";
import { PlusIcon, AlertIcon, ChevronRightIcon } from "../components/Icons";
import { useT } from "../i18n";
import { readCache, writeCache } from "../cache";
import ConfirmDialog from "../components/ConfirmDialog";

const NAME_MAX = 120;
const PHONE_MAX = 30;
const NOTE_MAX = 500;

const STAFF_ROLES = [
  { id: "manager", label: "Manager" },
  { id: "cashier", label: "Cashier" },
  { id: "sales", label: "Sales" },
  { id: "stock", label: "Stock keeper" },
  { id: "other", label: "Other" },
];

const STATUS_LABEL = {
  unpaid: "Unpaid",
  partial: "Part-paid",
  overdue: "Overdue",
  paid: "Paid",
};

function todayForInput() {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 10);
}

function newKey() {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : "key-" + Date.now() + "-" + Math.random().toString(16).slice(2);
}

function roleLabel(role) {
  const found = STAFF_ROLES.find((r) => r.id === role);
  return found ? found.label : "Other";
}

function People({ onBack }) {
  const { business, loading, error: businessError, refreshBusiness } = useAppData();
  const t = useT();

  const [tab, setTab] = useState("customers");
  const [customers, setCustomers] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [staffRows, setStaffRows] = useState([]);
  const [customerBalances, setCustomerBalances] = useState([]);
  const [supplierBalances, setSupplierBalances] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadToken, setReloadToken] = useState(0);
  const [showArchived, setShowArchived] = useState(false);

  // Customer / supplier form
  const [contactForm, setContactForm] = useState(null);
  // { type: 'customer' | 'supplier', mode: 'add' | 'edit', id, name, phone, note }
  const [savingContact, setSavingContact] = useState(false);

  // Supplier bills modal
  const [billsModal, setBillsModal] = useState(null);
  // { supplier, mode: 'list' | 'add' | 'pay', bill?, amount, description, dueDate,
  //   payAmount, payMethod, payDate, payNote, payKey }
  const [savingBill, setSavingBill] = useState(false);
  const [billToDelete, setBillToDelete] = useState(null);
  const [deletingBill, setDeletingBill] = useState(false);
  const [personToDelete, setPersonToDelete] = useState(null);
  // { kind: 'customer' | 'supplier' | 'staff', item }
  const [deletingPerson, setDeletingPerson] = useState(false);

  // Staff form
  const [staffForm, setStaffForm] = useState(null);
  // { mode: 'add' | 'edit', id, name, phone, role }
  const [savingStaff, setSavingStaff] = useState(false);

  const [toast, setToast] = useState(null);

  useEffect(() => {
    if (!business) return;
    let cancelled = false;

    async function loadAll() {
      setIsLoading(true);
      const cached = readCache(business.id, "people", null);
      try {
        const [customerRes, supplierRes, staffRes, debtRes, supplierDebtRes] =
          await Promise.all([
            supabase
              .from("customers")
              .select("id, name, phone, note, is_active, created_at")
              .eq("business_id", business.id)
              .order("name")
              .limit(500),
            supabase
              .from("suppliers")
              .select("id, name, phone, note, is_active, created_at")
              .eq("business_id", business.id)
              .order("name")
              .limit(500),
            supabase
              .from("staff")
              .select("id, name, phone, role, is_active, created_at")
              .eq("business_id", business.id)
              .order("name")
              .limit(500),
            supabase
              .from("debt_balances")
              .select("id, customer_id, balance, status")
              .eq("business_id", business.id)
              .limit(1000),
            supabase
              .from("supplier_debt_balances")
              .select(
                "id, supplier_id, principal_amount, paid_amount, balance, status, description, due_date, created_at",
              )
              .eq("business_id", business.id)
              .order("created_at", { ascending: false })
              .limit(1000),
          ]);

        if (cancelled) return;

        const firstError =
          customerRes.error ||
          supplierRes.error ||
          staffRes.error ||
          debtRes.error ||
          supplierDebtRes.error;

        if (firstError) {
          if (!isMissingSchemaError(firstError)) console.error(firstError);
          if (cached && !isMissingSchemaError(firstError)) {
            setCustomers(cached.customers || []);
            setSuppliers(cached.suppliers || []);
            setStaffRows(cached.staffRows || []);
            setCustomerBalances(cached.customerBalances || []);
            setSupplierBalances(cached.supplierBalances || []);
            setLoadError("");
          } else {
            setLoadError(
              isMissingSchemaError(firstError)
                ? t(
                    "People could not load right now. Please try again later. If it continues, contact support.",
                  )
                : t("Couldn't load people — check your connection and try again."),
            );
          }
        } else {
          const next = {
            customers: customerRes.data || [],
            suppliers: supplierRes.data || [],
            staffRows: staffRes.data || [],
            customerBalances: debtRes.data || [],
            supplierBalances: supplierDebtRes.data || [],
          };
          setCustomers(next.customers);
          setSuppliers(next.suppliers);
          setStaffRows(next.staffRows);
          setCustomerBalances(next.customerBalances);
          setSupplierBalances(next.supplierBalances);
          writeCache(business.id, "people", next);
          setLoadError("");
        }
      } catch (error) {
        console.error(error);
        if (cancelled) return;
        if (cached) {
          setCustomers(cached.customers || []);
          setSuppliers(cached.suppliers || []);
          setStaffRows(cached.staffRows || []);
          setCustomerBalances(cached.customerBalances || []);
          setSupplierBalances(cached.supplierBalances || []);
          setLoadError("");
        } else {
          setLoadError(t("Couldn't load people — check your connection and try again."));
        }
      }
      setIsLoading(false);
    }

    loadAll();
    return () => {
      cancelled = true;
    };
  }, [business, reloadToken, t]);

  const owedByCustomer = useMemo(() => {
    const map = new Map();
    customerBalances.forEach((debt) => {
      if (debt.status === "paid") return;
      map.set(debt.customer_id, (map.get(debt.customer_id) || 0) + Number(debt.balance));
    });
    return map;
  }, [customerBalances]);

  const owedToSupplier = useMemo(() => {
    const map = new Map();
    supplierBalances.forEach((bill) => {
      if (bill.status === "paid") return;
      map.set(bill.supplier_id, (map.get(bill.supplier_id) || 0) + Number(bill.balance));
    });
    return map;
  }, [supplierBalances]);

  function showToast(message, type) {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  }

  const visibleCustomers = customers.filter(
    (c) => showArchived || c.is_active !== false,
  );
  const visibleSuppliers = suppliers.filter(
    (s) => showArchived || s.is_active !== false,
  );
  const visibleStaff = staffRows.filter(
    (s) => showArchived || s.is_active !== false,
  );

  // ---- Customers & suppliers ----

  function openAddContact(type) {
    setContactForm({ type, mode: "add", id: null, name: "", phone: "", note: "" });
  }

  function openEditContact(type, contact) {
    setContactForm({
      type,
      mode: "edit",
      id: contact.id,
      name: contact.name || "",
      phone: contact.phone || "",
      note: contact.note || "",
    });
  }

  async function saveContact() {
    if (!contactForm || !business || savingContact) return;
    const table = contactForm.type === "customer" ? "customers" : "suppliers";
    const name = contactForm.name.trim().slice(0, NAME_MAX);
    const phone = contactForm.phone.trim().slice(0, PHONE_MAX);
    const note = contactForm.note.trim().slice(0, NOTE_MAX);

    if (!name) {
      showToast(t("Enter a name"), "error");
      return;
    }

    setSavingContact(true);
    try {
      let error;
      if (contactForm.mode === "add") {
        const result = await supabase.from(table).insert({
          business_id: business.id,
          name,
          phone: phone || null,
          note: note || null,
        });
        error = result.error;
      } else {
        const result = await supabase
          .from(table)
          .update({ name, phone: phone || null, note: note || null })
          .eq("id", contactForm.id)
          .eq("business_id", business.id)
          .select("id");
        error = result.error;
        if (!error && (!result.data || result.data.length === 0)) {
          error = new Error("Contact was not updated");
        }
      }

      if (error) {
        console.error(error);
        showToast(
          isMissingSchemaError(error)
            ? t("Please try again later. If it continues, contact support.")
            : t("Couldn't save — try again"),
          "error",
        );
        return;
      }

      await logAudit(business.id, {
        actorName: actorNameFor(business),
        action:
          contactForm.mode === "add"
            ? contactForm.type === "customer"
              ? "Customer added"
              : "Supplier added"
            : contactForm.type === "customer"
              ? "Customer updated"
              : "Supplier updated",
        entity: contactForm.type,
        detail: name,
      });

      setContactForm(null);
      setReloadToken((t) => t + 1);
      showToast(t("Saved"), "success");
    } catch (saveError) {
      console.error(saveError);
      showToast(t("Couldn't save — try again"), "error");
    } finally {
      setSavingContact(false);
    }
  }

  async function toggleContactActive(type, contact) {
    if (!business) return;
    const table = type === "customer" ? "customers" : "suppliers";
    const next = contact.is_active === false;
    const { error, data } = await supabase
      .from(table)
      .update({ is_active: next })
      .eq("id", contact.id)
      .eq("business_id", business.id)
      .select("id");

    if (error || !data || data.length === 0) {
      console.error(error || "Contact was not updated");
      showToast(t("Couldn't update — try again"), "error");
      return;
    }

    await logAudit(business.id, {
      actorName: actorNameFor(business),
      action: next
        ? type === "customer"
          ? "Customer restored"
          : "Supplier restored"
        : type === "customer"
          ? "Customer archived"
          : "Supplier archived",
      entity: type,
      detail: contact.name,
    });

    setReloadToken((t) => t + 1);
    showToast(next ? t("Restore") : t("Archive"), "success");
  }

  function sendContactReminder(contact, balance, kind) {
    if (!balance || balance <= 0) return;
    if (!contact.phone) {
      showToast(t("Add a phone number first"), "error");
      return;
    }
    const businessName = business?.name || "BizDash";
    const message =
      kind === "customer"
        ? `Hello ${contact.name}, reminder from ${businessName}: your outstanding balance is TZS ${balance.toLocaleString("en-US")}. Thank you.`
        : `Hello ${contact.name}, message from ${businessName}: we have an outstanding balance of TZS ${balance.toLocaleString("en-US")} to pay you. Please contact us. Thank you.`;
    openWhatsApp(contact.phone, message);
  }

  // ---- Supplier bills ----

  function openBills(supplier) {
    setBillsModal({
      supplier,
      mode: "list",
      bill: null,
      amount: "",
      description: "",
      dueDate: "",
      payAmount: "",
      payMethod: "cash",
      payDate: todayForInput(),
      payNote: "",
      payKey: "",
    });
  }

  function openAddBill() {
    setBillsModal((prev) =>
      prev
        ? {
            ...prev,
            mode: "add",
            bill: null,
            amount: "",
            description: "",
            dueDate: "",
          }
        : prev,
    );
  }

  function openPayBill(bill) {
    setBillsModal((prev) =>
      prev
        ? {
            ...prev,
            mode: "pay",
            bill,
            payAmount: String(bill.balance),
            payMethod: "cash",
            payDate: todayForInput(),
            payNote: "",
            payKey: newKey(),
          }
        : prev,
    );
  }

  async function saveBill() {
    if (!billsModal || !business || savingBill) return;
    const amount = parsePositiveAmount(billsModal.amount);
    if (amount === null) {
      showToast(t("Enter an amount greater than 0"), "error");
      return;
    }
    if (billsModal.dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(billsModal.dueDate)) {
      showToast(t("Choose a valid due date"), "error");
      return;
    }

    setSavingBill(true);
    try {
      const { error } = await supabase.from("supplier_debts").insert({
        business_id: business.id,
        supplier_id: billsModal.supplier.id,
        principal_amount: amount,
        description: billsModal.description.trim().slice(0, NOTE_MAX) || null,
        due_date: billsModal.dueDate || null,
      });

      if (error) {
        console.error(error);
        showToast(
          isMissingSchemaError(error)
            ? t("Please try again later. If it continues, contact support.")
            : t("Couldn't save the bill — try again"),
          "error",
        );
        return;
      }

      await logAudit(business.id, {
        actorName: actorNameFor(business),
        action: "Supplier bill recorded",
        entity: "supplier_debt",
        detail: `${billsModal.supplier.name} · ${formatTZS(amount)}`,
      });

      setBillsModal((prev) => (prev ? { ...prev, mode: "list" } : prev));
      setReloadToken((t) => t + 1);
      showToast(t("Bill recorded"), "success");
    } catch (billError) {
      console.error(billError);
      showToast(t("Couldn't save the bill — try again"), "error");
    } finally {
      setSavingBill(false);
    }
  }

  async function saveBillPayment() {
    if (!billsModal || !business || savingBill || !billsModal.bill) return;
    const bill = billsModal.bill;
    const amount = parsePositiveAmount(billsModal.payAmount);
    if (amount === null) {
      showToast(t("Enter an amount greater than 0"), "error");
      return;
    }
    if (amount > Number(bill.balance)) {
      showToast(t("That is more than the remaining balance."), "error");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(billsModal.payDate)) {
      showToast(t("Choose a valid payment date"), "error");
      return;
    }

    setSavingBill(true);
    try {
      const { error } = await supabase.rpc("record_supplier_payment", {
        p_supplier_debt_id: bill.id,
        p_amount: amount,
        p_method: billsModal.payMethod,
        p_paid_at: new Date(billsModal.payDate + "T12:00:00").toISOString(),
        p_note: billsModal.payNote.trim().slice(0, NOTE_MAX) || null,
        p_idempotency_key: billsModal.payKey || null,
      });

      if (error) {
        console.error(error);
        showToast(
          /exceeds/i.test(error.message || "")
            ? t("That is more than the remaining balance.")
            : t("Couldn't record the payment — try again"),
          "error",
        );
        return;
      }

      await logAudit(business.id, {
        actorName: actorNameFor(business),
        action: "Supplier payment recorded",
        entity: "supplier_payment",
        detail: `${billsModal.supplier.name} · ${formatTZS(amount)}`,
      });

      setBillsModal((prev) => (prev ? { ...prev, mode: "list", bill: null } : prev));
      setReloadToken((t) => t + 1);
      showToast(t("Payment recorded"), "success");
    } catch (payError) {
      console.error(payError);
      showToast(t("Couldn't record the payment — try again"), "error");
    } finally {
      setSavingBill(false);
    }
  }

  async function confirmDeleteBill() {
    if (!business || !billToDelete || deletingBill) return;
    const bill = billToDelete;
    setDeletingBill(true);

    const { data, error } = await supabase
      .from("supplier_debts")
      .delete()
      .eq("id", bill.id)
      .eq("business_id", business.id)
      .select("id");

    if (error || !data || data.length === 0) {
      console.error(error || "Bill was not deleted");
      setDeletingBill(false);
      setBillToDelete(null);
      showToast(t("Couldn't delete the bill — try again"), "error");
      return;
    }

    setDeletingBill(false);
    setBillToDelete(null);
    await logAudit(business.id, {
      actorName: actorNameFor(business),
      action: "Supplier bill deleted",
      entity: "supplier_debt",
      detail: billsModal?.supplier?.name || "",
    });

    setReloadToken((t) => t + 1);
    showToast(t("Bill deleted"), "success");
  }

  async function confirmDeletePerson() {
    if (!business || !personToDelete || deletingPerson) return;
    const { kind, item } = personToDelete;
    setDeletingPerson(true);

    try {
      if (kind === "customer") {
        const debtsRes = await supabase
          .from("debts")
          .delete()
          .eq("business_id", business.id)
          .eq("customer_id", item.id);
        if (debtsRes.error) throw debtsRes.error;

        const { data, error } = await supabase
          .from("customers")
          .delete()
          .eq("id", item.id)
          .eq("business_id", business.id)
          .select("id");
        if (error || !data || data.length === 0) {
          throw error || new Error("Customer was not deleted");
        }
      } else if (kind === "supplier") {
        const billsRes = await supabase
          .from("supplier_debts")
          .delete()
          .eq("business_id", business.id)
          .eq("supplier_id", item.id);
        if (billsRes.error) throw billsRes.error;

        const { data, error } = await supabase
          .from("suppliers")
          .delete()
          .eq("id", item.id)
          .eq("business_id", business.id)
          .select("id");
        if (error || !data || data.length === 0) {
          throw error || new Error("Supplier was not deleted");
        }
      } else {
        const { data, error } = await supabase
          .from("staff")
          .delete()
          .eq("id", item.id)
          .eq("business_id", business.id)
          .select("id");
        if (error || !data || data.length === 0) {
          throw error || new Error("Staff member was not deleted");
        }
      }

      await deleteAuditEntries(business.id, item.name);
      setPersonToDelete(null);
      setReloadToken((n) => n + 1);
      showToast(t("Deleted"), "success");
    } catch (deleteError) {
      console.error(deleteError);
      showToast(t("Couldn't delete — try again"), "error");
    } finally {
      setDeletingPerson(false);
    }
  }

  // ---- Staff ----

  function openAddStaff() {
    setStaffForm({ mode: "add", id: null, name: "", phone: "", role: "sales" });
  }

  function openEditStaff(member) {
    setStaffForm({
      mode: "edit",
      id: member.id,
      name: member.name || "",
      phone: member.phone || "",
      role: member.role || "sales",
    });
  }

  async function saveStaff() {
    if (!staffForm || !business || savingStaff) return;
    const name = staffForm.name.trim().slice(0, NAME_MAX);
    const phone = staffForm.phone.trim().slice(0, PHONE_MAX);
    if (!name) {
      showToast(t("Enter a name"), "error");
      return;
    }
    if (!STAFF_ROLES.some((r) => r.id === staffForm.role)) {
      showToast(t("Choose a role"), "error");
      return;
    }

    setSavingStaff(true);
    try {
      let error;
      if (staffForm.mode === "add") {
        const result = await supabase.from("staff").insert({
          business_id: business.id,
          name,
          phone: phone || null,
          role: staffForm.role,
        });
        error = result.error;
      } else {
        const result = await supabase
          .from("staff")
          .update({ name, phone: phone || null, role: staffForm.role })
          .eq("id", staffForm.id)
          .eq("business_id", business.id)
          .select("id");
        error = result.error;
        if (!error && (!result.data || result.data.length === 0)) {
          error = new Error("Staff member was not updated");
        }
      }

      if (error) {
        console.error(error);
        showToast(
          isMissingSchemaError(error)
            ? t("Please try again later. If it continues, contact support.")
            : t("Couldn't save — try again"),
          "error",
        );
        return;
      }

      await logAudit(business.id, {
        actorName: actorNameFor(business),
        action: staffForm.mode === "add" ? "Staff added" : "Staff updated",
        entity: "staff",
        detail: `${name} (${roleLabel(staffForm.role)})`,
      });

      setStaffForm(null);
      setReloadToken((t) => t + 1);
      showToast(t("Saved"), "success");
    } catch (staffError) {
      console.error(staffError);
      showToast(t("Couldn't save — try again"), "error");
    } finally {
      setSavingStaff(false);
    }
  }

  async function toggleStaffActive(member) {
    if (!business) return;
    const next = member.is_active === false;
    const { error, data } = await supabase
      .from("staff")
      .update({ is_active: next })
      .eq("id", member.id)
      .eq("business_id", business.id)
      .select("id");

    if (error || !data || data.length === 0) {
      console.error(error || "Staff member was not updated");
      showToast(t("Couldn't update — try again"), "error");
      return;
    }

    await logAudit(business.id, {
      actorName: actorNameFor(business),
      action: next ? "Staff restored" : "Staff archived",
      entity: "staff",
      detail: member.name,
    });

    setReloadToken((t) => t + 1);
    showToast(next ? t("Restore") : t("Archive"), "success");
  }

  // ---- Render guards ----

  if (loading) {
    return (
      <div className="settings">
        <div className="topbar">
          <div className="biz-name">{t("Customers & suppliers")}</div>
        </div>
        <div className="empty-state">{t("Loading...")}</div>
      </div>
    );
  }

  if (!business && businessError) {
    return (
      <div className="settings">
        <div className="topbar">
          <div className="biz-name">{t("Customers & suppliers")}</div>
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
      <div className="settings">
        <div className="topbar">
          <div className="biz-name">{t("Customers & suppliers")}</div>
        </div>
        <div className="empty-state">
          {t("Your business isn't set up yet. Finish setup to manage people.")}
        </div>
      </div>
    );
  }

  const billsForSupplier =
    billsModal && billsModal.supplier
      ? supplierBalances.filter(
          (bill) => bill.supplier_id === billsModal.supplier.id,
        )
      : [];

  return (
    <div className="settings people">
      <div className="topbar">
        <div className="topbar-stack">
          <button type="button" className="back-pill" onClick={onBack}>
            <ChevronRightIcon size={15} />
            {t("Back")}
          </button>
          <div className="biz-name">{t("People")}</div>
        </div>
        <div className="topbar-right">
          <button
            type="button"
            className="text-btn"
            onClick={() => setShowArchived((v) => !v)}
          >
            {showArchived ? t("Hide archived") : t("Show archived")}
          </button>
        </div>
      </div>

      <div className="toggle-group" role="group" aria-label={t("People")}>
        <button
          type="button"
          className={`toggle-btn ${tab === "customers" ? "on sale" : ""}`}
          onClick={() => setTab("customers")}
          aria-pressed={tab === "customers"}
        >
          {t("Customers")}
        </button>
        <button
          type="button"
          className={`toggle-btn ${tab === "suppliers" ? "on sale" : ""}`}
          onClick={() => setTab("suppliers")}
          aria-pressed={tab === "suppliers"}
        >
          {t("Suppliers")}
        </button>
        <button
          type="button"
          className={`toggle-btn ${tab === "staff" ? "on sale" : ""}`}
          onClick={() => setTab("staff")}
          aria-pressed={tab === "staff"}
        >
          {t("Staff")}
        </button>
      </div>

      {isLoading && <div className="empty-state">{t("Loading...")}</div>}

      {!isLoading && loadError && (
        <div className="inline-error" role="alert">
          {loadError}
          <button
            type="button"
            className="text-btn"
            onClick={() => setReloadToken((t) => t + 1)}
          >
            {t("Try again")}
          </button>
        </div>
      )}

      {!isLoading && !loadError && tab === "customers" && (
        <>
          <div className="section-head">
            <h3>{t("Customers")}</h3>
          </div>
          <p className="debt-note">
            {t(
              "Customers with unpaid debts appear in Debts. Archive hides a customer without deleting old debts. Delete removes the customer, their debts and related activity.",
            )}
          </p>
          {visibleCustomers.length === 0 && (
            <div className="empty-state">
              {t("No customers yet. Tap + to add one.")}
            </div>
          )}
          <div className="list">
            {visibleCustomers.map((customer) => {
              const owed = owedByCustomer.get(customer.id) || 0;
              const archived = customer.is_active === false;
              return (
                <div key={customer.id} className="person-item">
                  <div className="person-main">
                    <div className="debt-customer">
                      {customer.name}
                      {archived && (
                        <span className="archived-tag">{t("Archived")}</span>
                      )}
                    </div>
                    <div className="debt-sub">
                      {customer.phone || t("No phone")}
                      {owed > 0
                        ? " · " + t("Owed {amount}", { amount: formatTZS(owed) })
                        : ""}
                    </div>
                    {customer.note && (
                      <div className="debt-sub">{customer.note}</div>
                    )}
                  </div>
                  <div className="debt-actions">
                    {owed > 0 && !archived && (
                      <button
                        type="button"
                        className="debt-btn"
                        onClick={() =>
                          sendContactReminder(customer, owed, "customer")
                        }
                      >
                        {t("WhatsApp reminder")}
                      </button>
                    )}
                    <button
                      type="button"
                      className="debt-btn"
                      onClick={() => openEditContact("customer", customer)}
                    >
                      {t("Edit")}
                    </button>
                    <button
                      type="button"
                      className={`debt-btn ${archived ? "" : "danger"}`}
                      onClick={() => toggleContactActive("customer", customer)}
                    >
                      {archived ? t("Restore") : t("Archive")}
                    </button>
                    <button
                      type="button"
                      className="debt-btn danger"
                      onClick={() =>
                        setPersonToDelete({ kind: "customer", item: customer })
                      }
                    >
                      {t("Delete")}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {!isLoading && !loadError && tab === "suppliers" && (
        <>
          <div className="section-head">
            <h3>{t("Suppliers")}</h3>
          </div>
          <p className="debt-note">
            {t(
              "Bills you owe suppliers are tracked here only — they never change your sales or expense totals.",
            )}
          </p>
          {visibleSuppliers.length === 0 && (
            <div className="empty-state">
              {t("No suppliers yet. Tap + to add one.")}
            </div>
          )}
          <div className="list">
            {visibleSuppliers.map((supplier) => {
              const owed = owedToSupplier.get(supplier.id) || 0;
              const archived = supplier.is_active === false;
              return (
                <div key={supplier.id} className="person-item">
                  <div className="person-main">
                    <div className="debt-customer">
                      {supplier.name}
                      {archived && (
                        <span className="archived-tag">{t("Archived")}</span>
                      )}
                    </div>
                    <div className="debt-sub">
                      {supplier.phone || t("No phone")}
                      {owed > 0
                        ? " · " +
                          t("You owe {amount}", { amount: formatTZS(owed) })
                        : ""}
                    </div>
                    {supplier.note && (
                      <div className="debt-sub">{supplier.note}</div>
                    )}
                  </div>
                  <div className="debt-actions">
                    <button
                      type="button"
                      className="debt-btn primary"
                      onClick={() => openBills(supplier)}
                    >
                      {t("Bills")}
                    </button>
                    {owed > 0 && !archived && (
                      <button
                        type="button"
                        className="debt-btn"
                        onClick={() =>
                          sendContactReminder(supplier, owed, "supplier")
                        }
                      >
                        {t("WhatsApp")}
                      </button>
                    )}
                    <button
                      type="button"
                      className="debt-btn"
                      onClick={() => openEditContact("supplier", supplier)}
                    >
                      {t("Edit")}
                    </button>
                    <button
                      type="button"
                      className={`debt-btn ${archived ? "" : "danger"}`}
                      onClick={() => toggleContactActive("supplier", supplier)}
                    >
                      {archived ? t("Restore") : t("Archive")}
                    </button>
                    <button
                      type="button"
                      className="debt-btn danger"
                      onClick={() =>
                        setPersonToDelete({ kind: "supplier", item: supplier })
                      }
                    >
                      {t("Delete")}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {!isLoading && !loadError && tab === "staff" && (
        <>
          <div className="section-head">
            <h3>{t("Staff")}</h3>
          </div>
          <p className="debt-note">
            {t(
              "Keep a list of your team and their roles. This roster is for your records; it does not create login accounts.",
            )}
          </p>
          {visibleStaff.length === 0 && (
            <div className="empty-state">
              {t("No staff yet. Tap + to add a team member.")}
            </div>
          )}
          <div className="list">
            {visibleStaff.map((member) => {
              const archived = member.is_active === false;
              return (
                <div key={member.id} className="person-item">
                  <div className="person-main">
                    <div className="debt-customer">
                      {member.name}
                      {archived && (
                        <span className="archived-tag">{t("Archived")}</span>
                      )}
                    </div>
                    <div className="debt-sub">
                      {t(roleLabel(member.role))}
                      {member.phone ? " · " + member.phone : ""}
                    </div>
                  </div>
                  <div className="debt-actions">
                    <button
                      type="button"
                      className="debt-btn"
                      onClick={() => openEditStaff(member)}
                    >
                      {t("Edit")}
                    </button>
                    <button
                      type="button"
                      className={`debt-btn ${archived ? "" : "danger"}`}
                      onClick={() => toggleStaffActive(member)}
                    >
                      {archived ? t("Restore") : t("Archive")}
                    </button>
                    <button
                      type="button"
                      className="debt-btn danger"
                      onClick={() =>
                        setPersonToDelete({ kind: "staff", item: member })
                      }
                    >
                      {t("Delete")}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      <button
        type="button"
        className="fab"
        onClick={() => {
          if (tab === "customers") openAddContact("customer");
          else if (tab === "suppliers") openAddContact("supplier");
          else openAddStaff();
        }}
        aria-label={
          tab === "customers"
            ? t("Add a customer")
            : tab === "suppliers"
              ? t("Add a supplier")
              : t("Add a staff member")
        }
      >
        <PlusIcon />
      </button>

      {contactForm && (
        <div className="modal-overlay" onClick={() => setContactForm(null)}>
          <div
            className="panel modal-card debt-modal"
            role="dialog"
            aria-modal="true"
            aria-label={
              contactForm.type === "customer"
                ? t("Customer details")
                : t("Supplier details")
            }
            onClick={(e) => e.stopPropagation()}
          >
            <h3>
              {contactForm.mode === "add"
                ? contactForm.type === "customer"
                  ? t("Add customer")
                  : t("Add supplier")
                : contactForm.type === "customer"
                  ? t("Edit customer")
                  : t("Edit supplier")}
            </h3>
            <label className="field-label" htmlFor="contact-name">
              {t("Name")}
            </label>
            <input
              id="contact-name"
              className="modal-input"
              placeholder={t("Name")}
              maxLength={NAME_MAX}
              value={contactForm.name}
              onChange={(e) =>
                setContactForm({ ...contactForm, name: e.target.value })
              }
            />
            <label className="field-label" htmlFor="contact-phone">
              {t("Phone (optional)")}
            </label>
            <input
              id="contact-phone"
              className="modal-input"
              type="tel"
              placeholder={t("Phone (optional)")}
              maxLength={PHONE_MAX}
              value={contactForm.phone}
              onChange={(e) =>
                setContactForm({ ...contactForm, phone: e.target.value })
              }
            />
            <label className="field-label" htmlFor="contact-note">
              {t("Note (optional)")}
            </label>
            <input
              id="contact-note"
              className="modal-input"
              placeholder={t("Note (optional)")}
              maxLength={NOTE_MAX}
              value={contactForm.note}
              onChange={(e) =>
                setContactForm({ ...contactForm, note: e.target.value })
              }
            />
            <button
              type="button"
              className="big-btn"
              disabled={!contactForm.name.trim() || savingContact}
              onClick={saveContact}
            >
              {savingContact ? t("Saving...") : t("Save")}
            </button>
            <button
              type="button"
              className="cancel-btn"
              onClick={() => setContactForm(null)}
            >
              {t("Cancel")}
            </button>
          </div>
        </div>
      )}

      {staffForm && (
        <div className="modal-overlay" onClick={() => setStaffForm(null)}>
          <div
            className="panel modal-card debt-modal"
            role="dialog"
            aria-modal="true"
            aria-label={t("Staff member")}
            onClick={(e) => e.stopPropagation()}
          >
            <h3>
              {staffForm.mode === "add"
                ? t("Add staff member")
                : t("Edit staff member")}
            </h3>
            <label className="field-label" htmlFor="staff-name">
              {t("Name")}
            </label>
            <input
              id="staff-name"
              className="modal-input"
              placeholder={t("Name")}
              maxLength={NAME_MAX}
              value={staffForm.name}
              onChange={(e) =>
                setStaffForm({ ...staffForm, name: e.target.value })
              }
            />
            <label className="field-label" htmlFor="staff-phone">
              {t("Phone (optional)")}
            </label>
            <input
              id="staff-phone"
              className="modal-input"
              type="tel"
              placeholder={t("Phone (optional)")}
              maxLength={PHONE_MAX}
              value={staffForm.phone}
              onChange={(e) =>
                setStaffForm({ ...staffForm, phone: e.target.value })
              }
            />
            <label className="field-label" htmlFor="staff-role">
              {t("Role")}
            </label>
            <select
              id="staff-role"
              className="modal-input"
              value={staffForm.role}
              onChange={(e) =>
                setStaffForm({ ...staffForm, role: e.target.value })
              }
            >
              {STAFF_ROLES.map((role) => (
                <option key={role.id} value={role.id}>
                  {t(role.label)}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="big-btn"
              disabled={!staffForm.name.trim() || savingStaff}
              onClick={saveStaff}
            >
              {savingStaff ? t("Saving...") : t("Save")}
            </button>
            <button
              type="button"
              className="cancel-btn"
              onClick={() => setStaffForm(null)}
            >
              {t("Cancel")}
            </button>
          </div>
        </div>
      )}

      {billsModal && (
        <div className="modal-overlay" onClick={() => setBillsModal(null)}>
          <div
            className="panel modal-card debt-modal"
            role="dialog"
            aria-modal="true"
            aria-label={t("Supplier bills")}
            onClick={(e) => e.stopPropagation()}
          >
            <h3>
              {billsModal.supplier.name} {t("— bills")}
            </h3>

            {billsModal.mode === "list" && (
              <>
                {billsForSupplier.length === 0 && (
                  <p className="debt-sub">
                    {t("No bills recorded for this supplier.")}
                  </p>
                )}
                {billsForSupplier.map((bill) => (
                  <div key={bill.id} className="bill-row">
                    <div className="bill-main">
                      <div className="debt-sub strong">
                        {formatTZS(bill.principal_amount)}
                        <span className={"status-pill status-" + bill.status}>
                          {bill.status === "overdue" && (
                            <AlertIcon size={11} className="inline-icon" />
                          )}
                          {t(STATUS_LABEL[bill.status] || bill.status)}
                        </span>
                      </div>
                      <div className="debt-sub">
                        {t("Paid {amount} · Balance {balance}", {
                          amount: formatTZS(bill.paid_amount),
                          balance: formatTZS(bill.balance),
                        })}
                      </div>
                      <div className="debt-sub">
                        {bill.description ? bill.description + " · " : ""}
                        {bill.due_date
                          ? t("Due {date}", { date: formatDate(bill.due_date) })
                          : t("No due date")}
                      </div>
                    </div>
                    <div className="debt-actions">
                      {bill.status !== "paid" && (
                        <button
                          type="button"
                          className="debt-btn primary"
                          onClick={() => openPayBill(bill)}
                        >
                          {t("Record payment")}
                        </button>
                      )}
                      <button
                        type="button"
                        className="debt-btn danger"
                        onClick={() => setBillToDelete(bill)}
                      >
                        {t("Delete")}
                      </button>
                    </div>
                  </div>
                ))}
                <div className="debt-modal-actions">
                  <button
                    type="button"
                    className="debt-btn"
                    onClick={() => setBillsModal(null)}
                  >
                    {t("Close")}
                  </button>
                  <button
                    type="button"
                    className="debt-btn primary"
                    onClick={openAddBill}
                  >
                    {t("Add bill")}
                  </button>
                </div>
              </>
            )}

            {billsModal.mode === "add" && (
              <>
                <label className="field-label" htmlFor="bill-amount">
                  {t("Amount owed (TZS)")}
                </label>
                <input
                  id="bill-amount"
                  className="modal-input"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  placeholder={t("Amount owed (TZS)")}
                  value={billsModal.amount}
                  onChange={(e) =>
                    setBillsModal({ ...billsModal, amount: e.target.value })
                  }
                />
                <label className="field-label" htmlFor="bill-desc">
                  {t("Reason or reference (optional)")}
                </label>
                <input
                  id="bill-desc"
                  className="modal-input"
                  placeholder={t("Reason or reference (optional)")}
                  maxLength={NOTE_MAX}
                  value={billsModal.description}
                  onChange={(e) =>
                    setBillsModal({ ...billsModal, description: e.target.value })
                  }
                />
                <label className="field-label" htmlFor="bill-due">
                  {t("Due date (optional)")}
                </label>
                <input
                  id="bill-due"
                  className="modal-input"
                  type="date"
                  value={billsModal.dueDate}
                  onChange={(e) =>
                    setBillsModal({ ...billsModal, dueDate: e.target.value })
                  }
                />
                <button
                  type="button"
                  className="big-btn"
                  disabled={
                    parsePositiveAmount(billsModal.amount) === null || savingBill
                  }
                  onClick={saveBill}
                >
                  {savingBill ? t("Saving...") : t("Save bill")}
                </button>
                <button
                  type="button"
                  className="cancel-btn"
                  onClick={() =>
                    setBillsModal({ ...billsModal, mode: "list" })
                  }
                >
                  {t("Back")}
                </button>
              </>
            )}

            {billsModal.mode === "pay" && billsModal.bill && (
              <>
                <p className="debt-sub">
                  {t("Still owes {balance} of {principal}.", {
                    balance: formatTZS(billsModal.bill.balance),
                    principal: formatTZS(billsModal.bill.principal_amount),
                  })}
                </p>
                <label className="field-label" htmlFor="bill-pay-amount">
                  {t("Amount paid (TZS)")}
                </label>
                <input
                  id="bill-pay-amount"
                  className="modal-input"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={billsModal.payAmount}
                  onChange={(e) =>
                    setBillsModal({ ...billsModal, payAmount: e.target.value })
                  }
                />
                <label className="field-label" htmlFor="bill-pay-method">
                  {t("Payment method")}
                </label>
                <select
                  id="bill-pay-method"
                  className="modal-input"
                  value={billsModal.payMethod}
                  onChange={(e) =>
                    setBillsModal({ ...billsModal, payMethod: e.target.value })
                  }
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {t(m.label)}
                    </option>
                  ))}
                </select>
                <label className="field-label" htmlFor="bill-pay-date">
                  {t("Date paid")}
                </label>
                <input
                  id="bill-pay-date"
                  className="modal-input"
                  type="date"
                  value={billsModal.payDate}
                  onChange={(e) =>
                    setBillsModal({ ...billsModal, payDate: e.target.value })
                  }
                />
                <label className="field-label" htmlFor="bill-pay-note">
                  {t("Note (optional)")}
                </label>
                <input
                  id="bill-pay-note"
                  className="modal-input"
                  placeholder={t("Note (optional)")}
                  maxLength={NOTE_MAX}
                  value={billsModal.payNote}
                  onChange={(e) =>
                    setBillsModal({ ...billsModal, payNote: e.target.value })
                  }
                />
                <p className="debt-sub">
                  {t("Method:")} {t(paymentMethodLabel(billsModal.payMethod))}
                </p>
                <button
                  type="button"
                  className="big-btn"
                  disabled={
                    parsePositiveAmount(billsModal.payAmount) === null ||
                    savingBill
                  }
                  onClick={saveBillPayment}
                >
                  {savingBill ? t("Saving...") : t("Save payment")}
                </button>
                <button
                  type="button"
                  className="cancel-btn"
                  onClick={() =>
                    setBillsModal({
                      ...billsModal,
                      mode: "list",
                      bill: null,
                    })
                  }
                >
                  {t("Back")}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(personToDelete)}
        title={t("Delete")}
        message={
          personToDelete
            ? personToDelete.kind === "staff"
              ? t('Delete "{name}" permanently? This cannot be undone.', {
                  name: personToDelete.item.name,
                })
              : personToDelete.kind === "customer"
                ? t(
                    'Delete "{name}" permanently? Their debts and related activity entries will be deleted too. This cannot be undone.',
                    { name: personToDelete.item.name },
                  )
                : t(
                    'Delete "{name}" permanently? Their bills and related activity entries will be deleted too. This cannot be undone.',
                    { name: personToDelete.item.name },
                  )
            : ""
        }
        confirmLabel={t("Delete")}
        busy={deletingPerson}
        onConfirm={confirmDeletePerson}
        onCancel={() => {
          if (!deletingPerson) setPersonToDelete(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(billToDelete)}
        title={t("Delete")}
        message={t(
          "Delete this supplier bill? Its payment history will be deleted too, and this cannot be undone.",
        )}
        confirmLabel={t("Delete")}
        busy={deletingBill}
        onConfirm={confirmDeleteBill}
        onCancel={() => setBillToDelete(null)}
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

export default People;
