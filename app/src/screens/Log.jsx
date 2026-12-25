import { useState, useEffect } from "react";
import { supabase } from "../supabaseClient";
import { useAppData } from "../context/AppDataContext";
import { PAYMENT_METHODS } from "../paymentMethods";
import {
  formatTZS,
  parsePositiveAmount,
  parsePositiveInteger,
  productPack,
  productUnit,
} from "../utils";
import {
  readQueue,
  enqueue,
  clearFailedQueue,
  flushQueue,
  isOnline,
  onQueueChange,
  onOnlineChange,
} from "../offline";
import { logAudit, actorNameFor } from "../audit";
import { useT } from "../i18n";

function getNowForInput() {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 16);
}

function Log() {
  const {
    business,
    loading: businessLoading,
    error: businessError,
    refreshBusiness,
  } = useAppData();
  const t = useT();
  const [type, setType] = useState("sale");
  const [amount, setAmount] = useState("");
  const [products, setProducts] = useState([]);
  const [isLoadingProducts, setIsLoadingProducts] = useState(true);
  const [productsError, setProductsError] = useState("");
  const [productsReload, setProductsReload] = useState(0);
  const [selectedProductId, setSelectedProductId] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [sellUnit, setSellUnit] = useState("base");
  const [transactionDate, setTransactionDate] = useState(getNowForInput());
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null); // { message, type: 'success' | 'error' }
  const [queue, setQueue] = useState([]);
  const [online, setOnline] = useState(isOnline());
  const [syncing, setSyncing] = useState(false);

  const selectedProduct = products.find((p) => p.id === selectedProductId);
  const cacheKey = business ? "bizdash_products_cache_" + business.id : "";

  function readProductCache() {
    if (!cacheKey) return [];
    try {
      const raw = localStorage.getItem(cacheKey);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (cacheError) {
      console.error(cacheError);
      return [];
    }
  }

  useEffect(() => {
    if (!business) return;
    let cancelled = false;

    async function loadProducts() {
      setIsLoadingProducts(true);
      const cached = readProductCache();

      if (!isOnline()) {
        if (cached.length > 0) {
          setProducts(cached);
          setProductsError("");
        } else {
          setProductsError(
            t("You are offline and no saved product list is on this device yet."),
          );
        }
        setIsLoadingProducts(false);
        return;
      }

      const { data, error } = await supabase
        .from("products")
        .select("*")
        .eq("business_id", business.id)
        .order("name")
        .limit(100);

      if (cancelled) return;

      if (error) {
        console.error(error);
        if (cached.length > 0) {
          setProducts(cached);
          setProductsError(
            t("Showing saved products. Inventory couldn't refresh right now."),
          );
        } else {
          setProductsError(
            t("Couldn't load your products. Check your connection and try again."),
          );
        }
      } else {
        setProducts(data || []);
        setProductsError("");
        try {
          localStorage.setItem(cacheKey, JSON.stringify(data || []));
        } catch (cacheError) {
          console.error(cacheError);
        }
      }
      setIsLoadingProducts(false);
    }

    loadProducts();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business, productsReload]);

  useEffect(() => {
    if (!business) return;
    const refresh = () => {
      setQueue(readQueue(business.id));
      setOnline(isOnline());
    };
    const timer = setTimeout(refresh, 0);
    const unsubscribeQueue = onQueueChange(refresh);
    const unsubscribeOnline = onOnlineChange(refresh);
    return () => {
      clearTimeout(timer);
      unsubscribeQueue();
      unsubscribeOnline();
    };
  }, [business]);

  useEffect(() => {
    if (!business || !online || syncing || queue.length === 0) return;
    let cancelled = false;

    async function autoSync() {
      setSyncing(true);
      const result = await flushQueue(supabase, business.id);
      if (cancelled) return;
      setSyncing(false);
      setQueue(readQueue(business.id));
      if (result.synced > 0) {
        showToast(
          t("Synced") + ": " + result.synced,
          result.failed > 0 ? "error" : "success",
        );
      }
    }

    autoSync();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business, online, queue.length]);

  function priceForUnit(product, mode) {
    if (!product) return 0;
    const pack = productPack(product);
    return mode === "pack" && pack ? pack.price : Number(product.price);
  }

  function selectProduct(productId) {
    const next = selectedProductId === productId ? null : productId;
    setSelectedProductId(next);
    setSellUnit("base");
    const product = products.find((p) => p.id === next);
    if (product) {
      const qty = parsePositiveInteger(quantity) ?? 1;
      setAmount(String(Math.round(Number(product.price) * qty * 100) / 100));
    }
  }

  function changeSellUnit(mode) {
    setSellUnit(mode);
    const product = products.find((p) => p.id === selectedProductId);
    if (product) {
      const qty = parsePositiveInteger(quantity) ?? 1;
      setAmount(String(Math.round(priceForUnit(product, mode) * qty * 100) / 100));
    }
  }

  function changeQuantity(value) {
    setQuantity(value);
    const product = products.find((p) => p.id === selectedProductId);
    if (product) {
      const qty = parsePositiveInteger(value);
      if (qty !== null) {
        setAmount(String(Math.round(priceForUnit(product, sellUnit) * qty * 100) / 100));
      }
    }
  }

  function showToast(message, toastType) {
    setToast({ message: message, type: toastType });
    setTimeout(() => setToast(null), 3500);
  }

  async function handleSyncNow() {
    if (!business || syncing || !isOnline()) return;
    setSyncing(true);
    const result = await flushQueue(supabase, business.id);
    setSyncing(false);
    setQueue(readQueue(business.id));
    if (result.failed > 0) {
      showToast(
        t("Synced") + ": " + result.synced + " · " + t("Failed") + ": " + result.failed,
        "error",
      );
    } else if (result.synced > 0) {
      showToast(
        t("Synced") + ": " + result.synced,
        "success",
      );
    }
  }

  function resetForm() {
    setAmount("");
    setSelectedProductId(null);
    setQuantity(1);
    setSellUnit("base");
    setTransactionDate(getNowForInput());
    setPaymentMethod("cash");
  }

  // Inserts a transaction and retries without optional new columns when the
  // database migration has not been run yet. Returns which fields were skipped.
  async function insertTransactionWithFallback(basePayload) {
    const payload = { ...basePayload };
    const skipped = [];
    let result = await supabase
      .from("transactions")
      .insert(payload)
      .select("id")
      .single();

    const optionalFields = [
      {
        pattern: /payment_method/i,
        keys: ["payment_method"],
        label: "payment method",
      },
      {
        pattern: /item_name|unit_price/i,
        keys: ["item_name", "unit_price"],
        label: "receipt details",
      },
      {
        pattern: /\bunit\b/i,
        keys: ["unit"],
        label: "sale unit",
      },
    ];

    while (result.error) {
      const group = optionalFields.find(
        (candidate) =>
          !skipped.includes(candidate.label) &&
          candidate.pattern.test(result.error.message || ""),
      );
      if (!group) break;
      skipped.push(group.label);
      group.keys.forEach((key) => delete payload[key]);
      result = await supabase
        .from("transactions")
        .insert(payload)
        .select("id")
        .single();
    }

    return { ...result, skipped };
  }

  async function saveExpense(validAmount) {
    const payload = {
      business_id: business.id,
      type: "expense",
      amount: validAmount,
      product_id: null,
      quantity: null,
      created_at: new Date(transactionDate).toISOString(),
      payment_method: paymentMethod,
    };

    const { error: insertError, skipped } = await insertTransactionWithFallback(payload);

    if (insertError) {
      console.error(insertError);
      showToast(t("Couldn't save transaction — try again"), "error");
      return;
    }

    logAudit(business.id, {
      actorName: actorNameFor(business),
      action: "Expense logged",
      entity: "transaction",
      detail: formatTZS(validAmount),
    });

    showToast(
      skipped.length > 0
        ? t("Expense logged") + " — " + skipped.join(" / ") + ". " + t("Run the latest database migration.")
        : t("Expense logged"),
      "success",
    );
    resetForm();
  }

  // Fallback when the record_sale database function has not been created yet.
  async function saveSaleWithoutRpc(validAmount, product, qty, meta) {
    const unitPrice =
      meta?.unitPrice ??
      (product ? Math.round(Number(product.price) * 100) / 100 : null);
    const stockQty = meta?.stockQty ?? qty;
    const unitLabel = meta?.unitLabel ?? (product ? productUnit(product) : null);
    const payload = {
      business_id: business.id,
      type: "sale",
      amount: validAmount,
      product_id: product ? product.id : null,
      quantity: product ? qty : null,
      unit: product ? unitLabel : null,
      created_at: new Date(transactionDate).toISOString(),
      payment_method: paymentMethod,
      item_name: product ? String(product.name).trim().slice(0, 120) : null,
      unit_price: product ? unitPrice : null,
    };

    const {
      data: inserted,
      error: insertError,
      skipped,
    } = await insertTransactionWithFallback(payload);

    if (insertError || !inserted) {
      console.error(insertError);
      showToast(t("Couldn't save transaction — try again"), "error");
      return;
    }

    if (product) {
      const { data: updated, error: updateError } = await supabase
        .from("products")
        .update({ stock: Number(product.stock) - stockQty })
        .eq("id", product.id)
        .eq("business_id", business.id)
        .gte("stock", stockQty)
        .select("id");

      if (updateError || !updated || updated.length === 0) {
        console.error(updateError || "stock changed");
        // Roll back the transaction so stock and sales stay in sync.
        await supabase
          .from("transactions")
          .delete()
          .eq("id", inserted.id)
          .eq("business_id", business.id);
        showToast(t("Couldn't update stock — sale not saved"), "error");
        return;
      }

      setProducts((prev) =>
        prev.map((p) =>
          p.id === product.id ? { ...p, stock: Number(p.stock) - stockQty } : p,
        ),
      );
    }

    logAudit(business.id, {
      actorName: actorNameFor(business),
      action: "Sale logged",
      entity: "transaction",
      detail:
        (product ? product.name : "Sale") +
        (product ? " x " + qty + " " + t(unitLabel) : "") +
        " · " +
        formatTZS(validAmount),
    });

    showToast(
      skipped.length > 0
        ? t("Sale logged") + " — " + skipped.join(" / ") + ". " + t("Run the latest database migration.")
        : t("Sale logged"),
      "success",
    );
    resetForm();
  }

  async function handleSaveTransaction() {
    if (saving || !business) return;

    const validAmount = parsePositiveAmount(amount);
    if (validAmount === null) {
      showToast(t("Enter an amount greater than 0"), "error");
      return;
    }

    const createdDate = new Date(transactionDate);
    if (Number.isNaN(createdDate.getTime())) {
      showToast(t("Choose a valid date and time"), "error");
      return;
    }

    const product =
      type === "sale" && selectedProductId
        ? products.find((p) => p.id === selectedProductId)
        : null;
    const pack = product ? productPack(product) : null;
    const usePack = Boolean(pack && sellUnit === "pack");
    let qty = null;
    let unitPrice = null;
    let unitLabel = null;
    let stockQty = 0;
    if (type === "sale" && selectedProductId) {
      if (!product) {
        showToast(t("Choose a product again"), "error");
        return;
      }
      qty = parsePositiveInteger(quantity);
      if (qty === null) {
        showToast(t("Quantity must be a whole number of 1 or more"), "error");
        return;
      }
      unitPrice = usePack ? pack.price : Number(product.price);
      if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
        showToast(t("This product has no valid price. Edit it in Stock first."), "error");
        return;
      }
      unitLabel = usePack ? pack.unit : productUnit(product);
      stockQty = usePack ? qty * pack.size : qty;
      if (Number(product.stock) < stockQty) {
        showToast(
          t("Not enough stock for this sale") +
            " (" +
            product.stock +
            " " +
            t(productUnit(product)) +
            ")",
          "error",
        );
        return;
      }
    }

    const saleTotal = product
      ? Math.round(unitPrice * qty * 100) / 100
      : validAmount;
    const createdAt = createdDate.toISOString();

    if (!isOnline()) {
      const item = {
        kind: type === "expense" ? "expense" : "sale",
        label:
          type === "expense"
            ? "Expense " + formatTZS(validAmount)
            : product
              ? product.name + " x " + qty + " " + t(unitLabel)
              : "Sale " + formatTZS(validAmount),
        rpc:
          type === "sale"
            ? {
                p_business_id: business.id,
                p_amount: product ? null : validAmount,
                p_product_id: product ? product.id : null,
                p_quantity: product ? qty : null,
                p_created_at: createdAt,
                p_payment_method: paymentMethod,
                p_unit_size: usePack ? pack.size : 1,
              }
            : null,
        fallback:
          type === "expense"
            ? {
                business_id: business.id,
                type: "expense",
                amount: validAmount,
                product_id: null,
                quantity: null,
                created_at: createdAt,
                payment_method: paymentMethod,
              }
            : {
                business_id: business.id,
                type: "sale",
                amount: saleTotal,
                product_id: product ? product.id : null,
                quantity: product ? qty : null,
                unit: product ? unitLabel : null,
                created_at: createdAt,
                payment_method: paymentMethod,
                item_name: product
                  ? String(product.name).trim().slice(0, 120)
                  : null,
                unit_price: product ? unitPrice : null,
              },
        productId: product ? product.id : null,
        productQty: product ? stockQty : null,
      };
      enqueue(business.id, item);
      setQueue(readQueue(business.id));
      showToast(
        t("Saved offline — it will sync when internet returns"),
        "success",
      );
      resetForm();
      return;
    }

    setSaving(true);
    try {
      if (type === "expense") {
        await saveExpense(validAmount);
        return;
      }

      const { error: rpcError } = await supabase.rpc("record_sale", {
        p_business_id: business.id,
        p_amount: product ? null : validAmount,
        p_product_id: product ? product.id : null,
        p_quantity: product ? qty : null,
        p_created_at: createdAt,
        p_payment_method: paymentMethod,
        p_unit_size: usePack ? pack.size : 1,
      });

      if (!rpcError) {
        if (product) {
          setProducts((prev) =>
            prev.map((p) =>
              p.id === product.id
                ? { ...p, stock: Number(p.stock) - stockQty }
                : p,
            ),
          );
        }
        logAudit(business.id, {
          actorName: actorNameFor(business),
          action: "Sale logged",
          entity: "transaction",
          detail:
            (product ? product.name : "Sale") +
            (product ? " x " + qty + " " + t(unitLabel) : "") +
            " · " +
            formatTZS(saleTotal),
        });
        showToast(t("Sale logged"), "success");
        resetForm();
        return;
      }

      const functionMissing =
        /record_sale|could not find the function|schema cache/i.test(
          rpcError.message || "",
        );

      if (functionMissing) {
        await saveSaleWithoutRpc(
          saleTotal,
          product,
          qty,
          product ? { unitPrice, unitLabel, stockQty } : undefined,
        );
        return;
      }

      console.error(rpcError);
      if (/not enough stock/i.test(rpcError.message || "")) {
        showToast(t("Not enough stock for this sale"), "error");
      } else if (/product not found/i.test(rpcError.message || "")) {
        showToast(t("That product was not found. Reload and try again."), "error");
      } else if (/invalid payment method/i.test(rpcError.message || "")) {
        showToast(t("Choose a valid payment method"), "error");
      } else {
        showToast(t("Couldn't save transaction — try again"), "error");
      }
    } catch (saveError) {
      console.error(saveError);
      showToast(t("Couldn't save transaction — try again"), "error");
    } finally {
      setSaving(false);
    }
  }

  if (businessLoading) {
    return (
      <div className="log">
        <div className="topbar">
          <div className="biz-name">{t("Log a transaction")}</div>
        </div>
        <div className="empty-state">{t("Loading...")}</div>
      </div>
    );
  }

  if (!business && businessError) {
    return (
      <div className="log">
        <div className="topbar">
          <div className="biz-name">{t("Log a transaction")}</div>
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
      <div className="log">
        <div className="topbar">
          <div className="biz-name">{t("Log a transaction")}</div>
        </div>
        <div className="empty-state">
          {t("Your business isn't set up yet. Finish setup to start logging.")}
        </div>
      </div>
    );
  }

  return (
    <div className="log">
      <div className="topbar">
        <div className="biz-name">{t("Log a transaction")}</div>
      </div>

      {(!online || queue.length > 0) && (
        <div className="offline-banner" role="status">
          <div className="offline-banner-text">
            {online
              ? t("Some offline entries are waiting to sync.")
              : t(
                  "You are offline. Sales and expenses are saved on this device and sync when internet returns.",
                )}
            {queue.length > 0 ? " (" + queue.length + ")" : ""}
          </div>
          {queue
            .filter((item) => item.status === "failed")
            .slice(0, 3)
            .map((item) => (
              <div key={item.id} className="offline-fail">
                {item.label}: {item.error}
              </div>
            ))}
          <div className="offline-actions">
            {online && (
              <button
                type="button"
                className="debt-btn primary"
                onClick={handleSyncNow}
                disabled={syncing}
              >
                {syncing ? t("Syncing...") : t("Sync now")}
              </button>
            )}
            {queue.some((item) => item.status === "failed") && (
              <button
                type="button"
                className="debt-btn"
                onClick={() => {
                  clearFailedQueue(business.id);
                  setQueue(readQueue(business.id));
                }}
              >
                {t("Remove failed")}
              </button>
            )}
          </div>
        </div>
      )}

      <div className="toggle-group" role="group" aria-label={t("Transaction type")}>
        <button
          type="button"
          className={`toggle-btn ${type === "sale" ? "on sale" : ""}`}
          onClick={() => setType("sale")}
          aria-pressed={type === "sale"}
        >
          {t("Sale")}
        </button>
        <button
          type="button"
          className={`toggle-btn ${type === "expense" ? "on expense" : ""}`}
          onClick={() => setType("expense")}
          aria-pressed={type === "expense"}
        >
          {t("Expense")}
        </button>
      </div>

      <div className="amount-wrap">
        <label className="cur" htmlFor="log-amount">
          TZS
        </label>
        <input
          id="log-amount"
          className="amount-input"
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          placeholder="0"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </div>

      <div className="date-wrap">
        <label className="cur" htmlFor="log-date">
          {t("When")}
        </label>
        <input
          id="log-date"
          className="date-input"
          type="datetime-local"
          value={transactionDate}
          onChange={(e) => setTransactionDate(e.target.value)}
        />
      </div>

      <div className="section-head">
        <h3>{t("Payment method")}</h3>
      </div>
      <div className="plan-chips">
        {PAYMENT_METHODS.map((m) => (
          <button
            key={m.id}
            type="button"
            className={paymentMethod === m.id ? "chip chip-active" : "chip"}
            onClick={() => setPaymentMethod(m.id)}
            aria-pressed={paymentMethod === m.id}
          >
            {t(m.label)}
          </button>
        ))}
      </div>

      {type === "sale" && (
        <>
          <div className="section-head">
            <h3>{t("Link to a product (optional)")}</h3>
          </div>

          {isLoadingProducts && (
            <div className="empty-state">{t("Loading your inventory...")}</div>
          )}

          {!isLoadingProducts && productsError && (
            <div className="inline-error" role="alert">
              {productsError}
              <button
                type="button"
                className="text-btn"
                onClick={() => setProductsReload((n) => n + 1)}
              >
                {t("Try again")}
              </button>
            </div>
          )}

          {!isLoadingProducts && !productsError && products.length === 0 && (
            <div className="empty-state">
              {t("No products yet. Add items in Stock to link sales.")}
            </div>
          )}

          {!isLoadingProducts && !productsError && products.length > 0 && (
            <div className="product-pick-list">
              {products.map((p) => (
                <button
                  type="button"
                  key={p.id}
                  className={`pick-item ${selectedProductId === p.id ? "selected" : ""}`}
                  onClick={() => selectProduct(p.id)}
                  aria-pressed={selectedProductId === p.id}
                >
                  <span className="pick-main">
                    <span className="pick-name">{p.name}</span>
                    <span className="pick-meta">
                      {p.stock} {t(productUnit(p))}
                      {productPack(p)
                        ? " · " +
                          Math.floor((Number(p.stock) || 0) / productPack(p).size) +
                          " " +
                          t(productPack(p).unit)
                        : ""}
                    </span>
                  </span>
                  <span className="pick-price">
                    {formatTZS(
                      sellUnit === "pack" && productPack(p)
                        ? productPack(p).price
                        : p.price,
                    )}
                  </span>
                </button>
              ))}
            </div>
          )}
          {selectedProductId && (
            <>
              {selectedProduct && productPack(selectedProduct) && (
                <>
                  <div className="field-label">{t("Sell in")}</div>
                  <div
                    className="plan-chips"
                    role="group"
                    aria-label={t("Sell in")}
                  >
                    <button
                      type="button"
                      className={sellUnit === "base" ? "chip chip-active" : "chip"}
                      onClick={() => changeSellUnit("base")}
                      aria-pressed={sellUnit === "base"}
                    >
                      {t(productUnit(selectedProduct))}
                    </button>
                    <button
                      type="button"
                      className={sellUnit === "pack" ? "chip chip-active" : "chip"}
                      onClick={() => changeSellUnit("pack")}
                      aria-pressed={sellUnit === "pack"}
                    >
                      {t(productPack(selectedProduct).unit)}
                    </button>
                  </div>
                </>
              )}
              <div className="qty-wrap">
                <label className="cur" htmlFor="log-qty">
                  {t("Qty")}
                  {selectedProduct
                    ? " (" +
                      t(
                        sellUnit === "pack" && productPack(selectedProduct)
                          ? productPack(selectedProduct).unit
                          : productUnit(selectedProduct),
                      ) +
                      ")"
                    : ""}
                </label>
                <input
                  id="log-qty"
                  className="amount-input qty-input"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  step="1"
                  max="100000"
                  value={quantity}
                  onChange={(e) => changeQuantity(e.target.value)}
                />
              </div>
              {selectedProduct && productPack(selectedProduct) && (
                <p className="debt-note">
                  {t("1 {pack} = {n} {unit}", {
                    pack: t(productPack(selectedProduct).unit),
                    n: productPack(selectedProduct).size,
                    unit: t(productUnit(selectedProduct)),
                  })}
                </p>
              )}
            </>
          )}
        </>
      )}

      <button
        type="button"
        className="big-btn"
        disabled={!amount || saving}
        onClick={handleSaveTransaction}
      >
        {saving ? t("Saving...") : t("Save transaction")}
      </button>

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

export default Log;
