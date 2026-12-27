import { getPlan } from "./plan";
import { isOnline } from "./offline";
import { getPushSubscriptionState, showLocalNotification } from "./push";

const SHOWN_PREFIX = "bizdash_trial_notice_shown_";

function shownKey(businessId) {
  return SHOWN_PREFIX + (businessId || "");
}

// Creates an in-app notification (once per message) for a trial that is about
// to end or has ended. The database function dedupes the row.
// Browser notifications:
//   - If this device has push turned on, the server sends the push once.
//     We do NOT show a local browser notification, so the user never gets
//     the same message twice.
//   - If push is not set up, show a local browser notification only when the
//     user already allowed notifications.
export async function checkTrialReminder(supabase, business, langParam) {
  if (!business || !isOnline()) return null;
  const plan = getPlan(business);
  if (plan.premiumActive) return null;
  if (!plan.trialExpired && !plan.trialEndingSoon) return null;

  try {
    let lang = langParam || "en";
    if (!langParam) {
      try {
        lang = localStorage.getItem("bizdash_language") || "en";
      } catch {
        lang = "en";
      }
    }
    const { data, error } = await supabase.rpc("bizdash_trial_reminder", {
      p_lang: lang === "sw" ? "sw" : "en",
    });
    if (error) {
      console.error("Could not create trial reminder", error);
      return null;
    }
    const message = typeof data === "string" ? data : "";
    if (!message) return null;

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("bizdash-notifications-changed"));
      const key = shownKey(business.id);
      let lastShown = "";
      try {
        lastShown = localStorage.getItem(key) || "";
      } catch (error) {
        console.error(error);
      }
      if (lastShown !== message) {
        const pushState = await getPushSubscriptionState();
        if (!pushState.subscribed) {
          showLocalNotification("BizDash", message);
        }
        try {
          localStorage.setItem(key, message);
        } catch (error) {
          console.error(error);
        }
      }
    }
    return message;
  } catch (error) {
    console.error("Could not check trial reminder", error);
    return null;
  }
}
