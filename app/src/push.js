// Web Push (VAPID) helpers.
// The public key comes from VITE_VAPID_PUBLIC_KEY at build time. The private
// key is only used by the Supabase Edge Function (trial-reminders), never here.

const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY || "";
// The app lives at /app/ on bizdash.braxcode.com (Vite base).
const BASE_URL = import.meta.env.BASE_URL || "/app/";

export function pushSupported() {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function hasVapidKey() {
  return Boolean(VAPID_PUBLIC_KEY);
}

export function pushPermission() {
  if (typeof Notification === "undefined") return "unsupported";
  return Notification.permission;
}

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const output = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    output[i] = rawData.charCodeAt(i);
  }
  return output;
}

export async function registerServiceWorker() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return null;
  }
  try {
    return await navigator.serviceWorker.register(BASE_URL + "sw.js", {
      scope: BASE_URL,
    });
  } catch (error) {
    console.error("Service worker could not be registered", error);
    return null;
  }
}

export async function enablePush(supabase, business) {
  if (!pushSupported()) {
    return { ok: false, reason: "unsupported" };
  }
  if (!VAPID_PUBLIC_KEY) {
    return { ok: false, reason: "no-vapid-key" };
  }
  if (!business) return { ok: false, reason: "no-business" };

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return { ok: false, reason: "denied" };
  }

  const registration = await registerServiceWorker();
  if (!registration) return { ok: false, reason: "no-worker" };

  await navigator.serviceWorker.ready;

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
    });
  }

  const payload = JSON.parse(JSON.stringify(subscription));
  const { error } = await supabase.from("push_subscriptions").upsert(
    {
      business_id: business.id,
      endpoint: payload.endpoint,
      p256dh: payload.keys?.p256dh || "",
      auth: payload.keys?.auth || "",
      user_agent:
        typeof navigator !== "undefined"
          ? String(navigator.userAgent || "").slice(0, 200)
          : null,
    },
    { onConflict: "endpoint" },
  );

  if (error) {
    console.error("Could not save push subscription", error);
    return { ok: false, reason: "save-failed", error };
  }
  return { ok: true };
}

export async function disablePush(supabase) {
  if (!pushSupported()) return { ok: false, reason: "unsupported" };
  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (subscription) {
      const endpoint = subscription.endpoint;
      await subscription.unsubscribe();
      if (supabase) {
        await supabase
          .from("push_subscriptions")
          .delete()
          .eq("endpoint", endpoint);
      }
    }
    return { ok: true };
  } catch (error) {
    console.error("Could not turn off push notifications", error);
    return { ok: false, reason: "failed", error };
  }
}

export async function getPushSubscriptionState() {
  if (!pushSupported()) return { supported: false, subscribed: false };
  try {
    const registration = await navigator.serviceWorker.getRegistration(BASE_URL);
    if (!registration) {
      return { supported: true, subscribed: false, permission: pushPermission() };
    }
    const subscription = await registration.pushManager.getSubscription();
    return {
      supported: true,
      subscribed: Boolean(subscription),
      permission: pushPermission(),
    };
  } catch (error) {
    console.error(error);
    return { supported: false, subscribed: false };
  }
}

// Shows a browser notification while the app is open (works even before VAPID
// keys are configured, when the user has allowed notifications).
export function showLocalNotification(title, body) {
  try {
    if (typeof Notification === "undefined") return;
    if (Notification.permission !== "granted") return;
    const options = {
      body,
      icon: BASE_URL + "icon-192.png",
      badge: BASE_URL + "favicon-32.png",
    };
    if (navigator.serviceWorker && navigator.serviceWorker.controller) {
      navigator.serviceWorker.ready
        .then((reg) => reg.showNotification(title, options))
        .catch(() => new Notification(title, options));
    } else {
      new Notification(title, options);
    }
  } catch (error) {
    console.error(error);
  }
}
