import { useEffect, useState } from "react";
import { api, ApiError, login, message } from "./net";
import { Header, Notice, End } from "./ui";
import { Editor, type Editing } from "./editors";
import { difficulty, type Actor, type Catalog, type Quiz, type Question } from "./types";

function Result({ id }: { id: string }) {

  const [result, setResult] = useState<{
    standings: Actor[]; title: string; deck: { text: string }[];
    scores: { actor: string; round: number; delta: number; reason: string; at: number }[];
    jokers: { actor: string; round: number; type: string; action: string; at: number }[];
  } | null>(null), [err, setErr] = useState("");

  useEffect(() => {
    api<NonNullable<typeof result>>("results/" + id).then(setResult).catch(e => setErr(message(e)));
  }, [id]);

  return <div className="panel stack">
    <a href="/admin">← Zur Verwaltung</a>
    <Notice text={err} />
    {result && <>
      <h2>
        {result.title}
      </h2>
      <End rows={result.standings} />
      <details>
        <summary>Jokerprotokoll ({result.jokers.length})</summary>
        {result.jokers.map((event, index) => <div className="line" key={index}>
          <b>{result.standings.find(a => a.id === event.actor)?.name}</b>
          <span>{event.round < 0 ? "Lobby" : "Frage " + (event.round + 1)} · {event.type === "half" ? "50:50" : "Punktebonus"} · {event.action}</span>
        </div>)}
      </details>
      <details>
        <summary>Punkteprotokoll ({result.scores.length})</summary>
        {result.scores.map((e, i) => <div className="line" key={i}>
          <b>
            {result.standings.find(a => a.id === e.actor)?.name}
          </b>
          <span>Frage {e.round + 1} · {e.reason} · {e.delta > 0 ? "+" : ""}
            {e.delta}
          </span>
        </div>)}
      </details>
    </>}
  </div>;
}
export function Admin() {

  const [data, setData] = useState<Catalog | null>(null), [auth, setAuth] = useState(false), [password, setPassword] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false), [tab, setTab] = useState("Quizze"), [edit, setEdit] = useState<Editing | null>(null);

  const [search, setSearch] = useState(""), [cat, setCat] = useState(""), [level, setLevel] = useState(""), [value, setValue] = useState(""), [arch, setArch] = useState(false);

  const [catOld, setCatOld] = useState(""), [catNew, setCatNew] = useState("");

  const result = new URLSearchParams(location.search).get("result");

  async function load() {
    try {
      const v = await api<Catalog>("catalog");
      setData(v);
      setAuth(false);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        setAuth(true);
        setData(null);
      } else throw e;
    }
  }

  useEffect(() => {
    load().catch(e => setError(message(e)));
  }, []);

  async function act(fn: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  function launch(z: Quiz) {
    return act(async () => {
      const r = await api<{ code: string }>("rooms", "POST", { quiz: z.id });
      location.assign("/admin/" + r.code);
    });
  }

  function buttons(kind: "questions" | "quizzes", item: Question | Quiz) {
    return <div className="toolbar actions">
      <button onClick={() => setEdit({ kind, item })}>Bearbeiten</button>
      <button onClick={() => setEdit({ kind, item, copy: true })}>Duplizieren</button>
      <button
        disabled={busy}
        onClick={() => act(async () => {
          await api(kind + "/" + item.id, "PATCH", { archived: !item.archived });
          await load();
        })}>
        {item.archived ? "Aktivieren" : "Archivieren"}
      </button>
      <button
        className="dangertext"
        disabled={busy}
        onClick={() => {
          if (confirm("Diesen Eintrag endgültig löschen?")) void act(async () => {
            await api(kind + "/" + item.id, "DELETE");
            await load();
          });
        }}>Löschen</button>
    </div>;
  }

  return <>
    <Header>
      {data && <button onClick={() => act(async () => {
        await api("logout", "POST", {});
        setData(null);
        setAuth(true);
        setEdit(null);
      })}>Abmelden</button>}
    </Header>
    {auth ? <main className="narrow">
      <form
        className="joincard stack"
        onSubmit={e => {
          e.preventDefault();
          void act(async () => {
            await login(password);
            setPassword("");
            await load();
          });
        }}>
        <div className="eyebrow">Spielleitung</div>
        <h1>Regieplatz<span>.</span>
        </h1>
        <label>Admin-Passwort<input
          required
          autoFocus
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={e => setPassword(e.target.value)} />
        </label>
        <Notice text={error} />
        <button className="primary" disabled={busy}>Anmelden →</button>
      </form>
    </main> :
      <main className="dashboard stack">
        <Notice text={error} />
        {!data ? <p>Verwaltung wird geladen …</p> : result ? <Result id={result} /> : edit ? <Editor edit={edit} catalog={data} done={load} close={() => setEdit(null)} /> : <>
          <div>
            <div className="eyebrow">
              <span className="dot" /> Spielleitung</div>
            <h1>Regieplatz<span>.</span>
            </h1>
          </div>
          <div className="tabs">
            {["Quizze", "Fragenpool", "Räume & Ergebnisse"].map(t => <button className={tab === t ? "active" : ""} key={t} onClick={() => {
              setTab(t);
              setArch(false);
            }}>
              {t}
            </button>)}
          </div>
          {tab !== "Räume & Ergebnisse" && <div className="split">
            <label className="check">
              <input type="checkbox" checked={arch} onChange={e => setArch(e.target.checked)} /> Archiv anzeigen</label>
            <button className="primary" onClick={() => setEdit({ kind: tab === "Quizze" ? "quizzes" : "questions" })}>
              {tab === "Quizze" ? "+ Quiz erstellen" : "+ Frage erstellen"}
            </button>
          </div>}
          {tab === "Quizze" && <div className="cards">
            {[...data.quizzes].sort((a, b) => a.id === "premiere" ? -1 : b.id === "premiere" ? 1 : 0).filter(z => !!z.archived === arch).map(z => <article className="panel quizcard" key={z.id}>
              <div className="eyebrow">
                {z.settings.mode === "team" ? "Teamspiel" : "Einzelspiel"} · {z.ids.length} Fragen</div>
              <h2>
                {z.title}
              </h2>
              <p>
                {z.settings.seconds} Sekunden pro Frage · {Number(z.settings.half) + Number(z.settings.boost)} Joker</p>
              {!z.archived && <button className="primary" disabled={busy} onClick={() => launch(z)}>Spielraum öffnen →</button>}
              {buttons("quizzes", z)}
            </article>)}
          </div>}
          {tab === "Fragenpool" && <>
            <div className="panel formgrid">
              <label>Suche<input value={search} onChange={e => setSearch(e.target.value)} placeholder="Fragetext" />
              </label>
              <label>Kategorie<select value={cat} onChange={e => setCat(e.target.value)}>
                <option value="">Alle</option>
                {data.categories.map(c => <option key={c}>
                  {c}
                </option>)}
              </select>
              </label>
              <label>Schwierigkeit<select value={level} onChange={e => setLevel(e.target.value)}>
                <option value="">Alle</option>
                {difficulty.map((d, i) => <option key={d} value={i + 1}>
                  {d}
                </option>)}
              </select>
              </label>
              <label>Punktwert<input type="number" placeholder="Alle" value={value} onChange={e => setValue(e.target.value)} />
              </label>
            </div>
            <details className="panel">
              <summary>Kategorien verwalten</summary>
              <div className="formgrid">
                <label>Kategorie<select value={catOld} onChange={e => {
                  setCatOld(e.target.value);
                  setCatNew(e.target.value);
                }}>
                  <option value="">Neue Kategorie</option>
                  {data.categories.map(c => <option key={c}>
                    {c}
                  </option>)}
                </select>
                </label>
                <label>Name<input maxLength={50} value={catNew} onChange={e => setCatNew(e.target.value)} />
                </label>
              </div>
              <div className="toolbar">
                <button
                  disabled={busy || !catNew.trim()}
                  onClick={() => act(async () => {
                    await api("categories", "POST", { old: catOld, name: catNew });
                    setCatOld("");
                    setCatNew("");
                    setCat("");
                    await load();
                  })}>Speichern</button>
                {catOld && <button
                  disabled={busy}
                  onClick={() => {
                    if (confirm("Unbenutzte Kategorie löschen?")) void act(async () => {
                      await api("categories", "DELETE", { old: catOld });
                      setCatOld("");
                      setCatNew("");
                      setCat("");
                      await load();
                    });
                  }}>Löschen</button>}
              </div>
            </details>
            {data.questions.filter(q => !!q.archived === arch && (!cat || cat === q.category) && (!level || q.difficulty === Number(level)) && (!value || q.points === Number(value)) && q.text.toLowerCase().includes(search.toLowerCase())).map(q => <article key={q.id} className="panel poolrow">
              <div>
                <small>
                  {q.category} · {difficulty[q.difficulty - 1]} · {q.points} Pkt.</small>
                <h3>
                  {q.text}
                </h3>
              </div>
              {buttons("questions", q)}
            </article>)}
          </>}
          {tab === "Räume & Ergebnisse" && <div className="toolsgrid">
            <section className="panel stack">
              <h2>Letzte Spielräume</h2>
              {!data.rooms.length && <p>Öffne unter „Quizze“ deinen ersten Raum.</p>}
              {data.rooms.map(r => <a className="roomlink" key={r.code} href={"/admin/" + r.code}>
                <strong>
                  {r.title}
                </strong>
                <code>
                  {r.code} ↗</code>
              </a>)}
            </section>
            <section className="panel stack">
              <h2>Ergebnisse</h2>
              {!data.results.length && <p>Hier erscheinen beendete Spiele.</p>}
              {data.results.map(r => <a className="roomlink" key={r.run} href={"/admin?result=" + r.run}>
                <b>
                  {r.title}
                </b>
                <small>
                  {new Date(r.ended_at).toLocaleString("de-DE")}
                </small>
              </a>)}
            </section>
          </div>}
        </>}
      </main>}
  </>;
}
