import { useState } from "react";
import { BUSINESS_TYPES } from "../businessTypes";
import { supabase } from "../supabaseClient";
import { GoogleIcon } from "../components/Icons";
import { useT } from "../i18n";

function Onboarding({ onDone }) {
  const t = useT();
  const [ownerName, setOwnerName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [businessType, setBusinessType] = useState("");
  const [error, setError] = useState("");
  const [signingIn, setSigningIn] = useState(false);

  async function handleSignIn() {
    if (signingIn) return;
    setError("");
    setSigningIn(true);
    try {
      localStorage.setItem("bizdash_returning_user", "true");
    } catch (storageError) {
      console.error(storageError);
    }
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
        setSigningIn(false);
      }
    } catch (signInError) {
      console.error(signInError);
      setError(t("Couldn't start Google sign in. Try again."));
      setSigningIn(false);
    }
  }

  function handleContinue() {
    const answers = {
      ownerName: ownerName.trim().slice(0, 120),
      businessName: businessName.trim().slice(0, 120),
      businessType: businessType.trim().slice(0, 80),
    };
    try {
      localStorage.setItem("bizdash_onboarding", JSON.stringify(answers));
    } catch (storageError) {
      console.error(storageError);
      setError(
        t(
          "Couldn't save your setup on this browser. Check privacy mode and try again.",
        ),
      );
      return;
    }
    onDone();
  }

  const canContinue =
    ownerName.trim() !== "" && businessName.trim() !== "" && businessType !== "";

  return (
    <div className="onboarding">
      <div className="onboarding-aside">
        <img src="/logo.png" alt="" className="auth-img" />
        <div className="auth-logo">BizDash</div>
        <p className="auth-tag">{t("Track sales, expenses, stock and debts.")}</p>
        <div className="onboarding-trial-pill">
          <span className="status-label">{t("Free trial")}</span>
          <p>
            {t(
              "During your trial you can use every Premium feature free.",
            )}
          </p>
        </div>
      </div>

      <div className="panel onboarding-card">
        <h2>{t("Let's set up your business")}</h2>
        <input
          type="text"
          placeholder={t("Your name")}
          aria-label={t("Your name")}
          autoComplete="name"
          maxLength={120}
          value={ownerName}
          onChange={(e) => setOwnerName(e.target.value)}
        />
        <p className="onboarding-hint">
          {t("You can change this later in Settings.")}
        </p>
        <input
          type="text"
          placeholder={t("Business name")}
          aria-label={t("Business name")}
          autoComplete="organization"
          maxLength={120}
          value={businessName}
          onChange={(e) => setBusinessName(e.target.value)}
        />

        <div className="chip-row">
          {BUSINESS_TYPES.map((type) => (
            <button
              key={type}
              type="button"
              className={type === businessType ? "chip chip-active" : "chip"}
              onClick={() => setBusinessType(type)}
              aria-pressed={type === businessType}
            >
              {t(type)}
            </button>
          ))}
        </div>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <button
          type="button"
          className="google-btn"
          disabled={!canContinue || signingIn}
          onClick={handleContinue}
        >
          {t("Continue")}
        </button>

        <p className="onboarding-divider">—</p>

        <button
          type="button"
          className="signin-link-btn"
          disabled={signingIn}
          aria-busy={signingIn}
          onClick={handleSignIn}
        >
          <GoogleIcon />
          <span>
            {signingIn
              ? t("Opening Google...")
              : t("Already have an account? Sign in")}
          </span>
        </button>
      </div>
    </div>
  );
}

export default Onboarding;
