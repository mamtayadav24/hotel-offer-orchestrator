import { describe, expect, it } from 'vitest';
import { parseHotelQuery } from '../src/domain/query';

describe('parseHotelQuery', () => {
  it('requires a city', () => {
    expect(parseHotelQuery({})).toMatchObject({ ok: false });
    expect(parseHotelQuery({ city: '   ' })).toMatchObject({ ok: false });
    expect(parseHotelQuery({ city: ['a', 'b'] })).toMatchObject({ ok: false });
  });

  it('normalizes the city', () => {
    expect(parseHotelQuery({ city: ' Delhi ' })).toEqual({ ok: true, value: { city: 'delhi' } });
  });

  it('parses an inclusive price range', () => {
    expect(parseHotelQuery({ city: 'delhi', minPrice: '5000', maxPrice: '6000.5' })).toEqual({
      ok: true,
      value: { city: 'delhi', minPrice: 5000, maxPrice: 6000.5 },
    });
  });

  it('accepts only one bound', () => {
    expect(parseHotelQuery({ city: 'delhi', minPrice: '100' })).toEqual({
      ok: true,
      value: { city: 'delhi', minPrice: 100 },
    });
    expect(parseHotelQuery({ city: 'delhi', maxPrice: '100' })).toEqual({
      ok: true,
      value: { city: 'delhi', maxPrice: 100 },
    });
  });

  it('rejects non-numeric, negative and inverted ranges', () => {
    expect(parseHotelQuery({ city: 'delhi', minPrice: 'abc' })).toMatchObject({ ok: false });
    expect(parseHotelQuery({ city: 'delhi', maxPrice: '-5' })).toMatchObject({ ok: false });
    expect(parseHotelQuery({ city: 'delhi', minPrice: '', maxPrice: '10' })).toMatchObject({ ok: false });
    expect(parseHotelQuery({ city: 'delhi', minPrice: '900', maxPrice: '100' })).toMatchObject({ ok: false });
  });
});
