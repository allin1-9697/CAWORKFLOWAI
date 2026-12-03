export interface TaxComparisonInput {
  grossIncome: number;
  salaried: boolean;
  deduction80C: number;
  deduction80D: number;
  homeLoanInterest: number;
  otherDeductions: number;
  ageBracket: 'below_60' | 'senior_60_80' | 'super_senior_80_plus';
}

export interface TaxRegimeBreakdown {
  regime: string;
  standardDeduction: number;
  chapterViaDeductions: number;
  taxableIncome: number;
  baseTax: number;
  rebate87A: number;
  surcharge: number;
  healthEducationCess: number;
  totalTaxLiability: number;
}

export interface TaxComparisonResult {
  newRegime: TaxRegimeBreakdown;
  oldRegime: TaxRegimeBreakdown;
  recommendedRegime: string;
  estimatedSavings: number;
}

function computeSurcharge(tax: number, taxableIncome: number, isNewRegime: boolean): number {
  if (taxableIncome <= 5_000_000) return 0;
  if (taxableIncome <= 10_000_000) return Math.round(tax * 0.1);
  if (taxableIncome <= 20_000_000) return Math.round(tax * 0.15);
  if (taxableIncome <= 50_000_000) return Math.round(tax * 0.25);
  return Math.round(tax * (isNewRegime ? 0.25 : 0.37));
}

export function compareIndianTaxRegimes(input: TaxComparisonInput): TaxComparisonResult {
  const gross = Math.max(0, input.grossIncome);

  // --- New Regime u/s 115BAC (FY 2025-26 / AY 2026-27 updated slabs) ---
  const newStdDed = input.salaried ? Math.min(75_000, gross) : 0;
  const newTaxable = Math.max(0, gross - newStdDed);
  let newSlabTax = 0;
  const newSlabs: Array<[number, number, number]> = [
    [0, 400_000, 0],
    [400_000, 800_000, 0.05],
    [800_000, 1_200_000, 0.1],
    [1_200_000, 1_600_000, 0.15],
    [1_600_000, 2_000_000, 0.2],
    [2_000_000, 2_400_000, 0.25],
    [2_400_000, Infinity, 0.3],
  ];
  for (const [low, high, rate] of newSlabs) {
    if (newTaxable > low) {
      newSlabTax += (Math.min(newTaxable, high) - low) * rate;
    }
  }
  const newRebate = newTaxable <= 1_200_000 ? newSlabTax : 0;
  const newAfterRebate = Math.max(0, newSlabTax - newRebate);
  const newSurcharge = computeSurcharge(newAfterRebate, newTaxable, true);
  const newCess = Math.round((newAfterRebate + newSurcharge) * 0.04);
  const newTotal = Math.round(newAfterRebate + newSurcharge + newCess);

  // --- Old Regime ---
  const oldStdDed = input.salaried ? Math.min(50_000, gross) : 0;
  const capped80C = Math.min(150_000, Math.max(0, input.deduction80C));
  const capped80D = Math.min(100_000, Math.max(0, input.deduction80D));
  const cappedHomeLoan = Math.min(200_000, Math.max(0, input.homeLoanInterest));
  const otherDed = Math.max(0, input.otherDeductions);
  const totalOldDed = capped80C + capped80D + cappedHomeLoan + otherDed;
  const oldTaxable = Math.max(0, gross - oldStdDed - totalOldDed);

  const basicExemption =
    input.ageBracket === 'super_senior_80_plus'
      ? 500_000
      : input.ageBracket === 'senior_60_80'
      ? 300_000
      : 250_000;

  let oldSlabTax = 0;
  if (oldTaxable > basicExemption) {
    if (basicExemption < 500_000) {
      oldSlabTax += (Math.min(oldTaxable, 500_000) - basicExemption) * 0.05;
    }
    if (oldTaxable > 500_000) {
      oldSlabTax += (Math.min(oldTaxable, 1_000_000) - 500_000) * 0.2;
    }
    if (oldTaxable > 1_000_000) {
      oldSlabTax += (oldTaxable - 1_000_000) * 0.3;
    }
  }
  const oldRebate = oldTaxable <= 500_000 ? Math.min(12_500, oldSlabTax) : 0;
  const oldAfterRebate = Math.max(0, oldSlabTax - oldRebate);
  const oldSurcharge = computeSurcharge(oldAfterRebate, oldTaxable, false);
  const oldCess = Math.round((oldAfterRebate + oldSurcharge) * 0.04);
  const oldTotal = Math.round(oldAfterRebate + oldSurcharge + oldCess);

  const recommendedRegime =
    newTotal <= oldTotal ? 'New Regime (115BAC)' : 'Old Regime';
  const estimatedSavings = Math.abs(oldTotal - newTotal);

  return {
    newRegime: {
      regime: 'New Regime (115BAC)',
      standardDeduction: newStdDed,
      chapterViaDeductions: 0,
      taxableIncome: Math.round(newTaxable),
      baseTax: Math.round(newSlabTax),
      rebate87A: Math.round(newRebate),
      surcharge: newSurcharge,
      healthEducationCess: newCess,
      totalTaxLiability: newTotal,
    },
    oldRegime: {
      regime: 'Old Regime',
      standardDeduction: oldStdDed,
      chapterViaDeductions: Math.round(totalOldDed),
      taxableIncome: Math.round(oldTaxable),
      baseTax: Math.round(oldSlabTax),
      rebate87A: Math.round(oldRebate),
      surcharge: oldSurcharge,
      healthEducationCess: oldCess,
      totalTaxLiability: oldTotal,
    },
    recommendedRegime,
    estimatedSavings,
  };
}
