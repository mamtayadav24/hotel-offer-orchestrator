/**
 * Runs the real workflow against Temporal's local test server with mocked
 * activities. The test server binary is downloaded on first use, so when it
 * cannot be started (offline machine / blocked network) these tests are
 * skipped instead of failing.
 */
import path from 'node:path';
import { TestWorkflowEnvironment } from '@temporalio/testing';
import { Worker } from '@temporalio/worker';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WorkflowFailedError } from '@temporalio/client';
import { WORKFLOW_NAME } from '../src/constants';
import type { HotelOffer, HotelSearchResult, Offer } from '../src/types';

const WORKFLOWS_PATH = path.join(__dirname, '..', 'src', 'temporal', 'workflows.ts');

const offer = (supplier: string, name: string, price: number, commissionPct: number): Offer => ({
  hotelId: `${supplier}-${name}`,
  name,
  price,
  city: 'delhi',
  commissionPct,
  supplier,
});

const DATA: Record<string, Offer[]> = {
  supplierA: [offer('Supplier A', 'Holtin', 6000, 10), offer('Supplier A', 'Radison', 5900, 13)],
  supplierB: [offer('Supplier B', 'Holtin', 5340, 20), offer('Supplier B', 'Radison', 6100, 15)],
};

let env: TestWorkflowEnvironment | undefined;

beforeAll(async () => {
  env = await TestWorkflowEnvironment.createLocal().catch((err) => {
    console.warn('Skipping workflow tests, Temporal test server unavailable:', String(err));
    return undefined;
  });
});

afterAll(async () => {
  await env?.teardown();
});

async function run(
  down: string[],
  input: { city: string; minPrice?: number; maxPrice?: number },
): Promise<HotelSearchResult> {
  let stored: HotelOffer[] = [];
  const worker = await Worker.create({
    connection: env!.nativeConnection,
    taskQueue: 'test-hotels',
    workflowsPath: WORKFLOWS_PATH,
    activities: {
      fetchSupplierHotels: async (supplierId: string) => {
        if (down.includes(supplierId)) throw new Error(`${supplierId} down`);
        return DATA[supplierId];
      },
      saveHotels: async (_city: string, hotels: HotelOffer[]) => {
        stored = hotels;
      },
      queryHotelsByPrice: async (_city: string, min?: number, max?: number) =>
        stored.filter((h) => h.price >= (min ?? -Infinity) && h.price <= (max ?? Infinity)),
    },
  });

  return worker.runUntil(
    env!.client.workflow.execute(WORKFLOW_NAME, {
      taskQueue: 'test-hotels',
      workflowId: `wf-${Math.random()}`,
      args: [input],
    }) as Promise<HotelSearchResult>,
  );
}

describe('hotelOfferWorkflow', () => {
  it('dedupes and returns the cheapest offer per hotel', async (ctx) => {
    if (!env) return ctx.skip();
    const result = await run([], { city: 'delhi' });
    expect(result.failedSuppliers).toEqual([]);
    expect(result.hotels).toEqual([
      { name: 'Holtin', price: 5340, supplier: 'Supplier B', commissionPct: 20 },
      { name: 'Radison', price: 5900, supplier: 'Supplier A', commissionPct: 13 },
    ]);
  });

  it('applies the price filter', async (ctx) => {
    if (!env) return ctx.skip();
    const result = await run([], { city: 'delhi', minPrice: 5500, maxPrice: 6000 });
    expect(result.hotels.map((h) => h.name)).toEqual(['Radison']);
  });

  it('still answers when one supplier is down', async (ctx) => {
    if (!env) return ctx.skip();
    const result = await run(['supplierB'], { city: 'delhi' });
    expect(result.failedSuppliers).toEqual(['Supplier B']);
    expect(result.hotels.map((h) => `${h.name}:${h.supplier}`)).toEqual(['Radison:Supplier A', 'Holtin:Supplier A']);
  });

  it('fails when every supplier is down', async (ctx) => {
    if (!env) return ctx.skip();
    await expect(run(['supplierA', 'supplierB'], { city: 'delhi' })).rejects.toBeInstanceOf(WorkflowFailedError);
  });
});
