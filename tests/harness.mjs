import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { createHash, pbkdf2Sync } from "node:crypto";
import assert from "node:assert/strict";
import worker, { QuizRoom } from "../worker/index.js";
const read = name => readFileSync(new URL("../worker/migrations/" + name, import.meta.url), "utf8");
export function harness() {

  const sql = new DatabaseSync(":memory:");
  sql.exec(read("0001_schema.sql"));
  sql.exec(read("0002_premiere.sql"));

  class Prepared {
    constructor(query, params = []) {
      this.query = query;
      this.params = params;
    }
    bind(...args) {
      return new Prepared(this.query, args);
    }
    first() {
      return Promise.resolve(sql.prepare(this.query).get(...this.params) || null);
    }
    all() {
      return Promise.resolve({ results: sql.prepare(this.query).all(...this.params) });
    }
    run() {
      return Promise.resolve(sql.prepare(this.query).run(...this.params));
    }
  }

  const db = {
    prepare: q => new Prepared(q), async batch(batch) {

      sql.exec("BEGIN");
      try {
        const rows = [];
        for (const q of batch) rows.push(await q.all());
        sql.exec("COMMIT");
        return rows;
      }
      catch (e) {
        sql.exec("ROLLBACK");
        throw e;
      }

    }
  };

  const salt = "e1".repeat(16), proof = pbkdf2Sync("NurImIntegrationstest", Buffer.from(salt, "hex"), 600000, 32, "sha256");

  const rooms = new Map(), sockets = [];

  const env = {
    DB: db, ADMIN_HASH: salt + "." + createHash("sha256").update(proof).digest("hex"), ROOMS: {
      idFromName: s => s, get: id => {

        if (!rooms.has(id)) rooms.set(id, new QuizRoom({ getWebSockets: () => sockets }, env));

        return rooms.get(id);
      }
    }
  };

  async function request(path, { method = "GET", data, cookie, headers = {} } = {}) {

    const req = new Request("https://quiz.example/api/" + path, { method, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: data ? JSON.stringify(data) : undefined });

    const r = await worker.fetch(req, env);
    return { status: r.status, data: await r.json(), cookie: r.headers.get("Set-Cookie")?.split(";")[0] };

  }

  async function ok(path, args) {
    const r = await request(path, args);
    assert.ok(r.status < 300, path + " " + r.status + " " + JSON.stringify(r.data));
    return r;
  }

  async function admin() {
    return (await ok("login", { method: "POST", data: { proof: proof.toString("hex") } })).cookie;
  }

  return { request, ok, admin, sql, sockets, rooms };
}
