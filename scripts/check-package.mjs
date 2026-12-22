import { execSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const USE = `
import { countingFetch, setEgressLogger, withEgressCaller } from "@houzs-it/egress-tracking";
const lines = [];
setEgressLogger((...args) => lines.push(args));
const counted = countingFetch(async () => new Response("[1,2]"));
await withEgressCaller("cron:check", async () => (await counted("https://x.supabase.co/rest/v1/orders")).text());
const seen = JSON.stringify(lines);
if (lines.length !== 1 || !seen.includes('"orders"') || !seen.includes('"cron:check"') || !seen.includes('"bytes":5')) {
  throw new Error("the installed package gave a wrong answer: " + seen);
}
`;

const TYPED = `
import { callerPath } from "@houzs-it/egress-tracking";
export const path: string = callerPath("GET", "/api/so/SO-1234");
// @ts-expect-error a number is not a method
callerPath(5, "/api");
`;

const folder = mkdtempSync(join(tmpdir(), "egress-tracking-"));
const run = (command, cwd) => execSync(command, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
try {
  run("npm run build", process.cwd());
  const [{ filename, files }] = JSON.parse(run(`npm pack --json --pack-destination "${folder}"`, process.cwd()));
  writeFileSync(join(folder, "package.json"), '{"private":true,"type":"module"}');
  run(`npm install --no-audit --no-fund ./${filename}`, folder);
  writeFileSync(join(folder, "use.mjs"), USE);
  run("node use.mjs", folder);
  writeFileSync(join(folder, "typed.ts"), TYPED);
  const compiler = join(process.cwd(), "node_modules/typescript/bin/tsc");
  run(`node "${compiler}" --noEmit --strict --skipLibCheck --module nodenext --target es2022 typed.ts`, folder);
  console.log(`${filename}: ${files.length} files, installs, runs and type-checks.`);
} finally {
  rmSync(folder, { recursive: true });
}
