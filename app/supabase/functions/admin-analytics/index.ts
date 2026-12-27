// BizDash Admin — landing page visit counts (Vercel Web Analytics).
//
// Secrets (Supabase Edge Function secrets, never in the browser):
//   supabase secrets set VERCEL_TOKEN=... VERCEL_PROJECT_ID=...
//   optional: supabase secrets set VERCEL_TEAM_ID=team_...
// Deploy: supabase functions deploy admin-analytics
//
// The caller must be a signed-in admin (profiles.is_admin via
// public.bizdash_is_admin()). Vercel Web Analytics gives counts (visitors,
// page views) by day, page, country, referrer and device — not visitor names.

import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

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

function publishableKey(): string {
  return envKey("SUPABASE_PUBLISHABLE_KEYS", [
    "SUPABASE_ANON_KEY",
    "SUPABASE_PUBLISHABLE_KEY",
  ]);
}

type Row = Record<string, unknown>;

function toCount(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function rowCounts(row: Row) {
  return {
    pageviews: toCount(row.pageviews ?? row.count),
    visitors: toCount(row.visitors),
  };
}

async function vercelGet(
  path: string,
  params: Record<string, string>,
  token: string,
): Promise<Row> {
  const url = new URL("https://api.vercel.com" + path);
  Object.keys(params).forEach((key) => {
    if (params[key]) url.searchParams.set(key, params[key]);
  });
  const response = await fetch(url, {
    headers: { Authorization: "Bearer " + token },
  });
  const text = await response.text();
  let body: Row | null = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  if (!response.ok) {
    const errorBody = (body && (body.error as Row | undefined)) || null;
    const message =
      (errorBody && typeof errorBody.message === "string" && errorBody.message) ||
      (body && typeof body.message === "string" && body.message) ||
      text.slice(0, 200) ||
      "Vercel error " + response.status;
    const error = new Error(message) as Error & { status?: number };
    error.status = response.status;
    throw error;
  }
  return body || {};
}

function dimensionList(
  rows: Row[],
  field: string,
  fallback: string,
  limit = 6,
) {
  return rows
    .map((row) => {
      const raw = row[field];
      const label =
        typeof raw === "string" && raw.trim() ? raw.trim() : fallback;
      const counts = rowCounts(row);
      return { label, ...counts };
    })
    .filter((item) => item.pageviews > 0 || item.visitors > 0)
    .sort(
      (a, b) => b.pageviews - a.pageviews || b.visitors - a.visitors,
    )
    .slice(0, limit);
}

function dailyList(rows: Row[]) {
  return rows
    .map((row) => {
      const stamp = typeof row.timestamp === "string" ? row.timestamp : "";
      const counts = rowCounts(row);
      return { date: stamp ? stamp.slice(0, 10) : "", ...counts };
    })
    .filter((item) => item.date)
    .sort((a, b) => a.date.localeCompare(b.date));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  const authHeader = req.headers.get("Authorization") || "";
  const callerToken = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!callerToken) {
    return json({ error: "Sign in required", code: "signin" }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = publishableKey();
  if (!supabaseUrl || !anonKey) {
    return json({ error: "Server is not configured" }, 500);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data: userData, error: userError } = await userClient.auth.getUser(
    callerToken,
  );
  if (userError || !userData?.user) {
    return json({ error: "Sign in required", code: "signin" }, 401);
  }

  const { data: isAdmin, error: adminError } = await userClient.rpc(
    "bizdash_is_admin",
  );
  if (adminError) {
    console.error("Admin check failed", adminError);
    return json(
      {
        error: "Could not check admin access. Run the admin setup SQL first.",
        code: "setup",
      },
      500,
    );
  }
  if (isAdmin !== true) {
    return json({ error: "Admin access required", code: "forbidden" }, 403);
  }

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const rawDays = Number(body.days);
  const days = [7, 30, 90].includes(rawDays) ? rawDays : 30;

  const vercelToken = (Deno.env.get("VERCEL_TOKEN") || "").trim();
  const projectId = (Deno.env.get("VERCEL_PROJECT_ID") || "").trim();
  const teamId = (Deno.env.get("VERCEL_TEAM_ID") || "").trim();
  if (!vercelToken || !projectId) {
    return json(
      {
        error: "Landing visit counts are not set up yet.",
        code: "not_configured",
        message:
          "Add VERCEL_TOKEN and VERCEL_PROJECT_ID in Supabase Edge Function secrets, then deploy admin-analytics.",
      },
      503,
    );
  }

  const until = new Date();
  const since = new Date(until.getTime() - days * 86400000);
  const range = { since: since.toISOString(), until: until.toISOString() };
  const base: Record<string, string> = { projectId, since: range.since, until: range.until };
  if (teamId) base.teamId = teamId;

  try {
    const [countBody, dailyBody, pagesBody, countriesBody, referrersBody, devicesBody] =
      await Promise.all([
        vercelGet("/v1/query/web-analytics/visits/count", base, vercelToken),
        vercelGet(
          "/v1/query/web-analytics/visits/aggregate",
          { ...base, by: "day", limit: "100" },
          vercelToken,
        ),
        vercelGet(
          "/v1/query/web-analytics/visits/aggregate",
          { ...base, by: "requestPath", limit: "20" },
          vercelToken,
        ),
        vercelGet(
          "/v1/query/web-analytics/visits/aggregate",
          { ...base, by: "country", limit: "20" },
          vercelToken,
        ),
        vercelGet(
          "/v1/query/web-analytics/visits/aggregate",
          { ...base, by: "referrerHostname", limit: "20" },
          vercelToken,
        ),
        vercelGet(
          "/v1/query/web-analytics/visits/aggregate",
          { ...base, by: "deviceType", limit: "10" },
          vercelToken,
        ),
      ]);

    const totals = rowCounts((countBody.data as Row) || {});
    return json({
      ok: true,
      days,
      range,
      totals,
      daily: dailyList((dailyBody.data as Row[]) || []),
      pages: dimensionList((pagesBody.data as Row[]) || [], "requestPath", "/"),
      countries: dimensionList(
        (countriesBody.data as Row[]) || [],
        "country",
        "Unknown",
      ),
      referrers: dimensionList(
        (referrersBody.data as Row[]) || [],
        "referrerHostname",
        "Direct",
      ),
      devices: dimensionList(
        (devicesBody.data as Row[]) || [],
        "deviceType",
        "Unknown",
        5,
      ),
    });
  } catch (error) {
    const status = (error as { status?: number })?.status || 0;
    const detail = (error as Error)?.message || "Vercel request failed";
    console.error("Vercel analytics request failed", status, detail);
    let message = "Could not load visit counts from Vercel. Please try again.";
    let code = "vercel_error";
    if (status === 401 || status === 403) {
      code = "vercel_auth";
      message =
        "Vercel token is not valid or has no access to this project. Update VERCEL_TOKEN (and VERCEL_TEAM_ID if it is a team project).";
    } else if (status === 404) {
      code = "vercel_project";
      message =
        "Vercel project was not found. Check VERCEL_PROJECT_ID. Web Analytics must be enabled on the project.";
    } else if (status === 400) {
      code = "vercel_bad_request";
      message = "Vercel refused the analytics request: " + detail;
    }
    return json({ error: detail, code, message }, 502);
  }
});
