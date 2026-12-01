import { NativeConnection, Worker } from '@temporalio/worker';
import { config } from '../config';
import { TASK_QUEUE } from '../constants';
import { logger } from '../logger';
import { closeRedis } from '../redis/client';
import * as activities from './activities';
import { connectWithRetry } from './connect';

async function main() {
  const connection = await connectWithRetry('temporal', () =>
    NativeConnection.connect({ address: config.temporalAddress }),
  );

  const worker = await Worker.create({
    connection,
    namespace: config.temporalNamespace,
    taskQueue: TASK_QUEUE,
    workflowsPath: require.resolve('./workflows'),
    activities,
  });

  const shutdown = () => {
    logger.info('shutting down worker');
    worker.shutdown();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  logger.info({ taskQueue: TASK_QUEUE, address: config.temporalAddress }, 'worker started');
  await worker.run();
  await connection.close();
  await closeRedis();
}

main().catch((err) => {
  logger.error({ err: String(err) }, 'worker crashed');
  process.exit(1);
});
