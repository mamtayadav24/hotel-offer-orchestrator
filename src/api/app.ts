import { randomUUID } from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import type Redis from 'ioredis';
import { ApplicationFailure } from '@temporalio/common';
import { WorkflowFailedError, type Client } from '@temporalio/client';
import { config } from '../config';
import { ALL_SUPPLIERS_UNAVAILABLE, TASK_QUEUE, WORKFLOW_NAME } from '../constants';
import { parseHotelQuery } from '../domain/query';
import { logger } from '../logger';
import { createMockSupplierRouter } from '../mocks/router';
import type { HotelSearchInput, HotelSearchResult } from '../types';
import { getHealth } from './health';

export interface AppDeps {
  /** Temporal client; resolved lazily so the API can boot before Temporal is up. */
  getTemporalClient: () => Promise<Client>;
  redis: Redis;
}

export function createApp({ getTemporalClient, redis }: AppDeps) {
  const app = express();

  app.use((req, res, next) => {
    const started = Date.now();
    res.on('finish', () => {
      logger.info({ method: req.method, url: req.originalUrl, status: res.statusCode, ms: Date.now() - started }, 'request');
    });
    next();
  });

  // Mock supplier APIs (GET /supplierA/hotels, GET /supplierB/hotels, ...)
  app.use(createMockSupplierRouter());

  app.get('/api/hotels', async (req: Request, res: Response, next: NextFunction) => {
    const parsed = parseHotelQuery(req.query);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    try {
      const client = await getTemporalClient();
      const result = await client.workflow.execute<(input: HotelSearchInput) => Promise<HotelSearchResult>>(
        WORKFLOW_NAME,
        {
          taskQueue: TASK_QUEUE,
          workflowId: `hotel-search-${parsed.value.city}-${randomUUID()}`,
          args: [parsed.value],
          workflowExecutionTimeout: `${config.workflowTimeoutSeconds} seconds`,
        },
      );

      if (result.failedSuppliers.length > 0) {
        // Body stays a plain array; partial results are flagged in a header.
        res.setHeader('X-Suppliers-Failed', result.failedSuppliers.join(', '));
      }
      res.json(result.hotels);
    } catch (err) {
      next(err);
    }
  });

  app.get('/health', async (_req, res) => {
    const report = await getHealth(redis);
    res.status(report.status === 'down' ? 503 : 200).json(report);
  });

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (
      err instanceof WorkflowFailedError &&
      err.cause instanceof ApplicationFailure &&
      err.cause.type === ALL_SUPPLIERS_UNAVAILABLE
    ) {
      logger.error('all suppliers unavailable');
      res.status(502).json({ error: 'All hotel suppliers are currently unavailable' });
      return;
    }
    logger.error({ err: String(err) }, 'unhandled error');
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
