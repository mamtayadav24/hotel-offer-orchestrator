import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import RedisMock from 'ioredis-mock';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WorkflowFailedError } from '@temporalio/client';
import { ApplicationFailure } from '@temporalio/common';
import { createApp } from '../src/api/app';
import { config } from '../src/config';
import { ALL_SUPPLIERS_UNAVAILABLE } from '../src/constants';
import type { HotelSearchResult } from '../src/types';

let server: Server;
let base: string;
let nextResult: () => Promise<HotelSearchResult>;
let lastArgs: unknown;

beforeAll(async () => {
  const fakeClient = {
    workflow: {
      execute: async (_name: string, opts: { args: unknown[] }) => {
        lastArgs = opts.args[0];
        return nextResult();
      },
    },
  };

  const app = createApp({
    getTemporalClient: async () => fakeClient as never,
    redis: new RedisMock() as never,
  });

  server = app.listen(0);
  const { port } = server.address() as AddressInfo;
  base = `http://127.0.0.1:${port}`;
  // The health check reaches the suppliers through config.supplierBaseUrl,
  // so point it at this test server (the port is only known now).
  (config as { supplierBaseUrl: string }).supplierBaseUrl = base;
});

afterAll(() => {
  server.close();
});

const get = (path: string) => fetch(`${base}${path}`);
const post = (path: string) => fetch(`${base}${path}`, { method: 'POST' });

describe('GET /api/hotels', () => {
  it('passes the normalized query to the workflow and returns its hotels', async () => {
    const hotels = [{ name: 'Holtin', price: 5340, supplier: 'Supplier B', commissionPct: 20 }];
    nextResult = async () => ({ hotels, failedSuppliers: [] });

    const res = await get('/api/hotels?city=Delhi&minPrice=5000&maxPrice=6000');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(hotels);
    expect(lastArgs).toEqual({ city: 'delhi', minPrice: 5000, maxPrice: 6000 });
    expect(res.headers.get('x-suppliers-failed')).toBeNull();
  });

  it('flags partial results in a header', async () => {
    nextResult = async () => ({ hotels: [], failedSuppliers: ['Supplier B'] });
    const res = await get('/api/hotels?city=delhi');
    expect(res.status).toBe(200);
    expect(res.headers.get('x-suppliers-failed')).toBe('Supplier B');
  });

  it('returns an empty array for a city with no results', async () => {
    nextResult = async () => ({ hotels: [], failedSuppliers: [] });
    const res = await get('/api/hotels?city=atlantis');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });

  it('returns 400 for a missing city or a bad price range', async () => {
    expect((await get('/api/hotels')).status).toBe(400);
    expect((await get('/api/hotels?city=delhi&minPrice=x')).status).toBe(400);
    expect((await get('/api/hotels?city=delhi&minPrice=9&maxPrice=1')).status).toBe(400);
  });

  it('returns 502 when every supplier is unavailable', async () => {
    nextResult = async () => {
      throw new WorkflowFailedError(
        'failed',
        ApplicationFailure.nonRetryable('All suppliers are unavailable', ALL_SUPPLIERS_UNAVAILABLE),
        'FAILED' as never,
      );
    };
    const res = await get('/api/hotels?city=delhi');
    expect(res.status).toBe(502);
  });

  it('returns 500 for unexpected errors', async () => {
    nextResult = async () => {
      throw new Error('boom');
    };
    expect((await get('/api/hotels?city=delhi')).status).toBe(500);
  });
});

describe('mock supplier APIs', () => {
  it('both suppliers return hotels with overlapping names', async () => {
    const a = (await (await get('/supplierA/hotels?city=delhi')).json()) as { name: string }[];
    const b = (await (await get('/supplierB/hotels?city=delhi')).json()) as { name: string }[];
    const overlap = a.map((h) => h.name.toLowerCase()).filter((n) => b.some((x) => x.name.toLowerCase() === n));
    expect(overlap.length).toBeGreaterThanOrEqual(3);
  });

  it('returns an empty list for an unknown city and everything without a city', async () => {
    expect(await (await get('/supplierA/hotels?city=atlantis')).json()).toEqual([]);
    expect(((await (await get('/supplierA/hotels')).json()) as unknown[]).length).toBeGreaterThan(5);
  });

  it('can simulate an outage', async () => {
    await post('/supplierB/down');
    expect((await get('/supplierB/hotels?city=delhi')).status).toBe(503);
    await post('/supplierB/up');
    expect((await get('/supplierB/hotels?city=delhi')).status).toBe(200);
  });
});

describe('GET /health', () => {
  it('is ok when both suppliers and redis are up', async () => {
    const res = await get('/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      status: 'ok',
      redis: 'up',
      suppliers: { 'Supplier A': { status: 'up' }, 'Supplier B': { status: 'up' } },
    });
  });

  it('is degraded when one supplier is down and down when both are', async () => {
    await post('/supplierB/down');
    let res = await get('/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: 'degraded', suppliers: { 'Supplier B': { status: 'down' } } });

    await post('/supplierA/down');
    res = await get('/health');
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ status: 'down' });

    await post('/supplierA/up');
    await post('/supplierB/up');
  });
});
