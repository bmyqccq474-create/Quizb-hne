import { check } from "./http.js";
const enc = new TextEncoder();
const hex = bytes => Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, "0")).join("");
function unhex(s) {
  return Uint8Array.from(s.match(/../g) || [], x => parseInt(x, 16));
}
async function key(env) {

  return crypto.subtle.importKey("raw", enc.encode(env.ADMIN_HASH), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
export function credentials(env) {

  const fields = (env.ADMIN_HASH || "").split(".");

  check(fields.length === 2 && /^[0-9a-f]{32}$/.test(fields[0]) && /^[0-9a-f]{64}$/.test(fields[1]), "Admin-Passwort ist noch nicht eingerichtet.", 503);

  return fields;
}
export async function verifyProof(env, proof) {

  const [, digest] = credentials(env);

  if (typeof proof !== "string" || !/^[a-f0-9]{64}$/.test(proof)) return false;

  const result = hex(await crypto.subtle.digest("SHA-256", unhex(proof)));

  let diff = 0;

  for (let i = 0; i < digest.length; i++) diff |= result.charCodeAt(i) ^ digest.charCodeAt(i);

  return diff === 0;
}
export async function sessionCookie(request, env, name, subject, ttl) {

  credentials(env);

  const expiry = Math.floor(Date.now() / 1000) + ttl;

  const payload = [name, subject, expiry].join(".");

  const signature = hex(await crypto.subtle.sign("HMAC", await key(env), enc.encode(payload)));

  return name + "=" + subject + "." + expiry + "." + signature + "; Path=/api; HttpOnly; SameSite=Strict; Max-Age=" + ttl + (new URL(request.url).protocol === "https:" ? "; Secure" : "");
}
export async function identity(request, env, name) {

  credentials(env);

  const value = (request.headers.get("Cookie") || "").split(/;\s*/).find(v => v.startsWith(name + "="))?.slice(name.length + 1);

  if (!value) return null;

  const [subject, expiry, signature] = value.split(".");

  if (!/^[\w-]+$/.test(subject) || !/^\d+$/.test(expiry) || Number(expiry) <= Date.now() / 1000 || !/^[0-9a-f]{64}$/.test(signature || "")) return null;

  const ok = await crypto.subtle.verify("HMAC", await key(env), unhex(signature), enc.encode([name, subject, expiry].join(".")));

  return ok ? { subject, expiry: Number(expiry) } : null;
}
