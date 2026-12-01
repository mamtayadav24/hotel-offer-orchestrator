import type { HotelSearchInput } from '../types';

export type ParseResult =
  | { ok: true; value: HotelSearchInput }
  | { ok: false; error: string };

const PRICE_RE = /^\d+(\.\d+)?$/;

function parsePrice(raw: unknown, field: string): number | undefined | string {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string' || !PRICE_RE.test(raw.trim())) {
    return `${field} must be a non-negative number`;
  }
  return Number(raw.trim());
}

/** Validates and normalizes the query string of GET /api/hotels. */
export function parseHotelQuery(query: Record<string, unknown>): ParseResult {
  const { city, minPrice, maxPrice } = query;

  if (typeof city !== 'string' || city.trim() === '') {
    return { ok: false, error: 'city query parameter is required' };
  }

  const min = parsePrice(minPrice, 'minPrice');
  if (typeof min === 'string') return { ok: false, error: min };
  const max = parsePrice(maxPrice, 'maxPrice');
  if (typeof max === 'string') return { ok: false, error: max };

  if (min !== undefined && max !== undefined && min > max) {
    return { ok: false, error: 'minPrice must be less than or equal to maxPrice' };
  }

  const value: HotelSearchInput = { city: city.trim().toLowerCase() };
  if (min !== undefined) value.minPrice = min;
  if (max !== undefined) value.maxPrice = max;
  return { ok: true, value };
}
