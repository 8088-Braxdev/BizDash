import { useState, useEffect } from "react";
import { supabase } from "../supabaseClient";
import { useAppData } from "../context/AppDataContext";
import { AlertIcon } from "../components/Icons";
import { logAudit, actorNameFor } from "../audit";
import { useT } from "../i18n";
import { getPlan } from "../plan";
import { readCache, writeCache } from "../cache";
import ConfirmDialog from "../components/ConfirmDialog";
import {
  DEFAULT_LOW_STOCK,
  PACK_UNIT_OPTIONS,
  PRODUCT_UNITS,
  formatTZS,
  isMissingSchemaError,
  lowStockThreshold,
  parseNonNegativeInteger,
  parsePositiveAmount,
  productPack,
  productUnit,
  unitPackPresets,
} from "../utils";

const FREE_PRODUCT_LIMIT = 10;
const PRODUCT_NAME_MAX = 120;

function roundMoney(value) {
  return String(Math.round(value * 100) / 100);
}

function Inventory() {
  const { business, loading: businessLoading, error: businessError, refreshBusiness } =
    useAppData();
  const t = useT();
  const [products, setProducts] = useState([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadToken, setReloadToken] = useState(0);
  const isLoading = businessLoading || productsLoading;

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [stock, setStock] = useState("");
  const [unit, setUnit] = useState("Piece");
  const [customUnit, setCustomUnit] = useState("");
  const [packUnit, setPackUnit] = useState("");
  const [packCustomUnit, setPackCustomUnit] = useState("");
  const [packSize, setPackSize] = useState("");
  const [packPrice, setPackPrice] = useState("");
  // true when the user typed their own bigger-unit price (never overwrite it)
  const [packPriceTouched, setPackPriceTouched] = useState(false);
  const [countMode, setCountMode] = useState("base");
  const [threshold, setThreshold] = useState(String(DEFAULT_LOW_STOCK));
  const [salesRows, setSalesRows] = useState([]);
  const [saving, setSaving] = useState(false);
  const [sortBy, setSortBy] = useState("name");
  const [toast, setToast] = useState(null); // { message, type: 'success' | 'error' }
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletingProduct, setDeletingProduct] = useState(false);

  const plan = getPlan(business);
  const hasPremiumAccess = plan.hasAccess;
  const atLimit = !hasPremiumAccess && products.length >= FREE_PRODUCT_LIMIT;

  useEffect(() => {
    if (!business) return;
    let cancelled = false;

    async function loadProducts() {
      setProductsLoading(true);
      const cached = readCache(business.id, "inventory_products", null);
      try {
        const { data, error } = await supabase
          .from("products")
          .select("*")
          .eq("business_id", business.id)
          .order("name")
          .limit(100);

        if (cancelled) return;

        if (error) {
          console.error(error);
          if (cached && Array.isArray(cached)) {
            setProducts(cached);
            setLoadError("");
          } else {
            setLoadError(t("Couldn't load your products. Check your connection and try again."));
          }
        } else {
          setProducts(data || []);
          writeCache(business.id, "inventory_products", data || []);
          setLoadError("");
        }
      } catch (error) {
        console.error(error);
        if (cancelled) return;
        if (cached && Array.isArray(cached)) {
          setProducts(cached);
          setLoadError("");
        } else {
          setLoadError(t("Couldn't load your products. Check your connection and try again."));
        }
      }
      setProductsLoading(false);
    }

    loadProducts();
    return () => {
      cancelled = true;
    };
  }, [business, reloadToken, t]);

  // Last 30 days of product sales, used only for reorder suggestions.
  useEffect(() => {
    if (!business) return;
    let cancelled = false;

    async function loadSales() {
      const since = new Date();
      since.setDate(since.getDate() - 30);
      const cached = readCache(business.id, "inventory_sales_rows", null);
      let result;
      try {
        result = await supabase
          .from("transactions")
          .select("product_id, quantity, unit")
          .eq("business_id", business.id)
          .eq("type", "sale")
          .not("product_id", "is", null)
          .gte("created_at", since.toISOString())
          .limit(1000);
      } catch (error) {
        console.error(error);
        if (cancelled) return;
        if (Array.isArray(cached)) setSalesRows(cached);
        return;
      }

      if (cancelled) return;
      let { data, error } = result;
      // Older databases do not have the unit column yet.
      if (error && /\bunit\b/i.test(error.message || "")) {
        const retry = await supabase
          .from("transactions")
          .select("product_id, quantity")
          .eq("business_id", business.id)
          .eq("type", "sale")
          .not("product_id", "is", null)
          .gte("created_at", since.toISOString())
          .limit(1000);
        data = retry.data;
        error = retry.error;
      }
      if (error) {
        if (!isMissingSchemaError(error)) console.error(error);
        setSalesRows(Array.isArray(cached) ? cached : []);
        return;
      }

      const rows = (data || [])
        .filter((tx) => tx.product_id)
        .map((tx) => ({
          product_id: tx.product_id,
          quantity: Number(tx.quantity) || 0,
          unit: tx.unit || null,
        }));
      setSalesRows(rows);
      writeCache(business.id, "inventory_sales_rows", rows);
    }

    loadSales();
    return () => {
      cancelled = true;
    };
  }, [business, reloadToken]);

  // Keep the offline cache in sync after add / edit / delete.
  useEffect(() => {
    if (!business || productsLoading || loadError) return;
    writeCache(business.id, "inventory_products", products);
  }, [business, products, productsLoading, loadError]);

  function showToast(message, type) {
    setToast({ message: message, type: type });
    setTimeout(() => setToast(null), 3500);
  }

  function unitText(value) {
    return PRODUCT_UNITS.includes(value) ? t(value) : value;
  }

  // Sold quantity in base units for the last 30 days. Pack sales count as
  // pack size x quantity so reorder suggestions match stock.
  function soldFor(product) {
    const pack = productPack(product);
    return salesRows.reduce((sum, tx) => {
      if (tx.product_id !== product.id) return sum;
      const qty = Number(tx.quantity) || 0;
      if (pack && tx.unit === pack.unit) return sum + qty * pack.size;
      return sum + qty;
    }, 0);
  }

  function getSortedProducts() {
    const sorted = [...products];
    if (sortBy === "name") {
      sorted.sort((a, b) => String(a.name).localeCompare(String(b.name)));
    } else if (sortBy === "stock") {
      sorted.sort((a, b) => Number(a.stock) - Number(b.stock));
    } else if (sortBy === "price") {
      sorted.sort((a, b) => Number(a.price) - Number(b.price));
    }
    return sorted;
  }

  function resetForm() {
    setEditingId(null);
    setName("");
    setPrice("");
    setStock("");
    setUnit("Piece");
    setCustomUnit("");
    setPackUnit("");
    setPackCustomUnit("");
    setPackSize("");
    setPackPrice("");
    setPackPriceTouched(false);
    setCountMode("base");
    setThreshold(String(DEFAULT_LOW_STOCK));
  }

  function openAddForm() {
    resetForm();
    setShowForm(true);
  }

  function openEditForm(product) {
    resetForm();
    const currentUnit = productUnit(product);
    const pack = productPack(product);
    const baseStock = Number(product.stock) || 0;
    setEditingId(product.id);
    setName(product.name);
    setPrice(String(product.price));
    setUnit(PRODUCT_UNITS.includes(currentUnit) ? currentUnit : "Other");
    setCustomUnit(PRODUCT_UNITS.includes(currentUnit) ? "" : currentUnit);
    if (pack) {
      const inList = PACK_UNIT_OPTIONS.includes(pack.unit) && pack.unit !== "Other";
      setPackUnit(inList ? pack.unit : "Other");
      setPackCustomUnit(inList ? "" : pack.unit);
      setPackSize(String(pack.size));
      setPackPrice(String(pack.price));
      setPackPriceTouched(true);
      if (baseStock > 0 && baseStock % pack.size === 0) {
        setCountMode("pack");
        setStock(String(baseStock / pack.size));
      } else {
        setCountMode("base");
        setStock(String(baseStock));
      }
    } else {
      setCountMode("base");
      setStock(String(baseStock));
    }
    setThreshold(String(lowStockThreshold(product)));
    setShowForm(true);
  }

  function closeForm() {
    setShowForm(false);
    resetForm();
  }

  function friendlySaveError(error) {
    if (/Free accounts can save 10 products/i.test(error?.message || "")) {
      return t("Free accounts can save 10 products. Premium removes this limit.");
    }
    return t("Couldn't save the product — try again");
  }

  // Save with graceful fallback when a newer optional column (unit or
  // low-stock threshold) has not been migrated yet.
  async function saveProductRow(payload) {
    const body = { ...payload };
    let skipped = false;
    const attempt = () =>
      editingId
        ? supabase
            .from("products")
            .update(body)
            .eq("id", editingId)
            .eq("business_id", business.id)
            .select()
        : supabase.from("products").insert(body).select();

    let { data, error } = await attempt();
    if (error && /low_stock_threshold/i.test(error.message || "")) {
      skipped = true;
      delete body.low_stock_threshold;
      ({ data, error } = await attempt());
    }
    if (error && /\bunit\b/i.test(error.message || "")) {
      skipped = true;
      delete body.unit;
      ({ data, error } = await attempt());
    }
    if (error && /pack_unit|pack_size|pack_price/i.test(error.message || "")) {
      skipped = true;
      delete body.pack_unit;
      delete body.pack_size;
      delete body.pack_price;
      ({ data, error } = await attempt());
    }
    return { data, error, skipped };
  }

  // ----- Product form helpers -----
  const baseUnitLabel = unit === "Other" ? customUnit.trim() : unit;
  const packLabel = packUnit === "Other" ? packCustomUnit.trim() : packUnit;
  const hasPack = packUnit !== "";
  const basePriceValue = parsePositiveAmount(price);
  const packSizeValue = parseNonNegativeInteger(packSize, 100000);
  const packSizeValid = hasPack && packSizeValue !== null && packSizeValue >= 2;
  const packPriceValue = parsePositiveAmount(packPrice);
  // If only the bigger-unit price is filled, work out the price for one unit.
  const basePriceFromPack =
    basePriceValue === null &&
    packPriceValue !== null &&
    packSizeValid
      ? packPriceValue / packSizeValue
      : null;
  const effectiveBasePrice = basePriceValue ?? basePriceFromPack;
  const countInPack = hasPack && countMode === "pack";
  const countFactor = countInPack && packSizeValid ? packSizeValue : 1;
  const countUnitLabel = countInPack
    ? packLabel || t("Unit")
    : baseUnitLabel || t("Piece");
  const enteredStockValue = parseNonNegativeInteger(stock);
  const baseStockValue =
    enteredStockValue === null ? null : enteredStockValue * countFactor;
  const expectedTotal =
    baseStockValue !== null && effectiveBasePrice !== null
      ? baseStockValue * effectiveBasePrice
      : null;
  const thresholdValue = parseNonNegativeInteger(threshold, 100000);
  const presets = unitPackPresets(packUnit);

  // Suggested bigger-unit price = price per base unit x pack size.
  function suggestedPackPrice(nextBasePrice, nextSize) {
    const p = parsePositiveAmount(nextBasePrice);
    const s = parseNonNegativeInteger(nextSize, 100000);
    if (p !== null && s !== null && s >= 2) return roundMoney(p * s);
    return "";
  }

  // The two prices are independent. BizDash only fills the bigger-unit price
  // as a suggestion while the user has not typed their own price. Clearing a
  // price never clears the other field.
  function handlePriceChange(value) {
    setPrice(value);
    if (!packPriceTouched) {
      const nextPackPrice = suggestedPackPrice(value, packSize);
      // Keep the bigger-unit price when the base price is cleared.
      if (nextPackPrice !== "") setPackPrice(nextPackPrice);
    }
  }

  function handlePackSizeChange(value) {
    setPackSize(value);
    if (!packPriceTouched) {
      const nextPackPrice = suggestedPackPrice(price, value);
      // Keep the bigger-unit price when the pack size is cleared.
      if (nextPackPrice !== "") setPackPrice(nextPackPrice);
    }
  }

  function handlePackPriceChange(value) {
    setPackPrice(value);
    // Any manual change (including clearing) is the user's own choice.
    // BizDash will not overwrite it later.
    setPackPriceTouched(true);
  }

  // Count stock in the selling unit only (no bigger unit).
  function chooseBaseCount() {
    if (countInPack && packSizeValid && enteredStockValue !== null) {
      setStock(String(enteredStockValue * packSizeValue));
    }
    setPackUnit("");
    setPackCustomUnit("");
    setPackPrice("");
    setPackPriceTouched(false);
    setCountMode("base");
  }

  // Count stock in a bigger unit (e.g. Carton).
  function choosePackCount(nextUnit) {
    const switching = packUnit !== nextUnit;
    if (countMode === "base" && enteredStockValue !== null) {
      if (enteredStockValue === 0) {
        setStock("0");
      } else if (packSizeValid && enteredStockValue % packSizeValue === 0) {
        setStock(String(enteredStockValue / packSizeValue));
      } else {
        setStock("");
      }
    } else if (countMode === "pack" && switching) {
      // A different bigger unit holds a different count; ask again.
      setStock("");
    }
    if (switching) {
      setPackPrice("");
      setPackPriceTouched(false);
    }
    setPackUnit(nextUnit);
    setPackCustomUnit("");
    setCountMode("pack");
  }

  async function handleSaveProduct() {
    if (saving || !business) return;

    // Every field is checked before saving, so incomplete data never lands
    // in the app or in reports.
    const trimmedName = name.trim();
    if (!trimmedName || trimmedName.length > PRODUCT_NAME_MAX) {
      showToast(t("Enter a product name (up to 120 characters)"), "error");
      return;
    }

    const validUnit =
      unit === "Other"
        ? customUnit.trim()
        : PRODUCT_UNITS.includes(unit)
          ? unit
          : "Piece";
    if (!validUnit || validUnit.length > 30) {
      showToast(t("Type a unit name (up to 30 characters)"), "error");
      return;
    }

    // Price: fill the price you know. If one price is typed, BizDash works
    // out the other one. A typed price is never overwritten.
    let validPrice = parsePositiveAmount(price);
    if (validPrice === null && hasPack && packPriceValue !== null && packSizeValid) {
      validPrice = parsePositiveAmount(
        Math.round((packPriceValue / packSizeValue) * 100) / 100,
      );
    }
    if (validPrice === null) {
      showToast(t("Enter a price greater than 0"), "error");
      return;
    }

    // Optional bigger unit (e.g. 1 Carton = 12 Bottle). Its price is optional:
    // when it is empty, BizDash uses price per unit x pack size.
    let packPayload = { pack_unit: null, pack_size: null, pack_price: null };
    if (hasPack) {
      if (!packLabel || packLabel.length > 30) {
        showToast(t("Type a bigger unit name (up to 30 characters)"), "error");
        return;
      }
      if (packLabel.toLowerCase() === validUnit.toLowerCase()) {
        showToast(t("Choose a different bigger unit"), "error");
        return;
      }
      if (packSizeValue === null || packSizeValue < 2) {
        showToast(t("Enter a whole number of 2 or more for the pack size"), "error");
        return;
      }
      const validPackPrice =
        packPriceValue !== null
          ? packPriceValue
          : parsePositiveAmount(
              Math.round(validPrice * packSizeValue * 100) / 100,
            );
      if (validPackPrice === null) {
        showToast(t("Enter a price greater than 0 for the bigger unit"), "error");
        return;
      }
      packPayload = {
        pack_unit: packLabel,
        pack_size: packSizeValue,
        pack_price: validPackPrice,
      };
    }

    // Stock is optional: an empty stock field is saved as 0. Stock is always
    // saved in the selling unit, so 3 cartons x 12 = 36 bottles.
    const stockIsBlank = String(stock).trim() === "";
    const enteredStock = stockIsBlank ? 0 : parseNonNegativeInteger(stock);
    const validStock =
      enteredStock === null
        ? null
        : countInPack && packPayload.pack_size
          ? enteredStock * packPayload.pack_size
          : enteredStock;
    if (validStock === null || validStock > 100000000) {
      showToast(t("Stock must be a whole number of 0 or more"), "error");
      return;
    }

    // Low-stock alert is optional: empty uses the default (5).
    const validThreshold =
      String(threshold).trim() === ""
        ? DEFAULT_LOW_STOCK
        : parseNonNegativeInteger(threshold, 100000);
    if (validThreshold === null) {
      showToast(t("Low-stock alert must be a whole number between 0 and 100000"), "error");
      return;
    }

    setSaving(true);
    try {
      const payload = editingId
        ? {
            name: trimmedName,
            price: validPrice,
            stock: validStock,
            unit: validUnit,
            ...packPayload,
            low_stock_threshold: validThreshold,
          }
        : {
            business_id: business.id,
            name: trimmedName,
            price: validPrice,
            stock: validStock,
            unit: validUnit,
            ...packPayload,
            low_stock_threshold: validThreshold,
          };

      const { data, error, skipped } = await saveProductRow(payload);
      const savedLabel = editingId ? t("Product updated") : t("Product added");

      if (error || !data || data.length === 0) {
        console.error(
          error || (editingId ? "Product was not updated" : "Product was not created"),
        );
        showToast(friendlySaveError(error), "error");
        return;
      }

      if (editingId) {
        setProducts((prev) =>
          prev.map((p) => (p.id === editingId ? data[0] : p)),
        );
        logAudit(business.id, {
          actorName: actorNameFor(business),
          action: "Product updated",
          entity: "product",
          detail: trimmedName + " · " + formatTZS(validPrice),
        });
      } else {
        setProducts((prev) => [...prev, data[0]]);
        logAudit(business.id, {
          actorName: actorNameFor(business),
          action: "Product added",
          entity: "product",
          detail: trimmedName + " · " + formatTZS(validPrice),
        });
      }

      showToast(
        skipped
          ? savedLabel + " — " + t("Some details could not be saved. Please contact support.")
          : savedLabel,
        "success",
      );

      closeForm();
    } catch (saveError) {
      console.error(saveError);
      showToast(t("Couldn't save the product — try again"), "error");
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeleteProduct() {
    if (!business || !deleteTarget || deletingProduct) return;
    const product = deleteTarget;
    setDeletingProduct(true);

    const { data, error } = await supabase
      .from("products")
      .delete()
      .eq("id", product.id)
      .eq("business_id", business.id)
      .select("id");

    if (error || !data || data.length === 0) {
      console.error(error || "Product was not deleted");
      setDeletingProduct(false);
      setDeleteTarget(null);
      showToast(t("Couldn't delete product — try again"), "error");
      return;
    }

    setDeletingProduct(false);
    setDeleteTarget(null);
    setProducts((prev) => prev.filter((p) => p.id !== product.id));
    logAudit(business.id, {
      actorName: actorNameFor(business),
      action: "Product deleted",
      entity: "product",
      detail: product.name,
    });
    showToast(t("Product deleted"), "success");
  }

  if (businessLoading) {
    return (
      <div className="inventory">
        <div className="topbar">
          <div className="biz-name">{t("Stock")}</div>
        </div>
        <div className="empty-state">{t("Loading...")}</div>
      </div>
    );
  }

  if (!business && businessError) {
    return (
      <div className="inventory">
        <div className="topbar">
          <div className="biz-name">{t("Stock")}</div>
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
      <div className="inventory">
        <div className="topbar">
          <div className="biz-name">{t("Stock")}</div>
        </div>
        <div className="empty-state">
          {t("Your business isn't set up yet. Finish setup to add products.")}
        </div>
      </div>
    );
  }

  const sortedProducts = getSortedProducts();
  const unitOptions = PRODUCT_UNITS;
  const packUnitOptions = PACK_UNIT_OPTIONS.filter(
    (option) =>
      option === "Other" ||
      option.toLowerCase() !== (baseUnitLabel || "Piece").toLowerCase(),
  );
  const reorderItems = products
    .map((product) => {
      const stockValue = Number(product.stock) || 0;
      const alertAt = lowStockThreshold(product);
      const sold = soldFor(product);
      const twoWeekNeed = Math.ceil((sold / 30) * 14);
      const suggestedQty = Math.max(alertAt + twoWeekNeed - stockValue, 0);
      return {
        ...product,
        stockValue,
        alertAt,
        sold,
        suggestedQty,
      };
    })
    .filter((item) => item.suggestedQty > 0)
    .sort(
      (a, b) => b.sold - a.sold || a.stockValue - b.stockValue,
    )
    .slice(0, 10);

  return (
    <div className="inventory">
      <div className="topbar">
        <div className="biz-name">{t("Stock")}</div>
        <div className="topbar-right">
          <button
            type="button"
            className="debt-btn primary"
            onClick={atLimit ? undefined : openAddForm}
            disabled={atLimit}
          >
            + {t("Add product")}
          </button>
        </div>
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

      {!isLoading && !loadError && products.length === 0 && (
        <div className="empty-state">
          {t("No products yet. Tap + to add your first item.")}
        </div>
      )}

      {!isLoading && !loadError && products.length > 0 && (
        <div className="sort-row">
          <span className="sort-label">{t("Sort by")}</span>
          <select
            className="sort-select"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            aria-label={t("Sort by")}
          >
            <option value="name">{t("Name")}</option>
            <option value="stock">{t("Stock (low to high)")}</option>
            <option value="price">{t("Price (low to high)")}</option>
          </select>
        </div>
      )}

      {!isLoading && !loadError && reorderItems.length > 0 && (
        <>
          <div className="section-head">
            <h3>{t("Reorder suggestions")}</h3>
          </div>
          <div className="panel reorder-panel">
            {reorderItems.map((item) => (
              <div key={item.id} className="reorder-row">
                <div className="reorder-main">
                  <div className="inv-name">{item.name}</div>
                  <div className="debt-sub">
                    {item.stockValue} {unitText(productUnit(item))} {t("in stock")} ·{" "}
                    {item.alertAt} · {item.sold} {unitText(productUnit(item))} {t("sold")}
                  </div>
                </div>
                <div className="reorder-qty">
                  {t("Order {n}", {
                    n: item.suggestedQty + " " + unitText(productUnit(item)),
                  })}
                </div>
              </div>
            ))}
            <p className="debt-note">
              {t("Suggested from the last 30 days of sales. Adjust before ordering.")}
            </p>
          </div>
        </>
      )}

      <div className="list">
        {!isLoading &&
          !loadError &&
          sortedProducts.map((p) => {
            const low = Number(p.stock) <= lowStockThreshold(p);
            const pack = productPack(p);
            const packs = pack
              ? Math.floor((Number(p.stock) || 0) / pack.size)
              : 0;
            const packNote = pack
              ? " (" + packs + " " + unitText(pack.unit) + ")"
              : "";
            return (
              <div key={p.id} className="inv-item">
                <div className="inv-main">
                  <div className="inv-name">{p.name}</div>
                  <div className={low ? "inv-stock low" : "inv-stock ok"}>
                    {low && <AlertIcon size={12} className="inline-icon" />}
                    {low
                      ? p.stock + " " + unitText(productUnit(p)) + packNote + " " + t("left — low stock")
                      : p.stock + " " + unitText(productUnit(p)) + packNote + " " + t("in stock")}
                  </div>
                  <div className="inv-actions">
                    <button
                      type="button"
                      className="inv-btn"
                      onClick={() => openEditForm(p)}
                    >
                      {t("Edit")}
                    </button>
                    <button
                      type="button"
                      className="inv-btn danger"
                      onClick={() => setDeleteTarget(p)}
                    >
                      {t("Delete")}
                    </button>
                  </div>
                </div>
                <div className="inv-price">
                  {formatTZS(p.price)}
                  {pack && (
                    <div className="debt-sub">
                      {formatTZS(pack.price)} / {unitText(pack.unit)}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
      </div>

      {!hasPremiumAccess && !isLoading && !loadError && (
        <div className="product-limit-note">
          {t("{n} of 10 products used", { n: products.length })}
        </div>
      )}

      {atLimit && !showForm && (
        <div className="notice">
          <div className="status-label">Premium</div>
          <p>{t("Free accounts can save 10 products. Premium removes this limit.")}</p>
        </div>
      )}

      {showForm && (
        <div className="modal-overlay" onClick={closeForm}>
          <div
            className="panel modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={editingId ? t("Edit product") : t("Add product")}
            onClick={(e) => e.stopPropagation()}
          >
            <h3>{editingId ? t("Edit product") : t("Add product")}</h3>

            <label className="field-label" htmlFor="product-name">
              {t("Product name")}
            </label>
            <input
              id="product-name"
              className="modal-input"
              placeholder={t("Product name")}
              maxLength={PRODUCT_NAME_MAX}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />

            <div className="field-label">{t("Selling unit")}</div>
            <div
              className="plan-chips"
              role="group"
              aria-label={t("Selling unit")}
            >
              {unitOptions.map((option) => (
                <button
                  type="button"
                  key={option}
                  className={unit === option ? "chip chip-active" : "chip"}
                  onClick={() => setUnit(option)}
                  aria-pressed={unit === option}
                >
                  {t(option)}
                </button>
              ))}
            </div>
            {unit === "Other" && (
              <input
                className="modal-input"
                aria-label={t("Type a unit name (up to 30 characters)")}
                placeholder={t("Type a unit name (up to 30 characters)")}
                maxLength={30}
                value={customUnit}
                onChange={(e) => setCustomUnit(e.target.value)}
              />
            )}
            <p className="debt-note stock-unit-hint">
              {t("Pick the unit you sell one item in. If you are not sure how many pieces are inside a packet or carton, just pick the unit you know.")}
            </p>

            <div className="field-label">{t("How do you count your stock?")}</div>
            <div
              className="plan-chips"
              role="group"
              aria-label={t("How do you count your stock?")}
            >
              <button
                type="button"
                className={packUnit === "" ? "chip chip-active" : "chip"}
                onClick={chooseBaseCount}
                aria-pressed={packUnit === ""}
              >
                {t(baseUnitLabel || "Piece")}
              </button>
              {packUnitOptions.map((option) => (
                <button
                  type="button"
                  key={option}
                  className={packUnit === option ? "chip chip-active" : "chip"}
                  onClick={() => choosePackCount(option)}
                  aria-pressed={packUnit === option}
                >
                  {t(option)}
                </button>
              ))}
            </div>
            {packUnit === "Other" && (
              <input
                className="modal-input"
                aria-label={t("Type a bigger unit name (up to 30 characters)")}
                placeholder={t("Type a bigger unit name (up to 30 characters)")}
                maxLength={30}
                value={packCustomUnit}
                onChange={(e) => setPackCustomUnit(e.target.value)}
              />
            )}
            <p className="debt-note stock-unit-hint">
              {hasPack
                ? t(
                    "Example: you sell {unit} but you count stock in {pack}. Tell BizDash how many {unit} are inside one {pack}.",
                    {
                      unit: t(baseUnitLabel || "Piece"),
                      pack: t(packLabel || "Bigger unit (optional)"),
                    },
                  )
                : t("Example: you sell Bottles but you count stock in Cartons. Pick Cartons above and BizDash will ask how many Bottles are inside one Carton.")}
            </p>

            {hasPack && (
              <>
                <label className="field-label" htmlFor="product-pack-size">
                  {t("How many {unit} are in 1 {pack}?", {
                    unit: t(baseUnitLabel || "Piece"),
                    pack: t(packLabel || "Bigger unit (optional)"),
                  })}
                </label>
                {presets.length > 0 && (
                  <div
                    className="plan-chips"
                    role="group"
                    aria-label={t("Popular sizes")}
                  >
                    {presets.map((n) => (
                      <button
                        type="button"
                        key={n}
                        className={
                          String(packSizeValue) === String(n) ? "chip chip-active" : "chip"
                        }
                        onClick={() => handlePackSizeChange(String(n))}
                        aria-pressed={String(packSizeValue) === String(n)}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                )}
                <input
                  id="product-pack-size"
                  className="modal-input"
                  type="number"
                  inputMode="numeric"
                  min="2"
                  max="100000"
                  step="1"
                  placeholder={t("Pack size")}
                  value={packSize}
                  onChange={(e) => handlePackSizeChange(e.target.value)}
                />
                <p className="debt-note stock-unit-hint">
                  {t("Pack size")}: {t("The number of {unit} inside one {pack}. Sizes can differ by supplier, so check your pack or invoice.", {
                    unit: t(baseUnitLabel || "Piece"),
                    pack: t(packLabel || "Bigger unit (optional)"),
                  })}
                </p>
              </>
            )}

            <label className="field-label" htmlFor="product-stock">
              {t("Stock ({unit})", { unit: t(countUnitLabel) })}
            </label>
            <input
              id="product-stock"
              className="modal-input"
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              placeholder={t("Stock ({unit})", { unit: t(countUnitLabel) })}
              value={stock}
              onChange={(e) => setStock(e.target.value)}
            />
            <p className="debt-note stock-unit-hint">
              {countInPack && packSizeValid ? (
                <>
                  {t("1 {pack} = {n} {unit}", {
                    pack: t(packLabel || "Bigger unit (optional)"),
                    n: packSizeValue,
                    unit: t(baseUnitLabel || "Piece"),
                  })}
                  {enteredStockValue !== null
                    ? " · " +
                      t("{n} {unit} in stock", {
                        n: enteredStockValue * packSizeValue,
                        unit: t(baseUnitLabel || "Piece"),
                      })
                    : ""}
                </>
              ) : (
                t("Enter the stock count in the unit you picked, e.g. 3 sacks or 12 packets. You can leave stock empty and add it later after counting.")
              )}
            </p>

            <label className="field-label" htmlFor="product-price">
              {t("Price per {unit} (TZS)", {
                unit: t(baseUnitLabel || "Piece"),
              })}
            </label>
            <input
              id="product-price"
              className="modal-input"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              placeholder={t("Price per {unit} (TZS)", {
                unit: t(baseUnitLabel || "Piece"),
              })}
              value={price}
              onChange={(e) => handlePriceChange(e.target.value)}
            />
            {hasPack && (
              <p className="debt-note stock-unit-hint">
                {t("Optional — leave empty if you typed the bigger-unit price below.")}
              </p>
            )}

            {hasPack && (
              <>
                <label className="field-label" htmlFor="product-pack-price">
                  {t("Price per {unit} (TZS)", {
                    unit: t(packLabel || "Bigger unit (optional)"),
                  })}
                </label>
                <input
                  id="product-pack-price"
                  className="modal-input"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  placeholder={t("Optional — BizDash works it out")}
                  value={packPrice}
                  onChange={(e) => handlePackPriceChange(e.target.value)}
                />
                <p className="debt-note stock-unit-hint">
                  {t("Type the price you know. BizDash works out the other price. You can also type your own price for both.")}
                </p>
              </>
            )}

            {expectedTotal !== null && baseStockValue !== null && (
              <div className="panel stock-value-card">
                <div className="debt-sub">
                  {t("{n} {unit} in stock", {
                    n: baseStockValue,
                    unit: t(baseUnitLabel || "Piece"),
                  })}
                </div>
                <div className="stock-value-total">
                  {t("Stock value: {amount}", {
                    amount: formatTZS(expectedTotal),
                  })}
                </div>
              </div>
            )}

            <label className="field-label" htmlFor="product-threshold">
              {t("Low-stock alert at ({unit})", {
                unit: t(baseUnitLabel || "Piece"),
              })}
            </label>
            <input
              id="product-threshold"
              className="modal-input"
              type="number"
              inputMode="numeric"
              min="0"
              max="100000"
              step="1"
              placeholder={t("Optional — default 5")}
              value={threshold}
              onChange={(e) => setThreshold(e.target.value)}
            />
            <p className="debt-note stock-unit-hint">
              {t("You get a low-stock warning when stock is at or below this number.")}{" "}
              {t("Leave empty to use 5.")}
              {hasPack && packSizeValid && thresholdValue !== null && thresholdValue % packSizeValue === 0
                ? " · " +
                  t("= {n} {unit}", {
                    n: thresholdValue / packSizeValue,
                    unit: t(packLabel || "Bigger unit (optional)"),
                  })
                : ""}
            </p>

            <button
              type="button"
              className="big-btn"
              disabled={saving}
              onClick={handleSaveProduct}
            >
              {saving
                ? t("Saving...")
                : editingId
                  ? t("Save changes")
                  : t("Save product")}
            </button>
            <button type="button" className="cancel-btn" onClick={closeForm}>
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
            ? t('Delete "{name}"? This cannot be undone.', {
                name: deleteTarget.name,
              })
            : ""
        }
        confirmLabel={t("Delete")}
        busy={deletingProduct}
        onConfirm={confirmDeleteProduct}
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

export default Inventory;
