// ============================================================
// BizDash Admin — admin panel at /admin/ in the main BizDash site repo
// ------------------------------------------------------------
// Security model:
//   * The browser only holds the public Supabase anon key (config.js).
//   * Access is decided on the server: profiles.is_admin +
//     SECURITY DEFINER RPCs that call public.bizdash_is_admin().
//   * No admin UID or password is hard-coded in this file.
//   * Database setup lives in supabase/admin_setup.sql.
// ============================================================

(function () {
  "use strict";

  var cfg = window.BIZDASH_ADMIN_CONFIG || {};
  var SETUP_HINT =
    "Admin database setup is missing. Run supabase/admin_setup.sql in the Supabase SQL Editor first.";

  var PLAN_PRICES = {
    monthly: 5000,
    "3-month": 13500,
    "6-month": 24000,
    annual: 42000,
  };

  var DEFAULT_TRIAL_DAYS = 7;
  var DAY_MS = 24 * 60 * 60 * 1000;

  // 1. Supabase client (anon key only)
  var client = null;
  if (window.supabase && cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY) {
    client = window.supabase.createClient(
      cfg.SUPABASE_URL,
      cfg.SUPABASE_ANON_KEY
    );
  }

  // 2. Elements
  function el(id) {
    return document.getElementById(id);
  }

  var screens = {
    loading: el("loading-screen"),
    login: el("login-screen"),
    denied: el("denied-screen"),
    dashboard: el("dashboard-screen"),
  };

  var loginBtn = el("google-login-btn");
  var loginError = el("login-error");
  var deniedMessage = el("denied-message");
  var deniedEmail = el("denied-email");
  var deniedSignoutBtn = el("denied-signout-btn");
  var adminEmail = el("admin-email");
  var refreshBtn = el("refresh-btn");
  var signoutBtn = el("signout-btn");
  var statsBar = el("stats-bar");
  var businessList = el("business-list");
  var searchInput = el("search-input");
  var filterSelect = el("filter-select");
  var notice = el("notice");
  var toastContainer = el("toast-container");

  var paymentModal = el("payment-modal");
  var modalBusinessName = el("modal-business-name");
  var paymentAmountInput = el("payment-amount");
  var paymentPlanSelect = el("payment-plan");
  var paymentError = el("payment-error");
  var confirmPaymentBtn = el("confirm-payment-btn");
  var cancelPaymentBtn = el("cancel-payment-btn");

  var trialModal = el("trial-modal");
  var trialBusinessName = el("trial-business-name");
  var trialDaysInput = el("trial-days-input");
  var trialError = el("trial-error");
  var confirmTrialBtn = el("confirm-trial-btn");
  var cancelTrialBtn = el("cancel-trial-btn");

  var historyModal = el("history-modal");
  var historyBusinessName = el("history-business-name");
  var historyBody = el("history-body");
  var historyError = el("history-error");
  var closeHistoryBtn = el("close-history-btn");

  var confirmModal = el("confirm-modal");
  var confirmTitle = el("confirm-title");
  var confirmMessage = el("confirm-message");
  var confirmOkBtn = el("confirm-ok-btn");
  var confirmCancelBtn = el("confirm-cancel-btn");

  // 3. State
  var allBusinesses = [];
  var activeBusinessId = null;
  var activeBusinessName = "";
  var busyId = null;
  var currentToken = undefined;
  var confirmResolve = null;

  // 4. Helpers
  function escapeHtml(value) {
    return String(value === null || value === undefined ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatDate(value, fallback) {
    if (!value) return fallback || "—";
    var date = new Date(value);
    if (isNaN(date.getTime())) return fallback || "—";
    return date.toLocaleDateString(undefined, {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  }

  function formatDateTime(value, fallback) {
    if (!value) return fallback || "—";
    var date = new Date(value);
    if (isNaN(date.getTime())) return fallback || "—";
    return date.toLocaleString(undefined, {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function formatMoney(value) {
    var number = Number(value);
    if (!isFinite(number)) return "—";
    return (
      "TZS " +
      number.toLocaleString("en-US", { maximumFractionDigits: 0 })
    );
  }

  function formatCount(value) {
    if (value === null || value === undefined) return "—";
    return String(value);
  }

  function showScreen(name) {
    Object.keys(screens).forEach(function (key) {
      screens[key].classList.toggle("hidden", key !== name);
    });
  }

  function setNotice(message) {
    if (!message) {
      notice.textContent = "";
      notice.classList.add("hidden");
      return;
    }
    notice.textContent = message;
    notice.classList.remove("hidden");
  }

  function showToast(message, tone) {
    var toast = document.createElement("div");
    toast.className = "toast " + (tone === "error" ? "error" : "success");
    toast.textContent = message;
    toastContainer.appendChild(toast);
    setTimeout(function () {
      toast.remove();
    }, tone === "error" ? 5500 : 3500);
  }

  function isMissingFunction(error) {
    var msg = (error && error.message) || "";
    return /could not find the function|function .* does not exist|schema cache|bizdash_admin_/i.test(
      msg
    );
  }

  function handleActionError(error) {
    console.error(error);
    var message = isMissingFunction(error)
      ? SETUP_HINT
      : "Action failed: " + ((error && error.message) || "Unknown error");
    showToast(message, "error");
    if (isMissingFunction(error)) setNotice(message);
  }

  // Mirrors src/plan.js in the BizDash app.
  function getPlan(biz) {
    var now = new Date();
    var trialStartValue = biz.trial_started_at || biz.created_at;
    var trialStart = trialStartValue ? new Date(trialStartValue) : null;
    if (trialStart && isNaN(trialStart.getTime())) trialStart = null;

    var customDays = Number(biz.trial_days);
    var trialDays =
      Number.isInteger(customDays) && customDays >= 1 && customDays <= 365
        ? customDays
        : DEFAULT_TRIAL_DAYS;

    var trialEndsAt = trialStart
      ? new Date(trialStart.getTime() + trialDays * DAY_MS)
      : null;

    var paidExpiresAt = biz.premium_expires_at
      ? new Date(biz.premium_expires_at)
      : null;
    if (paidExpiresAt && isNaN(paidExpiresAt.getTime())) paidExpiresAt = null;

    var premiumActive = Boolean(
      biz.is_premium && paidExpiresAt && paidExpiresAt > now
    );
    var trialActive = Boolean(
      !premiumActive && trialEndsAt && trialEndsAt > now
    );
    var trialExpired = Boolean(
      biz && !premiumActive && !trialActive && trialEndsAt
    );

    var status = "free";
    if (premiumActive) status = "premium";
    else if (trialActive) status = "trial";
    else if (trialExpired) status = "expired";

    return {
      status: status,
      premiumActive: premiumActive,
      trialActive: trialActive,
      trialExpired: trialExpired,
      trialDays: trialDays,
      trialEndsAt: trialEndsAt,
      premiumExpiresAt: paidExpiresAt,
      trialDaysLeft: trialActive
        ? Math.max(1, Math.ceil((trialEndsAt - now) / DAY_MS))
        : 0,
      premiumDaysLeft: premiumActive
        ? Math.max(1, Math.ceil((paidExpiresAt - now) / DAY_MS))
        : 0,
    };
  }

  // 5. Confirm dialog (in-page, no browser popup)
  function askConfirm(title, message, okLabel) {
    return new Promise(function (resolve) {
      confirmResolve = resolve;
      confirmTitle.textContent = title || "Confirm";
      confirmMessage.textContent = message || "";
      confirmOkBtn.textContent = okLabel || "Confirm";
      confirmModal.classList.remove("hidden");
      confirmOkBtn.focus();
    });
  }

  function closeConfirm(result) {
    confirmModal.classList.add("hidden");
    var resolve = confirmResolve;
    confirmResolve = null;
    if (resolve) resolve(result);
  }

  confirmOkBtn.addEventListener("click", function () {
    closeConfirm(true);
  });

  confirmCancelBtn.addEventListener("click", function () {
    closeConfirm(false);
  });

  confirmModal.addEventListener("click", function (event) {
    if (event.target === confirmModal) closeConfirm(false);
  });

  // 6. Login / session
  function redirectUrl() {
    return window.location.origin + window.location.pathname;
  }

  loginBtn.addEventListener("click", async function () {
    loginError.classList.add("hidden");
    loginBtn.disabled = true;
    try {
      var result = await client.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: redirectUrl() },
      });
      if (result.error) {
        loginError.textContent =
          "Could not start Google sign in: " + result.error.message;
        loginError.classList.remove("hidden");
      }
    } catch (error) {
      console.error(error);
      loginError.textContent = "Could not start Google sign in. Try again.";
      loginError.classList.remove("hidden");
    }
    loginBtn.disabled = false;
  });

  async function signOut() {
    try {
      await client.auth.signOut();
    } catch (error) {
      console.error(error);
    }
    currentToken = undefined;
    await handleSession(null);
  }

  signoutBtn.addEventListener("click", signOut);
  deniedSignoutBtn.addEventListener("click", signOut);

  function showDenied(message, email) {
    deniedMessage.textContent = message;
    deniedEmail.textContent = email || "";
    showScreen("denied");
  }

  async function handleSession(session) {
    var token = session ? session.access_token : null;
    if (token === currentToken) return;
    currentToken = token;

    if (!session) {
      activeBusinessId = null;
      allBusinesses = [];
      busyId = null;
      paymentModal.classList.add("hidden");
      trialModal.classList.add("hidden");
      historyModal.classList.add("hidden");
      confirmModal.classList.add("hidden");
      showScreen("login");
      return;
    }

    showScreen("loading");
    setNotice("");

    var result;
    try {
      result = await client
        .from("profiles")
        .select("is_admin")
        .eq("id", session.user.id)
        .maybeSingle();
    } catch (error) {
      console.error(error);
      showDenied("Could not check admin access. Try again.", session.user.email);
      return;
    }

    if (result.error) {
      console.error(result.error);
      var authMessage = /is_admin|column|schema/i.test(
        result.error.message || ""
      )
        ? SETUP_HINT
        : "Could not check admin access: " + result.error.message;
      showDenied(authMessage, session.user.email);
      return;
    }

    if (!result.data || result.data.is_admin !== true) {
      showDenied(
        "This account is not an admin. Set profiles.is_admin = true for this account in Supabase.",
        session.user.email
      );
      return;
    }

    adminEmail.textContent = session.user.email || "";
    showScreen("dashboard");
    loadBusinesses(true);
  }

  // 7. Load data
  async function loadBusinesses(showLoading) {
    if (!client) return;
    setNotice("");
    if (showLoading) {
      businessList.innerHTML = '<p class="muted">Loading...</p>';
    }

    var overview;
    try {
      overview = await client.rpc("bizdash_admin_overview");
    } catch (error) {
      overview = { data: null, error: error };
    }

    if (overview.error) {
      console.error(overview.error);
      statsBar.innerHTML = "";
      businessList.innerHTML = "";
      setNotice(
        isMissingFunction(overview.error)
          ? SETUP_HINT
          : "Could not load businesses: " + overview.error.message
      );
      return;
    }

    // Optional legacy RPC: adds "last payment" info when it exists.
    var legacyById = {};
    try {
      var legacy = await client.rpc("get_admin_dashboard");
      if (!legacy.error && Array.isArray(legacy.data)) {
        legacy.data.forEach(function (item) {
          if (item && item.business_id) legacyById[item.business_id] = item;
        });
      }
    } catch (error) {
      console.error(error);
    }

    allBusinesses = (overview.data || []).map(function (row) {
      var extra = legacyById[row.id] || {};
      var merged = {};
      Object.keys(row).forEach(function (key) {
        merged[key] = row[key];
      });
      // Only fill in last-payment fields from the legacy RPC.
      ["last_payment_amount", "last_payment_plan", "last_payment_at"].forEach(
        function (key) {
          if (
            (merged[key] === null || merged[key] === undefined) &&
            extra[key] !== undefined
          ) {
            merged[key] = extra[key];
          }
        }
      );
      if (merged.owner_email === null || merged.owner_email === undefined) {
        merged.owner_email = extra.owner_email || "";
      }
      return merged;
    });

    renderStats();
    applyFilters();
  }

  // 8. Stats
  function renderStats() {
    var counts = {
      total: allBusinesses.length,
      premium: 0,
      trial: 0,
      expired: 0,
      free: 0,
      newWeek: 0,
      expiringSoon: 0,
    };
    var paidThisMonth = 0;
    var weekAgo = Date.now() - 7 * DAY_MS;

    allBusinesses.forEach(function (biz) {
      var plan = getPlan(biz);
      counts[plan.status] += 1;
      if (plan.status === "trial" && plan.trialDaysLeft <= 2) {
        counts.expiringSoon += 1;
      }
      var created = biz.created_at ? new Date(biz.created_at).getTime() : NaN;
      if (!isNaN(created) && created >= weekAgo) counts.newWeek += 1;
      paidThisMonth += Number(biz.paid_this_month) || 0;
    });

    var cards = [
      { label: "All businesses", value: counts.total, tone: "" },
      { label: "New (7 days)", value: counts.newWeek, tone: "info" },
      { label: "Premium", value: counts.premium, tone: "good" },
      { label: "Trial running", value: counts.trial, tone: "info" },
      { label: "Trial ending soon", value: counts.expiringSoon, tone: "warn" },
      { label: "Expired trial", value: counts.expired, tone: "warn" },
      { label: "Free", value: counts.free, tone: "muted" },
      { label: "Paid this month", value: formatMoney(paidThisMonth), tone: "good" },
    ];

    statsBar.innerHTML = cards
      .map(function (card) {
        return (
          '<div class="stat-card">' +
          '<span class="stat-label">' + escapeHtml(card.label) + "</span>" +
          '<span class="stat-value ' + card.tone + '">' + escapeHtml(card.value) + "</span>" +
          "</div>"
        );
      })
      .join("");
  }

  // 9. Search + filter
  function applyFilters() {
    var term = searchInput.value.trim().toLowerCase();
    var statusFilter = filterSelect.value;

    var filtered = allBusinesses.filter(function (biz) {
      var name = String(biz.name || "").toLowerCase();
      var owner = String(biz.owner_name || "").toLowerCase();
      var email = String(biz.owner_email || "").toLowerCase();
      var type = String(biz.business_type || "").toLowerCase();
      var searchMatch =
        !term ||
        name.indexOf(term) !== -1 ||
        owner.indexOf(term) !== -1 ||
        email.indexOf(term) !== -1 ||
        type.indexOf(term) !== -1;
      var plan = getPlan(biz);
      var statusMatch =
        statusFilter === "all" ||
        (statusFilter === "expiring"
          ? plan.status === "trial" && plan.trialDaysLeft <= 2
          : statusFilter === plan.status);
      return searchMatch && statusMatch;
    });

    renderBusinesses(filtered);
  }

  searchInput.addEventListener("input", applyFilters);
  filterSelect.addEventListener("change", applyFilters);

  // 10. Render cards
  function planBadge(plan) {
    if (plan.status === "premium") {
      return "Premium · " + plan.premiumDaysLeft + "d left";
    }
    if (plan.status === "trial") {
      return "Trial · " + plan.trialDaysLeft + "d left / " + plan.trialDays + "d";
    }
    if (plan.status === "expired") return "Expired";
    return "Free";
  }

  function renderBusinesses(businesses) {
    if (!businesses.length) {
      businessList.innerHTML =
        '<div class="empty-card">' +
        (allBusinesses.length
          ? "No businesses match your search or filter."
          : "No businesses yet.") +
        "</div>";
      return;
    }

    businessList.innerHTML = businesses
      .map(function (biz) {
        var plan = getPlan(biz);
        var status = plan.status;
        var busy = busyId === biz.id;
        var disabled = busy ? " disabled" : "";
        var idAttr = escapeHtml(biz.id);

        var lastPayment = biz.last_payment_amount
          ? formatMoney(biz.last_payment_amount) +
            (biz.last_payment_plan ? " (" + biz.last_payment_plan + ")" : "") +
            (biz.last_payment_at ? " · " + formatDate(biz.last_payment_at) : "")
          : "No payments yet";

        var freeBtn =
          status === "premium"
            ? '<button type="button" class="btn warn" data-action="free" data-id="' +
              idAttr +
              '"' +
              disabled +
              ">Set free</button>"
            : "";

        var lastSeen = biz.last_seen_at ? formatDateTime(biz.last_seen_at) : "—";
        var meta = [
          ["Type", escapeHtml(biz.business_type || "—")],
          ["Currency", escapeHtml(biz.currency || "—")],
          ["Joined", escapeHtml(formatDate(biz.created_at))],
          ["Last seen", escapeHtml(lastSeen)],
          ["Products", escapeHtml(formatCount(biz.product_count))],
          ["Transactions", escapeHtml(formatCount(biz.transaction_count))],
          ["Customers", escapeHtml(formatCount(biz.customer_count))],
          ["Sales total", escapeHtml(formatMoney(biz.sales_total || 0))],
          ["Expenses total", escapeHtml(formatMoney(biz.expenses_total || 0))],
          ["Trial started", escapeHtml(formatDate(biz.trial_started_at))],
          ["Trial ends", escapeHtml(formatDate(plan.trialEndsAt))],
          ["Trial length", escapeHtml((biz.trial_days || DEFAULT_TRIAL_DAYS) + " days")],
          ["Premium expires", escapeHtml(formatDate(plan.premiumExpiresAt))],
          ["Collected", escapeHtml(formatMoney(biz.total_paid || 0) + (biz.payment_count ? " · " + biz.payment_count + " payment(s)" : ""))],
          ["Paid this month", escapeHtml(formatMoney(biz.paid_this_month || 0))],
        ];

        return (
          '<article class="biz-card" data-name="' + escapeHtml(biz.name || "") + '">' +
            '<div class="biz-head">' +
              "<div>" +
                "<h3>" + escapeHtml(biz.name || "Unnamed business") + "</h3>" +
                '<p class="biz-owner">' +
                  escapeHtml(biz.owner_name || "No owner name") +
                  (biz.owner_email ? " · " + escapeHtml(biz.owner_email) : "") +
                "</p>" +
              "</div>" +
              '<span class="badge ' + status + '">' + escapeHtml(planBadge(plan)) + "</span>" +
            "</div>" +
            '<dl class="biz-meta">' +
              meta
                .map(function (pair) {
                  return "<div><dt>" + pair[0] + "</dt><dd>" + pair[1] + "</dd></div>";
                })
                .join("") +
            "</dl>" +
            '<p class="biz-last">Last payment: ' + escapeHtml(lastPayment) + "</p>" +
            '<div class="biz-actions">' +
              '<button type="button" class="btn primary" data-action="pay" data-id="' + idAttr + '"' + disabled + ">Record payment</button>" +
              '<button type="button" class="btn" data-action="extend" data-days="30" data-id="' + idAttr + '"' + disabled + ">+30 days</button>" +
              '<button type="button" class="btn" data-action="extend" data-days="90" data-id="' + idAttr + '"' + disabled + ">+90 days</button>" +
              '<button type="button" class="btn" data-action="extend" data-days="365" data-id="' + idAttr + '"' + disabled + ">+365 days</button>" +
              '<button type="button" class="btn" data-action="trial" data-id="' + idAttr + '"' + disabled + ">Give trial</button>" +
              '<button type="button" class="btn" data-action="reset" data-id="' + idAttr + '"' + disabled + ">Reset trial</button>" +
              '<button type="button" class="btn" data-action="history" data-id="' + idAttr + '"' + disabled + ">Payments</button>" +
              freeBtn +
              '<button type="button" class="btn danger" data-action="delete" data-id="' + idAttr + '"' + disabled + ">Delete</button>" +
            "</div>" +
          "</article>"
        );
      })
      .join("");
  }

  // 11. Card actions (event delegation)
  businessList.addEventListener("click", function (event) {
    var btn = event.target.closest("button[data-action]");
    if (!btn || btn.disabled) return;

    var id = btn.dataset.id;
    var action = btn.dataset.action;
    var card = btn.closest(".biz-card");
    var name = (card && card.dataset.name) || "this business";

    if (action === "pay") {
      openPaymentModal(id, name);
    } else if (action === "extend") {
      extendPremium(id, Number(btn.dataset.days), name);
    } else if (action === "trial") {
      openTrialModal(id, name);
    } else if (action === "reset") {
      resetTrial(id, name);
    } else if (action === "history") {
      openHistoryModal(id, name);
    } else if (action === "free") {
      setFree(id, name);
    } else if (action === "delete") {
      deleteBusiness(id, name);
    }
  });

  function startBusy(id) {
    busyId = id;
    applyFilters();
  }

  function stopBusy() {
    busyId = null;
  }

  async function extendPremium(id, days, name) {
    if (busyId) return;
    startBusy(id);
    var result = await client.rpc("bizdash_admin_extend_plan", {
      p_business_id: id,
      p_days: days,
    });
    stopBusy();
    if (result.error) {
      handleActionError(result.error);
      applyFilters();
      return;
    }
    showToast(
      "Updated: " + name + " +" + days + " days (until " + formatDate(result.data) + ")"
    );
    loadBusinesses(false);
  }

  async function resetTrial(id, name) {
    if (busyId) return;
    var ok = await askConfirm(
      "Reset trial",
      "Reset the 7-day free trial for " + name + " starting now?",
      "Reset trial"
    );
    if (!ok) return;
    startBusy(id);
    var result = await client.rpc("bizdash_admin_reset_trial", {
      p_business_id: id,
    });
    stopBusy();
    if (result.error) {
      handleActionError(result.error);
      applyFilters();
      return;
    }
    showToast("Trial reset for " + name);
    loadBusinesses(false);
  }

  async function setFree(id, name) {
    if (busyId) return;
    var ok = await askConfirm(
      "Set free",
      "Set " + name + " back to Free? This removes paid Premium and clears its expiry date.",
      "Set free"
    );
    if (!ok) return;
    startBusy(id);
    var result = await client.rpc("bizdash_admin_set_free", {
      p_business_id: id,
    });
    stopBusy();
    if (result.error) {
      handleActionError(result.error);
      applyFilters();
      return;
    }
    showToast("Premium removed: " + name);
    loadBusinesses(false);
  }

  async function deleteBusiness(id, name) {
    if (busyId) return;
    var ok = await askConfirm(
      "Delete business",
      "Delete " + name + " permanently? All its products, sales and records will be removed. This cannot be undone.",
      "Delete"
    );
    if (!ok) return;
    startBusy(id);
    var result = await client.rpc("bizdash_admin_delete_business", {
      p_business_id: id,
    });
    stopBusy();
    if (result.error) {
      handleActionError(result.error);
      applyFilters();
      return;
    }
    showToast("Business deleted: " + name);
    loadBusinesses(false);
  }

  // 12. Payment modal
  function setPaymentError(message) {
    if (!message) {
      paymentError.textContent = "";
      paymentError.classList.add("hidden");
      return;
    }
    paymentError.textContent = message;
    paymentError.classList.remove("hidden");
  }

  function openPaymentModal(businessId, businessName) {
    activeBusinessId = businessId;
    activeBusinessName = businessName;
    modalBusinessName.textContent = "For: " + businessName;
    setPaymentError("");
    paymentPlanSelect.value = "monthly";
    paymentAmountInput.value = PLAN_PRICES.monthly;
    paymentModal.classList.remove("hidden");
    paymentAmountInput.focus();
    paymentAmountInput.select();
  }

  function closePaymentModal() {
    activeBusinessId = null;
    activeBusinessName = "";
    paymentModal.classList.add("hidden");
    setPaymentError("");
  }

  cancelPaymentBtn.addEventListener("click", closePaymentModal);

  paymentModal.addEventListener("click", function (event) {
    if (event.target === paymentModal) closePaymentModal();
  });

  paymentPlanSelect.addEventListener("change", function () {
    paymentAmountInput.value = PLAN_PRICES[paymentPlanSelect.value] || "";
  });

  confirmPaymentBtn.addEventListener("click", async function () {
    if (!activeBusinessId) return;
    var amount = parseFloat(paymentAmountInput.value);
    var plan = paymentPlanSelect.value;

    if (!amount || amount <= 0) {
      setPaymentError("Please enter a valid amount.");
      return;
    }

    setPaymentError("");
    confirmPaymentBtn.disabled = true;
    confirmPaymentBtn.textContent = "Saving...";

    var result;
    try {
      result = await client.rpc("record_payment", {
        p_business_id: activeBusinessId,
        p_amount: amount,
        p_plan: plan,
      });
    } catch (error) {
      result = { error: error };
    }

    confirmPaymentBtn.disabled = false;
    confirmPaymentBtn.textContent = "Confirm payment";

    if (result.error) {
      console.error(result.error);
      setPaymentError(
        isMissingFunction(result.error)
          ? "record_payment RPC is missing. Run your earlier record_payment SQL in Supabase, or use +30 / +90 / +365 days instead."
          : "Error recording payment: " + result.error.message
      );
      return;
    }

    var name = activeBusinessName;
    closePaymentModal();
    showToast(
      "Payment recorded: " + name + " (Premium until " + formatDate(result.data) + ")"
    );
    loadBusinesses(false);
  });

  // 13. Trial modal (give N days from now)
  function setTrialError(message) {
    if (!message) {
      trialError.textContent = "";
      trialError.classList.add("hidden");
      return;
    }
    trialError.textContent = message;
    trialError.classList.remove("hidden");
  }

  function openTrialModal(businessId, businessName) {
    activeBusinessId = businessId;
    activeBusinessName = businessName;
    trialBusinessName.textContent = "For: " + businessName;
    trialDaysInput.value = String(DEFAULT_TRIAL_DAYS);
    setTrialError("");
    trialModal.classList.remove("hidden");
    trialDaysInput.focus();
    trialDaysInput.select();
  }

  function closeTrialModal() {
    activeBusinessId = null;
    activeBusinessName = "";
    trialModal.classList.add("hidden");
    setTrialError("");
  }

  cancelTrialBtn.addEventListener("click", closeTrialModal);

  trialModal.addEventListener("click", function (event) {
    if (event.target === trialModal) closeTrialModal();
  });

  confirmTrialBtn.addEventListener("click", async function () {
    if (!activeBusinessId) return;
    var days = parseInt(trialDaysInput.value, 10);
    if (!Number.isInteger(days) || days < 1 || days > 90) {
      setTrialError("Enter a whole number of days between 1 and 90.");
      return;
    }

    setTrialError("");
    confirmTrialBtn.disabled = true;
    confirmTrialBtn.textContent = "Saving...";

    var result;
    try {
      result = await client.rpc("bizdash_admin_set_trial", {
        p_business_id: activeBusinessId,
        p_days: days,
      });
    } catch (error) {
      result = { error: error };
    }

    confirmTrialBtn.disabled = false;
    confirmTrialBtn.textContent = "Give trial";

    if (result.error) {
      console.error(result.error);
      setTrialError(
        isMissingFunction(result.error)
          ? SETUP_HINT
          : "Error giving trial: " + result.error.message
      );
      return;
    }

    var name = activeBusinessName;
    closeTrialModal();
    showToast(
      "Trial given: " + name + " (" + days + " days, until " + formatDate(result.data) + ")"
    );
    loadBusinesses(false);
  });

  // 14. Payment history modal
  function openHistoryModal(businessId, businessName) {
    activeBusinessId = businessId;
    activeBusinessName = businessName;
    historyBusinessName.textContent = "For: " + businessName;
    historyError.classList.add("hidden");
    historyBody.innerHTML = '<p class="muted">Loading...</p>';
    historyModal.classList.remove("hidden");

    client
      .rpc("bizdash_admin_payments", { p_business_id: businessId })
      .then(function (result) {
        if (result.error) {
          historyBody.innerHTML = "";
          historyError.textContent = isMissingFunction(result.error)
            ? SETUP_HINT
            : "Could not load payments: " + result.error.message;
          historyError.classList.remove("hidden");
          return;
        }
        var rows = result.data || [];
        if (!rows.length) {
          historyBody.innerHTML = '<p class="muted">No payments recorded yet.</p>';
          return;
        }
        historyBody.innerHTML =
          '<table class="history-table"><thead><tr><th>Date</th><th>Plan</th><th>Amount</th></tr></thead><tbody>' +
          rows
            .map(function (row) {
              return (
                "<tr>" +
                "<td>" + escapeHtml(formatDateTime(row.paid_at)) + "</td>" +
                "<td>" + escapeHtml(row.plan || "—") + "</td>" +
                "<td>" + escapeHtml(formatMoney(row.amount)) + "</td>" +
                "</tr>"
              );
            })
            .join("") +
          "</tbody></table>";
      })
      .catch(function (error) {
        console.error(error);
        historyBody.innerHTML = "";
        historyError.textContent = "Could not load payments. Try again.";
        historyError.classList.remove("hidden");
      });
  }

  function closeHistoryModal() {
    activeBusinessId = null;
    activeBusinessName = "";
    historyModal.classList.add("hidden");
  }

  closeHistoryBtn.addEventListener("click", closeHistoryModal);

  historyModal.addEventListener("click", function (event) {
    if (event.target === historyModal) closeHistoryModal();
  });

  // 15. Escape closes any open modal
  document.addEventListener("keydown", function (event) {
    if (event.key !== "Escape") return;
    if (!confirmModal.classList.contains("hidden")) {
      closeConfirm(false);
    } else if (!paymentModal.classList.contains("hidden")) {
      closePaymentModal();
    } else if (!trialModal.classList.contains("hidden")) {
      closeTrialModal();
    } else if (!historyModal.classList.contains("hidden")) {
      closeHistoryModal();
    }
  });

  // 16. Header actions
  refreshBtn.addEventListener("click", function () {
    loadBusinesses(true);
  });

  // 17. Boot
  if (!client) {
    showDenied(
      "Supabase config is missing. Check config.js (URL + anon key).",
      ""
    );
  } else {
    client.auth
      .getSession()
      .then(function (result) {
        handleSession(result.data ? result.data.session : null);
      })
      .catch(function (error) {
        console.error(error);
        showDenied("Could not check the session. Reload the page.", "");
      });

    client.auth.onAuthStateChange(function (event, session) {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT") {
        handleSession(session);
      }
    });
  }
})();
