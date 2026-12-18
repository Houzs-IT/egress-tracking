/**
 * Run fn with a caller label (an API route, a cron job, a webhook step) that
 * every query and REST read under it is counted against. Nests as outer>inner.
 */
export declare function withEgressCaller<T>(label: string, fn: () => Promise<T>): Promise<T>;
/**
 * Where the label comes from when no withEgressCaller is in effect, for a
 * framework that already knows the current route in its own async store (Next's
 * workAsyncStorage, say), so no wrapper is needed on every handler.
 */
export declare function setEgressCallerFallback(fn: () => string | undefined): void;
/** The caller label in effect now: the innermost withEgressCaller, else the fallback, else "-". */
export declare function egressCaller(): string;
/** An API path with its ids folded, so one route is one caller: /api/scm/so/SO-1234 -> GET /api/scm/so/:id. */
export declare function callerPath(method: string, pathname: string): string;
//# sourceMappingURL=caller.d.ts.map