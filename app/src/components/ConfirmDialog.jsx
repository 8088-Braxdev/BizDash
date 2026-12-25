import { useEffect } from "react";
import { useT } from "../i18n";

// In-app confirmation dialog used instead of window.confirm.
export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  busy = false,
  danger = true,
  onConfirm,
  onCancel,
}) {
  const t = useT();

  useEffect(() => {
    if (!open) return undefined;
    function onKey(event) {
      if (event.key === "Escape" && !busy) onCancel();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      className="modal-overlay"
      onClick={() => {
        if (!busy) onCancel();
      }}
    >
      <div
        className="panel modal-card confirm-card"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-message"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="confirm-dialog-title">{title || t("Are you sure?")}</h3>
        {message && (
          <p id="confirm-dialog-message" className="debt-sub confirm-msg">
            {message}
          </p>
        )}
        <div className="confirm-actions">
          <button
            type="button"
            className="cancel-btn"
            onClick={onCancel}
            disabled={busy}
          >
            {cancelLabel || t("Cancel")}
          </button>
          <button
            type="button"
            className={danger ? "big-btn danger-btn" : "big-btn"}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? t("Please wait...") : confirmLabel || t("Delete")}
          </button>
        </div>
      </div>
    </div>
  );
}
