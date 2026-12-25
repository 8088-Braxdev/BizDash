import { useI18n, useT } from "../i18n";

function Language({ onDone }) {
  const { setLanguage } = useI18n();
  const t = useT();

  function choose(lang) {
    setLanguage(lang);
    onDone();
  }

  return (
    <div className="language-screen">
      <div className="language-brand">
        <img src="/logo.png" alt={t("BizDash logo")} className="auth-img" />
        <div className="auth-logo">BizDash</div>
      </div>
      <div className="panel language-card">
        <div className="status-label">{t("Language / Lugha")}</div>
        <h2>{t("Choose your language")}</h2>
        <p className="debt-note">
          {t(
            "Pick the language you want to use in BizDash. You can switch it later in Settings.",
          )}
        </p>
        <button
          type="button"
          className="language-option"
          onClick={() => choose("en")}
        >
          <span className="language-flag" aria-hidden="true">
            EN
          </span>
          <span className="language-option-text">
            <strong>English</strong>
            <small>{t("Continue in English")}</small>
          </span>
        </button>
        <button
          type="button"
          className="language-option"
          onClick={() => choose("sw")}
        >
          <span className="language-flag" aria-hidden="true">
            SW
          </span>
          <span className="language-option-text">
            <strong>Kiswahili</strong>
            <small>{t("Endelea kwa Kiswahili")}</small>
          </span>
        </button>
      </div>
    </div>
  );
}

export default Language;
