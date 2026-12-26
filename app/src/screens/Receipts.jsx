import { useState, useEffect } from "react";
import { supabase } from "../supabaseClient";
import { useAppData } from "../context/AppDataContext";
import {
  formatDateInLang,
  formatDateTimeInLang,
  receiptNumber,
  invoiceNumber,
  parsePositiveAmount,
  parsePositiveInteger,
  isMissingSchemaError,
} from "../utils";
import { paymentMethodLabel } from "../paymentMethods";
import { shareText } from "../share";
import { logAudit, actorNameFor } from "../audit";
import { useI18n, useT } from "../i18n";
import { readCache, writeCache } from "../cache";
import ConfirmDialog from "../components/ConfirmDialog";

function formatMoney(value) {
  return Number(value || 0).toLocaleString();
}

function saleItemName(sale, t) {
  return sale.item_name || sale.products?.name || (t ? t("Sale") : "Sale");
}

function saleUnitPrice(sale) {
  return sale.unit_price ?? sale.products?.price;
}

function saleQtyText(sale, t) {
  const qty = sale.quantity || 1;
  return sale.unit ? qty + " " + (t ? t(sale.unit) : sale.unit) : String(qty);
}

function invoiceItems(invoice) {
  const items = Array.isArray(invoice?.invoice_items)
    ? invoice.invoice_items
    : [];
  return items.map((item) => ({
    ...item,
    line_total: Number(item.quantity) * Number(item.unit_price),
  }));
}

function invoiceTotal(invoice) {
  return invoiceItems(invoice).reduce((sum, item) => sum + item.line_total, 0);
}

function emptyInvoiceForm() {
  return {
    customerName: "",
    customerPhone: "",
    dueDate: "",
    note: "",
    items: [{ description: "", quantity: "1", unitPrice: "" }],
    saving: false,
  };
}

