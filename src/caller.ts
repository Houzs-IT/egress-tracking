import { AsyncLocalStorage } from "node:async_hooks";

const callerStore = new AsyncLocalStorage<string>();

/**
 * Run fn with a caller label (an API route, a cron job, a webhook step) that
 * every query and REST read under it is counted against. Nests as outer>inner.
 */
export function withEgressCaller<T>(label: string, fn: () => Promise<T>): Promise<T> {
  const outer = callerStore.getStore();
  return callerStore.run(outer ? `${outer}>${label}` : label, fn);
}

let fallback: () => string | undefined = () => undefined;

/**
 * Where the label comes from when no withEgressCaller is in effect, for a
 * framework that already knows the current route in its own async store (Next's
 * workAsyncStorage, say), so no wrapper is needed on every handler.
 */
export function setEgressCallerFallback(fn: () => string | undefined): void {
  fallback = fn;
}

/** The caller label in effect now: the innermost withEgressCaller, else the fallback, else "-". */
export function egressCaller(): string {
  const own = callerStore.getStore();
  if (own) return own;
  try {
    return fallback() || "-";
  } catch {
    return "-";
  }
}

/** An API path with its ids folded, so one route is one caller: /api/scm/so/SO-1234 -> GET /api/scm/so/:id. */
export function callerPath(method: string, pathname: string): string {
  return `${method} ${pathname.replace(/\/[^/]*\d[^/]*/g, "/:id")}`;
}
