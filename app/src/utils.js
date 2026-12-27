export function formatTimestamp(dateString) {
  const date = new Date(dateString);
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

// TZS amounts: grouped digits, no hidden decimals on whole shillings.
export function formatTZS(amount) {
  const value = Number(amount) || 0;
  return (
    'TZS ' +
    value.toLocaleString('en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    })
  );
}

// Dates from a `date` column arrive as "YYYY-MM-DD"; parse them at local
// midnight so the displayed day never shifts by a timezone offset.
export function formatDate(value) {
  if (!value) return '';
  const isPlainDate =
    typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = isPlainDate ? new Date(value + 'T00:00:00') : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

// Local time like "10:00" (24-hour). Used for exact trial end times.
export function formatTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

// Positive money amount, rounded to 2 decimals (TZS). Returns null if invalid.
export function parsePositiveAmount(value, max = 1_000_000_000) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0 || amount > max) return null;
  return Math.round(amount * 100) / 100;
}

// Non-negative money amount (e.g. cash counted at close), rounded to 2 decimals.
export function parseNonNegativeAmount(value, max = 1_000_000_000) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || amount > max) return null;
  return Math.round(amount * 100) / 100;
}

// Whole number >= 0 for stock. Returns null if invalid.
export function parseNonNegativeInteger(value, max = 1_000_000) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0 || number > max) return null;
  return number;
}

// Whole number >= 1 for quantities. Returns null if invalid.
export function parsePositiveInteger(value, max = 100_000) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > max) return null;
  return number;
}

// Products saved before the low-stock migration have no threshold column.
export const DEFAULT_LOW_STOCK = 5;

export function lowStockThreshold(product) {
  const value = Number(product?.low_stock_threshold);
  return Number.isInteger(value) && value >= 0 && value <= 100_000
    ? value
    : DEFAULT_LOW_STOCK;
}

// Product unit choices used in Tanzanian shops. Stored as English labels and
// shown through t(). "Other" lets the user type any unit name.
export const PRODUCT_UNITS = [
  "Piece",
  "Bottle",
  "Packet",
  "Sachet",
  "Cup",
  "Kilogram",
  "Litre",
  "Dozen",
  "Pair",
  "Tray",
  "Carton",
  "Box",
  "Sack",
  "Bucket",
  "Other",
];

// Units that often hold several smaller items (the "bigger unit").
export const PACK_UNIT_OPTIONS = [
  "Carton",
  "Tray",
  "Dozen",
  "Bottle",
  "Packet",
  "Box",
  "Sack",
  "Bucket",
  "Other",
];

// Common sizes inside a bigger unit. They are only quick picks: the real
// count depends on the supplier, so the user can always type another number.
export const PACK_SIZE_PRESETS = {
  Carton: [6, 12, 24, 30],
  Tray: [12, 24, 30],
  Dozen: [12],
  Bottle: [2, 6],
  Packet: [5, 10, 20, 24, 50],
  Box: [6, 12, 24],
  Sack: [5, 10, 25, 50, 100],
  Bucket: [10, 20],
};

export function unitPackPresets(unit) {
  return PACK_SIZE_PRESETS[unit] || [];
}

export function productUnit(product) {
  const unit = typeof product?.unit === "string" ? product.unit.trim() : "";
  return unit && unit.length <= 30 ? unit : "Piece";
}

// Optional bigger unit for the same product, e.g. 1 Carton = 12 Bottle.
// Stock is always stored in the base unit; a pack sale reduces stock by size.
export function productPack(product) {
  const unit = typeof product?.pack_unit === "string" ? product.pack_unit.trim() : "";
  const size = Number(product?.pack_size);
  const price = Number(product?.pack_price);
  if (!unit || unit.length > 30) return null;
  if (!Number.isInteger(size) || size < 2 || size > 100000) return null;
  if (!Number.isFinite(price) || price <= 0) return null;
  return { unit, size, price };
}

// Dates on receipts and invoices follow the app language.
export function appLocale(lang) {
  return lang === "sw" ? "sw-TZ" : "en-GB";
}

export function formatDateInLang(value, lang) {
  if (!value) return "";
  const isPlainDate =
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = isPlainDate ? new Date(value + "T00:00:00") : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(appLocale(lang), {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatDateTimeInLang(value, lang) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(appLocale(lang), {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// True when the database is missing a table/column/function the app expects.
export function isMissingSchemaError(error) {
  const code = error?.code || '';
  const message = error?.message || '';
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    code === '42703' ||
    /schema cache|does not exist/i.test(message)
  );
}

// Invoice number generated on the device. Unique per business by constraint.
export function invoiceNumber() {
  const now = new Date();
  const day = Number.isNaN(now.getTime())
    ? ''
    : now.toISOString().slice(2, 10).replace(/-/g, '');
  const random =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '')
      : Math.random().toString(16).slice(2) + Date.now().toString(16);
  return 'INV-' + day + '-' + random.slice(0, 8).toUpperCase();
}

// Human-readable receipt number derived from the sale id and date.
// Example: BD-261222-3A9F1C2B. Unique for practical use, no schema change.
export function receiptNumber(sale) {
  const id = String(sale?.id || '')
    .replace(/-/g, '')
    .slice(0, 8)
    .toUpperCase();
  const date = new Date(sale?.created_at);
  const day = Number.isNaN(date.getTime())
    ? ''
    : date.toISOString().slice(2, 10).replace(/-/g, '');
  return 'BD-' + (day ? day + '-' : '') + (id || 'SALE');
}
