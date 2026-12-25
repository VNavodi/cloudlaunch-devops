const crypto = require("node:crypto");
const express = require("express");
const monitor = require("./monitor");
const store = require("./store");

const app = express();
const PORT = process.env.PORT || 3000;

const VERSION = process.env.APP_VERSION || "1.0.0";
const ENVIRONMENT = process.env.NODE_ENV || "development";
const STARTED_AT = new Date();

const ENVIRONMENTS = ["production", "staging", "development"];
const MAX_SERVICES = 100;
const MAX_NAME_LENGTH = 60;
const MAX_URL_LENGTH = 500;

// Request metrics since start. Health checks and status polling are left out
// because they would drown the real traffic.
const metrics = { requests: 0, errors: 0, totalMs: 0 };
const UNMEASURED = new Set(["/health", "/api/status"]);

app.use((req, res, next) => {
  if (UNMEASURED.has(req.path)) return next();

  const start = process.hrtime.bigint();
  res.on("finish", () => {
    metrics.requests += 1;
    metrics.totalMs += Number(process.hrtime.bigint() - start) / 1e6;
    if (res.statusCode >= 500) metrics.errors += 1;
  });
  return next();
});

app.use(express.json({ limit: "10kb" }));

// Editing is refused when ADMIN_TOKEN is not set. Service URLs are requested by
// this server, so an open form would let visitors aim it at any address.
const digest = (text) => crypto.createHash("sha256").update(text).digest();
function requireAdmin(req, res, next) {
  const expected = process.env.ADMIN_TOKEN;
  if (!expected) return res.status(503).json({ error: "Editing is off: ADMIN_TOKEN is not set on the server" });

  const [scheme, token = ""] = (req.get("Authorization") || "").split(" ");
  if (scheme !== "Bearer" || !crypto.timingSafeEqual(digest(token), digest(expected))) {
    return res.status(401).json({ error: "The admin password is not correct" });
  }
  return next();
}

function parseUrl(value) {
  try {
    const url = new URL(value);
    const valid = ["http:", "https:"].includes(url.protocol) && !url.username && !url.password;
    return valid && url.href.length <= MAX_URL_LENGTH ? url.href : null;
  } catch {
    return null;
  }
}

// Returns { error } or { service } with clean values.
function parseService(body) {
  const { name, environment = "production", url } = body || {};

  if (typeof name !== "string" || !name.trim()) return { error: "A service name is required" };
  if (name.trim().length > MAX_NAME_LENGTH) return { error: `Use ${MAX_NAME_LENGTH} characters or fewer for the name` };
  if (!ENVIRONMENTS.includes(environment)) return { error: `Environment must be one of: ${ENVIRONMENTS.join(", ")}` };

  const href = typeof url === "string" ? parseUrl(url.trim()) : null;
  if (!href) return { error: "Enter a full URL starting with http:// or https://" };
  return { service: { name: name.trim(), environment, url: href } };
}

app.get("/", (req, res) => {
  res.json({
    application: "CloudLaunch",
    message: "Welcome to my DevOps CI/CD Project!",
    version: VERSION,
    environment: ENVIRONMENT
  });
});

app.get("/health", (req, res) => {
  res.status(200).json({
    status: "healthy",
    service: "cloudlaunch-api"
  });
});

app.get("/api/status", (req, res) => {
  const { requests, errors, totalMs } = metrics;

  res.set("Cache-Control", "no-store").json({
    version: VERSION,
    environment: ENVIRONMENT,
    startedAt: STARTED_AT.toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    nodeVersion: process.version,
    memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
    requests: {
      total: requests,
      serverErrors: errors,
      averageMs: requests ? Number((totalMs / requests).toFixed(2)) : null
    }
  });
});

app.get("/api/services", (req, res) => {
  res.set("Cache-Control", "no-store").json({ services: store.list() });
});

// Lets the dashboard test a password before keeping it.
app.get("/api/admin", requireAdmin, (req, res) => res.status(204).end());

app.post("/api/services", requireAdmin, async (req, res) => {
  const { error, service } = parseService(req.body);
  if (error) return res.status(400).json({ error });
  if (store.count() >= MAX_SERVICES) {
    return res.status(409).json({ error: `The list is full (${MAX_SERVICES} services)` });
  }

  const id = store.add(service);
  await monitor.check({ id, url: service.url });
  return res.status(201).json({ service: store.get(id) });
});

app.patch("/api/services/:id", requireAdmin, async (req, res) => {
  const current = store.get(Number(req.params.id));
  if (!current) return res.status(404).json({ error: "Service not found" });

  const { error, service } = parseService({ ...current, ...req.body });
  if (error) return res.status(400).json({ error });

  store.update(current.id, service);
  await monitor.check({ id: current.id, url: service.url });
  return res.json({ service: store.get(current.id) });
});

app.delete("/api/services/:id", requireAdmin, (req, res) => {
  if (!store.remove(Number(req.params.id))) return res.status(404).json({ error: "Service not found" });
  return res.status(204).end();
});

app.use("/api", (req, res) => res.status(404).json({ error: "Not found" }));

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = error.status || 500;
  if (status >= 500) console.error(error);
  return res.status(status).json({ error: status >= 500 ? "Something went wrong on the server" : "The request is not valid" });
});

if (require.main === module) {
  monitor.start();
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`CloudLaunch running on port ${PORT}`);
  });
}

module.exports = app;
