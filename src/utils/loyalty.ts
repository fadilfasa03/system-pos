import { Customer, Discount } from '../types';

export const WALKIN_GUEST_ID = '00000000-0000-0000-0000-000000000000';

export const LOYALTY_THRESHOLDS = {
  Gold: {
    minVisits: 5,
    minOmset: 250_000,
    discountPercent: 5,
    discountId: 'd0000000-0000-0000-0000-000000000005'
  },
  Platinum: {
    minVisits: 15,
    minOmset: 750_000,
    discountPercent: 10,
    discountId: 'd0000000-0000-0000-0000-000000000010'
  }
} as const;

export function isWalkinGuestCustomer(customerId?: string | null): boolean {
  return !customerId || customerId === WALKIN_GUEST_ID;
}

/**
 * Barbershop OR-rule membership tier calculation:
 * - Platinum (10%): visits >= 15 OR omset >= Rp 750.000
 * - Gold (5%):      visits >= 5  OR omset >= Rp 250.000
 * - Silver (0%):    default / Walk-in Guest
 */
export function calculateCustomerTier(
  visits: number,
  omset: number,
  customerId?: string | null
): 'Silver' | 'Gold' | 'Platinum' {
  if (isWalkinGuestCustomer(customerId)) return 'Silver';
  if (visits >= LOYALTY_THRESHOLDS.Platinum.minVisits || omset >= LOYALTY_THRESHOLDS.Platinum.minOmset) {
    return 'Platinum';
  }
  if (visits >= LOYALTY_THRESHOLDS.Gold.minVisits || omset >= LOYALTY_THRESHOLDS.Gold.minOmset) {
    return 'Gold';
  }
  return 'Silver';
}

export function resolveCustomerDiscount(
  customer: Customer | null | undefined,
  discounts: Discount[]
): Discount | null {
  if (!customer || isWalkinGuestCustomer(customer.id)) return null;

  // 1. Direct DB-linked discount_id
  if (customer.discount_id) {
    const exact = discounts.find((d) => d.id === customer.discount_id && d.is_active !== false);
    if (exact) return exact;
  }

  // 2. Fallback by tier (handles offline / newly upgraded member before refetch)
  if (customer.tier === 'Platinum') {
    return (
      discounts.find((d) => d.is_active !== false && (d.id === LOYALTY_THRESHOLDS.Platinum.discountId || d.nama.toLowerCase().includes('platinum'))) ||
      null
    );
  }
  if (customer.tier === 'Gold') {
    return (
      discounts.find((d) => d.is_active !== false && (d.id === LOYALTY_THRESHOLDS.Gold.discountId || d.nama.toLowerCase().includes('gold'))) ||
      null
    );
  }

  return null;
}

export interface LoyaltyProgressInfo {
  isGuest: boolean;
  currentTier: 'Silver' | 'Gold' | 'Platinum';
  nextTier: 'Gold' | 'Platinum' | null;
  discountPercent: number;
  visits: number;
  omset: number;
  targetVisits: number | null;
  targetOmset: number | null;
  remainingVisits: number;
  remainingOmset: number;
  progressPercent: number;
}

export function getLoyaltyProgress(customer: Customer): LoyaltyProgressInfo {
  const isGuest = isWalkinGuestCustomer(customer.id);
  const visits = Math.max(0, Number(customer.totalVisits) || 0);
  const omset = Math.max(0, Number(customer.totalOmset) || 0);

  if (isGuest) {
    return {
      isGuest: true,
      currentTier: 'Silver',
      nextTier: null,
      discountPercent: 0,
      visits: 0,
      omset: 0,
      targetVisits: null,
      targetOmset: null,
      remainingVisits: 0,
      remainingOmset: 0,
      progressPercent: 0
    };
  }

  const currentTier = customer.tier || 'Silver';

  if (currentTier === 'Platinum') {
    return {
      isGuest: false,
      currentTier: 'Platinum',
      nextTier: null,
      discountPercent: LOYALTY_THRESHOLDS.Platinum.discountPercent,
      visits,
      omset,
      targetVisits: LOYALTY_THRESHOLDS.Platinum.minVisits,
      targetOmset: LOYALTY_THRESHOLDS.Platinum.minOmset,
      remainingVisits: 0,
      remainingOmset: 0,
      progressPercent: 100
    };
  }

  const nextTier = currentTier === 'Gold' ? 'Platinum' : 'Gold';
  const target = LOYALTY_THRESHOLDS[nextTier];
  const visitPct = Math.min(100, Math.round((visits / target.minVisits) * 100));
  const omsetPct = Math.min(100, Math.round((omset / target.minOmset) * 100));

  return {
    isGuest: false,
    currentTier,
    nextTier,
    discountPercent: currentTier === 'Gold' ? LOYALTY_THRESHOLDS.Gold.discountPercent : 0,
    visits,
    omset,
    targetVisits: target.minVisits,
    targetOmset: target.minOmset,
    remainingVisits: Math.max(0, target.minVisits - visits),
    remainingOmset: Math.max(0, target.minOmset - omset),
    progressPercent: Math.max(visitPct, omsetPct)
  };
}
