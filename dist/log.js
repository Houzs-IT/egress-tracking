import { state } from "./state.js";
/**
 * Where the lines go. Default console.log of the object, which Cloudflare
 * Workers Logs stores as structured fields (sum `bytes` by `table` and
 * `caller`). Another backend can send them to its own logger or a table.
 */
export function setEgressLogger(fn) {
    state().sink = fn;
}
export function emit(line) {
    try {
        state().sink(line);
    }
    catch {
        // Counting must never fail the request.
    }
}
//# sourceMappingURL=log.js.map