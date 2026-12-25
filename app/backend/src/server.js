const express = require("express");

const app = express();
const PORT = process.env.PORT || 3000;

const VERSION = process.env.APP_VERSION || "1.0.0";
const ENVIRONMENT = process.env.NODE_ENV || "development";
const STARTED_AT = new Date();

const ENVIRONMENTS = ["production", "staging", "development"];
const STATUSES = ["healthy", "degraded", "down"];
const MAX_SERVICES = 100;
const MAX_NAME_LENGTH = 60;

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

let nextId = 1;
function createService(name, environment, status = "healthy") {
  return { id: nextId++, name, environment, status, updatedAt: new Date().toISOString() };
}

// Held in memory: changes are lost when the backend restarts.
const services = [
  createService("Web application", "production"),
  createService("API service", "production"),
  createService("Worker queue", "staging", "degraded")
];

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
  res.json({ services });
});

app.post("/api/services", (req, res) => {
  const { name, environment = "staging" } = req.body || {};

  if (!name || typeof name !== "string" || !name.trim()) {
    return res.status(400).json({ error: "A service name is required" });
  }
  if (name.trim().length > MAX_NAME_LENGTH) {
    return res.status(400).json({ error: `Use ${MAX_NAME_LENGTH} characters or fewer for the name` });
  }
  if (!ENVIRONMENTS.includes(environment)) {
    return res.status(400).json({ error: `Environment must be one of: ${ENVIRONMENTS.join(", ")}` });
  }
  if (services.length >= MAX_SERVICES) {
    return res.status(409).json({ error: `The inventory is full (${MAX_SERVICES} services)` });
  }

  const service = createService(name.trim(), environment);
  services.push(service);
  return res.status(201).json({ service });
});

app.patch("/api/services/:id", (req, res) => {
  const service = services.find(({ id }) => id === Number(req.params.id));
  if (!service) return res.status(404).json({ error: "Service not found" });

  const { status } = req.body || {};
  if (!STATUSES.includes(status)) {
    return res.status(400).json({ error: `Status must be one of: ${STATUSES.join(", ")}` });
  }

  service.status = status;
  service.updatedAt = new Date().toISOString();
  return res.json({ service });
});

app.delete("/api/services/:id", (req, res) => {
  const index = services.findIndex(({ id }) => id === Number(req.params.id));
  if (index === -1) return res.status(404).json({ error: "Service not found" });

  services.splice(index, 1);
  return res.status(204).end();
});

if (require.main === module) {
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`CloudLaunch running on port ${PORT}`);
  });
}

module.exports = app;
