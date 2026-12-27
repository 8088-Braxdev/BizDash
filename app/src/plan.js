// Plan / trial / premium rules shared by every screen.
// A business gets a 7-day free trial from trial_started_at (or created_at when
// the database migration has not been applied yet).
// Premium features = everything except logging sales and expenses, stock
// management and the free dashboard basics.

export const TRIAL_DAYS = 7;
export const MS_PER_DAY = 1000 * 60 * 60 * 24;

function parseDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function sameLocalDay(a, b) {
  return Boolean(
    a &&
      b &&
      a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      a.getDate() === b.getDate(),
  );
}

export function getPlan(business, nowValue) {
  const now = nowValue ? new Date(nowValue) : new Date();
  const trialStart = parseDate(business?.trial_started_at || business?.created_at);
  // The admin can give a different trial length. New businesses get 7 days.
  const customTrialDays = Number(business?.trial_days);
  const trialDays =
    Number.isInteger(customTrialDays) &&
    customTrialDays >= 1 &&
    customTrialDays <= 365
      ? customTrialDays
      : TRIAL_DAYS;
  const trialEndsAt = trialStart
    ? new Date(trialStart.getTime() + trialDays * MS_PER_DAY)
    : null;
  const paidExpiresAt = parseDate(business?.premium_expires_at);
  const premiumActive = Boolean(
    business?.is_premium && paidExpiresAt && paidExpiresAt > now,
  );
  // Premium wins over trial. The migration set trial_started_at on every
  // business, so a paid user must never be treated as a trial user.
  const trialActive = Boolean(
    !premiumActive && trialEndsAt && trialEndsAt > now,
  );
  const hasAccess = premiumActive || trialActive;

  const trialDaysLeft = trialActive
    ? Math.max(1, Math.ceil((trialEndsAt - now) / MS_PER_DAY))
    : 0;
  const premiumDaysLeft = premiumActive
    ? Math.max(1, Math.ceil((paidExpiresAt - now) / MS_PER_DAY))
    : 0;
  const trialExpired = Boolean(
    business && !premiumActive && !trialActive && trialEndsAt,
  );
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const trialEndsToday = Boolean(
    trialActive && sameLocalDay(trialEndsAt, now),
  );
  const trialEndsTomorrow = Boolean(
    trialActive && !trialEndsToday && sameLocalDay(trialEndsAt, tomorrow),
  );

  let status = "free";
  if (premiumActive) status = "premium";
  else if (trialActive) status = "trial";
  else if (trialExpired) status = "expired";

  return {
    status,
    premiumActive,
    trialActive,
    trialExpired,
    hasAccess,
    trialStartedAt: trialStart,
    trialDays,
    trialEndsAt,
    trialDaysLeft,
    trialEndsToday,
    trialEndsTomorrow,
    trialLastDay: trialActive && trialDaysLeft <= 1,
    premiumExpiresAt: paidExpiresAt,
    premiumDaysLeft,
    // Paid or trial users can use offline mode for every feature.
    // Free users can only log sales and expenses offline.
    offlineUnlocked: hasAccess,
    // 7-day (or less) renewal warning for paid plans.
    renewSoon: premiumActive && premiumDaysLeft <= 7,
    trialEndingSoon: trialActive && trialDaysLeft <= 2,
  };
}