function Receipts() {
  const { business, loading, error: businessError, refreshBusiness } = useAppData();
  const { lang } = useI18n();
  const t = useT();
  const [view, setView] = useState("receipts");
  const [sales, setSales] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadToken, setReloadToken] = useState(0);
  const [selected, setSelected] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [invoicesLoading, setInvoicesLoading] = useState(false);
  const [invoicesError, setInvoicesError] = useState("");
  const [invoiceReload, setInvoiceReload] = useState(0);
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [invoiceForm, setInvoiceForm] = useState(null);
  const [invoiceToDelete, setInvoiceToDelete] = useState(null);
  const [deletingInvoice, setDeletingInvoice] = useState(false);
  const [toast, setToast] = useState(null);

  function showToast(message, type) {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  }

  useEffect(() => {
    if (!business) return;
    let cancelled = false;

    async function loadSales() {
      setIsLoading(true);
      const cached = readCache(business.id, "receipts_sales", null);
      try {
        const { data, error } = await supabase
          .from("transactions")
          .select("*, products(name, price)")
          .eq("business_id", business.id)
          .eq("type", "sale")
          .order("created_at", { ascending: false })
          .limit(100);

        if (cancelled) return;

        if (error) {
          console.error(error);
          if (cached && Array.isArray(cached)) {
            setSales(cached);
            setLoadError("");
          } else {
            setLoadError(
              t("Couldn't load sales. Check your connection and try again."),
            );
          }
        } else {
          setSales(data || []);
          writeCache(business.id, "receipts_sales", data || []);
          setLoadError("");
        }
      } catch (error) {
        console.error(error);
        if (cancelled) return;
        if (cached && Array.isArray(cached)) {
          setSales(cached);
          setLoadError("");
        } else {
          setLoadError(
            t("Couldn't load sales. Check your connection and try again."),
          );
        }
      }
      setIsLoading(false);
    }

    loadSales();
    return () => {
      cancelled = true;
    };
  }, [business, reloadToken, t]);

  useEffect(() => {
    if (!business) return;
    let cancelled = false;

    async function loadInvoices() {
      setInvoicesLoading(true);
      const cached = readCache(business.id, "receipts_invoices", null);
      try {
        const { data, error } = await supabase
          .from("invoices")
          .select("*, invoice_items(*)")
          .eq("business_id", business.id)
          .order("created_at", { ascending: false })
          .limit(100);

        if (cancelled) return;

        if (error) {
          if (!isMissingSchemaError(error)) console.error(error);
          if (cached && Array.isArray(cached) && !isMissingSchemaError(error)) {
            setInvoices(cached);
            setInvoicesError("");
          } else {
            setInvoicesError(
              isMissingSchemaError(error)
                ? t("Invoices could not load right now. Please try again later.")
                : t("Couldn't load invoices. Check your connection and try again."),
            );
          }
        } else {
          setInvoices(data || []);
          writeCache(business.id, "receipts_invoices", data || []);
          setInvoicesError("");
        }
      } catch (error) {
        console.error(error);
        if (cancelled) return;
        if (cached && Array.isArray(cached)) {
          setInvoices(cached);
          setInvoicesError("");
        } else {
          setInvoicesError(
            t("Couldn't load invoices. Check your connection and try again."),
          );
        }
      }
      setInvoicesLoading(false);
    }

    loadInvoices();
    return () => {
      cancelled = true;
    };
  }, [business, invoiceReload, t]);

  async function shareReceipt(sale) {
    const itemName = saleItemName(sale, t);
    const lines = [
      (business?.name || t("Business")) +
        " — " +
        t("Receipt {number}", { number: receiptNumber(sale) }),
      itemName + " x " + saleQtyText(sale, t) + " — TZS " + formatMoney(sale.amount),
      sale.payment_method
        ? t("Payment: {method}", {
            method: t(paymentMethodLabel(sale.payment_method)),
          })
        : "",
      t("Date: {date}", {
        date: formatDateTimeInLang(sale.created_at, lang),
      }),
      t("Thank you for your business."),
    ].filter(Boolean);
    const result = await shareText({
      title: t("Receipt {number}", { number: receiptNumber(sale) }),
      text: lines.join("\n"),
    });
    if (result === "copied") {
      showToast(t("Copied — paste it anywhere"), "success");
    } else if (result === "failed") {
      showToast(t("Couldn't share — try again"), "error");
    }
  }

  async function shareInvoice(invoice) {
    const lines = [
      (business?.name || t("Business")) +
        " — " +
        t("Invoice {number}", { number: invoice.invoice_number }),
      t("Bill to: {name}", { name: invoice.customer_name }),
      invoice.due_date
        ? t("Due: {date}", {
            date: formatDateInLang(invoice.due_date, lang),
          })
        : "",
    ].filter(Boolean);
    invoiceItems(invoice).forEach((item) => {
      lines.push(
        item.description +
          " x " +
          item.quantity +
          " — TZS " +
          formatMoney(item.line_total),
      );
    });
    lines.push(t("Total: TZS {amount}", { amount: formatMoney(invoiceTotal(invoice)) }));
    if (invoice.note) lines.push(t("Note: {note}", { note: invoice.note }));
    const result = await shareText({
      title: t("Invoice {number}", { number: invoice.invoice_number }),
      text: lines.join("\n"),
    });
    if (result === "copied") {
      showToast(t("Copied — paste it anywhere"), "success");
    } else if (result === "failed") {
      showToast(t("Couldn't share — try again"), "error");
    }
  }

  // Print in a hidden frame on this page, so the print dialog opens right
  // here instead of sending the user to a new tab.
  function createPrintFrame() {
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    frame.style.position = "fixed";
    frame.style.left = "-10000px";
    frame.style.top = "0";
    frame.style.width = "420px";
    frame.style.height = "800px";
    frame.style.border = "0";
    document.body.appendChild(frame);
    const doc = frame.contentDocument;
    doc.open();
    doc.write("<!DOCTYPE html><html><head></head><body></body></html>");
    doc.close();
    return { frame, doc, win: frame.contentWindow };
  }

  function finishPrint(frame, win) {
    let removed = false;
    const cleanup = () => {
      if (removed) return;
      removed = true;
      setTimeout(() => frame.remove(), 400);
    };
    try {
      win.addEventListener("afterprint", cleanup, { once: true });
    } catch (error) {
      console.error(error);
    }
    win.focus();
    // Wait for the hidden frame to lay out its content before printing. A
    // zero-size frame can print a blank page on some Chrome versions.
    const start = () => {
      setTimeout(() => {
        win.print();
        // Safety cleanup in case afterprint never fires on this browser.
        setTimeout(cleanup, 60000);
      }, 350);
    };
    try {
      const printDoc = win.document;
      if (printDoc.fonts && printDoc.fonts.ready) {
        printDoc.fonts.ready.then(start, start);
      } else {
        start();
      }
    } catch (error) {
      console.error(error);
      start();
    }
  }

  // Build the print document with DOM nodes and textContent, so a product or
  // business name can never become HTML/script inside the receipt. Every label
  // and date follows the app language.
  function openPrint(sale) {
    const { frame, doc, win } = createPrintFrame();
    doc.head.replaceChildren();
    doc.body.replaceChildren();
    doc.title = t("Receipt") + " " + receiptNumber(sale);
    doc.documentElement.lang = lang === "sw" ? "sw" : "en";

    const style = doc.createElement("style");
    style.textContent = `
      * { box-sizing: border-box; }
      @page { size: auto; margin: 0; }
      html, body { background: #fff; }
      body { font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; margin: 0; padding: 24px 16px; color: #111; background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .sheet { width: 100%; max-width: 420px; margin: 0 auto; }
      .head { text-align: center; padding-bottom: 14px; border-bottom: 1px dashed #9a9a9a; }
      .brand { font-size: 22px; font-weight: 800; line-height: 1.25; margin: 0; overflow-wrap: anywhere; }
      .sub { font-size: 12px; color: #555; margin-top: 3px; overflow-wrap: anywhere; }
      .title { text-align: center; margin: 16px 0 2px; font-size: 13px; font-weight: 800; letter-spacing: 0.16em; text-transform: uppercase; }
      .number { text-align: center; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; color: #333; margin-bottom: 14px; overflow-wrap: anywhere; }
      .meta { display: flex; justify-content: space-between; gap: 16px; font-size: 13px; padding: 4px 0; }
      .meta .k { color: #555; }
      .meta .v { font-weight: 600; text-align: right; overflow-wrap: anywhere; }
      .rule { border: none; border-top: 1px dashed #9a9a9a; margin: 12px 0; }
      table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
      th { text-align: left; font-size: 10.5px; letter-spacing: 0.06em; text-transform: uppercase; color: #555; padding: 0 0 6px; border-bottom: 1px solid #111; }
      td { padding: 9px 0; border-bottom: 1px solid #e3e3e3; vertical-align: top; }
      .num { text-align: right; white-space: nowrap; }
      .item-name { font-weight: 700; overflow-wrap: anywhere; }
      .item-sub { font-size: 11.5px; color: #555; margin-top: 2px; }
      .total { display: flex; justify-content: space-between; gap: 16px; align-items: baseline; margin-top: 12px; padding: 10px 0 2px; border-top: 2px solid #111; font-size: 18px; font-weight: 800; }
      .footer { margin-top: 22px; padding-top: 12px; border-top: 1px dashed #9a9a9a; text-align: center; font-size: 11.5px; color: #555; line-height: 1.7; }
      .footer div { margin: 0; }
      @media print {
        html, body { width: 100%; }
        body { padding: 10mm 9mm; }
        .sheet { max-width: 100%; margin: 0; }
        .head, .meta, table, .total, .footer, tr { break-inside: avoid; page-break-inside: avoid; }
        thead { display: table-header-group; }
      }
    `;
    doc.head.appendChild(style);

    const el = (tag, className, text) => {
      const node = doc.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };

    const sheet = el("div", "sheet");

    const head = el("div", "head");
    head.appendChild(el("h1", "brand", business?.name || t("Business")));
    if (business?.business_type) {
      head.appendChild(el("div", "sub", t(business.business_type)));
    }
    sheet.appendChild(head);

    sheet.appendChild(el("div", "title", t("Receipt")));
    sheet.appendChild(el("div", "number", receiptNumber(sale)));

    const addMeta = (label, value) => {
      const row = el("div", "meta");
      row.appendChild(el("span", "k", label));
      row.appendChild(el("span", "v", value));
      sheet.appendChild(row);
    };
    addMeta(t("Date"), formatDateTimeInLang(sale.created_at, lang));
    if (sale.payment_method) {
      addMeta(t("Payment"), t(paymentMethodLabel(sale.payment_method)));
    }

    sheet.appendChild(el("hr", "rule"));

    const itemName = saleItemName(sale, t);
    const unitPrice = saleUnitPrice(sale);
    const total = sale.amount;

    const table = el("table");
    const thead = el("thead");
    const headRow = el("tr");
    headRow.appendChild(el("th", "", t("Item")));
    headRow.appendChild(el("th", "num", t("Qty")));
    headRow.appendChild(el("th", "num", t("Amount (TZS)")));
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = el("tbody");
    const itemRow = el("tr");
    const itemCell = el("td");
    itemCell.appendChild(el("div", "item-name", itemName));
    if (Number(unitPrice) > 0) {
      itemCell.appendChild(
        el(
          "div",
          "item-sub",
          t("Unit price") +
            ": TZS " +
            formatMoney(unitPrice) +
            (sale.unit ? " / " + t(sale.unit) : ""),
        ),
      );
    }
    itemRow.appendChild(itemCell);
    itemRow.appendChild(el("td", "num", saleQtyText(sale, t)));
    itemRow.appendChild(el("td", "num", formatMoney(total)));
    tbody.appendChild(itemRow);
    table.appendChild(tbody);
    sheet.appendChild(table);

    const totalRow = el("div", "total");
    totalRow.appendChild(el("span", "", t("Total")));
    totalRow.appendChild(el("span", "", "TZS " + formatMoney(total)));
    sheet.appendChild(totalRow);

    const footer = el("div", "footer");
    footer.appendChild(el("div", "", t("Thank you for your business.")));
    if (business?.owner_name) {
      footer.appendChild(
        el("div", "", t("Served by {name}", { name: business.owner_name })),
      );
    }
    footer.appendChild(
      el("div", "", t("Generated by BizDash · bizdash.braxcode.com")),
    );
    sheet.appendChild(footer);

    doc.body.appendChild(sheet);
    finishPrint(frame, win);
  }

  function openPrintInvoice(invoice) {
    const { frame, doc, win } = createPrintFrame();
    doc.head.replaceChildren();
    doc.body.replaceChildren();
    doc.title = t("Invoice") + " " + invoice.invoice_number;
    doc.documentElement.lang = lang === "sw" ? "sw" : "en";

    const style = doc.createElement("style");
    style.textContent = `
      @page { size: auto; margin: 0; }
      html, body { background: #fff; }
      body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; margin: 0; padding: 28px; color: #111; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      h1 { font-size: 22px; margin: 0; letter-spacing: 0.04em; }
      .muted { color: #555; font-size: 12px; }
      .head { display: flex; justify-content: space-between; gap: 16px; align-items: flex-start; }
      .right { text-align: right; }
      table { width: 100%; border-collapse: collapse; margin-top: 18px; font-size: 14px; }
      th, td { text-align: left; padding: 8px 6px; border-bottom: 1px solid #ddd; }
      th { font-size: 11px; text-transform: uppercase; color: #555; }
      td.num, th.num { text-align: right; white-space: nowrap; }
      .total-row td { font-weight: 700; font-size: 16px; border-bottom: none; padding-top: 12px; }
      .footer { margin-top: 24px; font-size: 11px; color: #555; text-align: center; }
      @media print {
        body { padding: 10mm 9mm; }
        .head, tr, .footer { break-inside: avoid; page-break-inside: avoid; }
        thead { display: table-header-group; }
      }
    `;
    doc.head.appendChild(style);

    const el = (tag, className, text) => {
      const node = doc.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };

    const head = el("div", "head");
    const brand = el("div");
    brand.appendChild(el("h1", "", business?.name || t("Business")));
    if (business?.business_type) {
      brand.appendChild(el("div", "muted", t(business.business_type)));
    }
    if (business?.owner_name) {
      brand.appendChild(el("div", "muted", business.owner_name));
    }
    head.appendChild(brand);

    const meta = el("div", "right");
    meta.appendChild(el("h1", "", t("INVOICE")));
    meta.appendChild(el("div", "muted", invoice.invoice_number));
    meta.appendChild(
      el(
        "div",
        "muted",
        t("Date: {date}", {
          date: formatDateInLang(invoice.created_at, lang),
        }),
      ),
    );
    if (invoice.due_date) {
      meta.appendChild(
        el("div", "muted", t("Due: {date}", {
          date: formatDateInLang(invoice.due_date, lang),
        })),
      );
    }
    head.appendChild(meta);
    doc.body.appendChild(head);

    const billTo = el("div");
    billTo.style.marginTop = "18px";
    billTo.appendChild(el("div", "muted", t("BILL TO")));
    billTo.appendChild(el("strong", "", invoice.customer_name));
    if (invoice.customer_phone) {
      billTo.appendChild(el("div", "muted", invoice.customer_phone));
    }
    doc.body.appendChild(billTo);

    const table = el("table");
    const thead = el("thead");
    const headRow = el("tr");
    headRow.appendChild(el("th", "", t("Description")));
    headRow.appendChild(el("th", "num", t("Qty")));
    headRow.appendChild(el("th", "num", t("Unit price (TZS)")));
    headRow.appendChild(el("th", "num", t("Amount (TZS)")));
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = el("tbody");
    invoiceItems(invoice).forEach((item) => {
      const row = el("tr");
      row.appendChild(el("td", "", item.description));
      row.appendChild(el("td", "num", String(item.quantity)));
      row.appendChild(el("td", "num", formatMoney(item.unit_price)));
      row.appendChild(el("td", "num", formatMoney(item.line_total)));
      tbody.appendChild(row);
    });
    const totalRow = el("tr", "total-row");
    const totalCell = el("td", "", t("Total"));
    totalCell.colSpan = 3;
    totalRow.appendChild(totalCell);
    totalRow.appendChild(
      el("td", "num", "TZS " + formatMoney(invoiceTotal(invoice))),
    );
    tbody.appendChild(totalRow);
    table.appendChild(tbody);
    doc.body.appendChild(table);

    if (invoice.note) {
      const note = el("div", "muted");
      note.style.marginTop = "14px";
      note.textContent = t("Note: {note}", { note: invoice.note });
      doc.body.appendChild(note);
    }

    const footer = el("div", "footer");
    footer.textContent = t(
      "Generated by BizDash · bizdash.braxcode.com",
    );
    doc.body.appendChild(footer);

    finishPrint(frame, win);
  }

  function updateFormItem(index, field, value) {
    setInvoiceForm((prev) => {
      if (!prev) return prev;
      const items = prev.items.map((item, i) =>
        i === index ? { ...item, [field]: value } : item,
      );
      return { ...prev, items };
    });
  }

  function addFormItem() {
    setInvoiceForm((prev) =>
      prev
        ? {
            ...prev,
            items: [...prev.items, { description: "", quantity: "1", unitPrice: "" }],
          }
        : prev,
    );
  }

  function removeFormItem(index) {
    setInvoiceForm((prev) =>
      prev && prev.items.length > 1
        ? { ...prev, items: prev.items.filter((_, i) => i !== index) }
        : prev,
    );
  }

  async function saveInvoice() {
    if (!invoiceForm || !business || invoiceForm.saving) return;
    const customerName = invoiceForm.customerName.trim().slice(0, 120);
    if (!customerName) {
      showToast(t("Enter the customer's name"), "error");
      return;
    }
    if (
      invoiceForm.dueDate &&
      !/^\d{4}-\d{2}-\d{2}$/.test(invoiceForm.dueDate)
    ) {
      showToast(t("Choose a valid due date"), "error");
      return;
    }

    const lines = [];
    for (let i = 0; i < invoiceForm.items.length; i += 1) {
      const raw = invoiceForm.items[i];
      const description = raw.description.trim().slice(0, 200);
      const quantity = parsePositiveInteger(raw.quantity);
      const price = parsePositiveAmount(raw.unitPrice);
      if (!description) {
        showToast(t("Enter a description for item {n}", { n: i + 1 }), "error");
        return;
      }
      if (quantity === null) {
        showToast(
          t("Quantity for item {n} must be 1 or more", { n: i + 1 }),
          "error",
        );
        return;
      }
      if (price === null) {
        showToast(t("Enter a price for item {n}", { n: i + 1 }), "error");
        return;
      }
      lines.push({ description, quantity, unit_price: price });
    }

    setInvoiceForm({ ...invoiceForm, saving: true });
    try {
      const { data: created, error: invoiceError } = await supabase
        .from("invoices")
        .insert({
          business_id: business.id,
          invoice_number: invoiceNumber(),
          customer_name: customerName,
          customer_phone: invoiceForm.customerPhone.trim().slice(0, 30) || null,
          due_date: invoiceForm.dueDate || null,
          note: invoiceForm.note.trim().slice(0, 500) || null,
        })
        .select("id, invoice_number")
        .single();

      if (invoiceError) throw invoiceError;

      const { error: itemsError } = await supabase.from("invoice_items").insert(
        lines.map((line) => ({
          invoice_id: created.id,
          business_id: business.id,
          description: line.description,
          quantity: line.quantity,
          unit_price: line.unit_price,
        })),
      );

      if (itemsError) {
        await supabase
          .from("invoices")
          .delete()
          .eq("id", created.id)
          .eq("business_id", business.id);
        throw itemsError;
      }

      const total = lines.reduce(
        (sum, line) => sum + line.quantity * line.unit_price,
        0,
      );
      logAudit(business.id, {
        actorName: actorNameFor(business),
        action: "Invoice created",
        entity: "invoice",
        detail: created.invoice_number + " · " + customerName + " · TZS " + formatMoney(total),
      });

      setInvoiceForm(null);
      setInvoiceReload((t) => t + 1);
      showToast(t("Invoice saved"), "success");
    } catch (error) {
      console.error(error);
      showToast(
        isMissingSchemaError(error)
          ? t("Please try again later. If it continues, contact support.")
          : t("Couldn't save the invoice — try again"),
        "error",
      );
      setInvoiceForm((prev) => (prev ? { ...prev, saving: false } : prev));
    }
  }

  async function markInvoicePaid(invoice) {
    if (!business) return;
    const { data, error } = await supabase
      .from("invoices")
      .update({ status: "paid", paid_at: new Date().toISOString() })
      .eq("id", invoice.id)
      .eq("business_id", business.id)
      .select("id");

    if (error || !data || data.length === 0) {
      console.error(error || "Invoice was not updated");
      showToast(t("Couldn't update the invoice — try again"), "error");
      return;
    }

    logAudit(business.id, {
      actorName: actorNameFor(business),
      action: "Invoice marked paid",
      entity: "invoice",
      detail: invoice.invoice_number + " · " + invoice.customer_name,
    });
    setSelectedInvoice(null);
    setInvoiceReload((t) => t + 1);
    showToast(t("Invoice marked paid"), "success");
  }

  async function confirmDeleteInvoice() {
    if (!business || !invoiceToDelete || deletingInvoice) return;
    const invoice = invoiceToDelete;
    setDeletingInvoice(true);

    const { data, error } = await supabase
      .from("invoices")
      .delete()
      .eq("id", invoice.id)
      .eq("business_id", business.id)
      .select("id");

    if (error || !data || data.length === 0) {
      console.error(error || "Invoice was not deleted");
      setDeletingInvoice(false);
      setInvoiceToDelete(null);
      showToast(t("Couldn't delete the invoice — try again"), "error");
      return;
    }

    setDeletingInvoice(false);
    setInvoiceToDelete(null);
    logAudit(business.id, {
      actorName: actorNameFor(business),
      action: "Invoice deleted",
      entity: "invoice",
      detail: invoice.invoice_number + " · " + invoice.customer_name,
    });
    setSelectedInvoice(null);
    setInvoiceReload((t) => t + 1);
    showToast(t("Invoice deleted"), "success");
  }

  const formTotal = invoiceForm
    ? invoiceForm.items.reduce((sum, item) => {
        const qty = Number(item.quantity);
        const price = Number(item.unitPrice);
        if (!Number.isFinite(qty) || !Number.isFinite(price)) return sum;
        return sum + Math.max(0, qty) * Math.max(0, price);
      }, 0)
    : 0;

  if (loading) {
    return (
      <div className="debts">
        <div className="topbar">
          <div className="biz-name">{t("Receipts")}</div>
        </div>
        <div className="empty-state">{t("Loading...")}</div>
      </div>
    );
  }

  if (!business && businessError) {
    return (
      <div className="debts">
        <div className="topbar">
          <div className="biz-name">{t("Receipts")}</div>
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
          <div className="biz-name">{t("Receipts")}</div>
        </div>
        <div className="empty-state">
          {t("Your business isn't set up yet. Finish setup to show receipts.")}
        </div>
      </div>
    );
  }

  return (
    <div className="debts">
      <div className="topbar">
        <div className="biz-name">{t("Receipts")}</div>
        {view === "invoices" && (
          <div className="topbar-right">
            <button
              type="button"
              className="text-btn"
              onClick={() => setInvoiceForm(emptyInvoiceForm())}
            >
              {t("New invoice")}
            </button>
          </div>
        )}
      </div>

      <div className="toggle-group" role="group" aria-label={t("Documents")}>
        <button
          type="button"
          className={`toggle-btn ${view === "receipts" ? "on sale" : ""}`}
          onClick={() => setView("receipts")}
          aria-pressed={view === "receipts"}
        >
          {t("Sales receipts")}
        </button>
        <button
          type="button"
          className={`toggle-btn ${view === "invoices" ? "on sale" : ""}`}
          onClick={() => setView("invoices")}
          aria-pressed={view === "invoices"}
        >
          {t("Invoices")}
        </button>
      </div>

      {view === "receipts" && (
        <>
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

          {!isLoading && !loadError && sales.length === 0 && (
            <div className="empty-state">
              {t("No sales logged yet. Log a sale to generate a receipt.")}
            </div>
          )}

          {!isLoading && !loadError && sales.length > 0 && (
            <div className="list">
              {sales.map((sale) => (
                <div key={sale.id} className="receipt-row">
                  <div className="receipt-main">
                    <div className="debt-customer">{saleItemName(sale, t)}</div>
                    <div className="debt-meta">
                      {receiptNumber(sale)} ·{" "}
                      {formatDateInLang(sale.created_at, lang)} · TZS{" "}
                      {formatMoney(sale.amount)}
                      {sale.quantity
                        ? " · " + t("Qty {n}", { n: saleQtyText(sale, t) })
                        : ""}
                    </div>
                  </div>
                  <div className="receipt-actions">
                    <button
                      type="button"
                      className="debt-btn"
                      onClick={() => setSelected(sale)}
                    >
                      {t("View")}
                    </button>
                    <button
                      type="button"
                      className="debt-btn"
                      onClick={() => shareReceipt(sale)}
                    >
                      {t("Share")}
                    </button>
                    <button
                      type="button"
                      className="debt-btn primary"
                      onClick={() => openPrint(sale)}
                    >
                      {t("Print")}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {view === "invoices" && (
        <>
          {invoicesLoading && (
            <div className="empty-state">{t("Loading...")}</div>
          )}

          {!invoicesLoading && invoicesError && (
            <div className="inline-error" role="alert">
              {invoicesError}
              <button
                type="button"
                className="text-btn"
                onClick={() => setInvoiceReload((t) => t + 1)}
              >
                {t("Try again")}
              </button>
            </div>
          )}

          {!invoicesLoading && !invoicesError && invoices.length === 0 && (
            <div className="empty-state">
              {t("No invoices yet. Tap New invoice to create one.")}
            </div>
          )}

          {!invoicesLoading && !invoicesError && invoices.length > 0 && (
            <div className="list">
              {invoices.map((invoice) => (
                <div key={invoice.id} className="receipt-row">
                  <div className="receipt-main">
                    <div className="debt-customer">
                      {invoice.customer_name}
                    </div>
                    <div className="debt-meta">
                      {invoice.invoice_number} ·{" "}
                      {formatDateInLang(invoice.created_at, lang)} ·{" "}
                      {typeof invoice.status === "string"
                        ? t(
                            invoice.status[0].toUpperCase() +
                              invoice.status.slice(1),
                          )
                        : ""}{" "}
                      · TZS {formatMoney(invoiceTotal(invoice))}
                    </div>
                  </div>
                  <div className="receipt-actions">
                    <button
                      type="button"
                      className="debt-btn"
                      onClick={() => setSelectedInvoice(invoice)}
                    >
                      {t("View")}
                    </button>
                    <button
                      type="button"
                      className="debt-btn primary"
                      onClick={() => openPrintInvoice(invoice)}
                    >
                      {t("Print")}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {selected && (
        <div className="modal-overlay" onClick={() => setSelected(null)}>
          <div
            className="panel modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={t("Receipt preview")}
            onClick={(e) => e.stopPropagation()}
          >
            <h3>{t("Receipt preview")}</h3>
            <div className="receipt-preview receipt-paper">
              <div className="receipt-paper-head">
                <div className="receipt-preview-business">
                  {business?.name}
                </div>
                {business?.business_type && (
                  <div className="receipt-paper-sub">
                    {t(business.business_type)}
                  </div>
                )}
              </div>
              <div className="receipt-paper-title">{t("Receipt")}</div>
              <div className="receipt-paper-number mono">
                {receiptNumber(selected)}
              </div>
              <div className="receipt-paper-rows">
                <div className="receipt-paper-row">
                  <span>{t("Date")}</span>
                  <strong>
                    {formatDateTimeInLang(selected.created_at, lang)}
                  </strong>
                </div>
                {selected.payment_method && (
                  <div className="receipt-paper-row">
                    <span>{t("Payment")}</span>
                    <strong>
                      {t(paymentMethodLabel(selected.payment_method))}
                    </strong>
                  </div>
                )}
              </div>
              <table className="receipt-paper-table">
                <thead>
                  <tr>
                    <th>{t("Item")}</th>
                    <th className="num">{t("Qty")}</th>
                    <th className="num">{t("Amount (TZS)")}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      <div className="receipt-paper-item">
                        {saleItemName(selected, t)}
                      </div>
                      {Number(saleUnitPrice(selected)) > 0 && (
                        <div className="receipt-paper-sub">
                          {t("Unit price")}: TZS{" "}
                          {formatMoney(saleUnitPrice(selected))}
                        </div>
                      )}
                    </td>
                    <td className="num">{saleQtyText(selected, t)}</td>
                    <td className="num">{formatMoney(selected.amount)}</td>
                  </tr>
                </tbody>
              </table>
              <div className="receipt-paper-total">
                <span>{t("Total")}</span>
                <span>TZS {formatMoney(selected.amount)}</span>
              </div>
              <div className="receipt-paper-foot">
                <div>{t("Thank you for your business.")}</div>
                {business?.owner_name && (
                  <div>
                    {t("Served by {name}", { name: business.owner_name })}
                  </div>
                )}
              </div>
            </div>
            <div className="debt-modal-actions">
              <button
                type="button"
                className="debt-btn"
                onClick={() => shareReceipt(selected)}
              >
                {t("Share")}
              </button>
              <button
                type="button"
                className="debt-btn"
                onClick={() => setSelected(null)}
              >
                {t("Close")}
              </button>
              <button
                type="button"
                className="debt-btn primary"
                onClick={() => openPrint(selected)}
              >
                {t("Print")}
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedInvoice && (
        <div className="modal-overlay" onClick={() => setSelectedInvoice(null)}>
          <div
            className="panel modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={t("Invoice preview")}
            onClick={(e) => e.stopPropagation()}
          >
            <h3>{t("Invoice")}</h3>
            <div className="receipt-preview">
              <div className="receipt-preview-business">{business?.name}</div>
              <div>
                {t("Invoice #")}{" "}
                <span className="mono">{selectedInvoice.invoice_number}</span>
              </div>
              <div>{formatDateInLang(selectedInvoice.created_at, lang)}</div>
              {selectedInvoice.due_date && (
                <div>
                  {t("Due: {date}", {
                    date: formatDateInLang(selectedInvoice.due_date, lang),
                  })}
                </div>
              )}
              <div>
                {t("Bill to: {name}", { name: selectedInvoice.customer_name })}
              </div>
              {selectedInvoice.customer_phone && (
                <div>{selectedInvoice.customer_phone}</div>
              )}
              <hr />
              {invoiceItems(selectedInvoice).map((item) => (
                <div key={item.id}>
                  {item.description} x {item.quantity} — TZS{" "}
                  {formatMoney(item.line_total)}
                </div>
              ))}
              <hr />
              <div>
                <strong>
                  {t("Total: TZS")} {formatMoney(invoiceTotal(selectedInvoice))}
                </strong>
              </div>
              {selectedInvoice.note && <div>{selectedInvoice.note}</div>}
            </div>
            <div className="debt-modal-actions">
              {selectedInvoice.status !== "paid" && (
                <button
                  type="button"
                  className="debt-btn"
                  onClick={() => markInvoicePaid(selectedInvoice)}
                >
                  {t("Mark paid")}
                </button>
              )}
              <button
                type="button"
                className="debt-btn"
                onClick={() => shareInvoice(selectedInvoice)}
              >
                {t("Share")}
              </button>
              <button
                type="button"
                className="debt-btn"
                onClick={() => setSelectedInvoice(null)}
              >
                {t("Close")}
              </button>
              <button
                type="button"
                className="debt-btn primary"
                onClick={() => openPrintInvoice(selectedInvoice)}
              >
                {t("Print")}
              </button>
            </div>
            <button
              type="button"
              className="cancel-btn"
              onClick={() => setInvoiceToDelete(selectedInvoice)}
            >
              {t("Delete invoice")}
            </button>
          </div>
        </div>
      )}

      {invoiceForm && (
        <div className="modal-overlay" onClick={() => setInvoiceForm(null)}>
          <div
            className="panel modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={t("New invoice")}
            onClick={(e) => e.stopPropagation()}
          >
            <h3>{t("New invoice")}</h3>
            <label className="field-label" htmlFor="invoice-customer">
              {t("Customer name")}
            </label>
            <input
              id="invoice-customer"
              className="modal-input"
              placeholder={t("Customer name")}
              maxLength={120}
              value={invoiceForm.customerName}
              onChange={(e) =>
                setInvoiceForm({ ...invoiceForm, customerName: e.target.value })
              }
            />
            <label className="field-label" htmlFor="invoice-phone">
              {t("Customer phone (optional)")}
            </label>
            <input
              id="invoice-phone"
              className="modal-input"
              type="tel"
              placeholder={t("Phone (optional)")}
              maxLength={30}
              value={invoiceForm.customerPhone}
              onChange={(e) =>
                setInvoiceForm({ ...invoiceForm, customerPhone: e.target.value })
              }
            />
            <label className="field-label" htmlFor="invoice-due">
              {t("Due date (optional)")}
            </label>
            <input
              id="invoice-due"
              className="modal-input"
              type="date"
              value={invoiceForm.dueDate}
              onChange={(e) =>
                setInvoiceForm({ ...invoiceForm, dueDate: e.target.value })
              }
            />

            <div className="section-head">
              <h3>{t("Items")}</h3>
            </div>
            {invoiceForm.items.map((item, index) => (
              <div key={index} className="invoice-item-row">
                <input
                  className="modal-input"
                  placeholder={t("Item {n} description", { n: index + 1 })}
                  aria-label={t("Description for item {n}", { n: index + 1 })}
                  maxLength={200}
                  value={item.description}
                  onChange={(e) =>
                    updateFormItem(index, "description", e.target.value)
                  }
                />
                <div className="invoice-item-numbers">
                  <input
                    className="modal-input"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    step="1"
                    placeholder={t("Qty")}
                    aria-label={t("Quantity for item {n}", { n: index + 1 })}
                    value={item.quantity}
                    onChange={(e) =>
                      updateFormItem(index, "quantity", e.target.value)
                    }
                  />
                  <input
                    className="modal-input"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    placeholder={t("Price (TZS)")}
                    aria-label={t("Unit price for item {n}", { n: index + 1 })}
                    value={item.unitPrice}
                    onChange={(e) =>
                      updateFormItem(index, "unitPrice", e.target.value)
                    }
                  />
                  <button
                    type="button"
                    className="debt-btn danger"
                    onClick={() => removeFormItem(index)}
                    disabled={invoiceForm.items.length === 1}
                    aria-label={t("Remove item {n}", { n: index + 1 })}
                  >
                    {t("Remove")}
                  </button>
                </div>
              </div>
            ))}
            <button type="button" className="debt-btn" onClick={addFormItem}>
              {t("Add item")}
            </button>

            <label className="field-label" htmlFor="invoice-note">
              {t("Note (optional)")}
            </label>
            <input
              id="invoice-note"
              className="modal-input"
              placeholder={t("Note (optional)")}
              maxLength={500}
              value={invoiceForm.note}
              onChange={(e) =>
                setInvoiceForm({ ...invoiceForm, note: e.target.value })
              }
            />

            <div className="invoice-total">
              {t("Total: TZS")} {formatMoney(formTotal)}
            </div>

            <button
              type="button"
              className="big-btn"
              disabled={
                !invoiceForm.customerName.trim() || invoiceForm.saving
              }
              onClick={saveInvoice}
            >
              {invoiceForm.saving ? t("Saving...") : t("Save invoice")}
            </button>
            <button
              type="button"
              className="cancel-btn"
              onClick={() => setInvoiceForm(null)}
            >
              {t("Cancel")}
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(invoiceToDelete)}
        title={t("Delete invoice")}
        message={
          invoiceToDelete
            ? t("Delete invoice {number}? This cannot be undone.", {
                number: invoiceToDelete.invoice_number,
              })
            : ""
        }
        confirmLabel={t("Delete invoice")}
        busy={deletingInvoice}
        onConfirm={confirmDeleteInvoice}
        onCancel={() => setInvoiceToDelete(null)}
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

export default Receipts;
