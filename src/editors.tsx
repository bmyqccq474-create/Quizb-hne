import { useState } from "react";
import { ABC, difficulty, settings, type Question, type Quiz, type Catalog, type Config } from "./types";
import { api, message } from "./net";
import { Notice } from "./ui";
export type Editing = { kind: "questions" | "quizzes"; item?: Question | Quiz; copy?: boolean };
export function Editor({ edit, catalog, done, close }: { edit: Editing; catalog: Catalog; done: () => Promise<void>; close: () => void }) {

  const isQ = edit.kind === "questions", q = isQ ? edit.item as Question : undefined, z = !isQ ? edit.item as Quiz : undefined;

  const [title, setTitle] = useState(q?.text || ((z?.title || "") + (edit.copy && z ? " · Kopie" : ""))), [opts, setOpts] = useState(q?.options || ["", "", "", ""]), [correct, setCorrect] = useState(q?.correct || 0);

  const [category, setCategory] = useState(q?.category || "Allgemeinwissen"), [diff, setDiff] = useState(q?.difficulty || 1), [points, setPoints] = useState(q?.points || 100), [exp, setExp] = useState(q?.explanation || "");

  const [cfg, setCfg] = useState<Config>(z?.settings || settings), [ids, setIds] = useState<string[]>(z?.ids || []), [search, setSearch] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);

  function set<K extends keyof Config>(k: K, v: Config[K]) {
    setCfg(prev => ({ ...prev, [k]: v }));
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {

      const id = !edit.copy && edit.item?.id;

      await api(edit.kind + (id ? "/" + id : ""), id ? "PUT" : "POST", isQ ? { text: title, options: opts, correct, points, category, difficulty: diff, explanation: exp } : { title, ids, settings: cfg });

      await done();
      close();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const bank = catalog.questions.filter(q => (!q.archived || ids.includes(q.id)) && (q.text + " " + q.category).toLowerCase().includes(search.toLowerCase()));

  function move(i: number, step: number) {
    const n = [...ids];
    [n[i], n[i + step]] = [n[i + step], n[i]];
    setIds(n);
  }

  return <form className="panel stack editor" onSubmit={save}>
    <div className="split">
      <h2>
        {isQ ? "Frage" : "Quiz"} {edit.copy ? "duplizieren" : edit.item ? "bearbeiten" : "anlegen"}
      </h2>
      <button type="button" onClick={close}>Schließen</button>
    </div>
    <label>
      {isQ ? "Fragetext" : "Quizname"}
      <input autoFocus required maxLength={isQ ? 320 : 80} value={title} onChange={e => setTitle(e.target.value)} />
    </label>
    {isQ ? <>
      <fieldset className="stack">
        <legend>Antworten · richtige Option markieren</legend>
        {opts.map((o, i) => <div className="answeredit" key={i}>
          <input
            aria-label={"Richtige Antwort " + ABC[i]}
            type="radio"
            name="correct"
            checked={i === correct}
            onChange={() => setCorrect(i)} />
          <label>
            {ABC[i]}
            <input required maxLength={160} value={o} onChange={e => setOpts(opts.map((v, j) => i === j ? e.target.value : v))} />
          </label>
        </div>)}
      </fieldset>
      <div className="formgrid">
        <label>Kategorie<input required list="categories" maxLength={50} value={category} onChange={e => setCategory(e.target.value)} />
          <datalist id="categories">
            {catalog.categories.map(c => <option key={c}>
              {c}
            </option>)}
          </datalist>
        </label>
        <label>Schwierigkeit<select value={diff} onChange={e => {
          const n = Number(e.target.value);
          setDiff(n);
          setPoints([100, 200, 500, 1000][n - 1]);
        }}>
          {difficulty.map((d, i) => <option key={d} value={i + 1}>
            {d}
          </option>)}
        </select>
        </label>
        <label>Punkte<input type="number" min={1} max={10000} required value={points} onChange={e => setPoints(Number(e.target.value))} />
        </label>
      </div>
      <label>Erklärung (optional)<textarea maxLength={600} value={exp} onChange={e => setExp(e.target.value)} />
      </label>
    </> : <>
      <div className="formgrid">
        <label>Spielmodus<select value={cfg.mode} onChange={e => set("mode", e.target.value as Config["mode"])}>
          <option value="solo">Einzelspiel</option>
          <option value="team">Teamspiel</option>
        </select>
        </label>
        <label>Antwortzeit (Sek.)<input required type="number" min={5} max={180} value={cfg.seconds} onChange={e => set("seconds", Number(e.target.value))} />
        </label>
        <label>Später Beitritt<select value={cfg.late} onChange={e => set("late", e.target.value as Config["late"])}>
          <option value="play">Sofort mitspielen</option>
          <option value="watch">Zunächst zuschauen</option>
        </select>
        </label>
        <label>Punktebonus<select value={cfg.multiplier} onChange={e => set("multiplier", Number(e.target.value))}>
          <option value={2}>×2</option>
          <option value={3}>×3</option>
        </select>
        </label>
      </div>
      <div className="twocol">
        {([["half", "50:50-Joker"], ["boost", "Punkte-Joker"], ["shuffleAnswers", "Antworten mischen"], ["shuffleQuestions", "Fragen mischen"]] as const).map(([key, label]) => <label key={key} className="check">
          <input type="checkbox" checked={cfg[key]} onChange={e => set(key, e.target.checked)} />
          {label}
        </label>)}
      </div>
      <details>
        <summary>Reihenfolge bearbeiten ({ids.length})</summary>
        <div className="stack">
          {ids.map((id, i) => <div className="line" key={id}>
            <small>
              {i + 1}. {catalog.questions.find(q => q.id === id)?.text}
            </small>
            <div>
              <button type="button" disabled={!i} aria-label="Nach oben" onClick={() => move(i, -1)}>↑</button>
              <button type="button" disabled={i === ids.length - 1} aria-label="Nach unten" onClick={() => move(i, 1)}>↓</button>
            </div>
          </div>)}
        </div>
      </details>
      <label>Fragenpool durchsuchen<input value={search} onChange={e => setSearch(e.target.value)} placeholder="Frage oder Kategorie" />
      </label>
      <div className="picklist">
        {bank.map(q => <label className="check" key={q.id}>
          <input
            type="checkbox"
            checked={ids.includes(q.id)}
            onChange={e => setIds(e.target.checked ? [...ids, q.id] : ids.filter(id => id !== q.id))} />
          <span>
            {q.text}
            <small>
              {q.category} · {q.points} Pkt.</small>
          </span>
        </label>)}
      </div>
    </>}
    <Notice text={error} />
    <div className="toolbar">
      <button className="primary" disabled={busy}>
        {isQ ? "Frage speichern" : "Quiz speichern · " + ids.length + " Fragen"}
      </button>
      <button type="button" onClick={close}>Abbrechen</button>
    </div>
  </form>;
}
