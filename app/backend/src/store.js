const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const FILE = process.env.DATABASE_PATH || path.join(__dirname, "../data/cloudlaunch.db");
if (FILE !== ":memory:") fs.mkdirSync(path.dirname(FILE), { recursive: true });

const db = new DatabaseSync(FILE);
db.exec(`
  CREATE TABLE IF NOT EXISTS services (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL,
    environment TEXT NOT NULL,
    url         TEXT NOT NULL,
    status      TEXT NOT NULL DEFAULT 'pending',
    detail      TEXT,
    responseMs  INTEGER,
    checkedAt   TEXT
  )
`);

const statements = {
  list: db.prepare("SELECT * FROM services ORDER BY id"),
  get: db.prepare("SELECT * FROM services WHERE id = ?"),
  count: db.prepare("SELECT COUNT(*) AS total FROM services"),
  add: db.prepare("INSERT INTO services (name, environment, url) VALUES (?, ?, ?)"),
  update: db.prepare("UPDATE services SET name = ?, environment = ?, url = ? WHERE id = ?"),
  remove: db.prepare("DELETE FROM services WHERE id = ?"),
  // Matching the URL drops a result that arrives after the URL was edited.
  record: db.prepare(
    "UPDATE services SET status = ?, detail = ?, responseMs = ?, checkedAt = ? WHERE id = ? AND url = ?"
  )
};

module.exports = {
  list: () => statements.list.all(),
  get: (id) => statements.get.get(id),
  count: () => statements.count.get().total,
  add: ({ name, environment, url }) => Number(statements.add.run(name, environment, url).lastInsertRowid),
  update: (id, { name, environment, url }) => statements.update.run(name, environment, url, id),
  remove: (id) => statements.remove.run(id).changes > 0,
  record: ({ id, url }, { status, detail, responseMs }) =>
    statements.record.run(status, detail, responseMs, new Date().toISOString(), id, url)
};
