// Small offline cache for premium/trial users. Every value is stored per
// business so signing into another account never shows the wrong data.

const PREFIX = "bizdash_cache_v1_";

function keyFor(businessId, name) {
  return PREFIX + businessId + "_" + name;
}

export function readCache(businessId, name, fallback = null) {
  if (!businessId) return fallback;
  try {
    const raw = localStorage.getItem(keyFor(businessId, name));
    if (raw === null) return fallback;
    return JSON.parse(raw);
  } catch (error) {
    console.error("Could not read saved data", error);
    return fallback;
  }
}

export function writeCache(businessId, name, value) {
  if (!businessId) return;
  try {
    localStorage.setItem(keyFor(businessId, name), JSON.stringify(value));
  } catch (error) {
    console.error("Could not save data for offline use", error);
  }
}

export function clearBusinessCache(businessId) {
  if (!businessId) return;
  try {
    const prefix = PREFIX + businessId + "_";
    const remove = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith(prefix)) remove.push(key);
    }
    remove.forEach((key) => localStorage.removeItem(key));
  } catch (error) {
    console.error("Could not clear saved data", error);
  }
}
