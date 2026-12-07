# Quizbühne

Ein privater Live-Quizabend mit Regieplatz, Punktewand und Handy-Controllern. Die erste Version enthält 50 deutsche Textfragen in neun Kategorien, eine Zehn-Fragen-Premiere und einen Abend mit allen 50 Fragen. Einzelpersonen und Teams können 50:50 und einen Punktebonus einsetzen.

## In Cloudflare mit GitHub verbinden

1. ZIP entpacken und den Inhalt ins Hauptverzeichnis eines GitHub-Repositorys auf Branch **main** laden. Beim Aktualisieren eines vorhandenen Repositorys die frühere Datei **.github/workflows/deploy.yml** entfernen, damit nur Cloudflare veröffentlicht.
2. Unter **Workers & Pages → Create application → Pages → Connect to Git** das Repository auswählen. Produktionsbranch **main**, Framework **None**, Build-Befehl **npm run build:pages**, Ausgabeordner **dist**, Stammverzeichnis leer lassen.
3. Unter **Environment variables** beim Einrichten oder später unter **Settings → Variables and Secrets → Production** die folgenden drei Werte eintragen. Nach Änderungen erneut deployen.

| Variable | Wert |
| --- | --- |
| CLOUDFLARE_ACCOUNT_ID | Die 32-stellige Account-ID des Zielkontos. |
| CLOUDFLARE_API_TOKEN | Als Secret verschlüsseln. Kontoweiter Token für das Zielkonto mit Workers Admin (ältere Oberfläche Workers Scripts – Edit) und D1 – Edit. Damit richtet der Build den privaten API-Worker und die Datenbank ein. |
| QUIZ_ADMIN_PASSWORD | Als Secret verschlüsseln. Eigenes Admin-Passwort mit mindestens zwölf Zeichen. |

4. **Save and Deploy** anklicken. Cloudflare testet und baut das Frontend. Der Produktionsbuild erstellt bzw. aktualisiert den Worker **quizbuehne-api** und die D1-Datenbank **quizbuehne-db** einschließlich Migrationen und Beispielfragen.
5. Nach dem ersten erfolgreichen Build im **Pages-Projekt → Settings → Bindings → Add → Service binding** für **Production** den Variablennamen **QUIZ_API** und als Service **quizbuehne-api** auswählen. Speichern und unter **Deployments → Retry deployment** erneut bereitstellen. Diese Verbindung ist einmalig nötig.
6. Die Pages-Adresse mit **/admin** öffnen, anmelden und bei **Premiere** einen Raum öffnen. **TV öffnen** zeigt den QR-Code für die Handys.

**Vorhandene Installation aus Version 1.0:** Wenn du deren Daten weiterverwenden möchtest, setze vor dem ersten Build zusätzlich **APP_NAME** auf den bisherigen Ressourcennamen ohne die Endung **-db**. Wähle bei Schritt 5 dann den entsprechend benannten Worker. Für ein bisheriges Direct-Upload-Projekt lege ein neues Git-verbundenes Pages-Projekt an.

Weitere Pushes auf main lösen den Build in Cloudflare aus. Die Backend-Zugangsdaten gehören nur in die Produktionsumgebung. Vorschau-Branches veröffentlichen das Live-Backend nicht.

## Drei Ansichten

| Adresse relativ zur Pages-Domain | Bedienung |
| --- | --- |
| `/` oder `/?room=ABC234` | Raumcode eingeben oder QR-Code scannen, Namen und ggf. Team wählen. Antworten werden direkt bestätigt. Im selben Browser bleibt die Teilnahme nach einem Neuladen erhalten. |
| `/admin` | Frage oder Quiz erstellen, bearbeiten, duplizieren, archivieren und löschen. Kategorien verwalten, Fragen filtern, Fragenreihenfolge festlegen und Joker konfigurieren. Unter „Räume & Ergebnisse“ eine bestehende Regie oder ihre Auswertung öffnen. |
| `/admin/ABC234` | Raum moderieren, Spieler und eingehende Antworten sehen, Teams und Punkte verwalten, Countdown steuern und Einladungslinks kopieren. |
| `/tv` oder `/tv/ABC234` | QR-Code in der Lobby, danach Frage, Countdown, Joker-Ereignisse und Rangliste. Der Vollbildknopf benötigt eine Benutzeraktion am Fernseher. Am Ende erscheinen Podium und Statistik. |

