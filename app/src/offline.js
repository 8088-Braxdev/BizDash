// Offline sales and expenses queue.
// A sale logged with no internet stays on this device and syncs when the
// connection returns or when the user taps "Sync now" in Log.

const KEY_PREFIX = "bizdash_offline_v1_";
const EVENT = "bizdash-offline-queue";
let flushing = false;

function storageKey(businessId) {
  return KEY_PREFIX + businessId;
}

export function isOnline() {
  return typeof navigator === "undefined" ? true : navigator.onLine;
}

export function readQueue(businessId) {
  if (!businessId) return [];
  try {
    const raw = localStorage.getItem(storageKey(businessId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.error("Could not read offline queue", error);
    return [];
  }
}

function writeQueue(businessId, queue) {
  try {
    localStorage.setItem(storageKey(businessId), JSON.stringify(queue));
  } catch (error) {
    console.error("Could not save offline queue", error);
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(EVENT));
  }
}

export function enqueue(businessId, item) {
  const queue = readQueue(businessId);
  const id =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : "off-" + Date.now() + "-" + Math.random().toString(16).slice(2);
  const next = {
    id,
    kind: item.kind,
    label: item.label || (item.kind === "sale" ? "Sale" : "Expense"),
    rpc: item.rpc || null,
    fallback: item.fallback || null,
    productId: item.productId || null,
    productQty: item.productQty || null,
    createdAt: new Date().toISOString(),
    status: "pending",
    error: "",
  };
  queue.push(next);
  writeQueue(businessId, queue);
  return next;
}

export function removeQueueItem(businessId, id) {
  writeQueue(
    businessId,
    readQueue(businessId).filter((item) => item.id !== id),
  );
}

export function clearFailedQueue(businessId) {
  writeQueue(
    businessId,
    readQueue(businessId).filter((item) => item.status !== "failed"),
  );
}

export function onQueueChange(handler) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}

export function onOnlineChange(handler) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("online", handler);
  window.addEventListener("offline", handler);
  return () => {
    window.removeEventListener("online", handler);
    window.removeEventListener("offline", handler);
  };
}

function friendlySyncError(error) {
  const message = error?.message || "Could not sync";
  if (/not enough stock/i.test(message)) {
    return "Not enough stock when syncing: " + message;
  }
  if (/product not found/i.test(message)) return "Product was deleted before sync.";
  if (/invalid payment method/i.test(message)) return "Payment method was rejected.";
  return message;
}

async function syncSale(supabase, item) {
  const rpc = item.rpc;
  const { error } = await supabase.rpc("record_sale", {
    p_business_id: rpc.p_business_id,
    p_amount: rpc.p_amount,
    p_product_id: rpc.p_product_id,
    p_quantity: rpc.p_quantity,
    p_created_at: rpc.p_created_at,
    p_payment_method: rpc.p_payment_method,
    p_unit_size: rpc.p_unit_size || 1,
  });

  // record_sale already reduced stock atomically on the server.
  if (!error) return null;

  const functionMissing =
    /record_sale|could not find the function|schema cache/i.test(
      error.message || "",
    );
  if (!functionMissing) return error;

  // Old database without record_sale: insert the row, then reduce stock.
  const fallback = item.fallback;
  if (!fallback) return error;
  const { data: inserted, error: insertError } = await supabase
    .from("transactions")
    .insert(fallback)
    .select("id")
    .single();
  if (insertError || !inserted) return insertError || error;

  if (item.productId && item.productQty) {
    const { data: product, error: readError } = await supabase
      .from("products")
      .select("stock")
      .eq("id", item.productId)
      .eq("business_id", rpc.p_business_id)
      .maybeSingle();
    const currentStock = Number(product?.stock);
    let stockError = readError;
    let updated = null;
    if (!stockError && Number.isFinite(currentStock) && currentStock >= item.productQty) {
      const result = await supabase
        .from("products")
        .update({ stock: currentStock - item.productQty })
        .eq("id", item.productId)
        .eq("business_id", rpc.p_business_id)
        .gte("stock", item.productQty)
        .select("id");
      stockError = result.error;
      updated = result.data;
    }
    // Undo the sale so stock and sales stay in sync.
    if (stockError || !updated || updated.length === 0) {
      await supabase
        .from("transactions")
        .delete()
        .eq("id", inserted.id)
        .eq("business_id", rpc.p_business_id);
      return stockError || new Error("Not enough stock to sync this sale");
    }
  }
  return null;
}

async function syncExpense(supabase, item) {
  const { error } = await supabase.from("transactions").insert(item.fallback);
  return error || null;
}

export async function flushQueue(supabase, businessId) {
  if (flushing || !businessId || !isOnline()) {
    return { synced: 0, failed: 0, remaining: readQueue(businessId).length };
  }
  const queue = readQueue(businessId);
  if (queue.length === 0) return { synced: 0, failed: 0, remaining: 0 };

  flushing = true;
  let synced = 0;
  const nextQueue = [];
  try {
    for (let i = 0; i < queue.length; i += 1) {
      const item = queue[i];
      let error = null;
      try {
        error =
          item.kind === "sale"
            ? await syncSale(supabase, item)
            : await syncExpense(supabase, item);
      } catch (syncError) {
        error = syncError;
      }
      if (!error) {
        synced += 1;
      } else {
        console.error("Offline sync failed", error);
        nextQueue.push({
          ...item,
          status: "failed",
          error: friendlySyncError(error),
        });
      }
    }
    writeQueue(businessId, nextQueue);
  } finally {
    flushing = false;
  }

  return {
    synced,
    failed: nextQueue.length,
    remaining: nextQueue.length,
  };
}
