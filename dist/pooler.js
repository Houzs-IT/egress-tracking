import { egressCaller } from "./caller.js";
import { emit } from "./log.js";
/**
 * The first table a statement reads or writes, schema kept:
 * 'select * from "connect"."conversation" c join ...' -> connect.conversation.
 */
export function sqlTable(text) {
    const m = /\b(?:from|into|update|join)\s+((?:"[^"]+"|\w+)(?:\.(?:"[^"]+"|\w+))?)/i.exec(text);
    return m ? m[1].replace(/"/g, "") : "-";
}
function counted(q, table) {
    const query = q;
    if (typeof query?.then !== "function" || typeof query.execute !== "function")
        return q;
    const caller = egressCaller();
    const then = query.then;
    let logged = false;
    query.then = function (ok, bad) {
        return then.call(query, (result) => {
            if (!logged) {
                logged = true;
                try {
                    const rows = Array.isArray(result) ? result.length : 0;
                    // bytes = UTF-8 size of the rows as JSON, near the text wire size.
                    const bytes = new TextEncoder().encode(JSON.stringify(result ?? null)).byteLength;
                    emit({ msg: "pooler-bytes", table, caller, rows, bytes });
                }
                catch (err) {
                    emit({ msg: "pooler-bytes", table, caller, rows: -1, bytes: -1, error: String(err) });
                }
            }
            return ok ? ok(result) : result;
        }, bad);
    };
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
export function countPoolerBytes(sql) {
    const wrap = (inner) => new Proxy(inner, {
        apply(target, self, args) {
            const strings = args[0];
            const text = Array.isArray(strings) && "raw" in strings ? strings.join("?") : "";
            const q = Reflect.apply(target, self, args);
            return text ? counted(q, sqlTable(text)) : q;
        },
        get(target, key, receiver) {
            const value = Reflect.get(target, key, receiver);
            if (key === "unsafe" && typeof value === "function") {
                return (text, ...rest) => counted(Reflect.apply(value, target, [text, ...rest]), sqlTable(text));
            }
            if ((key === "begin" || key === "savepoint") && typeof value === "function") {
                return (...args) => Reflect.apply(value, target, args.map((a) => (typeof a === "function" ? (tx) => a(wrap(tx)) : a)));
            }
            return value;
        },
    });
    return wrap(sql);
}
//# sourceMappingURL=pooler.js.map