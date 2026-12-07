# Schnittstellen und Spielzustand

Alle Pfade beginnen mit `/api`. Nutzdaten und Fehler sind JSON. Mutationen mit Nutzdaten verwenden `Content-Type: application/json`. Der Browser sendet das HttpOnly-Cookie für denselben Ursprung mit. Ein Fehler enthält `{"error":"Hinweis für die Oberfläche"}`. Typische Statuscodes sind 400 bei ungültigen Eingaben, 401 bei fehlender Sitzung, 403 bei fehlender Freigabe, 404 bei unbekanntem Raum und 409 bei einer bereits erledigten oder inzwischen unzulässigen Aktion.

## Zugang und Katalog

| Methode und Pfad | Verfügbar für | Zweck |
| --- | --- | --- |
| GET /login | Alle | Salz und Iterationen für die Passwortableitung. |
| POST /login | Alle | Erwartet `proof` als Hexstring und setzt bei Erfolg die achtstündige Admin-Sitzung. |
| POST /logout | Browser | Leert das Admin-Cookie. |
| GET /catalog | Admin | Fragen, Kategorien, Quizze und die letzten 30 Räume und Ergebnisse. |
| POST /questions · PUT /questions/{id} | Admin | Anlegen oder ändern. Felder sind text, category, difficulty (1–4), points, options (vier Texte), correct (0–3) und explanation. |
| POST /quizzes · PUT /quizzes/{id} | Admin | Anlegen oder ändern. Erwartet title, ids (geordnete Fragen-IDs) und settings. |
| PATCH /questions/{id} · PATCH /quizzes/{id} | Admin | Archivstatus mit einem booleschen Feld archived setzen. |
| DELETE /questions/{id} · DELETE /quizzes/{id} | Admin | Löschen. Für die Löschung einer verwendeten Frage müssen ihre Quizzuordnungen zuerst entfernt werden. |
| POST /categories · DELETE /categories | Admin | Kategorie anlegen, umbenennen oder zusammenführen (old, name). Löschung (old) nur bei leerer Kategorie. |
| POST /rooms | Admin | Mit `{"quiz":"premiere"}` einen neuen Raum öffnen. Antwort enthält den Raumcode. |
| GET /results/{run} | Admin | Archivierte Rangliste und Punkteprotokoll eines Durchlaufs. |

Beim Duplizieren lädt der Editor die vorhandenen Werte und speichert über POST eine neue ID. Änderungen an einem Fragenpool-Eintrag erscheinen automatisch in verbundenen Quizzen. Ein bereits geöffneter Spielraum verwendet seinen eingefrorenen Fragensatz.

## Raum

Die folgenden Pfade hängen an `/rooms/{code}`. Beispiele verwenden `ABC234` als Raumcode. Eine Raumsitzung ist an genau diesen Code gebunden.

| Methode und Pfad | Nutzdaten | Ergebnis |
| --- | --- | --- |
| GET /info | — | Titel, Modus, Phase, Teamliste und Teilnahme dieses Browsers. |
| POST /join | name, optional team | Spieler-ID als signiertes, sieben Tage gültiges Sitzungscookie. Doppelte Namen bekommen einen Suffix. |
| GET /state?role=player | Spielercookie | Rolle, Stand, Frage, eigener Sitz, bestätigte Antwort, ausgeblendete Optionen. |
| GET /state?role=admin | Admin-Cookie | Zusätzlich die Lösung, die Spielerzuordnungen und eingegangene Antworten. |
| GET /state?role=tv | TV-Freigabe und Raumcode | Öffentlicher Spielstand. Die Lösung erscheint nach der Auflösung. |
| GET /live?role=player bzw. tv oder admin | WebSocket-Upgrade | Sofort ein vollständiger, rollenspezifischer Snapshot und weitere Snapshots bei Änderungen. |
| POST /play | action, run, round und choice oder type | Antwort (answer) oder Joker (joker, Typ half/boost) im eigenen Namen bzw. Team. |
| POST /control | action, run, stage, requestId und Aktionsdaten | Moderationsbefehl. Eine bereits verarbeitete requestId wird bestätigt, ohne erneut zu buchen. |

