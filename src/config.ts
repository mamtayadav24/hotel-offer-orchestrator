const port = Number(process.env.PORT ?? 3000);

export const config = {
  port,
  logLevel: process.env.LOG_LEVEL ?? 'info',
  redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6379',
  temporalAddress: process.env.TEMPORAL_ADDRESS ?? 'localhost:7233',
  temporalNamespace: process.env.TEMPORAL_NAMESPACE ?? 'default',
  /** Base URL the worker/health check use to reach the suppliers. */
  supplierBaseUrl: process.env.SUPPLIER_BASE_URL ?? `http://localhost:${port}`,
  supplierTimeoutMs: Number(process.env.SUPPLIER_TIMEOUT_MS ?? 3000),
  /** How long a deduplicated city list stays in Redis. */
  cacheTtlSeconds: Number(process.env.CACHE_TTL_SECONDS ?? 300),
  /** Upper bound for one search workflow, in seconds. */
  workflowTimeoutSeconds: Number(process.env.WORKFLOW_TIMEOUT_SECONDS ?? 30),
};
