import { Client, Connection } from '@temporalio/client';
import { config } from '../config';
import { logger } from '../logger';
import { closeRedis, getRedis } from '../redis/client';
import { connectWithRetry } from '../temporal/connect';
import { createApp } from './app';

let clientPromise: Promise<Client> | undefined;

function getTemporalClient(): Promise<Client> {
  if (!clientPromise) {
    clientPromise = connectWithRetry('temporal', () => Connection.connect({ address: config.temporalAddress }), 5, 1000)
      .then((connection) => new Client({ connection, namespace: config.temporalNamespace }))
      .catch((err) => {
        clientPromise = undefined; // allow a later request to try again
        throw err;
      });
  }
  return clientPromise;
}

const app = createApp({ getTemporalClient, redis: getRedis() });

const server = app.listen(config.port, () => {
  logger.info({ port: config.port }, 'api listening');
  // Warm the Temporal connection in the background; failures are retried per request.
  getTemporalClient().catch((err) => logger.warn({ err: String(err) }, 'temporal not reachable yet'));
});

async function shutdown() {
  logger.info('shutting down api');
  server.close();
  await closeRedis();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
