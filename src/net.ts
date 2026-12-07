import { useCallback, useEffect, useRef, useState } from "react";
import type { Role, RoomState } from "./types";
export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
export async function api<T>(path: string, method = "GET", data?: unknown): Promise<T> {

  let res: Response;

  try {
    res = await fetch("/api/" + path, { method, cache: "no-store", headers: data ? { "Content-Type": "application/json" } : undefined, body: data ? JSON.stringify(data) : undefined });
  }
  catch {
    throw new ApiError(0, "Verbindung unterbrochen. Bitte erneut versuchen.");
  }

  let j;
  try {
    j = await res.json();
  } catch {
    throw new ApiError(res.status, "Der Quiz-Server ist noch nicht erreichbar.");
  }

  if (!res.ok) throw new ApiError(res.status, j.error || "Aktion fehlgeschlagen.");
  return j as T;
}
export function message(e: unknown) {
  return e instanceof Error ? e.message : "Aktion fehlgeschlagen.";
}
export async function login(password: string) {

  const { salt, iterations } = await api<{ salt: string; iterations: number }>("login");

  if (!crypto.subtle) throw Error("Für die Anmeldung bitte HTTPS oder localhost verwenden.");

  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);

  const bytes = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: Uint8Array.from(salt.match(/../g)!, s => parseInt(s, 16)), iterations, hash: "SHA-256" }, key, 256);

  const proof = Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, "0")).join("");

  await api("login", "POST", { proof });
}
export function useRoom(code: string, role: Role) {

  const [state, setState] = useState<RoomState | null>(null), [online, setOnline] = useState(false), [error, setError] = useState(""), [busy, setBusy] = useState(false);

  const offset = useRef(0), lock = useRef(false), base = "rooms/" + code;

  const accept = useCallback((s: RoomState) => {
    setState(old => {
      if (old && old.seq > s.seq) return old;
      offset.current = s.now - Date.now();
      return s;
    });
  }, []);

  useEffect(() => {

    let dead = false, ws: WebSocket | undefined, timer = 0, tries = 0;

    const reconnect = () => {
      if (!dead) timer = window.setTimeout(connect, Math.min(10000, 500 * 2 ** Math.min(tries++, 5)) + Math.random() * 300);
    };

    async function connect() {

      try {

        const current = await api<RoomState>(base + "/state?role=" + role);

        if (dead) return;
        accept(current);
        setError("");

        const url = new URL("/api/" + base + "/live", location.href);
        url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
        url.searchParams.set("role", role);

        ws = new WebSocket(url);

        ws.onopen = () => {
          if (!dead) {
            tries = 0;
            setOnline(true);
          }
        };

        ws.onmessage = e => {
          if (!dead) {
            try {
              accept(JSON.parse(e.data));
            } catch {
              ws?.close();
            }
          }
        };

        ws.onclose = e => {
          if (dead) return;
          setOnline(false);
          if (e.code === 4003 || e.code === 4001) {
            setState(null);
            setError(e.reason);
            return;
          }
          reconnect();
        };

        ws.onerror = () => ws?.close();

      } catch (e) {
        if (dead) return;
        setOnline(false);
        setError(message(e));
        if (e instanceof ApiError && [401, 403, 404].includes(e.status)) {
          setState(null);
          return;
        }
        reconnect();
      }

    }

    connect();
    return () => {
      dead = true;
      clearTimeout(timer);
      ws?.close();
    };

  }, [base, role, accept]);

  async function command(action: string, data: Record<string, unknown> = {}) {

    if (lock.current || !state) return;
    lock.current = true;
    setBusy(true);
    setError("");

    const payload = { action, ...data, run: state.run, round: state.round, stage: state.stage, requestId: crypto.randomUUID() };

    try {
      accept(await api<RoomState>(base + (role === "admin" ? "/control" : "/play"), "POST", payload));
    }
    catch (e) {
      setError(message(e));
      try {
        accept(await api<RoomState>(base + "/state?role=" + role));
      } catch { }
    }
    finally {
      lock.current = false;
      setBusy(false);
    }

  }

  return { state, online, error, busy, command, offset };
}
