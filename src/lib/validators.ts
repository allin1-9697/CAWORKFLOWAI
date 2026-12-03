import { z } from 'zod';

export const ID_REGEX = /^[a-zA-Z0-9_-]+$/;
export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export function makeSafeId(prefix: string): string {
  const random = Math.random().toString(36).slice(2, 8);
  const stamp = Date.now().toString(36);
  return `${prefix}_${stamp}_${random}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

export function clampStr(val: string | undefined, max: number): string {
  return (val || '').trim().slice(0, max);
}

export const clientInputSchema = z.object({
  name: z.string().trim().min(2).max(160),
  entityType: z.enum([
    'Individual',
    'Proprietorship',
    'Partnership',
    'LLP',
    'Private Limited',
    'Public Limited',
    'Trust',
  ]),
  pan: z.string().trim().toUpperCase().min(5).max(10),
  tan: z.string().trim().toUpperCase().max(10).optional(),
  gstin: z.string().trim().toUpperCase().max(15).optional(),
  cin: z.string().trim().toUpperCase().max(21).optional(),
  email: z.string().trim().max(254).optional(),
  phone: z.string().trim().max(20).optional(),
  groupName: z.string().trim().max(100).optional(),
  riskLevel: z.enum(['Low', 'Medium', 'High']),
  kycStatus: z.enum(['Verified', 'Pending', 'Incomplete']),
  status: z.enum(['Active', 'Inactive', 'Onboarding']),
});

export const firmInputSchema = z.object({
  name: z.string().trim().min(2).max(160),
  icaiFrn: z.string().trim().max(20).optional(),
  pan: z.string().trim().toUpperCase().max(10).optional(),
  gstin: z.string().trim().toUpperCase().max(15).optional(),
  city: z.string().trim().max(80).optional(),
  state: z.string().trim().max(80).optional(),
  plan: z.enum(['trial', 'starter', 'professional', 'enterprise']),
  billingCycle: z.enum(['monthly', 'annual']).optional(),
});

export const demoLeadSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254),
  firmName: z.string().trim().min(2).max(160),
  firmSize: z.string().trim().max(60).optional(),
  message: z.string().trim().max(1000).optional(),
});
