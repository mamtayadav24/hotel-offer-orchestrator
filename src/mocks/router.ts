import { Router } from 'express';
import { SUPPLIER_A_HOTELS, SUPPLIER_B_HOTELS } from './data';
import type { SupplierHotel } from '../types';

const suppliers = [
  { id: 'supplierA', data: SUPPLIER_A_HOTELS },
  { id: 'supplierB', data: SUPPLIER_B_HOTELS },
] as const;

/**
 * Mock supplier APIs, hosted inside this service:
 *   GET  /supplierA/hotels[?city=delhi]
 *   GET  /supplierB/hotels[?city=delhi]
 * Plus test helpers to simulate an outage (used by the Postman collection):
 *   POST /supplierA/down | /supplierA/up   (same for supplierB)
 */
export function createMockSupplierRouter(): Router {
  const router = Router();
  const down = new Set<string>();

  for (const { id, data } of suppliers) {
    router.get(`/${id}/hotels`, (req, res) => {
      if (down.has(id)) {
        res.status(503).json({ error: `${id} is unavailable (simulated outage)` });
        return;
      }
      const city = typeof req.query.city === 'string' ? req.query.city.trim().toLowerCase() : undefined;
      const hotels: SupplierHotel[] = city ? data.filter((h) => h.city === city) : data;
      res.json(hotels);
    });

    router.post(`/${id}/down`, (_req, res) => {
      down.add(id);
      res.json({ supplier: id, status: 'down' });
    });

    router.post(`/${id}/up`, (_req, res) => {
      down.delete(id);
      res.json({ supplier: id, status: 'up' });
    });
  }

  return router;
}
