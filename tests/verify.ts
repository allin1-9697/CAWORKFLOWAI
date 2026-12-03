import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { compareIndianTaxRegimes } from '../server/taxEngine.ts';
import { DAY_MS, checkQuota, getFirmTrialStatus, getPlanLimits, getPlanMarginPct } from '../src/lib/plans.ts';
import { GSTIN_REGEX, PAN_REGEX, clientInputSchema, demoLeadSchema, firmInputSchema } from '../src/lib/validators.ts';
import { normalizeGstInvoiceObjects, parseClientsRows } from '../src/lib/exports.ts';
import type { Firm } from '../src/types/ca360.ts';

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

// 1. Income Tax Engine Tests
test('New Regime 115BAC 87A rebate zeroes tax up to Rs 12,75,000 salaried', () => {
  const res = compareIndianTaxRegimes({
    grossIncome: 1_275_000,
    salaried: true,
    deduction80C: 0,
    deduction80D: 0,
    homeLoanInterest: 0,
    otherDeductions: 0,
    ageBracket: 'below_60',
  });
  assert.equal(res.newRegime.standardDeduction, 75_000);
  assert.equal(res.newRegime.taxableIncome, 1_200_000);
  assert.equal(res.newRegime.totalTaxLiability, 0);
  assert.equal(res.recommendedRegime, 'New Regime (115BAC)');
});

test('Old vs New Regime comparison with Chapter VI-A deductions at Rs 18.5L', () => {
  const res = compareIndianTaxRegimes({
    grossIncome: 1_850_000,
    salaried: true,
    deduction80C: 150_000,
    deduction80D: 50_000,
    homeLoanInterest: 200_000,
    otherDeductions: 0,
    ageBracket: 'below_60',
  });
  assert.equal(res.newRegime.taxableIncome, 1_775_000);
  assert.equal(res.oldRegime.taxableIncome, 1_400_000);
  assert.ok(res.newRegime.totalTaxLiability > 0);
  assert.ok(res.oldRegime.totalTaxLiability > 0);
  assert.equal(res.estimatedSavings, Math.abs(res.oldRegime.totalTaxLiability - res.newRegime.totalTaxLiability));
});

test('Surcharge applies above Rs 50L and Super Senior gets Rs 5L exemption in Old Regime', () => {
  const res = compareIndianTaxRegimes({
    grossIncome: 6_500_000,
    salaried: false,
    deduction80C: 0,
    deduction80D: 0,
    homeLoanInterest: 0,
    otherDeductions: 0,
    ageBracket: 'super_senior_80_plus',
  });
  assert.ok(res.newRegime.surcharge > 0);
  assert.ok(res.oldRegime.surcharge > 0);

  const seniorLow = compareIndianTaxRegimes({
    grossIncome: 500_000,
    salaried: false,
    deduction80C: 0,
    deduction80D: 0,
    homeLoanInterest: 0,
    otherDeductions: 0,
    ageBracket: 'super_senior_80_plus',
  });
  assert.equal(seniorLow.oldRegime.baseTax, 0);
});

// 2. Trial Expiry, Suspension & Plan Quota Tests
const baseFirm: Firm = {
  id: 'firm_test_1',
  ownerId: 'owner_1',
  name: 'Sharma & Co CA',
  plan: 'trial',
  subscriptionStatus: 'trialing',
};

test('Active 14-day trial calculates positive countdown and unlocked status', () => {
  const now = 1_700_000_000_000;
  const status = getFirmTrialStatus({ ...baseFirm, trialEndsAtMs: now + 5 * DAY_MS }, now);
  assert.equal(status.isLocked, false);
  assert.equal(status.isTrialExpired, false);
  assert.equal(status.daysRemaining, 5);
});

test('Fallback trial calculation from createdAt timestamp expires after 14 days', () => {
  const now = 1_700_000_000_000;
  const expired = getFirmTrialStatus({ ...baseFirm, createdAt: now - 15 * DAY_MS }, now);
  assert.equal(expired.isTrialExpired, true);
  assert.equal(expired.isLocked, true);
  assert.equal(expired.daysRemaining, 0);
});

test('Active paid firm stays unlocked; past_due / cancelled locks workspace', () => {
  const activeStarter = getFirmTrialStatus({ ...baseFirm, plan: 'starter', subscriptionStatus: 'active' });
  assert.equal(activeStarter.isLocked, false);

  const paused = getFirmTrialStatus({ ...baseFirm, plan: 'professional', subscriptionStatus: 'past_due' });
  assert.equal(paused.isLocked, true);
  assert.equal(paused.isSuspended, true);

  const cancelled = getFirmTrialStatus({ ...baseFirm, plan: 'starter', subscriptionStatus: 'cancelled' });
  assert.equal(cancelled.isLocked, true);
});

