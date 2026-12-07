import { useEffect, useState, type FormEvent } from "react";
import { api, message } from "./net";
import { Header, Notice } from "./ui";
import { Live } from "./live";
type Info = { title: string; mode: string; phase: string; joined: boolean; teams: { id: string; name: string; emoji: string }[] };
export function Entry({ tv = false }: { tv?: boolean }) {

  const initial = (new URLSearchParams(location.search).get("room") || "").trim().toUpperCase();

  const [code, setCode] = useState(initial), [info, setInfo] = useState<Info | null>(null), [name, setName] = useState(""), [team, setTeam] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false), [joined, setJoined] = useState(false);

  async function lookup(value: string) {
    setBusy(true);
    setError("");
    try {
      const i = await api<Info>("rooms/" + value + "/info");
      if (tv) {
        location.assign("/tv/" + value);
        return;
      }
      setInfo(i);
      setJoined(i.joined);
      history.replaceState(null, "", "/?room=" + value);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (/^[A-HJ-NP-Z2-9]{6}$/.test(initial)) void lookup(initial);
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!info) {
      await lookup(code);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api("rooms/" + code + "/join", "POST", { name, team });
      setJoined(true);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  if (joined) return <Live role="player" code={code} />;

  return <>
    <Header>
      <a href={tv ? "/" : "/tv"}>
        {tv ? "Spieler-Einstieg" : "TV-Ansicht"}
      </a>
      <a className="navadmin" href="/admin">Spielleitung ↗</a>
    </Header>
    <main className="entry">
      <section className="hero">
        <div className="signal" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
        </div>
        <div className="eyebrow">
          <span className="dot" /> Live-Quiz</div>
        <h1>
          {tv ? "Die große" : "Dein Platz"}
          {" "}
          <br />
          {tv ? "Punktewand" : "im Quiz"}
          <span>.</span>
        </h1>
        <p>
          {tv ? "Öffne den Spielraum auf dem Fernseher." : "Hol dir dein Handy und spiel mit."}
        </p>
      </section>
      <section className="joincard">
        <div className="passline">
          <i />
          <i />
          <i />
        </div>
        <h2>
          {info ? info.title : tv ? "Punktewand öffnen" : "Raum beitreten"}
        </h2>
        <form className="stack" onSubmit={submit}>
          {!info ? <label>Raumcode<input
            className="codeinput"
            autoComplete="off"
            autoCapitalize="characters"
            placeholder="ABC234"
            value={code}
            maxLength={6}
            pattern="[A-HJ-NP-Z2-9]{6}"
            required
            onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, ""))} />
            <small>Den sechsstelligen Code findest du auf dem Fernseher.</small>
          </label> : <>
            <small>Raum {code}
            </small>
            <label>Dein Name<input autoFocus value={name} maxLength={24} required onChange={e => setName(e.target.value)} autoComplete="nickname" />
            </label>
            {info.mode === "team" && <label>Dein Team<select value={team} onChange={e => setTeam(e.target.value)}>
              <option value="">Spielleitung teilt mich ein</option>
              {info.teams.map(t => <option key={t.id} value={t.id}>
                {t.emoji} {t.name}
              </option>)}
            </select>
            </label>}
          </>}
          <Notice text={error} />
          <button className="primary" disabled={busy}>
            {busy ? "Verbinde …" : info ? "Mitspielen →" : tv ? "TV öffnen →" : "Weiter →"}
          </button>
        </form>
        {info && <a className="textlink" href="/">Anderen Raum wählen</a>}
      </section>
    </main>
  </>;
}
