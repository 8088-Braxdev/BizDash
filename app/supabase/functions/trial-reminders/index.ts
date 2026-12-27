// BizDash notification sender (Supabase Edge Function).
//
// Secrets:
//   supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:you@example.com
//   optional: supabase secrets set CRON_SECRET=<random-long-string>
// Deploy: supabase functions deploy trial-reminders
//
// Scheduled mode only: send `x-cron-secret: <CRON_SECRET>` OR call with the
// Supabase service role key (Authorization: Bearer <service_role> or
// apikey: <service_role>), so Supabase Cron can call it directly once per day
// / hour. It:
//   * reminds trial users (3 days or less / ended) in their language,
//   * reminds paid users when Premium ends in 7 days or less,
//   * reminds users who have not opened the app for 7 days,
//   * sends Web Push for every new notification that was not pushed yet
//     (payment confirmed, expiry, inactivity, trial, etc.),
//   * drops trial reminders for users who already paid Premium,
//   * claims each notification before pushing so the daily cron and the
//     instant push trigger never send the same message twice,
//   * removes dead push subscriptions.

import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// Supabase now injects SUPABASE_PUBLISHABLE_KEYS and SUPABASE_SECRET_KEYS as
// JSON objects (key name -> key). Fall back to the legacy variables on older
// projects so the function works before and after the key change.
function envKey(jsonName: string, legacyNames: string[]): string {
  const raw = Deno.env.get(jsonName);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      const value = parsed && (parsed.default || Object.values(parsed)[0]);
      if (typeof value === "string" && value) return value;
    } catch {
      // Ignore a malformed value and try the legacy variable.
    }
  }
  for (const name of legacyNames) {
    const value = Deno.env.get(name);
    if (value) return value;
  }
  return "";
}

function secretKey(): string {
  return envKey("SUPABASE_SECRET_KEYS", ["SUPABASE_SERVICE_ROLE_KEY"]);
}

// Compare secrets without leaking their length or content through timing.
function safeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function daysLeft(iso: string | null) {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - Date.now();
  if (Number.isNaN(ms)) return null;
  return Math.ceil(ms / 86400000);
}

type BizPlanRow = {
  id: string;
  is_premium?: boolean | null;
  premium_expires_at?: string | null;
};

// Paid Premium wins over the free trial: once a user pays, the trial stops.
function isPaidActive(biz?: BizPlanRow | null) {
  if (!biz || biz.is_premium !== true || !biz.premium_expires_at) return false;
  const expires = new Date(biz.premium_expires_at).getTime();
  return Number.isFinite(expires) && expires > Date.now();
}

const TRIAL_REMINDER_PATTERNS = [
  /^trial yako ya bure inaisha/i,
  /^your free trial ends in/i,
  /^trial yako ya bure ya siku .* imeisha/i,
  /^your .*-day free trial has ended/i,
];

function isTrialReminderMessage(message: string) {
  return TRIAL_REMINDER_PATTERNS.some((pattern) =>
    pattern.test(String(message || ""))
  );
}

function pushErrorMessage(error: unknown) {
  if (!error) return "";
  const e = error as { body?: string; message?: string; statusCode?: number };
  if (typeof e.body === "string" && e.body) {
    return (e.statusCode ? e.statusCode + ": " : "") + e.body.slice(0, 200);
  }
  if (typeof e.message === "string" && e.message) {
    return (e.statusCode ? e.statusCode + ": " : "") + e.message.slice(0, 200);
  }
  return "";
}

function isSwahili(language: unknown) {
  return String(language || "en").toLowerCase() === "sw";
}

function expiryMessage(
  biz: {
    is_premium?: boolean | null;
    premium_expires_at?: string | null;
    trial_started_at?: string | null;
    trial_days?: number | null;
  },
  sw: boolean,
) {
  const trialLength =
    Number.isInteger(biz.trial_days) &&
    Number(biz.trial_days) >= 1 &&
    Number(biz.trial_days) <= 365
      ? Number(biz.trial_days)
      : 7;
  const trialEnd = biz.trial_started_at
    ? new Date(
        new Date(biz.trial_started_at).getTime() + trialLength * 86400000,
      ).toISOString()
    : null;
  const trialDays = daysLeft(trialEnd);
  const premiumDays = daysLeft(biz.premium_expires_at || null);
  const paidActive =
    biz.is_premium === true && premiumDays !== null && premiumDays > 0;

  if (paidActive && premiumDays !== null && premiumDays <= 7) {
    return sw
      ? "Premium yako inaisha baada ya siku " +
          premiumDays +
          ". Lipia upya ili uendelee na features zote."
      : "Your Premium expires in " +
          premiumDays +
          " day(s). Renew to keep all features.";
  }

  if (!paidActive && trialDays !== null && trialDays <= 3) {
    if (trialDays >= 1) {
      return sw
        ? "Trial yako ya bure inaisha baada ya siku " +
            trialDays +
            ". Lipia ili kuendelea na Madeni, Risiti, Invoice, Stats na AI."
        : "Your free trial ends in " +
            trialDays +
            " day" +
            (trialDays === 1 ? "" : "s") +
            ". Upgrade to keep Debts, Receipts, Invoices, Stats and AI.";
    }
    return sw
      ? "Trial yako ya bure ya siku " + trialLength + " imeisha. Lipia ili kufungua Madeni, Risiti, Invoice, Stats na AI."
      : "Your " + trialLength + "-day free trial has ended. Upgrade to unlock Debts, Receipts, Invoices, Stats and AI.";
  }

  return "";
}

