# Generalprobe vor dem Quizabend

## Automatisierte Prüfungen

`npm test` führt ohne Cloudflare-Konto Regel- und HTTP-Integrationstests gegen eine echte lokale SQLite-Datenbank aus. Die Tests laden beide Migrationen und nutzen denselben API-Router, dieselbe Raumklasse und dieselben SQL-Buchungen wie der Worker. Der Testadapter ersetzt die Cloudflare-Bindings.

`npm run build` prüft die TypeScript-Typen und erstellt mit Vite und Tailwind das Produktions-Frontend. Der Pages-Build führt die Regeltests und den Frontend-Build aus. Für einen zusätzlichen lokalen Integrationstest gibt es einen WebSocket-Test mit zwei Wrangler-Prozessen.

Wenn beide lokalen Entwicklungsserver laufen, kannst du den WebSocket-Test auch mit `node scripts/smoke.mjs` aufrufen. Setze dazu `QUIZ_ADMIN_PASSWORD` für diesen Prozess auf dein lokales Admin-Passwort.

## Manuelle Generalprobe

Nimm einen Laptop für die Regie, einen Fernseher oder ein zweites Browserfenster und zwei Handys. Für ein zusätzliches Testprofil auf demselben Gerät eignet sich ein privates Fenster.

| Prüfung | Durchführung | Erwartung |
| --- | --- | --- |
| Anmeldung und Auswahl | /admin öffnen, falsches und danach richtiges Passwort testen. | Nur das richtige Passwort öffnet Regieplatz und Katalog. |
| Pool und Quiz | Testfrage mit vier Optionen anlegen, suchen, filtern, duplizieren, einem neuen Quiz hinzufügen. Quiz duplizieren und Einstellungen ändern. | Zwei unabhängige Quizze. Eine gemeinsame Poolfrage kann in beiden vorkommen. Archivieren blendet Einträge aus der aktiven Liste aus. |
| QR und Raumcode | TV öffnen. Handy A scannt den QR-Code, Handy B tippt auf der Startseite den Raumcode ein. Denselben Namen verwenden. | Beide gelangen in denselben Raum, der zweite Name bekommt eine Nummer. TV und Regie sehen beide. |
| Einzelrunde | Frage öffnen, dann Countdown starten, auf Handy A richtig und auf Handy B falsch antworten. | Abgabe ist erst im Countdown möglich. Beide Handys bestätigen ihren Tipp. In der Regie erscheinen die konkreten Antworten. |
| Timer | In einer neuen Frage nach einem Teil der Zeit pausieren, warten, fortsetzen und fünf Sekunden kürzen. | Pause stoppt die Zeit auf allen Geräten und blockiert Eingaben. Nach dem Fortsetzen läuft die verbleibende Zeit. Nach Ablauf werden keine Tipps mehr angenommen. |
| 50:50 | Vor der Abgabe den Joker antippen, einmal abbrechen, danach bestätigen. | Abbruch verbraucht keinen Joker. Nach Bestätigung bleiben die richtige und eine falsche Option, Fernseher und Regie melden den Einsatz. |
| Punktebonus | Bei einer 200-Punkte-Frage ×2 aktivieren, richtig antworten, schließen und auflösen. In einem neuen Spiel dasselbe falsch beantworten. | 400 Punkte beim richtigen Tipp, null beim falschen. Bonus jeweils verbraucht. Mit ×3 gibt es 600 Punkte. |
| Teamkonkurrenz | Zwei Handys demselben Team zuordnen. Joker auf einem Handy einsetzen und fast gleichzeitig verschiedene Antworten auswählen. | Jokerbestand und 50:50-Ausblendung sind gemeinsam. Genau eine Teamantwort gewinnt. Beide Geräte zeigen dieselbe Bestätigung. |
| Wiederverbindung | Nach einem gespeicherten Tipp WLAN kurz aus- und einschalten. Seite im selben Browser neu laden. | Während des Abbruchs erscheint der Verbindungsstatus. Name, Team, Tipp und Joker bleiben erhalten. Kein zweiter Tipp möglich. |
| Später Beitritt | Bei einem Quiz „Zunächst zuschauen“ konfigurieren, während einer Frage mit einem weiteren Gerät beitreten. | Zuschauer sieht die Frage und kann nach Freigabe durch die Regie in einer folgenden Antwortphase mitspielen. |
| TV-Freigabe | In der Regie die Freigabe aus- und einschalten. TV-Link erneut öffnen. | Entzug beendet den TV-Zugriff. Nach Freigabe lädt der Link den Stand wieder. |
| Punktebuchung | In der Regie +100 und danach −100 mit Begründung buchen. Aufdecken doppelt versuchen. | Korrekturen gleichen sich aus, die Frage wird genau einmal gewertet. |
| Finale | Nach einer Auflösung beenden. Endscreen prüfen, Regie und TV neu laden. Noch einmal mit derselben Gruppe starten. | Rang, Treffer, Fehler, beste Einzelleistung und Jokerstatistik bleiben im Ergebnis. Im neuen Durchlauf beginnen die bisherigen Spielenden wieder bei null. |
| Kleine und große Displays | Handy hoch und quer halten, TV in Vollbild schalten und eine lange Frage aufrufen. | Die Antwortflächen bleiben erreichbar, die Lösung und Rangliste lesbar. |

