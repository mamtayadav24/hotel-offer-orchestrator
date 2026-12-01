import { logger } from '../logger';
import { config } from '../config';
import { getSupplier } from '../suppliers';
import { getRedis } from '../redis/client';
import { HotelStore } from '../redis/hotelStore';
import type { HotelOffer, Offer, SupplierHotel } from '../types';

function isSupplierHotel(value: unknown): value is SupplierHotel {
  const h = value as Partial<SupplierHotel> | null;
  return (
    typeof h === 'object' &&
    h !== null &&
    typeof h.name === 'string' &&
    h.name.trim() !== '' &&
    typeof h.price === 'number' &&
    Number.isFinite(h.price) &&
    h.price >= 0 &&
    typeof h.commissionPct === 'number'
  );
}

/**
 * Calls one supplier for a city. Throws on timeout / non-2xx / bad payload so
 * Temporal's retry policy applies; the workflow decides what to do when
 * retries are exhausted.
 */
export async function fetchSupplierHotels(supplierId: string, city: string): Promise<Offer[]> {
  const supplier = getSupplier(supplierId);
  const url = `${config.supplierBaseUrl}${supplier.path}?city=${encodeURIComponent(city)}`;
  const started = Date.now();

  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(config.supplierTimeoutMs) });
  } catch (err) {
    logger.warn({ supplier: supplier.name, city, err: String(err) }, 'supplier request failed');
    throw new Error(`${supplier.name} request failed: ${String(err)}`);
  }

  if (!response.ok) {
    logger.warn({ supplier: supplier.name, city, status: response.status }, 'supplier returned error status');
    throw new Error(`${supplier.name} responded with HTTP ${response.status}`);
  }

  const body: unknown = await response.json();
  if (!Array.isArray(body)) {
    throw new Error(`${supplier.name} returned an unexpected payload (expected an array)`);
  }

  const valid = body.filter(isSupplierHotel);
  if (valid.length !== body.length) {
    logger.warn({ supplier: supplier.name, dropped: body.length - valid.length }, 'dropped malformed hotel records');
  }

  // Defensive: only keep hotels for the requested city.
  const offers = valid
    .filter((h) => (h.city ?? city).toLowerCase() === city)
    .map((h): Offer => ({ ...h, supplier: supplier.name }));

  logger.info(
    { supplier: supplier.name, city, count: offers.length, ms: Date.now() - started },
    'fetched supplier hotels',
  );
  return offers;
}

export async function saveHotels(city: string, hotels: HotelOffer[]): Promise<void> {
  await new HotelStore(getRedis(), config.cacheTtlSeconds).saveHotels(city, hotels);
  logger.info({ city, count: hotels.length }, 'saved deduplicated hotels to redis');
}

export async function queryHotelsByPrice(
  city: string,
  minPrice?: number,
  maxPrice?: number,
): Promise<HotelOffer[]> {
  const hotels = await new HotelStore(getRedis(), config.cacheTtlSeconds).findByPrice(city, minPrice, maxPrice);
  logger.info({ city, minPrice, maxPrice, count: hotels.length }, 'queried hotels from redis by price');
  return hotels;
}
