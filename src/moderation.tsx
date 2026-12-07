import { useState } from "react";
import { ABC, type RoomState, type Command } from "./types";
type Props = { s: RoomState; command: Command; busy: boolean };
export function HostControls({ s, command, busy }: Props) {

  const run = (a: string, label: string, primary = false) => <button disabled={busy} className={primary ? "primary" : ""} onClick={() => command(a)}>
    {label}
  </button>;

  return <section className="panel stack">
    <h3>Spielsteuerung</h3>
    <div className="toolbar">
      {s.phase === "lobby" && run("next", "Erste Frage öffnen", true)}
      {s.phase === "ready" && run("start", "Countdown starten", true)}
      {s.phase === "open" && <>
        {run("close", "Antworten schließen", true)}
        {run("shorten", "5 s kürzer")}
      </>}
      {s.phase === "closed" && run("reveal", "Auflösen & Punkte vergeben", true)}
      {s.phase === "revealed" && s.round + 1 < s.total && run("next", "Nächste Frage öffnen", true)}
      {s.phase === "paused" ? run("resume", "Fortsetzen", true) : s.phase !== "ended" && run("pause", "Pausieren")}
      {s.phase !== "ended" && <button
        disabled={busy}
        onClick={() => {
          if (confirm("Spiel beenden? Nur bereits aufgelöste Fragen zählen.")) void command("finish");
        }}>Spiel beenden</button>}
      {s.phase === "ended" && <>
        <a className="button" href="/admin">Neues Quiz starten</a>
        <a className="button" href={"/admin?result=" + s.run}>Ergebnisse anzeigen</a>
      </>}
      <button
        disabled={busy}
        onClick={() => {
          if (confirm("Neue Runde im selben Raum starten? Alle Punkte und Joker werden zurückgesetzt.")) void command("restart");
        }}>
        {s.phase === "ended" ? "Noch mal mit dieser Gruppe" : "Spiel zurücksetzen"}
      </button>
    </div>
  </section>;
}
export function HostTools({ s, command, busy }: Props) {

  const [team, setTeam] = useState(""), [name, setName] = useState(""), [color, setColor] = useState("#9fa7ff"), [emoji, setEmoji] = useState("✦");

  const [target, setTarget] = useState(""), [delta, setDelta] = useState("100"), [reason, setReason] = useState("");

  const actors = s.standings, playerName = (id: string) => s.players?.find(p => p.id === id)?.name || "";

  return <div className="toolsgrid">
    <section className="panel stack">
      <h3>Live-Antworten</h3>
      {Object.keys(s.answers || {}).length === 0 ? <p className="muted">Noch keine Antwort in dieser Runde.</p> : Object.entries(s.answers || {}).map(([id, ans]) => <div className="line" key={id}>
        <b>
          {actors.find(a => a.id === id)?.name}
        </b>
        <span>
          {playerName(ans.by)} · {ABC[ans.choice]} · {s.question?.options[ans.choice]}
        </span>
      </div>)}
      {!!s.news.length && <>
        <h4>Letzte Joker</h4>
        {s.news.map(n => <small key={n.id}>
          {n.text}
        </small>)}
      </>}
    </section>
    <section className="panel stack">
      <h3>Spielende ({s.players?.length || 0})</h3>
      {s.players?.map(p => <div className="line" key={p.id}>
        <b>
          {p.name}
          {p.spectator ? " · Zuschauer" : ""}
        </b>
        {s.cfg.mode === "team" ? <select
          aria-label={"Team für " + p.name}
          value={p.spectator ? "" : p.team || ""}
          disabled={busy || !["ready", "lobby", "revealed"].includes(s.phase)}
          onChange={e => command("assign", { player: p.id, actor: e.target.value })}>
          <option value="" disabled>Team wählen</option>
          {actors.map(a => <option key={a.id} value={a.id}>
            {a.name}
          </option>)}
        </select> : p.spectator && <button disabled={busy || !["ready", "lobby", "revealed"].includes(s.phase)} onClick={() => command("assign", { player: p.id })}>Mitspielen lassen</button>}
      </div>)}
    </section>
    {s.cfg.mode === "team" && s.phase !== "ended" && <form className="panel stack" onSubmit={e => {
      e.preventDefault();
      void command("team", { actor: team, name, color, emoji });
    }}>
      <h3>Teams verwalten</h3>
      <label>Team<select
        value={team}
        onChange={e => {
          setTeam(e.target.value);
          const a = actors.find(x => x.id === e.target.value);
          setName(a?.name || "");
          setColor(a?.color || "#9fa7ff");
          setEmoji(a?.emoji || "✦");
        }}>
        <option value="">Neues Team</option>
        {actors.map(a => <option key={a.id} value={a.id}>
          {a.name}
        </option>)}
      </select>
      </label>
      <label>Teamname<input required maxLength={24} value={name} onChange={e => setName(e.target.value)} />
      </label>
      <div className="twocol">
        <label>Farbe<input type="color" value={color} onChange={e => setColor(e.target.value)} />
        </label>
        <label>Emoji<input required maxLength={12} value={emoji} onChange={e => setEmoji(e.target.value)} />
        </label>
      </div>
      <button disabled={busy || (!team && s.phase !== "lobby")}>Team speichern</button>
    </form>}
    {s.phase !== "ended" && <form
      className="panel stack"
      onSubmit={e => {
        e.preventDefault();
        void command("score", { actor: target, delta: Number(delta), reason });
      }}>
      <h3>Punkte & Joker korrigieren</h3>
      <label>Spieler / Team<select required value={target} onChange={e => setTarget(e.target.value)}>
        <option value="">Bitte wählen</option>
        {actors.map(a => <option key={a.id} value={a.id}>
          {a.name}
        </option>)}
      </select>
      </label>
      <label>Punktänderung<input type="number" min="-10000" max="10000" required value={delta} onChange={e => setDelta(e.target.value)} />
      </label>
      <label>Begründung<input required maxLength={100} value={reason} onChange={e => setReason(e.target.value)} />
      </label>
      <div className="toolbar">
        <button disabled={busy}>Punkte buchen</button>
        <button
          type="button"
          disabled={!target || busy}
          onClick={() => {
            if (confirm("Joker für diese Person oder dieses Team zurücksetzen?")) void command("jokerReset", { actor: target });
          }}>Joker auffüllen</button>
      </div>
    </form>}
  </div>;
}