**Teamspiel testen.** Dupliziere die Premiere, stelle den Modus auf **Teamspiel** und speichere das Quiz. Öffne einen Spielraum, lege unter **Teams verwalten** Name, Farbe und Symbol fest und lade dann die Handys ein. Das erste Teammitglied, dessen Antwort beim Server eintrifft, legt die Teamantwort fest. Die Bestätigung erscheint auch bei den anderen Mitgliedern.

**Regeln dieser Version.** Pro Raum können bis zu 32 Handys in bis zu 12 Teams mitspielen, pro Quiz 1–50 Fragen. Standardmäßig gibt es einen 50:50- und einen ×2-Joker. Jeder Typ lässt sich einzeln deaktivieren, der Bonus auf ×3 umstellen. Der Bonus gilt für die aktuelle Frage. Bei falscher oder fehlender Antwort verfällt er. Das Ablaufdatum des Countdowns schließt die Annahme von Antworten automatisch. Die Auflösung und Punktevergabe löst die Spielleitung aus. Punktegleichstand ergibt denselben Rang. Eine manuelle Korrektur braucht eine Begründung. Die höchste Einzelleistung bezieht sich auf regulär gewonnene Fragepunkte.

## Lokal mit Wrangler entwickeln

Voraussetzung ist Node.js 22.13 oder neuer mit npm. Öffne das Terminal im Projektordner.

~~~sh
npm install
npm test
npm run build
npm run setup:local
~~~

Das Setup legt lokale Konfigurationen an, migriert die lokale Datenbank und zeigt beim ersten Start ein zufälliges Admin-Passwort an. Alternativ kannst du vor dem Setup die Umgebungsvariable `QUIZ_ADMIN_PASSWORD` auf dein gewünschtes Passwort setzen. Lokale Secrets liegen in `worker/.dev.vars`. Um das lokale Passwort neu zu erstellen, kannst du diese Datei entfernen und das Setup erneut ausführen.

Öffne zwei Terminals im selben Projektordner.

| Terminal | Befehl | Zweck |
| --- | --- | --- |
| 1 | `npm run dev:api` | API, Durable Objects und die lokale D1 unter Wrangler starten. |
| 2 | `npm run dev:web` | Gebaute React-App und Pages-Function mit Service-Binding starten. |

Öffne **http://localhost:8788/admin** im Browser. Nutze ein privates Fenster oder ein getrenntes Browserprofil für einen zweiten Spieler. Nach Frontend-Änderungen führe `npm run build` erneut aus. Für den Test mit echten Handys ist die veröffentlichte HTTPS-Adresse am einfachsten. Der Login benötigt Web Crypto. Im lokalen Test funktioniert das auf localhost.

## Architektur und Code

~~~mermaid
flowchart TD
  Repo["GitHub-Repository"] --> CI["Cloudflare Pages Build"]
  CI --> Pages["Cloudflare Pages: React, Vite, TypeScript und Tailwind"]
  CI --> API["Privater API-Worker"]
  CI --> DB["D1 mit Migrationen"]
  Geräte["Admin, Fernseher und Handys"] --> Pages
  Pages -->|"Pages Function und Service-Binding"| API
  API -->|"Katalog und Zugang"| DB
  API --> Raum["SQLite-backed Durable Object je Raum"]
  Raum -->|"Spielstand und Ereignisse"| DB
  Raum -->|"WebSocket über dieselbe Pages-Adresse"| Geräte
