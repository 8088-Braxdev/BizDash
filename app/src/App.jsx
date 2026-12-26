import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "./supabaseClient";
import { AppDataProvider, useAppData } from "./context/AppDataContext";
import { flushPendingFeedback } from "./feedback";
import { UiContext } from "./context/UiContext";
import { useI18n } from "./i18n";

// screens
import Splash from "./screens/Splash";
import Language from "./screens/Language";
import Onboarding from "./screens/Onboarding";
import Auth from "./screens/Auth";
import Navbar from "./screens/Navbar";

// Secondary screens load on demand so the first open stays light.
const Dashboard = lazy(() => import("./screens/Dashboard"));
const Log = lazy(() => import("./screens/Log"));
const Inventory = lazy(() => import("./screens/Inventory"));
const Debts = lazy(() => import("./screens/Debts"));
const Receipts = lazy(() => import("./screens/Receipts"));
const Analytics = lazy(() => import("./screens/Analytics"));
const Settings = lazy(() => import("./screens/Settings"));
const People = lazy(() => import("./screens/People"));
const Activity = lazy(() => import("./screens/Activity"));
import PremiumGate from "./components/PremiumGate";
import OfflineGate from "./components/OfflineGate";
import AppTour from "./components/AppTour";
import { isTourDone, resetTour } from "./tour";

const ONBOARDING_KEY = "bizdash_onboarding";
const RETURNING_KEY = "bizdash_returning_user";

function readOnboarding() {
  const saved = localStorage.getItem(ONBOARDING_KEY);
  if (!saved) return null;
  try {
    const parsed = JSON.parse(saved);
    if (
      !parsed ||
      typeof parsed.businessName !== "string" ||
      !parsed.businessName.trim() ||
      typeof parsed.businessType !== "string" ||
      !parsed.businessType.trim()
    ) {
      localStorage.removeItem(ONBOARDING_KEY);
      return null;
    }
    return {
      businessName: parsed.businessName.trim().slice(0, 120),
      businessType: parsed.businessType.trim().slice(0, 80),
      ownerName:
        typeof parsed.ownerName === "string"
          ? parsed.ownerName.trim().slice(0, 120)
          : "",
    };
  } catch (error) {
    console.error("Could not read onboarding answers", error);
    localStorage.removeItem(ONBOARDING_KEY);
    return null;
  }
}

function wantsLogin() {
  try {
    const fromUrl =
      new URLSearchParams(window.location.search).get("login") === "1";
    const returning = Boolean(localStorage.getItem(RETURNING_KEY));
    return fromUrl || returning;
  } catch (error) {
    console.error("Could not read local storage", error);
    return false;
  }
}

function markReturning() {
  try {
    localStorage.setItem(RETURNING_KEY, "true");
  } catch (error) {
    console.error("Could not save local storage", error);
  }
}

function AppFrame({
  activeTab,
  setActiveTab,
  pendingUpgrade,
  clearPendingUpgrade,
  tourOpen,
  setTourOpen,
}) {
  const { business, loading } = useAppData();
  const { hasChosen, t } = useI18n();
  const autoStartedRef = useRef(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem("bizdash_sidebar_collapsed") === "1";
    } catch {
      return false;
    }
  });

  function toggleSidebar() {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("bizdash_sidebar_collapsed", next ? "1" : "0");
      } catch (error) {
        console.error(error);
      }
      return next;
    });
  }

  // Auto-start the tour once for each device after setup.
  useEffect(() => {
    if (autoStartedRef.current || !hasChosen || !business || loading) return;
    autoStartedRef.current = true;
    if (isTourDone()) return;
    const timer = setTimeout(() => setTourOpen(true), 900);
    return () => clearTimeout(timer);
  }, [hasChosen, business, loading, setTourOpen]);

  return (
    <div
      className={"app-frame" + (sidebarCollapsed ? " sidebar-collapsed" : "")}
    >
      <main className="app-main">
        <Suspense fallback={<div className="empty-state">{t("Loading...")}</div>}>
        {activeTab === "dashboard" && (
          <OfflineGate>
            <Dashboard />
          </OfflineGate>
        )}
        {activeTab === "log" && <Log />}
        {activeTab === "inventory" && (
          <OfflineGate>
            <Inventory />
          </OfflineGate>
        )}
        {activeTab === "debts" && (
          <PremiumGate feature="Debts">
            <Debts onOpenPeople={() => setActiveTab("people")} />
          </PremiumGate>
        )}
        {activeTab === "people" && (
          <PremiumGate feature="Customer, supplier & staff records">
            <People onBack={() => setActiveTab("debts")} />
          </PremiumGate>
        )}
        {activeTab === "receipts" && (
          <PremiumGate feature="Receipts & invoices">
            <Receipts />
          </PremiumGate>
        )}
        {activeTab === "analytics" && (
          <PremiumGate feature="Full stats & reports">
            <Analytics />
          </PremiumGate>
        )}
        {activeTab === "settings" && (
          <Settings
            onOpenActivity={() => setActiveTab("activity")}
            autoOpenUpgrade={pendingUpgrade}
            onUpgradeOpened={clearPendingUpgrade}
          />
        )}
        {activeTab === "activity" && (
          <Activity onBack={() => setActiveTab("settings")} />
        )}
        </Suspense>
      </main>

      <Navbar
        activeScreen={activeTab}
        onNavigate={setActiveTab}
        collapsed={sidebarCollapsed}
        onToggleSidebar={toggleSidebar}
      />

      {tourOpen && <AppTour onClose={() => setTourOpen(false)} />}
    </div>
  );
}