function cronAuthorized(req: Request) {
  const cronSecret = Deno.env.get("CRON_SECRET") || "";
  const headerSecret = req.headers.get("x-cron-secret") || "";
  if (cronSecret && safeEqual(headerSecret, cronSecret)) return true;

  // Supabase Cron / pg_net calls send the secret key on `apikey`
  // (or older setups send it as a bearer token).
  const serviceKey = secretKey();
  if (!serviceKey) return false;
  const bearer = (req.headers.get("Authorization") || "")
    .replace(/^Bearer\s+/i, "")
    .trim();
  const apikey = (req.headers.get("apikey") || "").trim();
  return safeEqual(bearer, serviceKey) || safeEqual(apikey, serviceKey);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  if (!cronAuthorized(req)) {
    return json({ error: "Not authorized", code: "unauthorized" }, 401);
  }

  const vapidPublic = Deno.env.get("VAPID_PUBLIC_KEY");
  const vapidPrivate = Deno.env.get("VAPID_PRIVATE_KEY");
  const vapidSubject =
    Deno.env.get("VAPID_SUBJECT") || "mailto:support@bizdash.local";
  if (!vapidPublic || !vapidPrivate) {
    return json(
      { error: "VAPID keys are not configured", code: "no_vapid" },
      503,
    );
  }
  webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = secretKey();
  if (!supabaseUrl || !serviceKey) {
    return json({ error: "Server is not configured" }, 500);
  }
  const admin = createClient(supabaseUrl, serviceKey);

  let { data: businesses, error } = await admin
    .from("businesses")
    .select(
      "id, name, language, last_seen_at, is_premium, premium_expires_at, trial_started_at, trial_days",
    )
    .limit(4000);
  // Older databases do not have trial_days yet.
  if (error && /trial_days/i.test(error.message || "")) {
    const retry = await admin
      .from("businesses")
      .select(
        "id, name, language, last_seen_at, is_premium, premium_expires_at, trial_started_at",
      )
      .limit(4000);
    businesses = retry.data;
    error = retry.error;
  }
  if (error) {
    console.error(error);
    return json({ error: "Could not load businesses" }, 500);
  }

  async function insertOnce(
    businessId: string,
    message: string,
    createdAfter?: string | null,
  ) {
    if (!message) return false;
    let query = admin
      .from("notifications")
      .select("id")
      .eq("business_id", businessId)
      .eq("message", message);
    if (createdAfter) query = query.gt("created_at", createdAfter);
    const { data: existing } = await query.limit(1);
    if (existing && existing.length > 0) return false;
    const { error: insertError } = await admin
      .from("notifications")
      .insert({ business_id: businessId, message });
    if (insertError) {
      console.error("Reminder insert failed", insertError);
      return false;
    }
    return true;
  }

  // Users who paid Premium should not keep old trial reminders in the app or
  // receive them later as a browser push.
  const paidBusinessIds = (businesses || [])
    .filter((biz) => isPaidActive(biz))
    .map((biz) => biz.id);
  if (paidBusinessIds.length > 0) {
    for (const pattern of [
      "Trial yako ya bure inaisha%",
      "Your free trial ends in%",
      "Trial yako ya bure ya siku%imeisha%",
      "Your %-day free trial has ended%",
    ]) {
      const { error: cleanupError } = await admin
        .from("notifications")
        .delete()
        .in("business_id", paidBusinessIds)
        .ilike("message", pattern);
      if (cleanupError) console.error("Trial reminder cleanup failed", cleanupError);
    }
  }

  let reminded = 0;
  const inactiveCutoff = Date.now() - 7 * 86400000;

  for (const biz of businesses || []) {
    const sw = isSwahili(biz.language);

    // Trial / Premium ending soon (or trial ended) — in the user's language.
    const endMsg = expiryMessage(biz, sw);
    if (endMsg && (await insertOnce(biz.id, endMsg))) {
      reminded += 1;
    }

    // Inactivity reminder: no visit for 7 days, at most once per inactive
    // period (checked against notifications created after the last visit).
    const lastSeen = biz.last_seen_at
      ? new Date(biz.last_seen_at).getTime()
      : null;
    if (lastSeen && lastSeen < inactiveCutoff) {
      const awayMsg = sw
        ? "Habari! Muda mrefu hatujaona mauzo yako. Ingia BizDash uandike mauzo ya leo."
        : "Hi! It's been a while since your last BizDash visit. Open the app and record today's sales.";
      if (await insertOnce(biz.id, awayMsg, biz.last_seen_at)) {
        reminded += 1;
      }
    }
  }

  // Load all devices once, grouped by business.
  const { data: allSubs } = await admin
    .from("push_subscriptions")
    .select("business_id, endpoint, p256dh, auth");
  const subsByBiz = new Map<
    string,
    Array<{ endpoint: string; p256dh: string; auth: string }>
  >();
  for (const sub of allSubs || []) {
    const list = subsByBiz.get(sub.business_id) || [];
    list.push({ endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth });
    subsByBiz.set(sub.business_id, list);
  }

  // Push every notification that has not been pushed yet (payment confirmed,
  // reminders, inactivity, trial, etc.). Older than 7 days is marked done
  // without pushing to avoid stale alerts.
  const nowIso = new Date().toISOString();
  const pendingCutoffIso = new Date(Date.now() - 7 * 86400000).toISOString();
  await admin
    .from("notifications")
    .update({ pushed_at: nowIso })
    .is("pushed_at", null)
    .lt("created_at", pendingCutoffIso);

  const { data: pending, error: pendingError } = await admin
    .from("notifications")
    .select("id, business_id, message")
    .is("pushed_at", null)
    .gte("created_at", pendingCutoffIso)
    .order("created_at", { ascending: true })
    .limit(300);
  if (pendingError) console.error("Pending notifications lookup failed", pendingError);

  const bizById = new Map<string, BizPlanRow>(
    (businesses || []).map((biz) => [biz.id, biz] as [string, BizPlanRow]),
  );
  // Trial reminders for a user who already paid are stale: drop them instead
  // of pushing old trial text after Premium is active.
  const staleIds: string[] = [];
  const toPush: Array<{ id: string; business_id: string; message: string }> = [];
  for (const note of pending || []) {
    const biz = bizById.get(note.business_id);
    if (biz && isPaidActive(biz) && isTrialReminderMessage(note.message)) {
      staleIds.push(note.id);
    } else {
      toPush.push(note);
    }
  }
  if (staleIds.length > 0) {
    await admin
      .from("notifications")
      .update({ pushed_at: new Date().toISOString() })
      .in("id", staleIds);
  }

  // Claim rows before sending so the daily cron and the instant push trigger
  // never send the same notification twice.
  let claimed: Array<{ id: string; business_id: string; message: string }> = [];
  if (toPush.length > 0) {
    const { data: claimedRows, error: claimError } = await admin
      .from("notifications")
      .update({ pushed_at: new Date().toISOString() })
      .in("id", toPush.map((note) => note.id))
      .is("pushed_at", null)
      .select("id, business_id, message");
    if (claimError) console.error("Could not claim notifications", claimError);
    claimed = claimedRows || [];
  }

  let sent = 0;
  const staleEndpoints: string[] = [];

  for (const note of claimed) {
    const subs = subsByBiz.get(note.business_id) || [];
    const payload = JSON.stringify({
      title: "BizDash",
      body: note.message,
      url: "/app/",
    });
    for (const sub of subs) {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          payload,
        );
        sent += 1;
      } catch (pushError) {
        const status = (pushError as { statusCode?: number })?.statusCode;
        console.error(
          "Push failed",
          status,
          sub.endpoint.slice(0, 60),
          pushErrorMessage(pushError),
        );
        if (status === 404 || status === 410) staleEndpoints.push(sub.endpoint);
      }
    }
  }

  if (staleEndpoints.length > 0) {
    await admin
      .from("push_subscriptions")
      .delete()
      .in("endpoint", staleEndpoints);
  }

  return json({
    ok: true,
    reminded,
    sent,
    notifications: claimed.length,
    removed: staleEndpoints.length,
  });
});
