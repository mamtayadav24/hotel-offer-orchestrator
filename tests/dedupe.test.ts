import { describe, expect, it } from 'vitest';
import { dedupeBestOffers, normalizeName } from '../src/domain/dedupe';
import type { Offer } from '../src/types';

const offer = (name: string, price: number, supplier: string, commissionPct = 10): Offer => ({
  hotelId: `${supplier}-${name}`,
  name,
  price,
  city: 'delhi',
  commissionPct,
  supplier,
});

describe('dedupeBestOffers', () => {
  it('keeps the cheaper offer when a hotel is in both lists', () => {
    const result = dedupeBestOffers([
      offer('Holtin', 6000, 'Supplier A', 10),
      offer('Radison', 5900, 'Supplier A', 13),
      offer('Holtin', 5340, 'Supplier B', 20),
      offer('Radison', 6100, 'Supplier B', 15),
    ]);

    expect(result).toEqual([
      { name: 'Holtin', price: 5340, supplier: 'Supplier B', commissionPct: 20 },
      { name: 'Radison', price: 5900, supplier: 'Supplier A', commissionPct: 13 },
    ]);
  });

  it('keeps hotels that only one supplier returns', () => {
    const result = dedupeBestOffers([offer('Only A', 100, 'Supplier A'), offer('Only B', 200, 'Supplier B')]);
    expect(result.map((h) => h.name)).toEqual(['Only A', 'Only B']);
  });

  it('matches names case-insensitively and ignoring extra spaces', () => {
    const result = dedupeBestOffers([
      offer('Leela Inn', 8500, 'Supplier A'),
      offer('  LEELA   INN ', 8700, 'Supplier B'),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ name: 'Leela Inn', price: 8500, supplier: 'Supplier A' });
  });

  it('on a price tie keeps the first offer (Supplier A is passed first)', () => {
    const result = dedupeBestOffers([offer('Tie', 100, 'Supplier A'), offer('Tie', 100, 'Supplier B')]);
    expect(result[0].supplier).toBe('Supplier A');
  });

  it('returns an empty list for no offers', () => {
    expect(dedupeBestOffers([])).toEqual([]);
  });

  it('sorts by price ascending', () => {
    const result = dedupeBestOffers([offer('B', 300, 'Supplier A'), offer('A', 100, 'Supplier A'), offer('C', 200, 'Supplier B')]);
    expect(result.map((h) => h.price)).toEqual([100, 200, 300]);
  });
});

describe('normalizeName', () => {
  it('trims, collapses whitespace and lowercases', () => {
    expect(normalizeName('  Taj   Palace ')).toBe('taj palace');
  });
});
