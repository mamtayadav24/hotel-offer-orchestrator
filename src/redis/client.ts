import Redis from 'ioredis';
import { config } from '../config';

let client: Redis | undefined;

/** Lazily created, process-wide Redis connection. */
export function getRedis(): Redis {
  if (!client) {
    client = new Redis(config.redisUrl, { maxRetriesPerRequest: 3 });
  }
  return client;
}

export async function closeRedis(): Promise<void> {
  if (client) {
    await client.quit().catch(() => undefined);
    client = undefined;
  }
}
