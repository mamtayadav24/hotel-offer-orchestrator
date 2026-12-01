import { logger } from '../logger';

/**
 * Retries `fn` until it succeeds. Used at startup so the API / worker survive
 * the Temporal server still booting (e.g. under docker compose).
 */
export async function connectWithRetry<T>(
  label: string,
  fn: () => Promise<T>,
  attempts = 30,
  delayMs = 2000,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= attempts) throw err;
      logger.warn({ attempt, attempts, err: String(err) }, `${label} not ready, retrying`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}
