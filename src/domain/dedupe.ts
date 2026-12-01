import type { HotelOffer, Offer } from '../types';

/** Names are compared case-insensitively, ignoring surrounding/duplicate spaces. */
export function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Deduplicate offers by hotel name and keep the cheapest one per hotel.
 * - Hotel offered by one supplier only -> that offer is kept.
 * - Hotel offered by several suppliers -> the lowest price wins; on a tie the
 *   offer that appears first in `offers` wins (suppliers are passed in a fixed
 *   order, so this is deterministic: Supplier A before Supplier B).
 * The result is sorted by price ascending, then name, for stable output.
 *
 * Pure and deterministic, so it is safe to call from a Temporal workflow.
 */
export function dedupeBestOffers(offers: Offer[]): HotelOffer[] {
  const best = new Map<string, Offer>();

  for (const offer of offers) {
    const key = normalizeName(offer.name);
    const current = best.get(key);
    if (!current || offer.price < current.price) {
      best.set(key, offer);
    }
  }

  return [...best.values()]
    .map(
      (o): HotelOffer => ({
        name: o.name.trim(),
        price: o.price,
        supplier: o.supplier,
        commissionPct: o.commissionPct,
      }),
    )
    .sort((a, b) => a.price - b.price || a.name.localeCompare(b.name));
}
