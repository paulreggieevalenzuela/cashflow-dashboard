/**
 * Commission tiers: each dentist belongs to a tier (1, 2 or 3) and a
 * procedure earns the tier's rate. Pure rules (no database, no React),
 * shared by the Commissions page and the save-time commission lookup.
 */

import type { CommissionRateSetting } from "@/lib/cashflow/pricing";

/** The tiers the clinic uses, highest first as on the clinic's sheet. */
export const COMMISSION_TIERS = [3, 2, 1] as const;

export type CommissionTier = (typeof COMMISSION_TIERS)[number];

export function isCommissionTier(value: unknown): value is CommissionTier {
  return value === 1 || value === 2 || value === 3;
}

export function tierLabel(tier: number): string {
  return `Tier ${tier}`;
}

/**
 * The rate a (dentist, procedure) pair earns: the dentist's own individual
 * rate when there is one (an override), otherwise the rate their tier gives
 * that procedure, otherwise nothing.
 *
 * An own rate overrides only what it sets (clinic, December 2026). An own
 * rate that only sets an HMO value (e.g. "₱250 on HMO", with 0% and no peso
 * value for everything else) keeps the tier's regular rate for cash and
 * other payments, so a cash Temporary Filling is not left with no
 * commission.
 */
export function resolveRateSetting(input: {
  individual: CommissionRateSetting | undefined;
  tierRate: CommissionRateSetting | undefined;
}): CommissionRateSetting | undefined {
  const { individual, tierRate } = input;
  if (!individual) return tierRate;
  if (!tierRate) return individual;
  const ownRegularSet =
    individual.ratePercent > 0 || (individual.pesoValue ?? null) !== null;
  return ownRegularSet
    ? individual
    : {
        ...individual,
        ratePercent: tierRate.ratePercent,
        pesoValue: tierRate.pesoValue ?? null,
      };
}

/** A tier rate as short text for the tier table, e.g. "25%", "₱70". */
export function describeTierRate(rate: {
  ratePercent: number;
  hmoRatePercent: number | null;
  pesoValue: number | null;
  hmoPesoValue: number | null;
}): string {
  const parts: string[] = [];
  if (rate.pesoValue !== null) {
    parts.push(`₱${rate.pesoValue}`);
  } else {
    parts.push(`${rate.ratePercent}%`);
  }
  if (rate.hmoPesoValue !== null) {
    parts.push(`HMO ₱${rate.hmoPesoValue}`);
  } else if (rate.hmoRatePercent !== null) {
    parts.push(`HMO ${rate.hmoRatePercent}%`);
  }
  return parts.join(" · ");
}
