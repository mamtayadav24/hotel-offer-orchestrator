# Hotel Offer Orchestrator

Aggregates overlapping hotel offers from two mock suppliers, **dedupes hotels by name**, **selects the cheapest offer per hotel**, stores the result in **Redis**, and supports **price-range filtering inside Redis**. The comparison logic is orchestrated by **Temporal**.

**Stack:** Node.js (TypeScript), Express, Temporal, Redis, Docker Compose.

## Quick start (Docker)

Requires Docker with Compose v2.

```bash
docker compose up --build
```

This starts four services:

| Service    | What it does                                  | Port            |
|------------|-----------------------------------------------|-----------------|
| `api`      | Express API + the two mock supplier endpoints | `3000`          |
| `worker`   | Temporal worker (workflow + activities)       | -               |
| `temporal` | Temporal dev server (+ Web UI)                | `7233`, `8233`  |
| `redis`    | Redis                                         | internal        |

Then try it:

```bash
curl "http://localhost:3000/api/hotels?city=delhi"
curl "http://localhost:3000/api/hotels?city=delhi&minPrice=5000&maxPrice=6000"
curl "http://localhost:3000/health"
```

The Temporal Web UI at <http://localhost:8233> shows every search as a workflow run (one per request).

Stop with `docker compose down`.

## Local development (without building the image)

Needs Node 20+, a Redis on `localhost:6379`, and a Temporal server on `localhost:7233`. Easiest way to get both:

```bash
docker compose up redis temporal      # infrastructure only
npm install
npm run dev:worker                    # terminal 1
npm run dev:api                       # terminal 2
```

Configuration is via environment variables (all optional, see [`.env.example`](.env.example)).

## API

### `GET /api/hotels?city=<city>[&minPrice=<min>][&maxPrice=<max>]`

- `city` is required (case-insensitive).
- `minPrice` / `maxPrice` are optional, inclusive, and filtered inside Redis.
- Returns the deduplicated list, cheapest first:

```json
[
  { "name": "Holtin",  "price": 5340, "supplier": "Supplier B", "commissionPct": 20 },
  { "name": "Radison", "price": 5900, "supplier": "Supplier A", "commissionPct": 13 }
]
```

| Status | When |
|--------|------|
| `200`  | Success. A city with no hotels returns `[]`. |
| `400`  | Missing `city`, non-numeric/negative price, or `minPrice > maxPrice`. |
| `502`  | Every supplier is unavailable. |
| `500`  | Unexpected error. |

If **one** supplier is down, the request still succeeds with the other supplier's hotels and the response carries a header `X-Suppliers-Failed: Supplier B` so clients can tell the result is partial.

### `GET /health`

Reports Redis and both suppliers:

```json
{ "status": "ok", "suppliers": { "Supplier A": { "status": "up", "latencyMs": 3 }, "Supplier B": { "status": "up", "latencyMs": 2 } }, "redis": "up" }
```

`status` is `ok` (all up, HTTP 200), `degraded` (one supplier down, HTTP 200) or `down` (Redis down or both suppliers down, HTTP 503).

### Mock suppliers (inside this service)

- `GET /supplierA/hotels[?city=delhi]`
- `GET /supplierB/hotels[?city=delhi]`
- Test helpers to simulate an outage: `POST /supplierA/down`, `POST /supplierA/up` (same for `supplierB`).

The static data in [`src/mocks/data.ts`](src/mocks/data.ts) deliberately overlaps between suppliers, including a case difference (`Leela Inn` vs `LEELA INN`).

## How it works

```
GET /api/hotels  ->  Express  ->  Temporal client starts hotelOfferWorkflow
                                          |
        +---------------------------------+----------------------------------+
        | worker runs the workflow                                            |
        |  1. fetchSupplierHotels(A)  ┐ in parallel, 3 attempts each with     |
        |     fetchSupplierHotels(B)  ┘ backoff; one failing supplier is OK   |
        |  2. dedupeBestOffers()        by name, cheapest wins (pure, in-workflow)
        |  3. saveHotels()              -> Redis (activity)                   |
        |  4. queryHotelsByPrice()      -> Redis ZRANGEBYSCORE (activity)     |
        +----------------------------------------------------------------------+
```

- **Dedupe rule:** names are compared case-insensitively with whitespace collapsed. Hotel in both lists: lowest price wins (tie: Supplier A). Hotel in one list: kept as is.
- **Redis model** (per city): hash `hotels:<city>` holds the offers as JSON, sorted set `hotels:<city>:by_price` has price as score. A price filter is one `ZRANGEBYSCORE` followed by one `HMGET`. The save is atomic (`MULTI`) and the keys expire after `CACHE_TTL_SECONDS` (default 300).
- **Failures:** supplier calls are Temporal activities with timeouts and retries. The workflow only fails when *all* suppliers fail.
- **Logging:** structured JSON logs (pino) in the API and in activities, Temporal's workflow logger inside the workflow.

### Project layout

```
src/
  api/        Express app, /health, server bootstrap
  domain/     pure logic: dedupe, query validation
  mocks/      mock supplier endpoints + static data
  redis/      Redis client + HotelStore (save / price query)
  temporal/   workflow, activities, worker
tests/        vitest tests
postman/      Postman collection
```

## Tests

```bash
npm test
```

Covers dedupe, query validation, the Redis store (price filtering), the HTTP API, mock suppliers and health. The workflow tests (`tests/workflow.test.ts`) run the real workflow on Temporal's local test server, which is downloaded on first use; they are skipped automatically when it cannot be downloaded.

## Postman

Import [`postman/hotel-offer-orchestrator.postman_collection.json`](postman/hotel-offer-orchestrator.postman_collection.json) (it uses a `baseUrl` variable, default `http://localhost:3000`). It includes:

- valid city with overlaps (with assertions on which supplier wins),
- price range filters,
- a city with no results,
- validation errors,
- simulating Supplier B being down (partial result header + degraded `/health`), then restoring it.

Run the collection top to bottom with the Collection Runner.

## Design notes and trade-offs

- Every request runs a fresh workflow and refreshes the Redis list; Redis acts as the query layer for price filtering plus a short-lived copy of the last result, not a read-through cache.
- The Temporal server in `docker-compose.yml` is the single-container dev server (in-memory): fine for this assessment, not for production.
- Concurrent requests for the same city overwrite each other's Redis list with an equally valid list; the swap itself is atomic.
- Name matching is exact (after normalization), as the requirement says. Fuzzy matching (e.g. "Taj Palace" vs "The Taj Palace Hotel") would be a natural extension.
