import type { Firm } from '../types/ca360';

export type PlanId = Firm['plan'];

export interface PlanLimits {
  id: PlanId;
  label: string;
  monthlyPriceInr: number;
  annualPriceInr: number;
  estimatedCostInr: number;
  maxClients: number;
  maxMembers: number;
  maxAiRuns: number;
  maxBranches: number;
}

export const TRIAL_DURATION_DAYS = 14;
export const DAY_MS = 86_400_000;

export const PLAN_CATALOG: Record<PlanId, PlanLimits> = {
  trial: {
    id: 'trial',
    label: '14-Day Free Trial',
    monthlyPriceInr: 0,
    annualPriceInr: 0,
    estimatedCostInr: 120,
    maxClients: 15,
    maxMembers: 5,
    maxAiRuns: 100,
    maxBranches: 2,
  },
  starter: {
    id: 'starter',
    label: 'Starter Practice',
    monthlyPriceInr: 1299,
    annualPriceInr: 1149,
    estimatedCostInr: 780,
    maxClients: 100,
    maxMembers: 5,
    maxAiRuns: 1000,
    maxBranches: 1,
  },
  professional: {
    id: 'professional',
    label: 'Professional Firm',
    monthlyPriceInr: 3999,
    annualPriceInr: 3499,
    estimatedCostInr: 2450,
    maxClients: 750,
    maxMembers: 25,
    maxAiRuns: 5000,
    maxBranches: 5,
  },
  enterprise: {
    id: 'enterprise',
    label: 'Multi-Branch Enterprise',
    monthlyPriceInr: 9999,
    annualPriceInr: 8999,
    estimatedCostInr: 6200,
    maxClients: Number.POSITIVE_INFINITY,
    maxMembers: Number.POSITIVE_INFINITY,
    maxAiRuns: Number.POSITIVE_INFINITY,
    maxBranches: 20,
  },
};

export function getPlanLimits(plan: PlanId | undefined): PlanLimits {
  if (!plan || !PLAN_CATALOG[plan]) return PLAN_CATALOG.trial;
  return PLAN_CATALOG[plan];
}

export function getPlanMarginPct(plan: PlanId | undefined, billingCycle: 'monthly' | 'annual' = 'annual'): number {
  const limits = getPlanLimits(plan);
  const price = billingCycle === 'monthly' ? limits.monthlyPriceInr : limits.annualPriceInr;
  if (price <= 0) return 0;
  return Number((((price - limits.estimatedCostInr) / price) * 100).toFixed(1));
}

export function extractTimestampMs(ts: unknown): number | null {
  if (typeof ts === 'number' && Number.isFinite(ts)) return ts;
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? null : parsed;
  }
  if (ts && typeof ts === 'object') {
    const obj = ts as { toMillis?: () => number; seconds?: number };
    if (typeof obj.toMillis === 'function') return obj.toMillis();
    if (typeof obj.seconds === 'number') return obj.seconds * 1000;
  }
  return null;
}

export interface FirmTrialStatus {
  trialEndsAtMs: number | null;
  daysRemaining: number | null;
  isTrialExpired: boolean;
  isSuspended: boolean;
  isLocked: boolean;
  lockReason: string | null;
}

export function getFirmTrialStatus(firm: Firm | null | undefined, nowMs: number = Date.now()): FirmTrialStatus {
  if (!firm) {
    return {
      trialEndsAtMs: null,
      daysRemaining: null,
      isTrialExpired: false,
      isSuspended: false,
      isLocked: false,
      lockReason: null,
    };
  }

  const isSuspended = firm.subscriptionStatus === 'past_due' || firm.subscriptionStatus === 'cancelled';

  let trialEndsAtMs: number | null = typeof firm.trialEndsAtMs === 'number' ? firm.trialEndsAtMs : null;
  if (trialEndsAtMs === null && (firm.plan === 'trial' || firm.subscriptionStatus === 'trialing')) {
    const createdMs = extractTimestampMs(firm.createdAt);
    if (createdMs !== null) {
      trialEndsAtMs = createdMs + TRIAL_DURATION_DAYS * DAY_MS;
    }
  }

  const isTrialPlan = firm.plan === 'trial' || firm.subscriptionStatus === 'trialing';
  let daysRemaining: number | null = null;
  let isTrialExpired = false;

  if (isTrialPlan && trialEndsAtMs !== null) {
    const diffMs = trialEndsAtMs - nowMs;
    daysRemaining = diffMs <= 0 ? 0 : Math.ceil(diffMs / DAY_MS);
    isTrialExpired = diffMs <= 0;
  }

  const isLocked = isSuspended || (isTrialPlan && isTrialExpired);
  let lockReason: string | null = null;
  if (firm.subscriptionStatus === 'cancelled') {
    lockReason = 'This firm subscription has been cancelled. Contact CA360 AI billing to reactivate.';
  } else if (firm.subscriptionStatus === 'past_due') {
    lockReason = 'This firm workspace is temporarily paused pending subscription renewal.';
  } else if (isTrialPlan && isTrialExpired) {
    lockReason = 'Your 14-day CA360 AI free trial has ended. Select a Starter, Professional, or Enterprise plan to unlock your practice.';
  }

  return {
    trialEndsAtMs,
    daysRemaining,
    isTrialExpired,
    isSuspended,
    isLocked,
    lockReason,
  };
}

export function checkQuota(
  firm: Firm | null | undefined,
  resource: 'clients' | 'members' | 'aiRuns',
  currentCount: number
): { allowed: boolean; limit: number; remaining: number; message?: string } {
  const limits = getPlanLimits(firm?.plan);
  const limit =
    resource === 'clients'
      ? limits.maxClients
      : resource === 'members'
      ? limits.maxMembers
      : limits.maxAiRuns;

  if (!Number.isFinite(limit)) {
    return { allowed: true, limit, remaining: Number.POSITIVE_INFINITY };
  }

  const remaining = Math.max(0, limit - currentCount);
  if (currentCount >= limit) {
    const label = resource === 'clients' ? 'client records' : resource === 'members' ? 'team seats' : 'AI & OCR runs';
    return {
      allowed: false,
      limit,
      remaining: 0,
      message: `Plan quota reached: ${limits.label} allows up to ${limit} ${label}. Upgrade your plan in Module L (Billing & Plans) to add more.`,
    };
  }
  return { allowed: true, limit, remaining };
}
