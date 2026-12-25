import { useState } from "react";
import { supabase } from "../supabaseClient";
import { GoogleIcon } from "../components/Icons";
import { useT } from "../i18n";

const TERMS_URL = "https://bizdash.braxcode.com/legal/terms.html";
const PRIVACY_URL = "https://bizdash.braxcode.com/legal/privacy.html";

function Auth() {
  const t = useT();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleGoogleLogin() {
    if (loading) return;
    setError("");
    setLoading(true);
    try {
      const { error: signInError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: window.location.origin + (import.meta.env.BASE_URL || "/app/"),
        },
      });

      if (signInError) {
        console.error(signInError);
        setError(t("Couldn't start Google sign in. Try again."));
        setLoading(false);
      }
    } catch (signInError) {
      console.error(signInError);
      setError(t("Couldn't start Google sign in. Try again."));
      setLoading(false);
    }
  }

  return (
    <div className="auth">
      <div className="auth-brand">
        <img src="/logo.png" alt={t("BizDash logo")} className="auth-img" />
        <div className="auth-logo">BizDash</div>
        <div className="auth-tag">
          {t("Track sales, expenses, stock and debts.")}
        </div>
      </div>

      <div className="panel auth-card">
        <div className="auth-card-head">
          <span className="status-label">{t("Free trial")}</span>
          <p className="debt-note">
            {t(
              "Start a 7-day free trial: Debts, Receipts, Invoices, Stats and AI.",
            )}
          </p>
        </div>
        <button
          type="button"
          className="google-btn"
          onClick={handleGoogleLogin}
          disabled={loading}
          aria-busy={loading}
        >
          <GoogleIcon />
          <span>
            {loading ? t("Opening Google...") : t("Continue with Google")}
          </span>
        </button>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </div>

      <div className="auth-footer">
        {t("By continuing, you agree to our")}{" "}
        <a href={TERMS_URL} target="_blank" rel="noopener noreferrer">
          {t("Terms")}
        </a>{" "}
        {t("and")}{" "}
        <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">
          {t("Privacy Policy")}
        </a>
        .
      </div>
    </div>
  );
}

export default Auth;
