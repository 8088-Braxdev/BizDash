import { paymentMethodLabel } from "./paymentMethods";
import { receiptNumber } from "./utils";

const PAGE_SIZE = 1000;
const MAX_ROWS = 20000;

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvValue(value) {
  if (value === null || value === undefined) return "";
  const text = String(value);
  if (/[",\r\n]/.test(text)) {
    return '"' + text.replace(/"/g, '""') + '"';
  }
  return text;
}

function csvRow(values) {
  return values.map(csvValue).join(",");
}

function stampForFile(date = new Date()) {
  return date.toISOString().slice(0, 19).replace(/[:T]/g, "-");
}

async function fetchAllRows(buildQuery) {
  const rows = [];
  let from = 0;
  let truncated = false;

  while (rows.length < MAX_ROWS) {
    const to = Math.min(from + PAGE_SIZE - 1, MAX_ROWS - 1);
    let result;
    try {
      result = await buildQuery().range(from, to);
    } catch (error) {
      return { data: null, error: error?.message || "error", truncated: false };
    }
    if (result.error) {
      return {
        data: null,
        error: result.error.code || result.error.message || "error",
        truncated: false,
      };
    }
    const page = result.data || [];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
    if (rows.length >= MAX_ROWS) {
      truncated = true;
      break;
    }
  }

  return { data: rows, error: null, truncated };
}

export async function exportSalesCsv(supabase, business, t = (text) => text) {
  const result = await fetchAllRows(() =>
    supabase
      .from("transactions")
      .select("*, products(name)")
      .eq("business_id", business.id)
      .eq("type", "sale")
      .order("created_at", { ascending: false }),
  );

  if (result.error) throw new Error(result.error);
  const sales = result.data || [];

  const rows = [
    [
      t("Date"),
      t("Receipt number"),
      t("Amount (TZS)"),
      t("Unit price (TZS)"),
      t("Quantity"),
      t("Unit"),
      t("Payment method"),
      t("Item"),
      t("Transaction ID"),
    ],
  ];

  sales.forEach((sale) => {
    const item = sale.item_name || sale.products?.name || t("Sale");
    const unitPrice = sale.unit_price ?? sale.products?.price ?? "";
    const date = new Date(sale.created_at);
    rows.push([
      Number.isNaN(date.getTime()) ? sale.created_at : date.toLocaleString("en-GB"),
      receiptNumber(sale),
      sale.amount,
      unitPrice,
      sale.quantity ?? 1,
      sale.unit ?? "",
      sale.payment_method
        ? t(paymentMethodLabel(sale.payment_method))
        : t("Not recorded"),
      item,
      sale.id,
    ]);
  });

  const csv = rows.map(csvRow).join("\r\n");
  downloadFile(
    `bizdash-sales-${stampForFile()}.csv`,
    "\ufeff" + csv,
    "text/csv;charset=utf-8",
  );
  return { count: sales.length, truncated: result.truncated };
}

export async function exportBackupJson(supabase, business) {
  const tables = [
    ["products", () => supabase.from("products").select("*").eq("business_id", business.id).order("name")],
    ["transactions", () => supabase.from("transactions").select("*").eq("business_id", business.id).order("created_at", { ascending: false })],
    ["customers", () => supabase.from("customers").select("*").eq("business_id", business.id).order("name")],
    ["debts", () => supabase.from("debts").select("*").eq("business_id", business.id).order("created_at", { ascending: false })],
    ["debt_payments", () => supabase.from("debt_payments").select("*").eq("business_id", business.id).order("paid_at", { ascending: false })],
    ["debt_balances", () => supabase.from("debt_balances").select("*").eq("business_id", business.id).order("created_at", { ascending: false })],
    ["cash_closes", () => supabase.from("cash_closes").select("*").eq("business_id", business.id).order("close_date", { ascending: false })],
    ["suppliers", () => supabase.from("suppliers").select("*").eq("business_id", business.id).order("name")],
    ["supplier_debts", () => supabase.from("supplier_debts").select("*").eq("business_id", business.id).order("created_at", { ascending: false })],
    ["supplier_payments", () => supabase.from("supplier_payments").select("*").eq("business_id", business.id).order("paid_at", { ascending: false })],
    ["supplier_debt_balances", () => supabase.from("supplier_debt_balances").select("*").eq("business_id", business.id).order("created_at", { ascending: false })],
    ["invoices", () => supabase.from("invoices").select("*").eq("business_id", business.id).order("created_at", { ascending: false })],
    ["invoice_items", () => supabase.from("invoice_items").select("*").eq("business_id", business.id).order("created_at", { ascending: true })],
    ["staff", () => supabase.from("staff").select("*").eq("business_id", business.id).order("name")],
    ["audit_log", () => supabase.from("audit_log").select("*").eq("business_id", business.id).order("created_at", { ascending: false })],
    ["notifications", () => supabase.from("notifications").select("*").eq("business_id", business.id).order("created_at", { ascending: false })],
  ];

  const results = await Promise.all(
    tables.map(async ([name, buildQuery]) => {
      const result = await fetchAllRows(buildQuery);
      return { name, ...result };
    }),
  );

  const data = {};
  const warnings = [];
  const truncated = [];
  results.forEach((result) => {
    if (result.error) {
      warnings.push(result.name);
    } else {
      data[result.name] = result.data;
      if (result.truncated) truncated.push(result.name);
    }
  });

  const backup = {
    exported_at: new Date().toISOString(),
    business,
    tables: data,
    warnings,
    truncated,
  };

  downloadFile(
    `bizdash-backup-${stampForFile()}.json`,
    JSON.stringify(backup, null, 2),
    "application/json;charset=utf-8",
  );

  return { warnings, truncated };
}
