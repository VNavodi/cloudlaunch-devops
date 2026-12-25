
process.env.DATABASE_PATH = ":memory:";
process.env.ADMIN_TOKEN = "test-token";

const http = require("node:http");
const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");

const app = require("../src/server");
const monitor = require("../backend/src/monitor");

const admin = (method, url) => request(app)[method](url).set("Authorization", "Bearer test-token");

// A real HTTP target whose response code the tests control.
let targetStatus = 200;
const target = http.createServer((req, res) => { res.statusCode = targetStatus; res.end(); });
let targetUrl;
test.before(async () => {
  await new Promise((resolve) => target.listen(0, "127.0.0.1", resolve));
  targetUrl = `http://127.0.0.1:${target.address().port}/`;
});
test.after(() => { target.closeAllConnections(); target.close(); });

test("GET / returns application details", async () => {
  const response = await request(app).get("/");

  assert.equal(response.status, 200);
  assert.equal(response.body.application, "CloudLaunch");
  assert.equal(response.body.version, "1.0.0");
});

test("GET /health returns healthy status", async () => {
  const response = await request(app).get("/health");

  assert.equal(response.status, 200);
  assert.equal(response.body.status, "healthy");
  assert.equal(response.body.service, "cloudlaunch-api");
});

test("the service list starts empty", async () => {
  const response = await request(app).get("/api/services");

  assert.equal(response.status, 200);
  assert.deepEqual(response.body.services, []);
});

test("changes need the admin password", async () => {
  const body = { name: "Billing", url: targetUrl };
  assert.equal((await request(app).post("/api/services").send(body)).status, 401);
  assert.equal((await request(app).post("/api/services").set("Authorization", "Bearer wrong").send(body)).status, 401);
  assert.equal((await request(app).patch("/api/services/1").send(body)).status, 401);
  assert.equal((await request(app).delete("/api/services/1")).status, 401);
  assert.equal((await request(app).get("/api/admin")).status, 401);
  assert.equal((await admin("get", "/api/admin")).status, 204);

  delete process.env.ADMIN_TOKEN;
  const unset = await admin("post", "/api/services").send(body);
  process.env.ADMIN_TOKEN = "test-token";
  assert.equal(unset.status, 503);
});

test("invalid services are rejected", async () => {
  for (const body of [
    {}, { name: "  ", url: targetUrl }, { name: 42, url: targetUrl }, { name: "x".repeat(61), url: targetUrl },
    { name: "Billing", url: targetUrl, environment: "moon" },
    { name: "Billing" }, { name: "Billing", url: "example.com" }, { name: "Billing", url: "file:///etc/passwd" },
    { name: "Billing", url: "http://user:secret@example.com" }
  ]) {
    assert.equal((await admin("post", "/api/services").send(body)).status, 400, JSON.stringify(body));
  }
  const malformed = await admin("post", "/api/services").set("Content-Type", "application/json").send("{bad");
  assert.equal(malformed.status, 400);
  assert.ok(malformed.body.error);
});

test("a service is checked, edited and removed", async () => {
  const created = await admin("post", "/api/services").send({ name: "  Billing API  ", url: targetUrl });
  assert.equal(created.status, 201);
  assert.equal(created.body.service.name, "Billing API");
  assert.equal(created.body.service.status, "healthy");
  assert.equal(created.body.service.detail, "HTTP 200");
  const url = `/api/services/${created.body.service.id}`;

  targetStatus = 500;
  await monitor.checkAll();
  targetStatus = 200;
  const [failing] = (await request(app).get("/api/services")).body.services;
  assert.equal(failing.status, "down");
  assert.equal(failing.detail, "HTTP 500");

  const renamed = await admin("patch", url).send({ name: "Billing", status: "degraded" });
  assert.equal(renamed.body.service.name, "Billing");
  assert.equal(renamed.body.service.url, targetUrl);
  assert.equal(renamed.body.service.status, "healthy");

  const unreachable = await admin("patch", url).send({ url: "http://127.0.0.1:1/" });
  assert.equal(unreachable.body.service.status, "down");
  assert.equal(unreachable.body.service.detail, "Could not connect");

  assert.equal((await admin("delete", url)).status, 204);
  assert.equal((await admin("delete", url)).status, 404);
  assert.equal((await admin("patch", url).send({ name: "x" })).status, 404);
});

test("GET /api/status reports the release and ignores its own polling", async () => {
  const first = await request(app).get("/api/status");
  assert.equal(first.status, 200);
  assert.equal(first.body.version, "1.0.0");
  assert.ok(first.body.memoryMb > 0);

  await request(app).get("/health");
  const second = await request(app).get("/api/status");
  assert.equal(second.body.requests.total, first.body.requests.total);

  await request(app).get("/api/services");
  const third = await request(app).get("/api/status");
  assert.equal(third.body.requests.total, first.body.requests.total + 1);
});
