import { useEffect, useRef, useState, useLayoutEffect, type ReactNode } from "react";
import { QRCodeSVG } from "qrcode.react";
import { pts, type Actor, type RoomState } from "./types";
export function Brand() {
  return <a className="brand" href="/">
    <i aria-hidden="true">
      <b />
      <b />
      <b />
    </i>Quizbühne<span>.</span>
  </a>;
}
export function Header({ children }: { children?: ReactNode }) {
  return <header className="top">
    <Brand />
    <nav>
      {children}
    </nav>
  </header>;
}
export function Notice({ text }: { text: string }) {
  return text ? <div role="alert" className="notice">
    {text}
  </div> : null;
}
export function RoomCode({ code }: { code: string }) {
  return <div className="ticket">
    <QRCodeSVG value={location.origin + "/?room=" + code} size={164} marginSize={4} bgColor="#ffffff" fgColor="#111521" level="M" />
    <div>
      <small>Raumcode</small>
      <strong>
        {code}
      </strong>
    </div>
  </div>;
}
export function Links({ code }: { code: string }) {

  const [copied, setCopied] = useState(""), [fallback, setFallback] = useState("");

  async function copy(label: string, path: string) {
    try {
      await navigator.clipboard.writeText(location.origin + path);
      setCopied(label);
    } catch {
      setFallback(location.origin + path);
    }
  }

  return <div>
    <div className="toolbar">
      <button onClick={() => copy("Spielerlink", "/?room=" + code)}>
        {copied === "Spielerlink" ? "Spielerlink kopiert ✓" : "Spielerlink kopieren"}
      </button>
      <button onClick={() => copy("TV-Link", "/tv/" + code)}>
        {copied === "TV-Link" ? "TV-Link kopiert ✓" : "TV-Link kopieren"}
      </button>
      <a className="button" href={"/tv/" + code} target="_blank" rel="noreferrer">TV öffnen ↗</a>
    </div>
    {fallback && <input readOnly value={fallback} onFocus={e => e.target.select()} aria-label="Link zum Kopieren" />}
  </div>;
}
export function Clock({ s, offset }: { s: RoomState; offset: number }) {

  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (s.phase !== "open") return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, [s.phase, s.deadline]);

  const left = s.phase === "open" ? Math.max(0, s.deadline - now - offset) : s.left;

  return <div className="clock">
    <div>
      <small>Antwortzeit</small>
      <strong>
        {Math.ceil(left / 1000)} s</strong>
    </div>
    <span>
      <i style={{ width: Math.min(100, left / (s.cfg.seconds * 10)) + "%" }} />
    </span>
  </div>;
}
export function Board({ rows, stats = false }: { rows: Actor[]; stats?: boolean }) {

  const container = useRef<HTMLDivElement>(null), old = useRef(new Map<string, number>());

  useLayoutEffect(() => {
    const next = new Map<string, number>();
    for (const el of Array.from(container.current?.querySelectorAll<HTMLElement>("[data-actor]") || [])) {
      const id = el.dataset.actor!, y = el.offsetTop;
      next.set(id, y);
      const prev = old.current.get(id);
      if (prev !== undefined && prev !== y && !matchMedia("(prefers-reduced-motion: reduce)").matches) el.animate?.([{ transform: "translateY(" + (prev - y) + "px)" }, { transform: "translateY(0)" }], { duration: 350 });
    }
    old.current = next;
  }, [rows]);

  return <div className="board" ref={container}>
    {!rows.length && <p className="muted">Sobald jemand mitspielt, erscheint hier die Rangliste.</p>}
    {rows.map(a => <div className="rankrow" key={a.id} data-actor={a.id}>
      <b className="rank">
        {String(a.rank).padStart(2, "0")}
      </b>
      <b className="avatar" style={{ color: a.color }}>
        {a.emoji}
      </b>
      <div className="grow">
        <strong>
          {a.name}
        </strong>
        <small>
          {stats ? a.right + " richtig · " + a.wrong + " falsch · " + a.used + " Joker" : [a.half === "verfügbar" ? "50:50" : null, a.boost === "verfügbar" ? "Bonus" : null].filter(Boolean).join(" · ") || "Keine Joker übrig"}
        </small>
      </div>
      <b key={a.points} className="score">
        {pts(a.points)}
      </b>
    </div>)}
  </div>;
}
export function End({ rows }: { rows: Actor[] }) {

  const best = [...rows].sort((a, b) => b.best - a.best)[0], king = [...rows].sort((a, b) => b.used - a.used)[0];

  return <section className="stack">
    <div className="eyebrow">Spiel beendet</div>
    <h1>Das Finale<span>.</span>
    </h1>
    <div className="podium">
      {rows.filter(a => a.rank <= 3).map(a => <div key={a.id} style={{ borderColor: a.color }}>
        <small>Platz {a.rank}
        </small>
        <b>
          {a.emoji} {a.name}
        </b>
        <strong>
          {pts(a.points)} Pkt.</strong>
      </div>)}
    </div>
    <Board rows={rows} stats />
    {best?.best > 0 && <p>
      <b>Beste Einzelleistung</b> · {best.name} mit {pts(best.best)} Punkten für „{best.bestQuestion}“</p>}
    {king?.used > 0 && <p>
      <b>Joker-Meister</b> · {rows.filter(a => a.used === king.used).map(a => a.name).join(", ")} ({king.used} eingesetzt)</p>}
  </section>;
}