function App() {
  const { hasChosen } = useI18n();
  const [flowScreen, setScreen] = useState("splash");
  const [activeTab, setActiveTab] = useState("dashboard");
  const [session, setSession] = useState(null);
  const [providerKey, setProviderKey] = useState(0);
  const [checkingSession, setCheckingSession] = useState(true);
  const [pendingUpgrade, setPendingUpgrade] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);

  const screen = session ? "app" : flowScreen;

  // Retry any feedback email that was still waiting from an earlier send.
  useEffect(() => {
    flushPendingFeedback();
    window.addEventListener("online", flushPendingFeedback);
    return () => window.removeEventListener("online", flushPendingFeedback);
  }, []);

  useEffect(() => {
    let active = true;

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          console.error("Could not check the signed-in session", error);
        }
        setSession(data?.session ?? null);
      })
      .catch((error) => {
        console.error("Could not check the signed-in session", error);
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, newSession) => {
        setSession(newSession);
      },
    );

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (checkingSession || session) return;
    if (flowScreen !== "splash") return;

    const timer = setTimeout(() => {
      if (!hasChosen) {
        setScreen("language");
        return;
      }
      setScreen(wantsLogin() ? "auth" : "onboarding");
    }, 1800);
    return () => clearTimeout(timer);
  }, [checkingSession, session, hasChosen, flowScreen]);

  useEffect(() => {
    if (!session) return;

    const answers = readOnboarding();
    if (!answers) return;

    let cancelled = false;

    async function createBusinessIfMissing() {
      try {
        const { data: existing, error: existingError } = await supabase
          .from("businesses")
          .select("id")
          .eq("user_id", session.user.id)
          .limit(1)
          .maybeSingle();

        if (cancelled) return;

        if (existingError) {
          console.error("Could not load the business", existingError);
          return;
        }

        if (existing) {
          localStorage.removeItem(ONBOARDING_KEY);
          return;
        }

        const fallbackName =
          session.user.user_metadata?.full_name ||
          session.user.user_metadata?.name ||
          (session.user.email ? session.user.email.split("@")[0] : "Owner");

        let createdAtLanguage = "en";
        try {
          createdAtLanguage =
            localStorage.getItem("bizdash_language") === "sw" ? "sw" : "en";
        } catch {
          createdAtLanguage = "en";
        }

        const { error } = await supabase.from("businesses").insert({
          user_id: session.user.id,
          name: answers.businessName,
          business_type: answers.businessType,
          owner_name: answers.ownerName || fallbackName,
          language: createdAtLanguage,
        });

        if (cancelled) return;

        if (!error || error.code === "23505") {
          localStorage.removeItem(ONBOARDING_KEY);
        } else {
          console.error("Could not create the business", error);
        }
        if (!error) setProviderKey((k) => k + 1);
      } catch (error) {
        console.error("Could not create the business", error);
      }
    }

    createBusinessIfMissing();
    return () => {
      cancelled = true;
    };
  }, [session]);

  const uiValue = useMemo(
    () => ({
      navigate: (tab) => setActiveTab(tab),
      openUpgrade: () => {
        setPendingUpgrade(true);
        setActiveTab("settings");
      },
      startTour: () => {
        resetTour();
        setTourOpen(true);
      },
      restartTour: () => {
        resetTour();
        setTourOpen(true);
      },
    }),
    [],
  );

  if (session && !hasChosen) {
    return <Language onDone={() => {}} />;
  }

  return (
    <div className="app-shell">
      {screen === "splash" && <Splash />}
      {screen === "language" && (
        <Language
          onDone={() => setScreen(wantsLogin() ? "auth" : "onboarding")}
        />
      )}
      {screen === "onboarding" && (
        <Onboarding
          onDone={() => {
            markReturning();
            setScreen("auth");
          }}
        />
      )}
      {screen === "auth" && <Auth />}

      {screen === "app" && (
        <AppDataProvider key={providerKey} session={session}>
          <UiContext.Provider value={uiValue}>
            <AppFrame
              activeTab={activeTab}
              setActiveTab={setActiveTab}
              pendingUpgrade={pendingUpgrade}
              clearPendingUpgrade={() => setPendingUpgrade(false)}
              tourOpen={tourOpen}
              setTourOpen={setTourOpen}
            />
          </UiContext.Provider>
        </AppDataProvider>
      )}
    </div>
  );
}
export default App;
