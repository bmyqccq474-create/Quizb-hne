import { useEffect, useState } from "react";
import { useRoom } from "./net";
import { Header, Board, End, Clock, Notice, RoomCode, Links } from "./ui";
import { phaseNames, pts, ABC, type RoomState, type Role, type Command } from "./types";
import { HostControls, HostTools } from "./moderation";

function QuestionCard({ s, offset, role, busy, command }: { s: RoomState; offset: number; role: Role; busy: boolean; command: Command }) {

  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (s.phase !== "open") return;
    setNow(Date.now());
    const timer = setTimeout(() => setNow(Date.now()), Math.max(1, s.deadline - Date.now() - offset + 20));
    return () => clearTimeout(timer);
  }, [s.phase, s.deadline, offset]);

  const a = s.standings.find(a => a.id === s.actor), q = s.question;

  if (!q) return null;

  const can = role === "player" && !!a && s.choice === undefined && s.phase === "open" && now + offset < s.deadline && !busy;

  const revealed = s.phase === "revealed" || (s.phase === "paused" && s.before === "revealed");

  return <section className="question panel stack">
    <div className="split">
      <span className="eyebrow">
        {q.category}
      </span>
      <b className="pointtag">
        {pts(q.points)} Pkt.</b>
    </div>
    <h2>
      {q.text}
    </h2>
    {["open", "ready", "paused"].includes(s.phase) && <Clock s={s} offset={offset} />}
    <div className="options">
      {q.options.map((o, i) => {

        if (role === "player" && s.hidden?.includes(i) && !revealed) return null;

        const cls = "option " + (revealed && i === q.correct ? "correct " : "") + (s.choice === i ? "selected" : "");

        const label = <>
          <b>
            {ABC[i]}
          </b>
          <span>
            {o}
          </span>
          {revealed && i === q.correct && <strong aria-label="richtig">✓</strong>}
        </>;

        return role === "player" ? <button key={i} className={cls} disabled={!can} onClick={() => command("answer", { choice: i })}>
          {label}
        </button> : <div className={cls} key={i}>
          {label}
        </div>;

      })}
    </div>
    {role === "player" && <div aria-live="polite">
      {s.choice !== undefined ? <p className="saved">✓ Antwort {ABC[s.choice]} gespeichert{s.me?.team ? " fürs Team" : ""}
      </p> : !a ? <p>Du schaust zu. Die Spielleitung kann dich einteilen.</p> : <p className="muted">
        {s.phase === "ready" ? "Gleich geht die Antwortzeit los." : s.phase === "paused" ? "Spiel pausiert." : s.phase === "open" && !can ? "Antwortzeit beendet." : s.phase === "open" ? "Tippe auf deine Antwort." : "Antworten geschlossen."}
      </p>}
    </div>}
    {revealed && q.explanation && <p className="explain">
      {q.explanation}
    </p>}
    {role === "player" && a && <div className="jokers">
      {(["half", "boost"] as const).filter(t => s.cfg[t]).map(t => <button
        key={t}
        disabled={!can || a[t] !== "verfügbar"}
        onClick={() => {
          if (confirm("Möchtest du diesen Joker wirklich einsetzen?")) void command("joker", { type: t });
        }}>
        <b>
          {t === "half" ? "50:50" : "×" + s.cfg.multiplier}
        </b>
        <span>
          {a[t] === "verfügbar" ? (t === "half" ? "Zwei ausblenden" : "Punktebonus") : a[t]}
        </span>
      </button>)}
    </div>}
  </section>;
}
export function Live({ code, role }: { code: string; role: Role }) {

  const { state: s, online, error, busy, command, offset } = useRoom(code, role);

  const [fullError, setFullError] = useState("");

  const disabled = busy || !online;

  if (!s) return <>
    <Header />
    <main className="narrow stack">
      <h2>
        {error ? "Raum nicht verfügbar" : "Spielraum wird geöffnet …"}
      </h2>
      <Notice text={error} />
      <a className="button" href={role === "admin" ? "/admin" : role === "tv" ? "/tv" : "/?room=" + code}>Zur Anmeldung</a>
    </main>
  </>;

  const a = s.standings.find(x => x.id === s.actor), delta = a ? s.lastDelta[a.id] : 0;

  return <div className={"surface " + role}>
    <Header>
      {role === "admin" ? <a href="/admin">← Quizverwaltung</a> : null}
      <span className="roomtag">
        {code}
      </span>
      {role === "tv" && <button
        onClick={async () => {
          try {
            if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen();
          } catch {
            setFullError("Vollbild ist in diesem Browser nur über das Browsermenü verfügbar.");
          }
        }}>Vollbild ⛶</button>}
    </Header>
    <main className="roommain stack">
      <Notice text={error || fullError} />
      {!online && <p className="notice" role="status">Verbindung wird wiederhergestellt …</p>}
      <div className="split">
        <div className="eyebrow">
          <span className="dot" />
          {phaseNames[s.phase]}
          {s.round >= 0 && s.phase !== "ended" ? " · " + (s.round + 1) + " / " + s.total : ""}
        </div>
        {role === "player" && <b>
          {s.me?.name}
        </b>}
      </div>
      {role === "player" && a && <div className="controllerScore">
        <div>
          <span>
            {a.emoji} {a.name} · Rang {a.rank}
          </span>
          <small className="jokerstatus">
            {s.cfg.half && <span>50:50 · {a.half}
            </span>}
            {s.cfg.boost && <span>×{s.cfg.multiplier} · {a.boost}
            </span>}
          </small>
        </div>
        <strong>
          {pts(a.points)} <small>Pkt.</small>
          {!!delta && <em key={s.run + "/" + s.stage} className="delta">
            {delta > 0 ? "+" : ""}
            {pts(delta)}
          </em>}
        </strong>
      </div>}
      {s.phase === "ended" ? <End rows={s.standings} /> : <div className="roomgrid">
        <div className="stack">
          {s.round < 0 ? <section className="panel lobbystage">
            <small>
              {s.phase === "paused" ? "Spielpause" : "Warteraum"}
            </small>
            <h1>
              {s.title}
              <span>.</span>
            </h1>
            {role === "player" ? <p>
              {s.me?.team || s.cfg.mode === "solo" ? "Du bist dabei." : "Du wartest auf die Teamzuteilung."} Die Spielleitung startet die erste Frage.</p> : <RoomCode code={code} />}
          </section> : <QuestionCard s={s} role={role} key={s.run + "/" + s.round} offset={offset.current} command={command} busy={disabled} />}
          {s.news[0] && <div key={s.news[0].id} className="event">✦ {s.news[0].text}
          </div>}
          {role === "admin" && <HostControls s={s} command={command} busy={disabled} />}
        </div>
        <aside className="panel rankpanel">
          <div className="split">
            <h3>Punktetafel</h3>
            <small>
              {s.standings.length} {s.cfg.mode === "team" ? "Teams" : "Spielende"}
            </small>
          </div>
          <Board rows={s.standings} />
        </aside>
      </div>}
      {role === "admin" && s.phase === "ended" && <HostControls s={s} command={command} busy={disabled} />}
      {role === "admin" && <>
        <section className="panel stack">
          <h3>Einladung</h3>
          <Links code={code} />
          <label className="check">
            <input type="checkbox" checked={s.tv} disabled={disabled} onChange={e => command("tv", { enabled: e.target.checked })} /> TV-Ansicht freigegeben</label>
        </section>
        <HostTools s={s} command={command} busy={disabled} />
      </>}
    </main>
  </div>;
}
