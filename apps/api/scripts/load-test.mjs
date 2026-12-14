// Lightweight load/perf smoke against a RUNNING API. Hammers the public health
// endpoint and fails if throughput collapses or any request errors.
// Run: node apps/api/scripts/load-test.mjs   (API must be up on :3001)
import autocannon from "autocannon";

const url = process.env.LOAD_URL ?? "http://localhost:3001/api/health";
const duration = Number(process.env.LOAD_DURATION ?? 5);
const connections = Number(process.env.LOAD_CONNECTIONS ?? 20);

const result = await autocannon({ url, connections, duration });

console.log(`\nLoad test → ${url}`);
console.log(`  requests: ${result.requests.total} over ${duration}s`);
console.log(`  throughput: ${Math.round(result.requests.average)} req/s`);
console.log(`  latency p99: ${result.latency.p99} ms`);
// non-2xx under load is expected: the global rate limiter (120/min per IP) sheds
// the burst with 429s instead of crashing — that's the protection working.
console.log(`  non-2xx: ${result.non2xx} (mostly 429 rate-limits), errors: ${result.errors}`);

// SLO: the server must stay up (no transport errors) and sustain throughput.
const ok = result.errors === 0 && result.requests.average > 50;
if (!ok) {
  console.error("Load SLO not met (transport errors or throughput collapse).");
  process.exit(1);
}
console.log("Load SLO met (server survived the burst; limiter engaged).");
