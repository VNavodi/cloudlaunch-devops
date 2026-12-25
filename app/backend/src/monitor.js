const store = require("./store");

const INTERVAL_MS = 30_000;
const TIMEOUT_MS = 5000;
const SLOW_MS = 2000;

// healthy: 2xx or 3xx. degraded: the same, but slow. down: anything else.
async function probe(url) {
  const start = performance.now();
  try {
    const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
    const responseMs = Math.round(performance.now() - start);
    await response.body?.cancel();
    const status = response.status >= 400 ? "down" : responseMs > SLOW_MS ? "degraded" : "healthy";
    return { status, detail: `HTTP ${response.status}`, responseMs };
  } catch (error) {
    const detail = error.name === "TimeoutError" ? `No response in ${TIMEOUT_MS / 1000} seconds` : "Could not connect";
    return { status: "down", detail, responseMs: null };
  }
}

async function check(service) {
  store.record(service, await probe(service.url));
}

const checkAll = () => Promise.all(store.list().map(check));

// Each round starts after the previous one ends, so checks never pile up.
async function start() {
  try {
    await checkAll();
  } catch (error) {
    console.error("Service checks failed:", error);
  }
  setTimeout(start, INTERVAL_MS);
}

module.exports = { check, checkAll, start };
