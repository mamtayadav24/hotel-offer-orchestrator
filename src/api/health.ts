import type Redis from 'ioredis';
import { config } from '../config';
import { SUPPLIERS } from '../suppliers';

type Status = 'up' | 'down';

export interface HealthReport {
  status: 'ok' | 'degraded' | 'down';
  suppliers: Record<string, { status: Status; latencyMs?: number; error?: string }>;
  redis: Status;
}

async function checkSupplier(path: string) {
  const started = Date.now();
  try {
    const res = await fetch(`${config.supplierBaseUrl}${path}?city=__healthcheck__`, {
      signal: AbortSignal.timeout(config.supplierTimeoutMs),
    });
    if (!res.ok) return { status: 'down' as const, error: `HTTP ${res.status}` };
    return { status: 'up' as const, latencyMs: Date.now() - started };
  } catch (err) {
    return { status: 'down' as const, error: String(err) };
  }
}

/**
 * ok       - both suppliers and Redis are up
 * degraded - Redis is up and at least one supplier is up (searches still work)
 * down     - Redis is down, or every supplier is down (searches cannot succeed)
 */
export async function getHealth(redis: Redis): Promise<HealthReport> {
  const [supplierResults, redisStatus] = await Promise.all([
    Promise.all(SUPPLIERS.map((s) => checkSupplier(s.path))),
    redis
      .ping()
      .then((): Status => 'up')
      .catch((): Status => 'down'),
  ]);

  const suppliers: HealthReport['suppliers'] = {};
  SUPPLIERS.forEach((s, i) => (suppliers[s.name] = supplierResults[i]));

  const upCount = supplierResults.filter((r) => r.status === 'up').length;
  let status: HealthReport['status'];
  if (redisStatus === 'down' || upCount === 0) status = 'down';
  else if (upCount < SUPPLIERS.length) status = 'degraded';
  else status = 'ok';

  return { status, suppliers, redis: redisStatus };
}
