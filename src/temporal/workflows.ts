import { ApplicationFailure, log, proxyActivities } from '@temporalio/workflow';
import { ALL_SUPPLIERS_UNAVAILABLE } from '../constants';
import { dedupeBestOffers } from '../domain/dedupe';
import { SUPPLIERS } from '../suppliers';
import type { HotelSearchInput, HotelSearchResult, Offer } from '../types';
import type * as activities from './activities';

const { fetchSupplierHotels, saveHotels, queryHotelsByPrice } = proxyActivities<typeof activities>({
  startToCloseTimeout: '10 seconds',
  retry: {
    maximumAttempts: 3,
    initialInterval: '200 milliseconds',
    backoffCoefficient: 2,
  },
});

/**
 * 1. Call every supplier in parallel (a failing supplier does not fail the search)
 * 2. Dedupe by hotel name, keeping the cheapest offer
 * 3. Save the deduplicated list in Redis
 * 4. Read it back from Redis, filtered by price range
 */
export async function hotelOfferWorkflow(input: HotelSearchInput): Promise<HotelSearchResult> {
  const { city, minPrice, maxPrice } = input;
  log.info('hotel search started', { city, minPrice, maxPrice });

  const settled = await Promise.allSettled(SUPPLIERS.map((s) => fetchSupplierHotels(s.id, city)));

  const offers: Offer[] = [];
  const failedSuppliers: string[] = [];
  settled.forEach((result, i) => {
    if (result.status === 'fulfilled') {
      offers.push(...result.value);
    } else {
      failedSuppliers.push(SUPPLIERS[i].name);
      log.error('supplier failed after retries', { supplier: SUPPLIERS[i].name, reason: String(result.reason) });
    }
  });

  if (failedSuppliers.length === SUPPLIERS.length) {
    throw ApplicationFailure.nonRetryable('All suppliers are unavailable', ALL_SUPPLIERS_UNAVAILABLE);
  }

  const deduped = dedupeBestOffers(offers);
  await saveHotels(city, deduped);
  const hotels = await queryHotelsByPrice(city, minPrice, maxPrice);

  log.info('hotel search finished', { city, returned: hotels.length, failedSuppliers });
  return { hotels, failedSuppliers };
}
