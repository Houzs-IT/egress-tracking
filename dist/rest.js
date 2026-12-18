import { egressCaller } from "./caller.js";
import { emit } from "./log.js";
/** The table or rpc a PostgREST url reads: /rest/v1/mfg_sales_orders -> mfg_sales_orders, /rest/v1/rpc/f -> rpc/f. */
export function restTarget(url) {
    const path = new URL(url).pathname;
    const i = path.indexOf("/rest/v1/");
    return i < 0 ? path : path.slice(i + "/rest/v1/".length);
}
/**
 * The response with its body counted: once it has been read, one `rest-bytes`
 * line with table, caller, method and bytes. Supabase's own logs carry no
 * response size, so this is the only per-table record of PostgREST egress.
 * Status, headers and body pass through unchanged.
 */
export function countRestBytes(res, url, method) {
    if (!res.body)
        return res;
    const caller = egressCaller();
    let bytes = 0;
    const counter = new TransformStream({
        transform(chunk, ctl) {
            bytes += chunk.byteLength;
            ctl.enqueue(chunk);
        },
        flush() {
            emit({ msg: "rest-bytes", table: restTarget(url), caller, method, bytes });
        },
    });
    return new Response(res.body.pipeThrough(counter), res);
}
/**
 * A fetch that counts every response it returns. Hand it to supabase-js:
 * createClient(url, key, { global: { fetch: countingFetch() } }).
 */
export function countingFetch(inner = fetch) {
    return async (input, init) => {
        const res = await inner(input, init);
        const url = input instanceof Request ? input.url : String(input);
        const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
        return countRestBytes(res, url, method);
    };
}
//# sourceMappingURL=rest.js.map