**Verbindungsablauf.** Zustandsabruf, WebSocket-Upgrade, initialer Snapshot. Bei einem Abbruch versucht der Client mit wachsendem Abstand bis rund zehn Sekunden die Verbindung wieder aufzubauen. Run, Rundennummer und die aufsteigende Sequenznummer schützen gegen überholte Eingaben und Zustände. Ein erfolgreich gespeicherter Teamtipp blockiert weitere Antworten desselben Teams. Beim Verlust einer HTTP-Antwort kann der Browser die Bestätigung aus dem gespeicherten Stand lesen.

**Nachrichtenformat.** Live-Ereignisse werden als JSON-Snapshots zusammengefasst. Sie enthalten phase, seq, stage, run, round, total, deadline, now, question, standings und news. Nur der Admin erhält das Feld answers. Der persönliche Snapshot enthält die eigene bestätigte Antwort unter choice. Der Server sendet Updates zur Abgabe nur an die Spielleitung und das antwortende Team bzw. die antwortende Person. Lobby, Timer-Steuerung, Auflösung, Punkteänderung, Joker, Spielende und Neustart werden an die betroffenen Raumansichten gesendet. Clientbefehle laufen über die authentifizierten HTTP-Endpunkte. Eingehende WebSocket-Befehle werden zurückgewiesen. Beim Verbindungsaufbau und beim Senden privater Daten prüft der Server die Sitzungsberechtigung bzw. Sitzungsdauer.

## Moderation

| Aktion | Felder und Wirkung |
| --- | --- |
| next | Erste bzw. nächste Frage öffnen. Die Frage ist sichtbar, die Antwortzeit beginnt mit start. |
| start, pause, resume, shorten, close | Startzeit festlegen, Restzeit einfrieren, fortsetzen, um fünf Sekunden verkürzen oder Antwortabgabe schließen. |
| reveal | Nach dem Schließen die Lösung und Erklärung zeigen, richtige Antworten werten und Punkte protokollieren. |
| team | name, color als Hexfarbe, emoji. Ohne actor entsteht in der Lobby ein Team, mit actor wird dieses Team geändert. |
| assign | player und im Teammodus actor. In Lobby, vor dem Timer oder zwischen Fragen einteilen bzw. Zuschauer freischalten. |
| score | actor, delta und reason. Manuelle Korrektur mit Protokolleintrag. |
| jokerReset | actor. Stellt die freigegebenen Joker wieder her. |
| tv | enabled. Schaltet die TV-Freigabe des Raums um. |
| finish | Beendet den Durchlauf und speichert Ergebnisse und Statistiken. Offene Fragen werden dabei nicht gewertet. |
| restart | Setzt die Runde im selben Raum zurück, übernimmt die Gruppe und vergibt eine neue run-ID. Bereits abgeschlossene Endstände bleiben abrufbar. |

## Identität, Zeit und Speicherung

Der Browser leitet beim Login mit PBKDF2-SHA256, 600.000 Iterationen und Installationssalz einen Schlüssel aus dem Passwort ab. Der Server vergleicht dessen SHA-256-Prüfwert mit dem Worker-Secret. Die Übertragung erfolgt produktiv über HTTPS. Der Prüfwert wird weder in D1 noch im Frontend-Bundle gespeichert. Eine Passwortänderung im Cloudflare-Secret QUIZ_ADMIN_PASSWORD mit anschließendem Deployment wechselt auch den Sitzungsschlüssel. Bereits offene Ansichten sollten bei einem Passwortwechsel geschlossen werden.

Die Spielleitung und die einzelnen Räume nutzen getrennte signierte Cookies. Die Regie darf den öffentlichen Raumschlüssel weitergeben. Er ermöglicht Beitritt und die freigegebene TV-Ansicht. Pro Frage prüft das Durable Object die Serverzeit, den gespeicherten Zustand, die Frage und die Identität des Antwortenden. Die maßgebliche Frist ist `jetzt < deadline`. Eine abgelaufene Frage kann der Admin anschließend schließen und aufdecken.

D1 speichert den Fragenpool relational. game_rooms und game_state halten den eingefrorenen Fragenstapel und den aktuellen Raumstand. Antworten sind eindeutig pro (run, round, actor). Im Teammodus bezeichnet actor das Team. score_events ist das Punktejournal, joker_events protokolliert Einsätze, Abschluss und Rücksetzungen. Der Endstand liegt als dauerhafter Snapshot in game_results. Die Datenbanktabellen stehen vollständig in `worker/migrations/0001_schema.sql`.

