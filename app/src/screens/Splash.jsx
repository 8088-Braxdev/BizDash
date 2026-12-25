import { useT } from "../i18n";

function Splash() {
  const t = useT();
  return (
    <div className="splash">
      <img src="/logo.png" alt={t("BizDash logo")} className="splash-img" />
      <div className="splash-logo">BizDash</div>
      <div className="splash-tag">
        {t("Record sales and expenses. See today's profit.")}
      </div>
    </div>
  );
}

export default Splash;
