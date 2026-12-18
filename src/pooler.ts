import type { Sql } from "postgres";
import { egressCaller } from "./caller.js";
import { emit } from "./log.js";

/**
 * The first table a statement reads or writes, schema kept:
 * 'select * from "connect"."conversation" c join ...' -> connect.conversation.
 */
export function sqlTable(text: string): string {
  const m = /\b(?:from|into|update|join)\s+((?:"[^"]+"|\w+)(?:\.(?:"[^"]+"|\w+))?)/i.exec(text);
  return m ? m[1].replace(/"/g, "") : "-";
}

type Query = PromiseLike<unknown> & { execute?: unknown };

function counted<Q>(q: Q, table: string): Q {
  const query = q as Query | null;
  if (typeof query?.then !== "function" || typeof query.execute !== "function") return q;
  const caller = egressCaller();
  const then = query.then;
  let logged = false;
  query.then = function (ok, bad) {
    return then.call(query, (result: unknown) => {
      if (!logged) {
        logged = true;
        try {
          const rows = Array.isArray(result) ? result.length : 0;
          // bytes = UTF-8 size of the rows as JSON, near the text wire size.
          const bytes = new TextEncoder().encode(JSON.stringify(result ?? null)).byteLength;
          emit({ msg: "pooler-bytes", table, caller, rows, bytes });
        } catch (err) {
          emit({ msg: "pooler-bytes", table, caller, rows: -1, bytes: -1, error: String(err) });
        }
      }
      return ok ? ok(result) : result;
    }, bad);
  } as typeof query.then;
  return q;
}

/**
 * The postgres.js client with every awaited query counted: one `pooler-bytes`
 * line with its first table, the caller, rows and bytes. Covers tagged
 * templates, sql.unsafe (what Drizzle sends everything through), transactions
 * and savepoints. pg_stat_statements has no byte column, so this is the only
 * per-route record of Shared Pooler egress. A result that cannot be measured
 * logs -1 and the query still resolves unchanged.
 */
export function countPoolerBytes(sql: Sql): Sql {
  const wrap = (inner: Sql): Sql =>
    new Proxy(inner, {
      apply(target, self, args: unknown[]) {
        const strings = args[0] as TemplateStringsArray | undefined;
        const text = Array.isArray(strings) && "raw" in strings ? strings.join("?") : "";
        const q: unknown = Reflect.apply(target, self, args);
        return text ? counted(q, sqlTable(text)) : q;
      },
      get(target, key, receiver) {
        const value: unknown = Reflect.get(target, key, receiver);
        if (key === "unsafe" && typeof value === "function") {
          return (text: string, ...rest: unknown[]) =>
            counted(Reflect.apply(value, target, [text, ...rest]), sqlTable(text));
        }
        if ((key === "begin" || key === "savepoint") && typeof value === "function") {
          return (...args: unknown[]) =>
            Reflect.apply(value, target, args.map((a) => (typeof a === "function" ? (tx: Sql) => a(wrap(tx)) : a)));
        }
        return value;
      },
    });
  return wrap(sql);
}
