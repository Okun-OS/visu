# ADR-0002: Statischer Export, local-first, keine Telemetrie

**Status:** akzeptiert · **Datum:** 2026-12-08

## Kontext
Die Daten sind hochsensibel (intime Körpermaße). Das Briefing verlangt lokale Speicherung,
keine verpflichtende Registrierung, kein Tracking und keine automatischen Uploads.
Online-Funktionen folgen erst später nach Datenschutzprüfung.

## Entscheidung
- Next.js mit `output: 'export'`: Die App ist eine reine Sammlung statischer Dateien.
  Es gibt keinen Server, der Messwerte empfangen könnte.
- Alle Daten liegen in IndexedDB im Browser des Nutzers.
- Keine Analyse- oder Tracking-Dienste, keine externen Fonts, keine CDNs. Zur Laufzeit gibt es
  **keine** Netzwerkanfragen außer dem Laden der eigenen App-Dateien.
- Messwerte erscheinen nie in URLs (keine Query-Parameter mit Maßen) und nie in Logs (`no-console`-Regel).
- PWA mit eigenem Service Worker (Cache der App-Dateien) für Offline-Betrieb.

## Konsequenzen
- Hosting auf beliebigem statischem Webspace oder lokal möglich.
- Keine geräteübergreifende Synchronisation: Austausch nur über bewusst ausgelöste Exportdateien.
- Next-Funktionen, die einen Server brauchen (Route Handlers mit Laufzeitlogik, Bildoptimierung), entfallen.
- Phase 6 (Online) braucht einen separaten Server unter `server/` und ein eigenes ADR.
