import { check, integer, string, uuid, shuffle } from "./http.js";
const palette = ["#a9e86c", "#9fa7ff", "#ffb66b", "#66d6cf", "#ed87af", "#efd45d"];
const marks = ["✦", "◆", "▲", "●", "★", "⬢"];
const initJoker = enabled => enabled ? "verfügbar" : "aus";
function contestant(id, name, color, emoji, cfg) {

  return { id, name, color, emoji, points: 0, right: 0, wrong: 0, best: 0, bestQuestion: "", used: 0, half: initJoker(cfg.half), boost: initJoker(cfg.boost) };
}
export function fresh(cfg) {

  return {
    run: uuid(), seq: 0, stage: 0, phase: "lobby", before: "", index: -1, deadline: 0, left: 0, started: 0,
    tv: true, players: [], actors: [], answers: {}, masks: {}, news: [], lastDelta: {}
  };
}
function addActor(s, id, name, cfg, color, emoji) {

  const n = s.actors.length;

  const a = contestant(id, name, color || palette[n % palette.length], emoji || marks[n % marks.length], cfg);

  s.actors.push(a);
  return a;
}
export function roster(s) {
  return [...s.actors].sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, "de"));
}
export function ranked(s) {

  let rank = 0, previous = null;

  return roster(s).map((a, i) => {
    if (a.points !== previous) rank = i + 1;
    previous = a.points;
    return { ...a, rank };
  });
}
export function seat(s, playerId, cfg) {

  const p = s.players.find(x => x.id === playerId);

  return p && !p.spectator ? s.actors.find(a => a.id === (cfg.mode === "team" ? p.team : p.id)) : undefined;
}
function logJoker(s, a, type, action, events, now) {

  events.push({ kind: "joker", actor: a.id, type, status: a[type], action, at: now });
}
function initialJokers(a, events) {

  for (const type of ["half", "boost"]) if (a[type] !== "aus") events.push({ kind: "stock", actor: a.id, type, status: a[type] });
}
export function join(s, cfg, data, now = Date.now()) {

  check(s.phase !== "ended", "Dieses Spiel ist beendet.", 409);
  check(s.players.length < 32, "Der Raum ist voll.", 409);

  const base = string(data.name, 24, "Name");
  let name = base, n = 1;

  while (s.players.some(p => p.name.toLowerCase() === name.toLowerCase())) name = base + " " + (++n);

  const team = cfg.mode === "team" && data.team ? String(data.team) : null;

  check(!team || s.actors.some(a => a.id === team), "Team existiert nicht.");

  const p = { id: uuid(), name, team, spectator: s.phase !== "lobby" && cfg.late === "watch" };

  s.players.push(p);
  const events = [{ kind: "player", p }];

  if (cfg.mode === "solo" && !p.spectator) initialJokers(addActor(s, p.id, name, cfg), events);

  s.seq++;
  return { events, player: p };
}
function clearRound(s) {
  s.answers = {};
  s.masks = {};
  s.lastDelta = {};
  s.deadline = 0;
  s.left = 0;
  s.before = "";
}
function changeScore(s, a, delta, reason, events, at) {

  a.points += delta;
  s.lastDelta[a.id] = (s.lastDelta[a.id] || 0) + delta;

  events.push({ kind: "score", actor: a.id, delta, reason, at });
}
function settleActive(s, events, now) {

  for (const a of s.actors) for (const type of ["half", "boost"]) if (a[type] === "aktiv") {

    a[type] = "verwendet";
    logJoker(s, a, type, "abgeschlossen", events, now);

  }
}
export function playerAction(s, deck, cfg, id, b, now = Date.now()) {

  check(b.run === s.run && b.round === s.index, "Die Runde hat gewechselt.", 409);

  check(s.phase === "open" && now < s.deadline, "Die Antwortzeit ist vorbei oder pausiert.", 409);

  const a = seat(s, id, cfg);
  check(a, "Du schaust gerade zu.", 403);

  check(!s.answers[a.id], "Antwort bereits gespeichert.", 409);

  const q = deck[s.index], events = [];

  if (b.action === "answer") {

    const choice = integer(b.choice, 0, 3, "Antwort");

    check(!(s.masks[a.id] || []).includes(choice), "Diese Antwort ist ausgeblendet.");

    s.answers[a.id] = { choice, by: id, at: now, multiplier: a.boost === "aktiv" ? cfg.multiplier : 1 };

    events.push({ kind: "answer", actor: a.id, choice, by: id, at: now });

  } else {

    check(b.action === "joker" && ["half", "boost"].includes(b.type), "Unbekannte Aktion.");

    const type = b.type;
    check(a[type] === "verfügbar", "Dieser Joker steht nicht zur Verfügung.", 409);

    a[type] = "aktiv";
    a.used++;

    if (type === "half") s.masks[a.id] = shuffle([0, 1, 2, 3].filter(i => i !== q.correct)).slice(0, 2);

    s.news = [{ id: uuid(), text: a.name + " nutzt " + (type === "half" ? "50:50" : "×" + cfg.multiplier + "-Punkte") + "!", at: now }, ...s.news].slice(0, 4);

    logJoker(s, a, type, "eingesetzt", events, now);

  }

  s.seq++;
  return { events, actor: a.id };
}
export function control(s, deck, cfg, b, now = Date.now()) {

  check(b.run === s.run && b.stage === s.stage, "Ansicht veraltet. Bitte erneut ausführen.", 409);

  const events = [], q = deck[s.index], a = s.actors.find(x => x.id === b.actor);

  const phase = (...v) => check(v.includes(s.phase), "In dieser Spielphase nicht möglich.", 409);

  const action = b.action;

  if (action === "next") {

    phase("lobby", "revealed");
    check(s.index + 1 < deck.length, "Letzte Frage erreicht.", 409);

    check(s.actors.length > 0, "Erst Spieler oder Teams hinzufügen.");

    s.index++;
    clearRound(s);
    s.phase = "ready";
    s.left = cfg.seconds * 1000;

  } else if (action === "start") {

    phase("ready");
    s.phase = "open";
    s.started = now;
    s.deadline = now + s.left;

  } else if (action === "pause") {

    phase("open", "ready", "revealed", "closed", "lobby");
    s.before = s.phase;

    if (s.phase === "open") {
      s.left = Math.max(0, s.deadline - now);
      s.deadline = 0;
      if (!s.left) s.before = "closed";
    }

    s.phase = "paused";

  } else if (action === "resume") {

    phase("paused");
    s.phase = s.before;
    s.before = "";
    if (s.phase === "open") s.deadline = now + s.left;

  } else if (action === "shorten") {

    phase("open");
    check(s.deadline > now, "Zeit abgelaufen.", 409);

    s.deadline = Math.max(now, s.deadline - 5000);

  } else if (action === "close") {

    phase("open", "ready", "paused");
    check(q && (s.phase !== "paused" || ["open", "ready"].includes(s.before)), "Keine offene Frage.");

    s.phase = "closed";
    s.deadline = 0;
    s.left = 0;

  } else if (action === "reveal") {

    phase("closed");
    s.lastDelta = {};

    for (const actor of s.actors) {

      const answer = s.answers[actor.id];
      if (!answer) continue;

      if (answer.choice === q.correct) {

        actor.right++;
        const delta = q.points * answer.multiplier;

        changeScore(s, actor, delta, "Richtige Antwort", events, now);

        if (delta > actor.best) {
          actor.best = delta;
          actor.bestQuestion = q.text;
        }

      } else actor.wrong++;

    }

    settleActive(s, events, now);
    s.phase = "revealed";

  } else if (action === "score") {

    check(s.phase !== "ended" && a, "Teilnehmer oder Phase ungültig.");
    const delta = integer(b.delta, -10000, 10000, "Korrektur");

    check(delta !== 0, "Korrektur darf nicht null sein.");

    s.lastDelta = {};
    changeScore(s, a, delta, string(b.reason, 100, "Begründung"), events, now);

  } else if (action === "jokerReset") {

    check(a && s.phase !== "ended", "Teilnehmer oder Phase ungültig.");

    check(!Object.keys(s.answers).length || ["lobby", "revealed", "closed"].includes(s.phase), "Während der Antwortabgabe bereits Antworten vorhanden.", 409);

    for (const type of ["half", "boost"]) if (cfg[type]) {
      a[type] = "verfügbar";
      logJoker(s, a, type, "zurückgesetzt", events, now);
    }

    delete s.masks[a.id];

  } else if (action === "team") {

    check(cfg.mode === "team" && s.phase !== "ended", "Kein aktives Teamspiel.");

    const name = string(b.name, 24, "Teamname"), color = String(b.color), emoji = string(b.emoji, 12, "Symbol");

    check(/^#[0-9a-f]{6}$/i.test(color), "Farbe ungültig.");

    check(!s.actors.some(x => x.id !== b.actor && x.name.toLowerCase() === name.toLowerCase()), "Teamname bereits vergeben.");

    if (b.actor) {
      check(a, "Team fehlt.");
      Object.assign(a, { name, color, emoji });
      events.push({ kind: "team", a });
    }
    else {
      phase("lobby");
      check(s.actors.length < 12, "Maximal 12 Teams.");
      const team = addActor(s, uuid(), name, cfg, color, emoji);
      events.push({ kind: "team", a: team });
      initialJokers(team, events);
    }

  } else if (action === "assign") {

    phase("lobby", "ready", "revealed");
    const p = s.players.find(x => x.id === b.player);
    check(p, "Spieler fehlt.");

    if (cfg.mode === "team") {
      check(a, "Team fehlt.");
      p.team = a.id;
    }

    if (cfg.mode === "solo" && p.spectator) initialJokers(addActor(s, p.id, p.name, cfg), events);

    p.spectator = false;
    events.push({ kind: "player", p });

  } else if (action === "tv") {

    check(typeof b.enabled === "boolean", "Freigabe fehlt.");
    s.tv = b.enabled;

  } else if (action === "finish") {

    phase("lobby", "open", "closed", "ready", "paused", "revealed");

    settleActive(s, events, now);
    s.phase = "ended";
    s.deadline = 0;
    events.push({ kind: "result", rows: ranked(s), at: now });

  } else if (action === "restart") {

    const reset = fresh(cfg);
    reset.players = s.players.map(p => ({ ...p, spectator: false }));
    reset.tv = s.tv;

    reset.actors = s.actors.map(a => contestant(a.id, a.name, a.color, a.emoji, cfg));

    if (cfg.mode === "solo") for (const p of reset.players) if (!reset.actors.some(a => a.id === p.id)) addActor(reset, p.id, p.name, cfg);

    for (const actor of reset.actors) initialJokers(actor, events);

    for (const p of reset.players) events.push({ kind: "player", p });

    reset.seq = s.seq;
    Object.assign(s, reset);

  } else check(false, "Unbekannte Spielaktion.");

  s.seq++;
  s.stage++;
  return { events };
}
export function view(s, info, who, now = Date.now()) {

  const { cfg, deck, title, code } = info;

  const p = s.players.find(x => x.id === who.id), a = seat(s, who.id, cfg);

  const visible = s.phase === "revealed" || (s.phase === "paused" && s.before === "revealed");

  const current = deck[s.index];

  const question = current && s.phase !== "ended" ? {
    text: current.text, options: current.options, category: current.category, points: current.points,
    ...(visible || who.role === "admin" ? { correct: current.correct, explanation: current.explanation } : {})
  } : null;

  return {
    code, title, run: s.run, seq: s.seq, stage: s.stage, phase: s.phase, before: s.before, round: s.index, total: deck.length, question,
    now, deadline: s.deadline, left: s.left, cfg, tv: s.tv, news: s.news, standings: ranked(s), lastDelta: s.lastDelta,
    ...(who.role === "player" ? { me: p, actor: a?.id, choice: a ? s.answers[a.id]?.choice : undefined, hidden: a ? s.masks[a.id] || [] : [] } : {}),
    ...(who.role === "admin" ? { players: s.players, answers: s.answers } : {})
  };
}
