# server/ – optionale Online-Funktionen (Phase 6/7) – NICHT IMPLEMENTIERT

Dieses Verzeichnis ist bewusst leer. Der MVP läuft vollständig lokal (ADR-0002).
Online-Funktionen werden erst nach gesonderter Freigabe und nach Abschluss der folgenden Prüfungen umgesetzt.

## Voraussetzungen vor Beginn

- [ ] DSGVO-Prüfung (Art. 9: besondere Kategorien), Datenschutz-Folgenabschätzung, Verarbeitungsverzeichnis
- [ ] Altersverifikation und Jugendschutzkonzept
- [ ] Moderations- und Missbrauchskonzept (Melden, Blockieren, Belästigungsschutz, keine intimen Bilder)
- [ ] Sicherheitskonzept (Bedrohungsmodell, Pentest-Plan)
- [ ] Eigenes ADR (Architektur, Hosting im EWR, Datenmodell, Aufbewahrung)

## Vorgesehene Architektur (Vorschlag)

- PostgreSQL, Authentifizierung (passwortlos/WebAuthn bevorzugt), API mit Zugriffskontrolle **pro Objekt**
- Rate Limits, Audit-Log für administrative Aktionen, keine Messwerte in Logs/URLs
- Wiederverwendung der Domäne (`domain/competition`, `domain/measurement`) serverseitig
- Nur ausdrücklich freigegebene Einzelwerte werden übertragen (wie im lokalen Dateiaustausch)
- Tests: Autorisierungs- und Missbrauchstests zusätzlich zu Unit-/E2E-Tests
