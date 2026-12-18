/** The table or rpc a PostgREST url reads: /rest/v1/mfg_sales_orders -> mfg_sales_orders, /rest/v1/rpc/f -> rpc/f. */
export declare function restTarget(url: string): string;
/**
 * The response with its body counted: once it has been read, one `rest-bytes`
 * line with table, caller, method and bytes. Supabase's own logs carry no
 * response size, so this is the only per-table record of PostgREST egress.
 * Status, headers and body pass through unchanged.
 */
export declare function countRestBytes(res: Response, url: string, method: string): Response;
/**
 * A fetch that counts every response it returns. Hand it to supabase-js:
 * createClient(url, key, { global: { fetch: countingFetch() } }).
 */
export declare function countingFetch(inner?: typeof fetch): typeof fetch;
//# sourceMappingURL=rest.d.ts.map