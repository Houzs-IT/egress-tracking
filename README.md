# @houzs-it/egress-tracking

Count Supabase egress per table and per caller, every day, as structured log lines. Extracted from the Houzs ERP (`backend/src/lib/rest-egress.ts`, `backend/src/db/pooler-egress.ts`), so every Houzs backend on the shared Supabase project logs the same lines.

| Line | Written for | Fields |
|---|---|---|
| `rest-bytes` | every Supabase REST (PostgREST) response | `table`, `caller`, `method`, `bytes` |
| `pooler-bytes` | every query through the Shared Pooler (postgres.js) | `table`, `caller`, `rows`, `bytes` |

Neither Supabase's logs nor `pg_stat_statements` carry a byte size, so these lines are the only per-table record. On Cloudflare Workers, `console.log` of an object lands in Workers Logs as fields: to get a day's count, sum `bytes` by `caller` and `table` in Observability.

## Install

```sh
pnpm add @houzs-it/egress-tracking@github:Houzs-IT/egress-tracking#v0.1.3
```

It is a public repo, so CI in any org can install it without a token. `dist/` is committed, so nothing is built at install time. The only runtime import is `node:async_hooks`, which needs `nodejs_compat` on Workers.

## Use

```ts
import postgres from "postgres";
import { createClient } from "@supabase/supabase-js";
import { countPoolerBytes, countingFetch, withEgressCaller, callerPath } from "@houzs-it/egress-tracking";

// Shared Pooler: wrap the postgres.js client (Drizzle on top works unchanged).
const sql = countPoolerBytes(postgres(url, { prepare: false, max: 1 }));

// Supabase REST: hand supabase-js a counting fetch.
const supabase = createClient(SUPABASE_URL, KEY, { global: { fetch: countingFetch() } });

// Name the caller: a route in middleware, a job in the scheduler. Nests as outer>inner.
app.use((c, next) => withEgressCaller(callerPath(c.req.method, new URL(c.req.url).pathname), next));
await withEgressCaller("cron:daily-sync", () => runDailySync());
```

If your framework already knows the current route (Next.js does), use `setEgressCallerFallback(() => routeName)` instead of a wrapper on every handler. To send the lines somewhere other than `console.log`, use `setEgressLogger(fn)`.

| Export | What it does |
|---|---|
| `countPoolerBytes(sql)` | postgres.js client whose every awaited query logs `pooler-bytes`: tagged templates, `unsafe`, `begin`, `savepoint` |
| `countRestBytes(res, url, method)` | response whose body is counted once read, logging `rest-bytes` |
| `countingFetch(fetch?)` | fetch that runs `countRestBytes` on every response |
| `withEgressCaller(label, fn)` / `egressCaller()` | set / read the caller label (AsyncLocalStorage) |
| `callerPath(method, path)` | `GET /api/so/SO-1234` → `GET /api/so/:id` |
| `sqlTable(text)` / `restTarget(url)` | the first table a statement touches, or the table/rpc in a REST URL |

Counting never fails a request. A result it cannot measure (a BigInt, say) logs `-1`, and a logger that throws is ignored.

## Develop

```sh
npm install
npm test   # builds dist/, then runs node --test
```

Change it through a pull request: CI runs the tests and fails if the committed `dist/` differs from what `src/` builds to. After merge, bump `version` in `package.json`, tag it (`git tag v0.1.4 && git push --tags`; CI checks the tag matches the version), and move each backend's pin to it.
