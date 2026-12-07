import test from "node:test";
import assert from "node:assert/strict";
import { fresh, join, control, playerAction, view } from "../worker/game.js";
import { defaults } from "../worker/catalog.js";
const deck = [{ text: "Testfrage", options: ["A", "B", "C", "D"], correct: 1, points: 200, category: "Test", explanation: "Darum." }];
function fixture(cfg = { ...defaults }) {
  const s = fresh(cfg), p = join(s, cfg, { name: "Kim" }).player;

  const host = (action, now, more = {}) => control(s, deck, cfg, { run: s.run, stage: s.stage, action, ...more }, now);

  const play = (action, now, more = {}) => playerAction(s, deck, cfg, p.id, { run: s.run, round: s.index, action, ...more }, now);

  host("next", 1000);
  host("start", 2000);
  return { s, p, host, play, cfg };
}
test("Serverfrist ist exklusiv, Pausen frieren die Restzeit ein", () => {

  const { s, host, play } = fixture();
  host("pause", 7000);
  assert.equal(s.left, 25000);

  host("resume", 20000);
  assert.equal(s.deadline, 45000);
  host("shorten", 21000);
  assert.equal(s.deadline, 40000);

  assert.throws(() => play("answer", 40000, { choice: 1 }), /vorbei/);
  assert.throws(() => play("joker", 40500, { type: "half" }), /vorbei/);

  host("pause", 41000);
  host("resume", 42000);
  assert.equal(s.phase, "closed");
});
test("Falsche Antwort verbraucht Punkte-Joker und bleibt ohne Gewinn", () => {

  const { s, host, play, cfg, p } = fixture();
  play("joker", 3000, { type: "boost" });
  play("answer", 4000, { choice: 0 });
  host("close", 5000);
  host("reveal", 6000);

  assert.equal(s.actors[0].points, 0);
  assert.equal(s.actors[0].wrong, 1);
  assert.equal(s.actors[0].boost, "verwendet");
  assert.throws(() => host("reveal", 6100));

  assert.equal(view(s, { cfg, deck, code: "ABCDEF", title: "Test" }, { role: "player", id: p.id }).question.correct, 1);
});
test("Deaktivierte Joker und veraltete Runden werden abgewiesen", () => {

  const { s, p, cfg, play } = fixture({ ...defaults, half: false, boost: false });

  assert.throws(() => play("joker", 3200, { type: "half" }), /Verfügung/);

  assert.throws(() => playerAction(s, deck, cfg, p.id, { action: "answer", choice: 1, run: "alte Runde", round: 0 }, 3400), /gewechselt/);
});
