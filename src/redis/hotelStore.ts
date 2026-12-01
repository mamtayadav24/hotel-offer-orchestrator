import type Redis from 'ioredis';
import { normalizeName } from '../domain/dedupe';
import type { HotelOffer } from '../types';

/**
 * Redis data model, per city:
 *   hotels:<city>             HASH  field = normalized hotel name, value = JSON HotelOffer
 *   hotels:<city>:by_price    ZSET  member = normalized hotel name, score = price
 *
 * Price filtering is done by Redis itself with ZRANGEBYSCORE (inclusive bounds),
 * then the matching hotels are fetched from the hash with a single HMGET.
 */
const hashKey = (city: string) => `hotels:${city}`;
const priceKey = (city: string) => `hotels:${city}:by_price`;

export class HotelStore {
  constructor(
    private readonly redis: Redis,
    private readonly ttlSeconds: number,
  ) {}

  /** Atomically replaces the stored list for a city. */
  async saveHotels(city: string, hotels: HotelOffer[]): Promise<void> {
    const tx = this.redis.multi().del(hashKey(city), priceKey(city));

    if (hotels.length > 0) {
      const fields: Record<string, string> = {};
      const scoreMembers: (string | number)[] = [];
      for (const hotel of hotels) {
        const member = normalizeName(hotel.name);
        fields[member] = JSON.stringify(hotel);
        scoreMembers.push(hotel.price, member);
      }
      tx.hset(hashKey(city), fields)
        .zadd(priceKey(city), ...scoreMembers)
        .expire(hashKey(city), this.ttlSeconds)
        .expire(priceKey(city), this.ttlSeconds);
    }

    const results = await tx.exec();
    const failure = results?.find(([err]) => err);
    if (!results || failure) {
      throw new Error(`Failed to save hotels for ${city}: ${failure?.[0]?.message ?? 'transaction aborted'}`);
    }
  }

  /** Returns hotels with minPrice <= price <= maxPrice, cheapest first. */
  async findByPrice(city: string, minPrice?: number, maxPrice?: number): Promise<HotelOffer[]> {
    const members = await this.redis.zrangebyscore(
      priceKey(city),
      minPrice ?? '-inf',
      maxPrice ?? '+inf',
    );
    if (members.length === 0) return [];

    const raw = await this.redis.hmget(hashKey(city), ...members);
    // A null means the hash expired between the two calls; just skip it.
    return raw.filter((v): v is string => v !== null).map((v) => JSON.parse(v) as HotelOffer);
  }
}
