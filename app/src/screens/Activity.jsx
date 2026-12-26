import { useState, useEffect } from "react";
import { supabase } from "../supabaseClient";
import { useAppData } from "../context/AppDataContext";
import { isMissingSchemaError, formatTimestamp } from "../utils";
import { useT } from "../i18n";
import { ChevronRightIcon } from "../components/Icons";
import { readCache, writeCache } from "../cache";

function Activity({ onBack }) {
  const { business, loading, error: businessError, refreshBusiness } = useAppData();
  const t = useT();
  const [entries, setEntries] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!business) return;
    let cancelled = false;

    async function loadEntries() {
      setIsLoading(true);
      const cached = readCache(business.id, "activity", null);
      try {
        const { data, error } = await supabase
          .from("audit_log")
          .select("id, actor_name, action, entity, detail, created_at")
          .eq("business_id", business.id)
          .order("created_at", { ascending: false })
          .limit(100);

        if (cancelled) return;

        if (error) {
          if (!isMissingSchemaError(error)) console.error(error);
          if (cached && Array.isArray(cached) && !isMissingSchemaError(error)) {
            setEntries(cached);
            setLoadError("");
          } else {
            setLoadError(
              isMissingSchemaError(error)
                ? t("Activity log could not load right now. Please try again later.")
                : t("Couldn't load activity — check your connection and try again."),
            );
          }
        } else {
          setEntries(data || []);
          writeCache(business.id, "activity", data || []);
          setLoadError("");
        }
      } catch (error) {
        console.error(error);
        if (cancelled) return;
        if (cached && Array.isArray(cached)) {
          setEntries(cached);
          setLoadError("");
        } else {
          setLoadError(t("Couldn't load activity — check your connection and try again."));
        }
      }
      setIsLoading(false);
    }

    loadEntries();
    return () => {
      cancelled = true;
    };
  }, [business, reloadToken, t]);

  if (loading) {
    return (
      <div className="settings">
        <div className="topbar">
          <div className="biz-name">{t("Activity log")}</div>
        </div>
        <div className="empty-state">{t("Loading...")}</div>
      </div>
    );
  }

  if (!business && businessError) {
    return (
      <div className="settings">
        <div className="topbar">
          <div className="biz-name">{t("Activity log")}</div>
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
      <div className="settings">
        <div className="topbar">
          <div className="biz-name">{t("Activity log")}</div>
        </div>
        <div className="empty-state">
          {t("Your business isn't set up yet. Finish setup to see activity.")}
        </div>
      </div>
    );
  }

  return (
    <div className="settings">
      <div className="topbar">
        <div className="topbar-stack">
          <button type="button" className="back-pill" onClick={onBack}>
            <ChevronRightIcon size={15} />
            {t("Back")}
          </button>
          <div className="biz-name">{t("Activity log")}</div>
        </div>
        <div className="topbar-right">
          <button
            type="button"
            className="text-btn"
            onClick={() => setReloadToken((t) => t + 1)}
          >
            {t("Refresh")}
          </button>
        </div>
      </div>

      <p className="debt-note">
        {t(
          "The latest actions on this business, newest first. BizDash keeps the newest 200 entries and removes older ones automatically. Deleting a debt, bill or person removes its related entries.",
        )}
      </p>

      {isLoading && <div className="empty-state">{t("Loading...")}</div>}

      {!isLoading && loadError && (
        <div className="inline-error" role="alert">
          {loadError}
        </div>
      )}

      {!isLoading && !loadError && entries.length === 0 && (
        <div className="empty-state">
          {t(
            "No activity yet. Sales, debts, invoices and profile changes will show here.",
          )}
        </div>
      )}

      {!isLoading && !loadError && entries.length > 0 && (
        <div className="list">
          {entries.map((entry) => (
            <div key={entry.id} className="activity-row">
              <div className="activity-main">
                <div className="activity-action">{t(entry.action)}</div>
                {entry.detail && (
                  <div className="activity-detail">{entry.detail}</div>
                )}
                <div className="tx-time">
                  {entry.actor_name ? entry.actor_name + " · " : ""}
                  {formatTimestamp(entry.created_at)}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default Activity;
