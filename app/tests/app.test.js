
const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");

const app = require("../src/server");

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

test("GET /api/services returns the service list", async () => {
  const response = await request(app).get("/api/services");

  assert.equal(response.status, 200);
  assert.ok(Array.isArray(response.body.services));
  assert.ok(response.body.services.length > 0);
});

test("POST /api/services adds a service with defaults", async () => {
  const created = await request(app)
    .post("/api/services")
    .send({ name: "  Billing API  " });

  assert.equal(created.status, 201);
  assert.equal(created.body.service.name, "Billing API");
  assert.equal(created.body.service.environment, "staging");

  const list = await request(app).get("/api/services");
  assert.ok(list.body.services.some(({ id }) => id === created.body.service.id));
});

test("POST /api/services rejects a missing, blank or non-string name", async () => {
  for (const body of [{}, { name: "   " }, { name: 42 }]) {
    const response = await request(app).post("/api/services").send(body);

    assert.equal(response.status, 400);
    assert.equal(response.body.error, "A service name is required");
  }
});

test("POST /api/services rejects an unknown environment and a long name", async () => {
  for (const body of [{ name: "Billing", environment: "moon" }, { name: "x".repeat(61) }]) {
    const response = await request(app).post("/api/services").send(body);
    assert.equal(response.status, 400);
  }
});

test("PATCH and DELETE /api/services/:id update and remove a service", async () => {
  const { body } = await request(app)
    .post("/api/services")
    .send({ name: "Temporary", environment: "development" });
  const url = `/api/services/${body.service.id}`;

  const invalid = await request(app).patch(url).send({ status: "sleepy" });
  assert.equal(invalid.status, 400);

  const updated = await request(app).patch(url).send({ status: "down" });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.service.status, "down");

  assert.equal((await request(app).delete(url)).status, 204);
  assert.equal((await request(app).delete(url)).status, 404);
  assert.equal((await request(app).patch(url).send({ status: "down" })).status, 404);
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
