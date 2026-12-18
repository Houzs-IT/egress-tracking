import type { Sql } from "postgres";
/**
 * The first table a statement reads or writes, schema kept:
 * 'select * from "connect"."conversation" c join ...' -> connect.conversation.
 */
export declare function sqlTable(text: string): string;
/**
 * The postgres.js client with every awaited query counted: one `pooler-bytes`
 * line with its first table, the caller, rows and bytes. Covers tagged
 * templates, sql.unsafe (what Drizzle sends everything through), transactions
 * and savepoints. pg_stat_statements has no byte column, so this is the only
 * per-route record of Shared Pooler egress. A result that cannot be measured
 * logs -1 and the query still resolves unchanged.
 */
export declare function countPoolerBytes(sql: Sql): Sql;
//# sourceMappingURL=pooler.d.ts.map