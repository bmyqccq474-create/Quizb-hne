// Integration check for a running pair of local Wrangler processes. Uses real HTTP and WebSockets.
import { pbkdf2Sync, randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const origin = "http://127.0.0.1:8788", password = process.env.QUIZ_ADMIN_PASSWORD;
if (!password) throw Error("Setze QUIZ_ADMIN_PASSWORD auf das lokale Admin-Passwort.");
async function call(path, method = "GET", data, cookie) {

  const r = await fetch(origin + "/api/" + path, { method, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: data ? JSON.stringify(data) : undefined });

  const raw = await r.text();
  assert.ok(r.ok, path + " " + r.status + " " + raw.slice(0, 220));
  return { data: JSON.parse(raw), cookie: r.headers.get("set-cookie")?.split(";")[0] };
}
let login;
for (let i = 0; i < 60; i++) {

  try {
    login = (await call("login")).data;
    break;
  } catch {
    await new Promise(r => setTimeout(r, 1000));
  }
}
assert.ok(login, "Lokale Pages-Function erreicht den API-Worker nicht.");
const proof = pbkdf2Sync(password, Buffer.from(login.salt, "hex"), login.iterations, 32, "sha256").toString("hex");
const host = (await call("login", "POST", { proof })).cookie;
const { code } = (await call("rooms", "POST", { quiz: "premiere" }, host)).data;
const base = "rooms/" + code + "/", cookie = (await call(base + "join", "POST", { name: "Generalprobe" })).cookie;
const ws = new WebSocket(origin.replace("http", "ws") + "/api/" + base + "live?role=tv");
let observed = null, wsError;
ws.addEventListener("message", m => {
  observed = JSON.parse(m.data);
});
ws.addEventListener("error", () => {
  wsError = true;
});
async function wait(phase) {

  for (let i = 0; i < 100; i++) {
    if (observed?.phase === phase) return observed;
    if (wsError) break;
    await new Promise(r => setTimeout(r, 75));
  }

  throw Error("TV-WebSocket erreicht Phase " + phase + " nicht.");
}
try {

  await wait("lobby");
  let s = (await call(base + "state?role=admin", "GET", undefined, host)).data;

  async function hostAction(action) {
    s = (await call(base + "control", "POST", { action, stage: s.stage, run: s.run, requestId: randomUUID() }, host)).data;
  }

  await hostAction("next");
  await wait("ready");
  assert.equal(observed.question.correct, undefined);

  await hostAction("start");
  await wait("open");

  await call(base + "play", "POST", { action: "answer", choice: s.question.correct, run: s.run, round: s.round }, cookie);

  await hostAction("close");
  await hostAction("reveal");
  await wait("revealed");

  assert.equal(observed.standings[0].points, s.question.points);
  await hostAction("finish");
  await wait("ended");

  console.log("Pages → Worker → Durable Object → WebSocket und D1: Generalprobe bestanden.");
} finally {
  ws.close();
}
