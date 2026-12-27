import { useState, useEffect, useCallback } from "react";
import { supabase } from "../supabaseClient";
import { useAppData } from "../context/AppDataContext";
import { useT } from "../i18n";
import { formatTimestamp } from "../utils";
import { readCache, writeCache } from "../cache";
import { getPlan } from "../plan";
import { BellIcon } from "./Icons";

// Trial-ending reminders are not true once the user has paid Premium.
const TRIAL_REMINDER_PATTERNS = [
  /^trial yako ya bure inaisha/i,
  /^your free trial ends in/i,
  /^trial yako ya bure ya siku .* imeisha/i,
  /^your .*-day free trial has ended/i,
];

function isTrialReminder(message) {
  const text = String(message || "");
  return TRIAL_REMINDER_PATTERNS.some((pattern) => pattern.test(text));
}

function NotificationBell() {
  const { business } = useAppData();
  const t = useT();
  const [notifications, setNotifications] = useState([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");

  const plan = getPlan(business);
  const visibleNotifications = plan.premiumActive
    ? notifications.filter((n) => !isTrialReminder(n.message))
    : notifications;
  const unreadCount = visibleNotifications.filter((n) => !n.is_read).length;

  const loadNotifications = useCallback(async () => {
    if (!business) return;
    const cached = readCache(business.id, "notifications", null);
    try {
      const { data, error: loadError } = await supabase
        .from("notifications")
        .select("*")
        .eq("business_id", business.id)
        .order("created_at", { ascending: false })
        .limit(20);

      if (loadError) {
        console.error(loadError);
        if (cached && Array.isArray(cached)) {
          setNotifications(cached);
          setError("");
        } else {
          setError(t("Couldn't load notifications."));
        }
      } else {
        setNotifications(data || []);
        writeCache(business.id, "notifications", data || []);
        setError("");
      }
    } catch (loadError) {
      console.error(loadError);
      if (cached && Array.isArray(cached)) setNotifications(cached);
      else setError(t("Couldn't load notifications."));
    }
  }, [business, t]);

  useEffect(() => {
    const timer = setTimeout(() => loadNotifications(), 0);
    const refresh = () => loadNotifications();
    const onVisible = () => {
      if (document.visibilityState === "visible") loadNotifications();
    };
    window.addEventListener("bizdash-notifications-changed", refresh);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisible);
    // Light background check so a new notification (for example a confirmed
    // payment) shows in the bell without reloading the app.
    const poll = setInterval(() => {
      if (document.visibilityState === "visible") loadNotifications();
    }, 25000);
    let channel = null;
    if (business?.id) {
      try {
        channel = supabase
          .channel("bizdash-notes-" + business.id)
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: "notifications",
              filter: "business_id=eq." + business.id,
            },
            refresh,
          )
          .subscribe();
      } catch (realtimeError) {
        console.error("Realtime is not available", realtimeError);
      }
    }
    return () => {
      clearTimeout(timer);
      clearInterval(poll);
      window.removeEventListener("bizdash-notifications-changed", refresh);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisible);
      if (channel) supabase.removeChannel(channel);
    };
  }, [loadNotifications, business?.id]);

  function togglePanel() {
    setOpen((wasOpen) => !wasOpen);
  }

  async function markAllRead() {
    if (unreadCount === 0) return;
    const previous = notifications;
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setError("");

    const { error: updateError } = await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("business_id", business.id)
      .eq("is_read", false);

    if (updateError) {
      console.error(updateError);
      setNotifications(previous);
      setError(t("Couldn't update notifications. Try again."));
    }
  }

  async function markOneRead(id) {
    const previous = notifications;
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)),
    );
    setError("");

    const { error: updateError } = await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("id", id);

    if (updateError) {
      console.error(updateError);
      setNotifications(previous);
      setError(t("Couldn't update the notification. Try again."));
    }
  }

  async function clearAll() {
    if (!business || visibleNotifications.length === 0) return;

    const { data, error: deleteError } = await supabase
      .from("notifications")
      .delete()
      .eq("business_id", business.id)
      .select();

    if (deleteError || !data || data.length === 0) {
      console.error(deleteError || "Nothing was deleted - check the delete policy");
      setError(t("Couldn't clear notifications. Try again."));
      return;
    }

    setNotifications([]);
    setError("");
  }

  return (
    <div className="bell-wrap">
      <button
        type="button"
        className="bell-btn"
        onClick={togglePanel}
        aria-label={`${t("Notifications")}${unreadCount > 0 ? `, ${unreadCount}` : ""}`}
        aria-expanded={open}
      >
        <BellIcon size={19} />
        {unreadCount > 0 && (
          <span className="bell-dot">{unreadCount > 9 ? "9+" : unreadCount}</span>
        )}
      </button>

      {open && (
        <>
          <div className="bell-overlay" onClick={togglePanel} />
          <div className="panel bell-panel" role="dialog" aria-label={t("Notifications")}>
            <div className="bell-title">
              <span>{t("Notifications")}</span>
              <div className="bell-actions">
                {unreadCount > 0 && (
                  <button type="button" onClick={markAllRead}>
                    {t("Mark all read")}
                  </button>
                )}
                {visibleNotifications.length > 0 && (
                  <button type="button" onClick={clearAll}>
                    {t("Clear all")}
                  </button>
                )}
              </div>
            </div>
            {error && (
              <div className="inline-error" role="alert">
                {error}
              </div>
            )}
            {visibleNotifications.length === 0 ? (
              <div className="empty-state">{t("No notifications yet")}</div>
            ) : (
              visibleNotifications.map((n) => (
                <button
                  type="button"
                  key={n.id}
                  className={n.is_read ? "notif-item" : "notif-item new"}
                  onClick={() => !n.is_read && markOneRead(n.id)}
                  disabled={n.is_read}
                >
                  <span className="notif-msg">{n.message}</span>
                  <span className="tx-time">{formatTimestamp(n.created_at)}</span>
                </button>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}

export default NotificationBell;
