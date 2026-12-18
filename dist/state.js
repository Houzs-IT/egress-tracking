import { AsyncLocalStorage } from "node:async_hooks";
const KEY = Symbol.for("egress-tracking.state");
/**
 * One state per process, kept on globalThis. A backend can end up with two
 * copies of this package (its ESM build and a CJS-compiled one, say tsx or a
 * bundler mixing both): without this, a label set through one copy, or a
 * logger set on it, would be invisible to queries counted by the other.
 */
export function state() {
    const g = globalThis;
    return (g[KEY] ??= {
        callerStore: new AsyncLocalStorage(),
        fallback: () => undefined,
        sink: (line) => console.log(line),
    });
}
//# sourceMappingURL=state.js.map