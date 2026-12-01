# Hotel Offer Orchestrator

This service pulls hotel offers from two suppliers, removes duplicate hotels, and keeps the cheapest offer for each one. The flow runs as a Temporal workflow, the final list is stored in Redis, and price filtering is done in Redis as well.

Stack: Node.js + TypeScript, Express, Temporal, Redis, Docker Compose.

## Running it with Docker

You only need Docker (with Compose v2).

```bash
docker compose up --build
```

This brings up 4 containers:

- `api` - the Express app, also serves the two mock supplier endpoints (port 3000)
- `worker` - the Temporal worker that runs the workflow and activities
- `temporal` - Temporal dev server, ports 7233 (gRPC) and 8233 (web UI)
- `redis`

Once it's up you can try:

```bash
curl "http://localhost:3000/api/hotels?city=delhi"
curl "http://localhost:3000/api/hotels?city=delhi&minPrice=5000&maxPrice=6000"
curl "http://localhost:3000/health"
```

Every search shows up as a workflow run in the Temporal UI at http://localhost:8233, which is handy for seeing what happened.

To stop everything: `docker compose down`

## Running locally (without Docker for the app)

You need Node 20+ and Redis + Temporal running somewhere. The easiest way is to start just those two from compose:

```bash
docker compose up redis temporal
npm install
npm run dev:worker   # in one terminal
npm run dev:api      # in another
```

All settings come from environment variables and have defaults, see `.env.example`.

## Endpoints

### GET /api/hotels

Query params:
- `city` (required, case doesn't matter)
- `minPrice`, `maxPrice` (optional, both inclusive)

Example response:

```json
[
  { "name": "Holtin",  "price": 5340, "supplier": "Supplier B", "commissionPct": 20 },
  { "name": "Radison", "price": 5900, "supplier": "Supplier A", "commissionPct": 13 }
]
```

Results come back sorted by price, cheapest first.

Status codes:
- 200 - ok. If no hotels match the city you just get `[]`
- 400 - `city` is missing, a price isn't a valid number, or `minPrice` is bigger than `maxPrice`
- 502 - both suppliers are down
- 500 - anything unexpected

If only one supplier is down, the request still works and returns what the other supplier has. In that case I add a response header `X-Suppliers-Failed: Supplier B` (or A) so the caller knows the list is partial. I kept the body as a plain array so it matches the format given in the assignment.

### GET /health

Checks both suppliers and Redis:

```json
{
  "status": "ok",
  "suppliers": {
    "Supplier A": { "status": "up", "latencyMs": 3 },
    "Supplier B": { "status": "up", "latencyMs": 2 }
  },
  "redis": "up"
}
```

`status` is `ok` when everything is up, `degraded` when one supplier is down (still 200, since searches still work), and `down` with a 503 when Redis is down or both suppliers are.

### Mock suppliers

- `GET /supplierA/hotels?city=delhi`
- `GET /supplierB/hotels?city=delhi`

The data is hardcoded in `src/mocks/data.ts`. Both suppliers share several hotel names in Delhi so the dedupe actually has something to do. I also put "Leela Inn" in A and "LEELA INN" in B to check that matching ignores case.

To test a supplier outage there are two small helper routes: `POST /supplierA/down` and `POST /supplierA/up` (same for supplierB). The down route makes that supplier return 503 until you call up again.

## How it works

When `/api/hotels` is called, the API starts a `hotelOfferWorkflow` on Temporal and waits for the result. The workflow:

1. Calls Supplier A and Supplier B in parallel (each one is an activity with a timeout and up to 3 retries)
2. Merges the results and dedupes by hotel name, keeping the cheaper offer
3. Saves the deduped list to Redis
4. Reads it back from Redis with the price filter applied

If one supplier fails after its retries, the workflow carries on with the other. It only fails if both do.

A few details:

- **Dedupe** - names are compared after trimming, collapsing extra spaces and lowercasing. If a hotel is in both lists the lower price wins; if the prices are equal Supplier A wins, so the result is always the same. A hotel that only one supplier has is kept as is.
- **Redis** - for each city there's a hash `hotels:<city>` (name -> hotel JSON) and a sorted set `hotels:<city>:by_price` (score = price). Filtering is a `ZRANGEBYSCORE` on the sorted set followed by an `HMGET` on the hash. Writes go through `MULTI` so a city's list is replaced in one go, and the keys expire after 5 minutes (`CACHE_TTL_SECONDS`).
- **Workflow code** - Temporal workflows have to be deterministic, so the workflow file only imports pure code (the dedupe function, supplier list, constants). All network and Redis calls live in `activities.ts`.
- **Logging** - pino for JSON logs in the API and activities, and Temporal's own logger inside the workflow.

Folder structure:

```
src/
  api/        express app, health check, server startup
  domain/     dedupe + query param validation
  mocks/      mock supplier routes and data
  redis/      redis client and HotelStore
  temporal/   workflow, activities, worker
tests/
postman/
```

## Tests

```bash
npm test
```

There are tests for the dedupe logic, query validation, the Redis store, the HTTP routes and the health check. `tests/workflow.test.ts` runs the actual workflow against Temporal's local test server. It downloads that server the first time, and the test is skipped if the download isn't possible (e.g. no internet).

## Postman

Import `postman/hotel-offer-orchestrator.postman_collection.json`. It uses a `baseUrl` variable set to `http://localhost:3000`.

What's in it:
- Delhi search, with checks on which supplier wins for the overlapping hotels
- price range filters
- a city with no results
- validation errors
- a folder that takes Supplier B down, checks the partial result and the degraded health status, and then brings it back up

Running the whole collection in order with the Collection Runner works fine.

## Notes / trade-offs

- Each request runs a new workflow and refreshes the city's data in Redis. So Redis here is mainly the place where filtering happens, plus a short-lived copy of the latest result. It isn't used as a read-through cache.
- The Temporal server in compose is the dev server, which keeps everything in memory. Good enough for this, but in production I'd use a proper Temporal cluster with a database.
- If two requests for the same city run at once, one overwrites the other's Redis data. Both lists are correct and the write is atomic, so this doesn't cause problems.
- Hotel names have to match exactly after normalization. Something like "Taj Palace" vs "The Taj Palace Hotel" would be treated as two hotels. Fuzzy matching or a shared hotel ID would be the next step.
