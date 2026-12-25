import { Component } from "react";
import { useT } from "../i18n";

function ErrorFallback() {
  const t = useT();
  return (
    <div className="error-fallback" role="alert">
      <h1>{t("Something went wrong")}</h1>
      <p>{t("The screen could not load. Reload the app to try again.")}</p>
      <button
        type="button"
        className="big-btn"
        onClick={() => window.location.reload()}
      >
        {t("Reload app")}
      </button>
    </div>
  );
}

class ErrorBoundary extends Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error("BizDash crashed while rendering", error, info);
  }

  render() {
    if (this.state.hasError) {
      return <ErrorFallback />;
    }
    return this.props.children;
  }
}

export default ErrorBoundary;
