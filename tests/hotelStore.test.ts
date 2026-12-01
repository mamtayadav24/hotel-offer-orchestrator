import RedisMock from 'ioredis-mock';
import { beforeEach, describe, expect, it } from 'vitest';
import { HotelStore } from '../src/redis/hotelStore';
import type { HotelOffer } from '../src/types';

const hotels: HotelOffer[] = [
  { name: 'Holtin', price: 5340, supplier: 'Supplier B', commissionPct: 20 },
  { name: 'Radison', price: 5900, supplier: 'Supplier A', commissionPct: 13 },
  { name: 'Taj Palace', price: 11500, supplier: 'Supplier B', commissionPct: 10 },
];

describe('HotelStore', () => {
  let store: HotelStore;

  beforeEach(async () => {
    const redis = new RedisMock();
    await redis.flushall();
    store = new HotelStore(redis as never, 60);
    await store.saveHotels('delhi', hotels);
  });

  it('returns everything, cheapest first, without a range', async () => {
    expect((await store.findByPrice('delhi')).map((h) => h.name)).toEqual(['Holtin', 'Radison', 'Taj Palace']);
  });

  it('filters by an inclusive price range inside Redis', async () => {
    expect((await store.findByPrice('delhi', 5340, 5900)).map((h) => h.name)).toEqual(['Holtin', 'Radison']);
    expect((await store.findByPrice('delhi', 5341, 6000)).map((h) => h.name)).toEqual(['Radison']);
  });

  it('supports a single bound', async () => {
    expect((await store.findByPrice('delhi', 10000)).map((h) => h.name)).toEqual(['Taj Palace']);
    expect((await store.findByPrice('delhi', undefined, 5500)).map((h) => h.name)).toEqual(['Holtin']);
  });

  it('returns an empty list when nothing matches or the city is unknown', async () => {
    expect(await store.findByPrice('delhi', 1, 2)).toEqual([]);
    expect(await store.findByPrice('atlantis')).toEqual([]);
  });

  it('replaces the previous list for a city on save', async () => {
    await store.saveHotels('delhi', [hotels[0]]);
    expect((await store.findByPrice('delhi')).map((h) => h.name)).toEqual(['Holtin']);
    await store.saveHotels('delhi', []);
    expect(await store.findByPrice('delhi')).toEqual([]);
  });

  it('keeps cities separate', async () => {
    await store.saveHotels('mumbai', [{ name: 'Sea Pearl', price: 7000, supplier: 'Supplier A', commissionPct: 12 }]);
    expect((await store.findByPrice('mumbai')).map((h) => h.name)).toEqual(['Sea Pearl']);
    expect(await store.findByPrice('delhi')).toHaveLength(3);
  });
});
