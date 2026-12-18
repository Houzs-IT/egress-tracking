import { AsyncLocalStorage } from "node:async_hooks";
import type { EgressLine } from "./log.js";

type State = {
  callerStore: AsyncLocalStorage<string>;
  fallback: () => string | undefined;
  sink: (line: EgressLine) => void;
};

const KEY = Symbol.for("egress-tracking.state");

/**
 * One state per process, kept on globalThis. A backend can end up with two
 * copies of this package (its ESM build and a CJS-compiled one, say tsx or a
 * bundler mixing both): without this, a label set through one copy, or a
 * logger set on it, would be invisible to queries counted by the other.
 */
export function state(): State {
  const g = globalThis as unknown as Record<symbol, State | undefined>;
  return (g[KEY] ??= {
    callerStore: new AsyncLocalStorage<string>(),
    fallback: () => undefined,
    sink: (line) => console.log(line),
  });
}