~~~

| Projektpfad | Inhalt |
| --- | --- |
| `src/entry.tsx`, `src/admin.tsx`, `src/editors.tsx` | Beitritt, Regieplatz, Quiz- und Frageneditor |
| `src/live.tsx`, `src/moderation.tsx`, `src/ui.tsx`, `src/net.ts` | Handy-/TV-Oberflächen, Spielsteuerung, QR-Code, Countdown, Verbindung und Wiederaufbau |
| `functions/api/[[path]].js` | Leitet API und WebSocket-Upgrades über ein privates Service-Binding weiter. Statische Dateien werden direkt von Pages geliefert. |
| `worker/index.js`, `auth.js`, `catalog.js` | API-Zugang, signierte Sitzungen, Fragenpool, Quizverwaltung und Raumerstellung |
| `worker/room.js`, `game.js`, `storage.js` | Serielle Raumänderungen, Spielregeln, rollenbezogene Live-Daten und transaktionale Speicherung |
| `worker/migrations/0001_schema.sql` | D1-Schema einschließlich Zuordnungen, Antworten, Jokerbestand, Jokerereignissen, Punktekonto und Ergebnissen |
| `worker/migrations/0002_premiere.sql` | 20 leichte, 15 mittlere, 10 schwere und 5 sehr schwere Originalfragen sowie beide Spielvorlagen |
| `wrangler.base.json`, `worker/wrangler.base.json` | Ausgangskonfigurationen für Pages, Worker, SQLite-Durable-Objects und D1 |
| `scripts/setup.mjs` | Erstinstallation, lokale Konfiguration, Migrationen, Passwort und automatisches Deployment |
| `tests/`, `scripts/smoke.mjs`, `TESTPLAN.md` | Automatisierte Regel- und API-Tests, echter lokaler WebSocket-Test und manuelle Generalprobe |
| `API.md` | Endpunkte, Ereignisse, Rollen, Spielphasen und gespeicherte Daten |

**Speicherung.** Ein Raum bekommt beim Öffnen eine Kopie der Fragen und Antwortreihenfolge. Laufende und frühere Spiele bleiben dadurch von späteren Änderungen am Pool unabhängig. D1 ist die dauerhafte Quelle für den Spielstand. Das Durable Object koordiniert die Aktionen eines Raums und nutzt WebSocket-Hibernation. Zusammengehörende Buchungen, Antwort und neuer Spielstand werden pro Aktion in einem D1-Batch übernommen. Ein neuer Durchlauf im selben Raum erhält eine neue Spiel-ID.

**Betrieb im Free-Tarif.** Geplant sind private Quizabende. Im Workers-Free-Tarif gelten u. a. 100.000 Requests pro Tag und 10 ms CPU pro Aufruf. D1 bietet kontoweit 5 GB Speicher, fünf Millionen gelesene und 100.000 geschriebene Zeilen täglich. Für Durable Objects verwendet das Projekt `new_sqlite_classes`. Die Geräte berechnen den Countdown aus der Serverzeit. Bei Antworten erhalten nur Regie und betroffene Mitspielende ein Update. WebSockets senden keine sekündlichen Ticks. Cloudflare bewertet eingehende DO-WebSocket-Nachrichten für die Request-Abrechnung im Verhältnis 20:1. Ausgehende Nachrichten werden dafür nicht berechnet. Die HTTP-Spielaktionen zählen als Requests, Indizes und Ereignisprotokolle tragen zum D1-Verbrauch bei. Die tatsächliche Auslastung siehst du im Cloudflare-Dashboard. Der Installer bucht keinen Tarif.

**Fehlersuche.** Bei 403 die Berechtigungen des Tokens und die Account-ID prüfen. Lädt das Frontend, aber die Anmeldung schlägt fehl, das Service-Binding QUIZ_API in Production kontrollieren und erneut deployen.
