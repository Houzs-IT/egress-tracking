// Ported from the Houzs ERP's rest-egress.test.ts and pooler-egress.test.ts.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  callerPath,
  countPoolerBytes,
  countRestBytes,
  countingFetch,
  egressCaller,
  restTarget,
  setEgressCallerFallback,
  setEgressLogger,
  sqlTable,
  withEgressCaller,
} from "../dist/index.js";

let lines = [];
beforeEach(() => {
  lines = [];
  setEgressLogger((l) => lines.push(l));
  setEgressCallerFallback(() => undefined);
});

const ROWS = [{ doc_no: "SO-1", note: "x".repeat(40) }];

class FakeQuery extends Promise {
  execute() {
    return this;
  }
}
const query = (rows) => new FakeQuery((resolve) => resolve(rows));

function fakeSql(rows = ROWS) {
  const sql = Object.assign((..._args) => query(rows), {
    unsafe: (_text) => query(rows),
    begin: async (fn) => fn(sql),
    json: (x) => ({ json: x }),
  });
  return sql;
}

// ── REST ──

test("names the table or rpc a PostgREST url reads", () => {
  assert.equal(restTarget("https://x.supabase.co/rest/v1/mfg_sales_orders?select=id"), "mfg_sales_orders");
  assert.equal(restTarget("https://x.supabase.co/rest/v1/rpc/vp_build_payloads"), "rpc/vp_build_payloads");
});

test("folds ids out of an API path", () => {
  assert.equal(callerPath("GET", "/api/scm/mfg-sales-orders/SO-2401-0007/lines"), "GET /api/scm/mfg-sales-orders/:id/lines");
});

test("passes the body through unchanged and logs its bytes against the nested caller", async () => {
  const body = JSON.stringify([{ doc_no: "SO-1", note: "é".repeat(50) }]);
  const text = await withEgressCaller("cron:mcp-alerts", () =>
    withEgressCaller("GET /api/scm/mfg-purchase-orders", async () => {
      const res = countRestBytes(
        new Response(body, { status: 200, headers: { "content-range": "0-0/*" } }),
        "https://x.supabase.co/rest/v1/purchase_orders?select=*",
        "GET",
      );
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("content-range"), "0-0/*");
      return res.text();
    }),
  );
  assert.equal(text, body);
  assert.deepEqual(lines, [
    {
      msg: "rest-bytes",
      table: "purchase_orders",
      caller: "cron:mcp-alerts>GET /api/scm/mfg-purchase-orders",
      method: "GET",
      bytes: new TextEncoder().encode(body).byteLength,
    },
  ]);
});

test("logs a small response too, so a day's total is exact", async () => {
  await countRestBytes(new Response("[]"), "https://x.supabase.co/rest/v1/t", "GET").text();
  assert.equal(lines[0].table, "t");
  assert.equal(lines[0].bytes, 2);
});

test("countingFetch counts what the inner fetch returns", async () => {
  const f = countingFetch(async () => new Response('[{"a":1}]'));
  const res = await f("https://x.supabase.co/rest/v1/t?select=a", { method: "post" });
  assert.equal(await res.text(), '[{"a":1}]');
  assert.deepEqual(lines, [{ msg: "rest-bytes", table: "t", caller: "-", method: "POST", bytes: 9 }]);
});

// ── Pooler ──

test("names the first table a statement touches, schema kept", () => {
  assert.equal(sqlTable('SELECT * FROM "mfg_sales_orders" s JOIN x ON true'), "mfg_sales_orders");
  assert.equal(sqlTable("insert into public.announcements (a) values ($1)"), "public.announcements");
  assert.equal(sqlTable('select "id" from "connect"."conversation" where "id" = $1'), "connect.conversation");
  assert.equal(sqlTable('update "connect"."contact" set "name" = $1'), "connect.contact");
  assert.equal(sqlTable("select 1"), "-");
});

test("logs each awaited query once with table, caller, rows and bytes, inside and outside a transaction", async () => {
  const sql = countPoolerBytes(fakeSql());
  const got = await withEgressCaller("GET /api/scm/so/:id", async () => {
    const a = await sql`SELECT * FROM mfg_sales_orders WHERE id = ${1}`;
    const b = await sql.unsafe("select * from purchase_orders");
    const c = await sql.begin(async (tx) => tx.unsafe("update stock_lots set x = 1"));
    return [a, b, c];
  });
  assert.deepEqual(got, [ROWS, ROWS, ROWS]);
  const bytes = JSON.stringify(ROWS).length;
  assert.deepEqual(lines, [
    { msg: "pooler-bytes", table: "mfg_sales_orders", caller: "GET /api/scm/so/:id", rows: 1, bytes },
    { msg: "pooler-bytes", table: "purchase_orders", caller: "GET /api/scm/so/:id", rows: 1, bytes },
    { msg: "pooler-bytes", table: "stock_lots", caller: "GET /api/scm/so/:id", rows: 1, bytes },
  ]);
});

test("a query awaited twice is logged once", async () => {
  const sql = countPoolerBytes(fakeSql());
  const q = sql.unsafe("select * from t");
  await q;
  await q;
  assert.equal(lines.length, 1);
});

test("never fails a query because its result cannot be counted", async () => {
  const big = [{ n: BigInt(1) }];
  const sql = countPoolerBytes(fakeSql(big));
  assert.equal(await sql.unsafe("select * from t"), big);
  assert.equal(lines[0].rows, -1);
  assert.equal(lines[0].bytes, -1);
});

test("a logger that throws never fails the query", async () => {
  setEgressLogger(() => {
    throw new Error("sink down");
  });
  const sql = countPoolerBytes(fakeSql());
  assert.deepEqual(await sql.unsafe("select * from t"), ROWS);
});

test("leaves helpers that are not queries alone", () => {
  const sql = countPoolerBytes(fakeSql());
  assert.deepEqual(sql.json({ a: 1 }), { json: { a: 1 } });
});

test("the fallback names the caller outside withEgressCaller, and an own label wins", async () => {
  setEgressCallerFallback(() => "/api/cron");
  assert.equal(egressCaller(), "/api/cron");
  await withEgressCaller("cron:drip", async () => assert.equal(egressCaller(), "cron:drip"));
  setEgressCallerFallback(() => {
    throw new Error("no store");
  });
  assert.equal(egressCaller(), "-");
});

test("loads through require too (tsx, CJS bundlers)", async () => {
  const { createRequire } = await import("node:module");
  const req = createRequire(import.meta.url);
  assert.equal(typeof req("@houzs-it/egress-tracking").countPoolerBytes, "function");
});

test("two copies of the package share one caller store and one logger", async () => {
  const { pathToFileURL } = await import("node:url");
  const { resolve } = await import("node:path");
  const copy = await import(pathToFileURL(resolve("dist/index.js")).href + "?copy");
  const sql = copy.countPoolerBytes(fakeSql());
  await withEgressCaller("cron:shared", async () => {
    await sql.unsafe("select * from t");
  });
  assert.deepEqual(lines.map((l) => l.caller), ["cron:shared"]);
});
