// Live smoke test: runs the real scanner code against public sites and prints a short summary.
// Run: node scanner/smoke.mjs wordpress.org shopify.com   (used by .github/workflows/scanner-smoke.yml)
import { scan } from "./worker.js";
for (const host of process.argv.slice(2)) {
  const started = Date.now(), r = await scan(host);
  const line = r.error ? "ERROR " + r.error
    : `${r.grade} ${r.score} | ${r.tech.map(t => t.name + (t.version ? " " + t.version : "") + (t.latest && t.latest !== t.version ? "→" + t.latest : "")).join(", ")}\n    ${r.findings.map(f => f.sev[0].toUpperCase() + ":" + f.title).join("\n    ")}`;
  console.log(`\n== ${host} (${Date.now() - started} ms)\n    ${line}`);
}
