import { credentials, verifyProof, identity, sessionCookie } from "./auth.js";
import { check, json, failure, body, string } from "./http.js";
import { library, edit, quizDeck } from "./catalog.js";
import { fresh } from "./game.js";
export { QuizRoom } from "./room.js";

async function route(req, env) {

  const url = new URL(req.url), path = url.pathname, method = req.method;

  if (method !== "GET" || req.headers.get("Upgrade")) {

    const origin = req.headers.get("Origin");

    check(!origin || origin === url.origin, "Fremder Ursprung.", 403);

    check(req.headers.get("Sec-Fetch-Site") !== "cross-site", "Fremder Ursprung.", 403);

  }

  const limit = async (name) => {

    if (!env.ENTRY_LIMIT) return;

    const key = name + ":" + (req.headers.get("CF-Connecting-IP") || "local");

    check((await env.ENTRY_LIMIT.limit({ key })).success, "Zu viele Versuche. Bitte in einer Minute erneut versuchen.", 429);

  };

  if (path === "/api/login" && method === "GET") return json({ salt: credentials(env)[0], iterations: 600000 });

  if (path === "/api/login" && method === "POST") {

    await limit("login");
    check(await verifyProof(env, (await body(req)).proof), "Passwort stimmt nicht.", 401);

    return json({ ok: true }, 200, { "Set-Cookie": await sessionCookie(req, env, "qb_admin", "host", 8 * 3600) });

  }

  if (path === "/api/logout" && method === "POST") return json({ ok: true }, 200, { "Set-Cookie": "qb_admin=; Path=/api; HttpOnly; SameSite=Strict; Max-Age=0" });

  const room = path.match(/^\/api\/rooms\/([A-HJ-NP-Z2-9]{6})(?:\/(info|join|state|live|control|play))?$/);

  if (room) {
    if (!room[2] || room[2] === "info" || room[2] === "join") await limit(room[2] || "info");

    return env.ROOMS.get(env.ROOMS.idFromName(room[1])).fetch(req);
  }

  check((await identity(req, env, "qb_admin"))?.subject === "host", "Bitte im Admin-Portal anmelden.", 401);

  if (path === "/api/catalog" && method === "GET") return json(await library(env.DB));

  if (path === "/api/categories" && ["POST", "DELETE"].includes(method)) {

    const b = await body(req), old = b.old ? string(b.old, 50, "Bisherige Kategorie") : "";

    const db = env.DB, stmt = (sql, ...args) => db.prepare(sql).bind(...args);

    if (method === "DELETE") {

      check(!await stmt("SELECT id FROM questions WHERE category=? LIMIT 1", old).first(), "Diese Kategorie enthält noch Fragen.", 409);

      await stmt("DELETE FROM categories WHERE name=?", old).run();

    } else {

      const name = string(b.name, 50, "Name");

      const batch = [stmt("INSERT OR IGNORE INTO categories(name) VALUES(?)", name)];

      if (old && old !== name) batch.push(stmt("UPDATE questions SET category=? WHERE category=?", name, old), stmt("DELETE FROM categories WHERE name=?", old));

      await db.batch(batch);

    }

    return json({ ok: true });

  }

  const item = path.match(/^\/api\/(questions|quizzes)(?:\/([\w-]+))?$/);

  if (item && (!item[2] ? method === "POST" : ["PUT", "PATCH", "DELETE"].includes(method))) return edit(env.DB, item[1], method, item[2], method === "DELETE" ? {} : await body(req));

  if (path === "/api/rooms" && method === "POST") {

    const data = await body(req);
    check(typeof data.quiz === "string", "Quiz wählen.");

    const { title, deck, cfg } = await quizDeck(env.DB, data.quiz);

    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    for (let attempt = 0; attempt < 5; attempt++) {

      const code = Array.from(crypto.getRandomValues(new Uint8Array(6)), n => alphabet[n % 32]).join("");

      try {

        await env.DB.batch([env.DB.prepare("INSERT INTO game_rooms VALUES(?,?,?,?,?,?)").bind(code, data.quiz, title, JSON.stringify(deck), JSON.stringify(cfg), Date.now()),
        env.DB.prepare("INSERT INTO game_state VALUES(?,?)").bind(code, JSON.stringify(fresh(cfg)))]);

        return json({ code }, 201);

      } catch (error) {
        if (!String(error.message).includes("game_rooms.code")) throw error;
      }

    }

    check(false, "Bitte erneut einen Raum öffnen.", 503);

  }

  const result = path.match(/^\/api\/results\/([\w-]+)$/);

  if (result && method === "GET") {

    const row = await env.DB.prepare("SELECT * FROM game_results WHERE run=?").bind(result[1]).first();
    check(row, "Ergebnis fehlt.", 404);

    const [scores, jokers] = await env.DB.batch([
      env.DB.prepare("SELECT actor,round,delta,reason,at FROM score_events WHERE run=? ORDER BY at").bind(row.run),
      env.DB.prepare("SELECT actor,round,type,action,at FROM joker_events WHERE run=? ORDER BY at").bind(row.run)
    ]);
    return json({ ...row, deck: JSON.parse(row.deck), standings: JSON.parse(row.standings), scores: scores.results, jokers: jokers.results });

  }

  check(false, "Endpunkt fehlt.", 404);
}
export default {
  async fetch(req, env) {
    try {
      return await route(req, env);
    } catch (error) {
      return failure(error);
    }
  }
};
