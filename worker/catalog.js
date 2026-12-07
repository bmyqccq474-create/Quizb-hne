import { check, string, integer, uuid, json, shuffle } from "./http.js";
export const defaults = { mode: "solo", seconds: 30, late: "play", half: true, boost: true, multiplier: 2, shuffleAnswers: true, shuffleQuestions: false };
export function settings(input = {}) {

  const v = { ...defaults, ...input };

  check(["solo", "team"].includes(v.mode) && ["play", "watch"].includes(v.late), "Spielmodus prüfen.");

  integer(v.seconds, 5, 180, "Zeitlimit");
  integer(v.multiplier, 2, 3, "Multiplikator");

  for (const k of ["half", "boost", "shuffleAnswers", "shuffleQuestions"]) check(typeof v[k] === "boolean", "Einstellung prüfen.");

  return Object.fromEntries(Object.keys(defaults).map(k => [k, v[k]]));
}
const selectQuestions = "SELECT q.*, (SELECT json_group_array(text) FROM (SELECT text FROM answer_options WHERE question_id=q.id ORDER BY position)) AS options FROM questions q";
const unpack = q => ({ ...q, options: JSON.parse(q.options) });
export async function library(db) {

  const [qs, quizzes, links, categories, rooms, results] = await db.batch([
    db.prepare(selectQuestions + " ORDER BY q.rowid DESC"), db.prepare("SELECT * FROM quizzes ORDER BY rowid DESC"),
    db.prepare("SELECT * FROM quiz_questions ORDER BY quiz_id,position"), db.prepare("SELECT name FROM categories ORDER BY name"),
    db.prepare("SELECT code,title,created_at FROM game_rooms ORDER BY created_at DESC LIMIT 30"),
    db.prepare("SELECT run,room,title,ended_at FROM game_results ORDER BY ended_at DESC LIMIT 30")
  ]);

  const byQuiz = new Map();

  for (const link of links.results) {
    if (!byQuiz.has(link.quiz_id)) byQuiz.set(link.quiz_id, []);
    byQuiz.get(link.quiz_id).push(link.question_id);
  }

  return { questions: qs.results.map(unpack), quizzes: quizzes.results.map(q => ({ ...q, settings: settings(JSON.parse(q.settings)), ids: byQuiz.get(q.id) || [] })), categories: categories.results.map(c => c.name), rooms: rooms.results, results: results.results };
}
export async function edit(db, kind, method, id, b) {

  const table = kind === "questions" ? "questions" : "quizzes";

  if (id) check(await db.prepare("SELECT id FROM " + table + " WHERE id=?").bind(id).first(), "Eintrag fehlt.", 404);

  if (method === "DELETE") {

    if (table === "questions") check(!await db.prepare("SELECT 1 FROM quiz_questions WHERE question_id=? LIMIT 1").bind(id).first(), "Diese Frage wird in einem Quiz verwendet. Entferne sie dort zuerst.", 409);

    await db.prepare("DELETE FROM " + table + " WHERE id=?").bind(id).run();

    return json({ ok: true });

  }

  if (method === "PATCH") {

    check(typeof b.archived === "boolean", "Archivstatus fehlt.");

    await db.prepare("UPDATE " + table + " SET archived=? WHERE id=?").bind(+b.archived, id).run();
    return json({ ok: true });

  }

  const itemId = id || uuid(), stmt = (s, ...v) => db.prepare(s).bind(...v);

  const batch = [];

  if (kind === "questions") {

    const t = string(b.text, 320, "Frage"), cat = string(b.category, 50, "Kategorie"), d = integer(b.difficulty, 1, 4, "Schwierigkeit"), p = integer(b.points, 1, 10000, "Punkte"), correct = integer(b.correct, 0, 3, "Richtige Antwort");

    check(Array.isArray(b.options) && b.options.length === 4, "Vier Antworten eingeben.");

    const options = b.options.map(o => string(o, 160, "Antwort"));

    check(new Set(options.map(o => o.toLocaleLowerCase("de"))).size === 4, "Antworten müssen verschieden sein.");

    const exp = String(b.explanation || "").trim();
    check(exp.length <= 600, "Erklärung zu lang.");

    batch.push(stmt("INSERT OR IGNORE INTO categories VALUES (?)", cat), stmt("INSERT INTO questions(id,text,category,difficulty,points,explanation,correct) VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET text=excluded.text,category=excluded.category,difficulty=excluded.difficulty,points=excluded.points,explanation=excluded.explanation,correct=excluded.correct", itemId, t, cat, d, p, exp, correct), stmt("DELETE FROM answer_options WHERE question_id=?", itemId));

    options.forEach((o, i) => batch.push(stmt("INSERT INTO answer_options VALUES(?,?,?)", itemId, i, o)));

  } else {

    const t = string(b.title, 80, "Quizname"), cfg = settings(b.settings);

    check(Array.isArray(b.ids) && b.ids.length >= 1 && b.ids.length <= 50 && new Set(b.ids).size === b.ids.length, "Wähle 1 bis 50 verschiedene Fragen.");

    const ids = JSON.stringify(b.ids);

    const row = await stmt("SELECT count(*) AS n FROM questions WHERE id IN (SELECT value FROM json_each(?))", ids).first();

    check(row.n === b.ids.length, "Eine gewählte Frage fehlt.");

    batch.push(stmt("INSERT INTO quizzes(id,title,settings) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,settings=excluded.settings", itemId, t, JSON.stringify(cfg)), stmt("DELETE FROM quiz_questions WHERE quiz_id=?", itemId), stmt("INSERT INTO quiz_questions SELECT ?, CAST(key AS INTEGER),value FROM json_each(?)", itemId, ids));

  }

  await db.batch(batch);
  return json({ id: itemId }, id ? 200 : 201);
}
export async function quizDeck(db, id) {

  const quiz = await db.prepare("SELECT * FROM quizzes WHERE id=? AND archived=0").bind(id).first();

  check(quiz, "Kein aktives Quiz gefunden.", 404);

  const cfg = settings(JSON.parse(quiz.settings));

  const deck = (await db.prepare(selectQuestions + " JOIN quiz_questions l ON l.question_id=q.id WHERE l.quiz_id=? ORDER BY l.position").bind(id).all()).results.map(unpack);

  check(deck.length, "Das Quiz enthält keine Fragen.");

  return { title: quiz.title, deck: arrange(deck, cfg), cfg };
}
export function arrange(deck, cfg) {

  if (cfg.shuffleQuestions) deck = shuffle(deck);

  return deck.map(q => {

    const order = cfg.shuffleAnswers ? shuffle([0, 1, 2, 3]) : [0, 1, 2, 3];

    return { text: q.text, options: order.map(i => q.options[i]), correct: order.indexOf(q.correct), category: q.category, points: q.points, explanation: q.explanation };

  });
}