test('Plan quotas enforce trial/starter/enterprise limits accurately', () => {
  assert.equal(checkQuota(baseFirm, 'clients', 14).allowed, true);
  assert.equal(checkQuota(baseFirm, 'clients', 15).allowed, false);
  assert.equal(checkQuota(baseFirm, 'members', 5).allowed, false);
  assert.equal(checkQuota(baseFirm, 'aiRuns', 99).allowed, true);
  assert.equal(checkQuota(baseFirm, 'aiRuns', 100).allowed, false);

  const starterFirm: Firm = { ...baseFirm, plan: 'starter', subscriptionStatus: 'active' };
  assert.equal(checkQuota(starterFirm, 'clients', 50).allowed, true);
  assert.equal(checkQuota(starterFirm, 'clients', 100).allowed, false);

  const entFirm: Firm = { ...baseFirm, plan: 'enterprise', subscriptionStatus: 'active' };
  assert.equal(getPlanLimits('enterprise').maxClients, Infinity);
  assert.equal(checkQuota(entFirm, 'clients', 5000).allowed, true);

  for (const planId of ['starter', 'professional', 'enterprise'] as const) {
    const annualMargin = getPlanMarginPct(planId, 'annual');
    const monthlyMargin = getPlanMarginPct(planId, 'monthly');
    assert.ok(annualMargin >= 30 && annualMargin <= 40, `${planId} annual margin ${annualMargin}% out of 30-40% band`);
    assert.ok(monthlyMargin >= 30 && monthlyMargin <= 40, `${planId} monthly margin ${monthlyMargin}% out of 30-40% band`);
  }
});

// 3. Regex, Schema & Bulk Import / GSTR-2B Parser Tests
test('PAN & GSTIN regex and Zod schemas validate Indian compliance formats', () => {
  assert.equal(PAN_REGEX.test('AABCS1429B'), true);
  assert.equal(PAN_REGEX.test('INVALID123'), false);
  assert.equal(GSTIN_REGEX.test('27AABCS1429B1Z5'), true);
  assert.equal(GSTIN_REGEX.test('27AABCS1429B1A5'), false);

  assert.equal(
    clientInputSchema.safeParse({
      name: 'Apex Manufacturing Pvt Ltd',
      entityType: 'Private Limited',
      pan: 'AABCA1234F',
      riskLevel: 'Low',
      kycStatus: 'Verified',
      status: 'Active',
    }).success,
    true
  );

  assert.equal(
    firmInputSchema.safeParse({
      name: 'R. K. Jain & Associates',
      plan: 'trial',
    }).success,
    true
  );

  assert.equal(
    demoLeadSchema.safeParse({
      name: 'CA Ankit',
      email: 'ankit@example.in',
      firmName: 'Ankit & Co',
    }).success,
    true
  );
});

test('Bulk client Excel row parser catches duplicates and invalid PANs while passing clean rows', () => {
  const existing = new Set(['AABCS1429B']);
  const parsed = parseClientsRows(
    [
      { Name: 'Valid Co', PAN: 'AABCV9999K', GSTIN: '27AABCV9999K1Z2', EntityType: 'LLP' },
      { Name: 'Existing Co', PAN: 'AABCS1429B' },
      { Name: 'Duplicate In File', PAN: 'AABCV9999K' },
      { Name: 'Bad PAN Co', PAN: 'BADPAN' },
    ],
    existing
  );
  assert.equal(parsed.valid.length, 1);
  assert.equal(parsed.valid[0].name, 'Valid Co');
  assert.equal(parsed.duplicates.length, 2);
  assert.equal(parsed.errors.length, 1);
});

test('GST reconciliation parser supports flat spreadsheet rows AND official GSTN GSTR-2B JSON', () => {
  const flatRows = normalizeGstInvoiceObjects([
    { 'Invoice No': 'INV-101', 'Supplier GSTIN': '27AABCS1429B1Z5', Supplier: 'Alpha Logistics', 'Taxable Value': '1,00,000', IGST: 18000 },
    { invoiceNo: 'INV-102', gstin: '29AABCM2211C1Z8', trdnm: 'Beta Tech', txval: 50000, cgst: 4500, sgst: 4500 },
  ]);
  assert.equal(flatRows.length, 2);
  assert.equal(flatRows[0].taxableValue, 100000);
  assert.equal(flatRows[0].taxAmount, 18000);
  assert.equal(flatRows[1].taxAmount, 9000);

  const gstnPortalJson = normalizeGstInvoiceObjects({
    data: {
      docdata: {
        b2b: [
          {
            ctin: '27AABCS1429B1Z5',
            trdnm: 'Alpha Logistics Pvt Ltd',
            inv: [
              {
                inum: 'INV-101',
                txval: 100000,
                igst: 18000,
              },
            ],
          },
        ],
      },
    },
  });
  assert.equal(gstnPortalJson.length, 1);
  assert.equal(gstnPortalJson[0].invoiceNo, 'INV-101');
  assert.equal(gstnPortalJson[0].gstin, '27AABCS1429B1Z5');
  assert.equal(gstnPortalJson[0].taxAmount, 18000);
});

// 4. Security Rules & Plan Lock Regression Check
test('Firestore rules lock firm plans/statuses to Super Admin and validate invites safely', () => {
  const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.ok(rulesText.includes("incoming().plan == 'trial' && incoming().subscriptionStatus == 'trialing'"));
  assert.ok(rulesText.includes('match /invites/{inviteId}'));
  assert.ok(rulesText.includes('function isUserLinkedToFirm(firmId)'));

  // Ensure owner update keys do NOT allow self-upgrading plan or subscriptionStatus
  const firmUpdateMatch = rulesText.match(/match \/firms\/\{firmId\}[\s\S]*?allow update:[\s\S]*?hasOnly\(\[([^\]]+)\]\)/);
  assert.ok(firmUpdateMatch, 'Could not locate firms allow update hasOnly block');
  const allowedKeys = firmUpdateMatch[1];
  assert.equal(allowedKeys.includes("'plan'"), false);
  assert.equal(allowedKeys.includes("'subscriptionStatus'"), false);
  assert.equal(allowedKeys.includes("'trialEndsAtMs'"), false);
});

console.log(`\nAll ${passed} automated verification checks passed.`);
