import { readFile, writeFile, access } from "node:fs/promises";
import { randomBytes, createHash, pbkdf2Sync } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const local = process.argv[2] === "local";
if (!local && process.argv[2] !== "pages") throw Error("Aufruf: node scripts/setup.mjs local oder pages");
const env = process.env;
const account = env.CLOUDFLARE_ACCOUNT_ID;
const name = local ? "quizbuehne-local" : (env.APP_NAME || "quizbuehne");
if (!/^[a-z][a-z0-9-]{2,39}$/.test(name)) throw Error("APP_NAME muss aus 3–40 Kleinbuchstaben, Ziffern und Bindestrichen bestehen.");
const readJson = async p => JSON.parse(await readFile(p, "utf8"));
const pages = await readJson("wrangler.base.json"), worker = await readJson("worker/wrangler.base.json");
const wrangler = (args, input) => {

  const r = spawnSync(process.execPath, ["node_modules/wrangler/bin/wrangler.js", ...args], { stdio: input ? ["pipe", "inherit", "inherit"] : "inherit", input, env: { ...env, WRANGLER_SEND_METRICS: "false" } });

  if (r.error || r.status !== 0) throw Error("Wrangler fehlgeschlagen: " + args.slice(0, 3).join(" "));
};
async function api(path, method = "GET", data, mayMiss = false) {

  const r = await fetch("https://api.cloudflare.com/client/v4/accounts/" + account + path, { method, headers: { Authorization: "Bearer " + env.CLOUDFLARE_API_TOKEN, "Content-Type": "application/json" }, body: data ? JSON.stringify(data) : undefined });

  const j = await r.json();
  if (mayMiss && (r.status === 404 || j.errors?.some(e => e.code === 8000007))) return null;

  if (!r.ok || !j.success) throw Error("Cloudflare " + method + " " + path + ": " + JSON.stringify(j.errors));

  return j.result;
}
function digest(password, salt) {

  const derived = pbkdf2Sync(password, Buffer.from(salt, "hex"), 600000, 32, "sha256");

  return salt + "." + createHash("sha256").update(derived).digest("hex");
}
worker.name = name + "-api";
pages.name = name;
pages.services[0].service = worker.name;
worker.d1_databases[0].database_name = name + "-db";
if (!local && env.CF_PAGES_BRANCH !== "main") {
  console.log("Vorschau gebaut. Das Live-Backend wird nur aus main bereitgestellt.");
  process.exit(0);
}
if (!local) {

  const errors = [];
  if (!account) errors.push("CLOUDFLARE_ACCOUNT_ID fehlt.");
  else if (!/^[a-f0-9]{32}$/i.test(account)) errors.push("CLOUDFLARE_ACCOUNT_ID muss aus genau 32 Hex-Zeichen bestehen.");
  if (!env.CLOUDFLARE_API_TOKEN?.trim()) errors.push("CLOUDFLARE_API_TOKEN fehlt.");
  if (!env.QUIZ_ADMIN_PASSWORD) errors.push("QUIZ_ADMIN_PASSWORD fehlt.");
  else if (env.QUIZ_ADMIN_PASSWORD.length < 12) errors.push("QUIZ_ADMIN_PASSWORD muss mindestens 12 Zeichen haben.");
  if (errors.length) throw Error("Pages / Production: " + errors.join(" "));

  let db = (await api("/d1/database?name=" + name + "-db")).find(d => d.name === name + "-db");

  if (!db) db = await api("/d1/database", "POST", { name: name + "-db" });

  worker.d1_databases[0].database_id = db.uuid;


}
if (local) await writeFile("wrangler.local.json", JSON.stringify(pages, null, 2));
await writeFile("worker/wrangler.json", JSON.stringify(worker, null, 2));
const config = ["--config", "worker/wrangler.json"];
if (local) {

  let exists = true;
  try {
    await access("worker/.dev.vars");
  } catch {
    exists = false;
  }

  if (!exists) {

    const password = env.QUIZ_ADMIN_PASSWORD || randomBytes(12).toString("base64url");

    await writeFile("worker/.dev.vars", "ADMIN_HASH=" + digest(password, randomBytes(16).toString("hex")) + "\n", { mode: 0o600 });

    if (!env.QUIZ_ADMIN_PASSWORD) console.log("Dein einmalig angezeigtes lokales Admin-Passwort: " + password);

  }

  wrangler(["d1", "migrations", "apply", "DB", "--local", ...config]);
  console.log("In zwei Terminals npm run dev:api und npm run dev:web starten.");
} else {

  wrangler(["d1", "migrations", "apply", "DB", "--remote", ...config]);

  wrangler(["deploy", ...config]);

  const salt = createHash("sha256").update(account + "/" + name + "/admin-v1").digest("hex").slice(0, 32);

  wrangler(["secret", "bulk", ...config], JSON.stringify({ ADMIN_HASH: digest(env.QUIZ_ADMIN_PASSWORD, salt) }));

  console.log("Backend bereit. Pages-Service-Binding QUIZ_API mit " + worker.name + " verbinden.");
}
