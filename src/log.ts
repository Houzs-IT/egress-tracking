export type RestBytesLine = { msg: "rest-bytes"; table: string; caller: string; method: string; bytes: number };
export type PoolerBytesLine = { msg: "pooler-bytes"; table: string; caller: string; rows: number; bytes: number; error?: string };
export type EgressLine = RestBytesLine | PoolerBytesLine;

let sink: (line: EgressLine) => void = (line) => console.log(line);

/**
 * Where the lines go. Default console.log of the object, which Cloudflare
 * Workers Logs stores as structured fields (sum `bytes` by `table` and
 * `caller`). Another backend can send them to its own logger or a table.
 */
export function setEgressLogger(fn: (line: EgressLine) => void): void {
  sink = fn;
}

export function emit(line: EgressLine): void {
  try {
    sink(line);
  } catch {
    // Counting must never fail the request.
  }
}
