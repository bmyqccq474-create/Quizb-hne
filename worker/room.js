import { check, json, failure, body } from "./http.js";
import { identity, sessionCookie } from "./auth.js";
import { join, control, playerAction, seat, view } from "./game.js";
import { statements } from "./storage.js";
import { arrange } from "./catalog.js";

export class QuizRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.queue = Promise.resolve();
  }
  fetch(request) {

    const pending = this.queue.then(() => this.handle(request)).catch(failure);

    this.queue = pending.then(() => { });
    return pending;

  }
  async load(code) {

    if (this.state) return;

    const row = await this.env.DB.prepare("SELECT r.title,r.deck,r.settings,g.data FROM game_rooms r JOIN game_state g ON g.room=r.code WHERE r.code=?").bind(code).first();

    check(row, "Raumcode nicht gefunden.", 404);

    this.info = { code, title: row.title, cfg: JSON.parse(row.settings), deck: JSON.parse(row.deck) };

    this.state = JSON.parse(row.data);

  }
  async who(req, code, role) {

    if (role === "tv") {
      check(this.state.tv, "TV-Freigabe ist ausgeschaltet.", 403);
      return { role };
    }

    check(["admin", "player"].includes(role), "Rolle ungültig.");

    const id = await identity(req, this.env, role === "admin" ? "qb_admin" : "qb_" + code);

    check(id && (role === "admin" ? id.subject === "host" : this.state.players.some(p => p.id === id.subject)), "Bitte erneut anmelden oder beitreten.", 401);

    return { role, id: id.subject, expiry: id.expiry };

  }
  async handle(req) {

    const url = new URL(req.url), parts = url.pathname.split("/"), code = parts[3], op = parts[4] || "info";

    await this.load(code);

    const s = this.state, { deck, cfg } = this.info;

    if (op === "info" && req.method === "GET") {

      const id = await identity(req, this.env, "qb_" + code);

      return json({
        title: this.info.title, mode: cfg.mode, phase: s.phase, joined: !!id && s.players.some(p => p.id === id.subject),
        teams: cfg.mode === "team" ? s.actors.map(({ id, name, emoji }) => ({ id, name, emoji })) : []
      });

    }

    if (op === "join" && req.method === "POST") {

      const old = await identity(req, this.env, "qb_" + code);

      if (old && s.players.some(p => p.id === old.subject)) return json({ ok: true });

      const next = structuredClone(s), { events, player } = join(next, cfg, await body(req));

      const cookie = await sessionCookie(req, this.env, "qb_" + code, player.id, 7 * 86400);

      await this.commit(next, events);
      this.broadcast();
      return json({ ok: true }, 201, { "Set-Cookie": cookie });

    }

    const role = op === "control" ? "admin" : op === "play" ? "player" : url.searchParams.get("role") || "player";

    const who = await this.who(req, code, role);

    if (op === "state" && req.method === "GET") return json(view(s, this.info, who));

    if (op === "live" && req.method === "GET") {

      check(req.headers.get("Upgrade")?.toLowerCase() === "websocket", "WebSocket erwartet.", 426);

      check(this.ctx.getWebSockets().length < 96, "Zu viele offene Ansichten.", 429);

      const [client, server] = Object.values(new WebSocketPair());

      this.ctx.acceptWebSocket(server);
      server.serializeAttachment(who);

      server.send(JSON.stringify(view(s, this.info, who)));

      return new Response(null, { status: 101, webSocket: client });

    }

    check(req.method === "POST" && ["play", "control"].includes(op), "Endpunkt fehlt.", 404);

    const b = await body(req), next = structuredClone(s);

    if (op === "control") {

      check(typeof b.requestId === "string" && /^[\w-]{16,64}$/.test(b.requestId) && typeof b.run === "string", "Aktions-ID fehlt.");

      if (await this.env.DB.prepare("SELECT 1 FROM commands WHERE room=? AND run=? AND id=?").bind(code, b.run, b.requestId).first()) return json(view(s, this.info, who));

    }

    const outcome = op === "control" ? control(next, deck, cfg, b) : playerAction(next, deck, cfg, who.id, b);

    const receipt = op === "control" ? this.env.DB.prepare("INSERT INTO commands VALUES(?,?,?)").bind(code, b.run, b.requestId) : null;

    const replayDeck = op === "control" && b.action === "restart" ? arrange(deck, cfg) : null;

    await this.commit(next, outcome.events, receipt, replayDeck);

    this.broadcast(op === "play" && b.action === "answer" ? outcome.actor : null);

    return json(view(next, this.info, who));

  }
  async commit(next, events, receipt, replayDeck) {

    const batch = statements(this.env.DB, this.info.code, next, this.info, events);

    if (receipt) batch.push(receipt);

    if (replayDeck) batch.push(this.env.DB.prepare("UPDATE game_rooms SET deck=? WHERE code=?").bind(JSON.stringify(replayDeck), this.info.code));

    try {
      await this.env.DB.batch(batch);
    } catch (error) {
      this.state = null;
      throw error;
    }

    if (replayDeck) this.info.deck = replayDeck;

    this.state = next;

  }
  broadcast(answerActor) {

    const cache = new Map();

    for (const ws of this.ctx.getWebSockets()) try {

      const who = ws.deserializeAttachment();

      if (who.expiry && who.expiry * 1000 <= Date.now()) {
        ws.close(4001, "Sitzung abgelaufen");
        continue;
      }

      if (who.role === "tv" && !this.state.tv) {
        ws.close(4003, "TV-Freigabe beendet");
        continue;
      }

      if (answerActor && who.role !== "admin" && (who.role !== "player" || seat(this.state, who.id, this.info.cfg)?.id !== answerActor)) continue;

      const key = who.role + (who.id || "");

      if (!cache.has(key)) cache.set(key, JSON.stringify(view(this.state, this.info, who)));

      ws.send(cache.get(key));

    } catch {
      try {
        ws.close(1011, "Neu verbinden");
      } catch { }
    }

  }
  webSocketMessage(ws) {
    ws.close(1008, "Aktionen über die authentifizierte API senden");
  }
  webSocketClose(ws, code) {
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code);
    } catch { }
  }
  webSocketError(ws) {
    try {
      ws.close(1011, "Verbindungsfehler");
    } catch { }
  }
}
