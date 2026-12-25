import { createContext, useContext, useState, useEffect } from "react";
import { supabase } from "../supabaseClient";
import { flushQueue, isOnline, onOnlineChange } from "../offline";
import { readCache, writeCache } from "../cache";
import { checkTrialReminder } from "../reminders";
import { useI18n } from "../i18n";

const AppDataContext = createContext(null);
const LOAD_ERROR =
  "Couldn't load your business data. Check your connection and try again.";
const REFRESH_MS = 20000;

export function AppDataProvider({ session, children }) {
  const { lang } = useI18n();
  const [business, setBusiness] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const userId = session?.user?.id;

  async function loadBusiness(id) {
    const cached = readCache(id, "business", null);
    let result;
    try {
      result = await supabase
        .from("businesses")
        .select("*")
        .eq("user_id", id)
        .limit(1)
        .maybeSingle();
    } catch (networkError) {
      console.error(networkError);
      if (cached) {
        setBusiness(cached);
        return null;
      }
      return networkError;
    }

    const { data, error: loadError } = result;
    if (loadError) {
      console.error(loadError);
      if (cached && !isOnline()) {
        setBusiness(cached);
        return null;
      }
      return loadError;
    }
    if (data) {
      // Keep the same object when nothing changed, so screens do not reload
      // every time the background check runs.
      setBusiness((prev) =>
        prev && JSON.stringify(prev) === JSON.stringify(data) ? prev : data,
      );
      writeCache(id, "business", data);
    } else {
      setBusiness(null);
    }
    return null;
  }

  async function loadProfile(id) {
    const cached = readCache(id, "profile", null);
    let result;
    try {
      result = await supabase
        .from("profiles")
        .select("*")
        .eq("id", id)
        .maybeSingle();
    } catch (networkError) {
      console.error(networkError);
      if (cached) {
        setProfile(cached);
        return null;
      }
      return networkError;
    }

    const { data, error: loadError } = result;
    if (loadError) {
      console.error(loadError);
      if (cached && !isOnline()) {
        setProfile(cached);
        return null;
      }
      return loadError;
    }
    if (data) {
      setProfile((prev) =>
        prev && JSON.stringify(prev) === JSON.stringify(data) ? prev : data,
      );
      writeCache(id, "profile", data);
    }
    return null;
  }

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;

    async function loadAll() {
      try {
        const [businessError, profileError] = await Promise.all([
          loadBusiness(userId),
          loadProfile(userId),
        ]);
        if (cancelled) return;
        setError(businessError || profileError ? LOAD_ERROR : null);
      } catch (loadError) {
        console.error(loadError);
        if (!cancelled) setError(LOAD_ERROR);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadAll();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  // Live updates: when the admin confirms a payment or changes the plan, the
  // app picks it up straight away (Realtime when available + a light check
  // every 20 seconds + check when the user returns to the tab).
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;

    async function refreshAll() {
      if (!isOnline()) return;
      const [businessError, profileError] = await Promise.all([
        loadBusiness(userId),
        loadProfile(userId),
      ]);
      if (cancelled) return;
      setError(businessError || profileError ? LOAD_ERROR : null);
    }

    let channel = null;
    if (business?.id) {
      try {
        channel = supabase
          .channel("bizdash-live-" + business.id)
          .on(
            "postgres_changes",
            {
              event: "UPDATE",
              schema: "public",
              table: "businesses",
              filter: "id=eq." + business.id,
            },
            () => refreshAll(),
          )
          .subscribe();
      } catch (realtimeError) {
        console.error("Realtime is not available", realtimeError);
      }
    }

    const timer = setInterval(() => {
      if (document.visibilityState === "visible") refreshAll();
    }, REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") refreshAll();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", refreshAll);

    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", refreshAll);
      if (channel) supabase.removeChannel(channel);
    };
  }, [userId, business?.id]);

  // Trial / Premium ending reminder: in-app notification + browser notification.
  useEffect(() => {
    if (!business) return;
    const timer = setTimeout(() => {
      checkTrialReminder(supabase, business, lang);
    }, 1500);
    return () => clearTimeout(timer);
  }, [business, lang]);

  // Keep the server copy of the language and last visit fresh. This is what
  // lets payment/expiry/inactivity notifications use the user's language and
  // lets the server detect a user who has not opened the app for a while.
  useEffect(() => {
    if (!business || !isOnline()) return;
    const updates = {};
    if (lang && business.language !== lang) updates.language = lang;

    const seenKey = "bizdash_last_seen_" + business.id;
    let lastLocal;
    try {
      lastLocal = Number(localStorage.getItem(seenKey) || 0);
    } catch {
      lastLocal = 0;
    }
    const now = Date.now();
    if (now - lastLocal > 6 * 3600 * 1000) {
      updates.last_seen_at = new Date(now).toISOString();
    }
    if (Object.keys(updates).length === 0) return;

    let cancelled = false;
    supabase
      .from("businesses")
      .update(updates)
      .eq("id", business.id)
      .then(({ error: syncError }) => {
        if (cancelled) return;
        if (syncError) {
          console.error("Could not sync language/last visit", syncError);
          return;
        }
        if (updates.last_seen_at) {
          try {
            localStorage.setItem(seenKey, String(now));
          } catch {
            // Storage can be blocked; ignore.
          }
        }
      });
    return () => {
      cancelled = true;
    };
  }, [business, lang]);

  // Sync offline sales/expenses as soon as the app has a business and internet.
  useEffect(() => {
    if (!business) return;
    if (isOnline()) flushQueue(supabase, business.id);
    const unsubscribe = onOnlineChange(() => {
      if (isOnline()) flushQueue(supabase, business.id);
    });
    return unsubscribe;
  }, [business]);

  const value = {
    business,
    profile,
    loading,
    error,
    refreshBusiness: async () => {
      const loadError = await loadBusiness(userId);
      setError(loadError ? LOAD_ERROR : null);
      return !loadError;
    },
    refreshProfile: async () => {
      const loadError = await loadProfile(userId);
      setError(loadError ? LOAD_ERROR : null);
      return !loadError;
    },
  };

  return (
    <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAppData() {
  return useContext(AppDataContext);
}
