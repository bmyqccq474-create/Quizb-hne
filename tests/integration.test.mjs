import test from "node:test";
import assert from "node:assert/strict";
import { harness } from "./harness.mjs";

test("Migrationen, 50 Fragen, Verteilung und kompletter Katalog-Lebenszyklus", async () => {

  const { ok, request, admin, sql } = harness(), cookie = await admin();

  const cat = (await ok("catalog", { cookie })).data;

  assert.deepEqual([1, 2, 3, 4].map(n => cat.questions.filter(q => q.difficulty === n).length), [20, 15, 10, 5]);

  assert.equal(cat.categories.length, 9);
  assert.ok(cat.questions.every(q => q.options.length === 4 && new Set(q.options).size === 4));

  assert.equal(cat.quizzes.find(z => z.id === "premiere").ids.length, 10);

  const q = { ...cat.questions[0], text: "Welche Zahl folgt auf vier?", options: ["3", "5", "6", "7"], correct: 1 };

  const create = await ok("questions", { method: "POST", cookie, data: q }), id = create.data.id;

  await ok("questions/" + id, { method: "PUT", cookie, data: { ...q, points: 321, category: "Test" } });

  await ok("categories", { method: "POST", cookie, data: { old: "Test", name: "Testfragen" } });

  assert.equal(sql.prepare("SELECT category FROM questions WHERE id=?").get(id).category, "Testfragen");

  const z = (await ok("quizzes", { method: "POST", cookie, data: { title: "Neue Runde", ids: [id], settings: {} } })).data.id;

  await ok("quizzes/" + z, { method: "PATCH", cookie, data: { archived: true } });

  assert.equal((await request("questions/" + id, { method: "DELETE", cookie })).status, 409);

  await ok("quizzes/" + z, { method: "DELETE", cookie });
  await ok("questions/" + id, { method: "DELETE", cookie });

  await ok("categories", { method: "DELETE", cookie, data: { old: "Testfragen" } });

  assert.deepEqual(sql.prepare("PRAGMA foreign_key_check").all(), []);
});
test("HTTP-Spiel mit Anmeldung, Rolle, Countdown, Jokern, Punktebuchung, Wiederverbindung und Neustart", async () => {

  const { request, ok, admin, rooms, sql, sockets } = harness();

  assert.equal((await request("catalog")).status, 401);

  assert.equal((await request("login", { method: "POST", data: { proof: "0".repeat(64) } })).status, 401);

  const host = await admin();

  const room = (await ok("rooms", { method: "POST", cookie: host, data: { quiz: "premiere" } })).data.code;

  const base = "rooms/" + room + "/", get = async (role, cookie) => (await ok(base + "state?role=" + role, { cookie })).data;

  const join = async name => (await ok(base + "join", { method: "POST", data: { name } })).cookie;

  const one = await join("Mira"), two = await join("Mira");

  assert.equal((await get("player", two)).me.name, "Mira 2");

  let s = await get("admin", host);

  const payload = (action, extra = {}) => ({ action, run: s.run, round: s.round, stage: s.stage, requestId: crypto.randomUUID(), ...extra });

  const control = async (action, extra = {}) => s = (await ok(base + "control", { method: "POST", cookie: host, data: payload(action, extra) })).data;

  const play = async (action, data = {}, cookie = one) => request(base + "play", { method: "POST", cookie, data: payload(action, data) });

  assert.equal((await request(base + "control", { method: "POST", cookie: one, data: payload("next") })).status, 401);

  assert.equal((await request(base + "control", { method: "POST", cookie: host, headers: { Origin: "https://elsewhere.example" }, data: payload("next") })).status, 403);

  await control("next");
  assert.equal((await get("tv")).question.correct, undefined);
  assert.equal((await play("answer", { choice: 0 })).status, 409);

  await control("start");
  await control("pause");
  assert.equal((await play("joker", { type: "boost" })).status, 409);
  await control("resume");

  assert.equal((await play("joker", { type: "half" })).status, 200);

  const p = await get("player", one);
  assert.equal(p.hidden.length, 2);
  assert.ok(!p.hidden.includes(s.question.correct));

  assert.equal((await play("joker", { type: "boost" })).status, 200);

  const messages = [];
  const observer = role => ({ deserializeAttachment: () => ({ role, id: role === "player" ? p.me.id : "host" }), send: x => messages.push([role, JSON.parse(x)]) });

  sockets.push(observer("admin"), observer("player"), observer("tv"));

  const concurrent = await Promise.all([play("answer", { choice: s.question.correct }), play("answer", { choice: s.question.correct })]);

  assert.deepEqual(concurrent.map(r => r.status).sort(), [200, 409]);
  assert.deepEqual(messages.map(m => m[0]), ["admin", "player"]);

  assert.equal((await play("joker", { type: "boost" })).status, 409);

  rooms.clear();
  const recovered = await get("player", one);
  assert.equal(recovered.choice, s.question.correct);

  assert.equal(recovered.question.correct, undefined);
  assert.equal(recovered.answers, undefined);

  await control("shorten");
  await control("close");
  await control("reveal");

  assert.equal((await get("player", one)).standings[0].points, s.question.points * 2);

  const score = payload("score", { actor: p.me.id, delta: -25, reason: "Korrektur" });

  await ok(base + "control", { method: "POST", cookie: host, data: score });
  await ok(base + "control", { method: "POST", cookie: host, data: score });

  s = await get("admin", host);
  await control("jokerReset", { actor: p.me.id });
  await control("finish");

  const result = (await ok("results/" + s.run, { cookie: host })).data;

  assert.equal(result.standings[0].points, result.scores.reduce((sum, e) => sum + e.delta, 0));
  assert.equal(result.scores.length, 2);

  assert.equal(sql.prepare("SELECT count(*) n FROM answers").get().n, 1);

  assert.equal(sql.prepare("SELECT count(*) n FROM joker_events WHERE action='eingesetzt'").get().n, 2);

  const oldRun = s.run;
  await control("restart");
  assert.notEqual(s.run, oldRun);
  assert.equal(s.players.length, 2);
  assert.equal(s.standings[0].points, 0);

  await control("tv", { enabled: false });
  assert.equal((await request(base + "state?role=tv")).status, 403);

  assert.equal((await get("player", one)).phase, "lobby");

  assert.deepEqual(sql.prepare("PRAGMA foreign_key_check").all(), []);
});
test("Team teilt Joker und Antwort, Zuschauer werden gezielt freigeschaltet", async () => {

  const { ok, request, admin, sql } = harness(), host = await admin();

  const quiz = (await ok("quizzes", { method: "POST", cookie: host, data: { title: "Teamtest", ids: ["q01", "q03"], settings: { mode: "team", late: "watch", multiplier: 3 } } })).data.id;

  const code = (await ok("rooms", { method: "POST", cookie: host, data: { quiz } })).data.code, base = "rooms/" + code + "/";

  let s = (await ok(base + "state?role=admin", { cookie: host })).data;

  async function ctrl(action, extra = {}) {
    s = (await ok(base + "control", { method: "POST", cookie: host, data: { action, run: s.run, stage: s.stage, requestId: crypto.randomUUID(), ...extra } })).data;
  }

  await ctrl("team", { name: "Blau", color: "#5555ff", emoji: "◆" });
  const actor = s.standings[0].id;

  const join = async name => (await ok(base + "join", { method: "POST", data: { name, team: actor } })).cookie;

  const alice = await join("Alice"), bob = await join("Bob");
  await ctrl("next");
  await ctrl("start");
  const late = await join("Spät");

  const play = (cookie, action, extra = {}) => request(base + "play", { method: "POST", cookie, data: { action, run: s.run, round: s.round, ...extra } });

  assert.equal((await play(late, "answer", { choice: 0 })).status, 403);

  assert.equal((await play(alice, "joker", { type: "boost" })).status, 200);
  assert.equal((await play(bob, "joker", { type: "boost" })).status, 409);

  const responses = await Promise.all([play(alice, "answer", { choice: s.question.correct }), play(bob, "answer", { choice: s.question.correct })]);
  assert.deepEqual(responses.map(x => x.status).sort(), [200, 409]);

  await ctrl("close");
  await ctrl("reveal");
  assert.equal(s.standings[0].points, 300);

  await ctrl("assign", { player: s.players.find(p => p.name === "Spät").id, actor });
  assert.equal(s.players.find(p => p.name === "Spät").spectator, false);

  await ctrl("next");
  await ctrl("start");
  assert.equal((await play(late, "answer", { choice: (s.question.correct + 1) % 4 })).status, 200);
  await ctrl("close");
  await ctrl("reveal");

  assert.equal(s.standings[0].wrong, 1);
  assert.equal(sql.prepare("SELECT count(*) n FROM team_members").get().n, 3);
});
