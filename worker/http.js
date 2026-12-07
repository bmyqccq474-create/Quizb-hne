export class Problem extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export function check(condition, message, status = 400) {

  if (!condition) throw new Problem(status, message);
}
export function json(value, status = 200, headers = {}) {

  return Response.json(value, { status, headers: { "Cache-Control": "no-store", ...headers } });
}
export function failure(error) {

  if (!(error instanceof Problem)) console.error(error.message);

  return json({ error: error instanceof Problem ? error.message : "Die Aktion konnte nicht gespeichert werden. Bitte erneut versuchen." }, error.status || 500);
}
export function string(value, max, label) {

  check(typeof value === "string" && value.trim().length > 0 && value.trim().length <= max, label + " prüfen.");

  return value.trim();
}
export function integer(value, min, max, label) {

  check(Number.isInteger(value) && value >= min && value <= max, label + " prüfen.");

  return value;
}
export async function body(request) {

  check(request.headers.get("Content-Type")?.includes("application/json"), "JSON erwartet.", 415);

  const raw = await request.text();

  check(raw.length <= 18000, "Eingabe zu groß.", 413);

  try {
    const data = JSON.parse(raw);
    if (data && typeof data === "object" && !Array.isArray(data)) return data;
  } catch { }

  throw new Problem(400, "Ungültige Eingabe.");
}
export const uuid = () => crypto.randomUUID();
export function shuffle(items) {

  const result = [...items];

  for (let i = result.length - 1; i > 0; i--) {

    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);

    [result[i], result[j]] = [result[j], result[i]];

  }

  return result;
}
