# ADR-0009: Lokale Wettbewerbs-Engine mit Dateiaustausch

**Status:** akzeptiert · **Datum:** 2026-12-08

## Kontext
Wettbewerbe sollen freiwillig, privat und ohne Online-Infrastruktur funktionieren.
Öffentliche Wettbewerbe erfordern zuerst eine Prüfung von Datenschutz und Moderation.

## Entscheidung
- Die Engine (`domain/competition/`) ist rein funktional: Konfiguration, Teilnahmeprüfung, Ranglistenberechnung.
- Gleichstand: Standard ist der **gleiche Rang** (Standard-Wettbewerbsrangfolge „1-2-2-4“). Optional gibt es dichte Rangfolge
  („1-2-2-3“) oder „früherer Eintrag gewinnt“. Die Sortierung ist deterministisch (Wert → Regel → ID).
- Zurückgezogene Einträge verschwinden sofort aus der aktiven Rangliste.
- Einladungscodes sind zufällig (Web Crypto) und widerrufbar. Einträge mit widerrufenem Code werden abgelehnt.
- Austausch ohne Server über Dateien: Der Veranstalter exportiert ein Wettbewerbs-Paket, Teilnehmende exportieren
  eine Teilnahme-Datei mit genau **einem** freigegebenen Wert und dem Zeitpunkt der Einwilligung. Profile werden nie übertragen.
- Alle Werte sind als „unverifizierte Selbstauskunft“ oder „synthetisch“ markiert. Es gibt keine Fotoverifizierung.
- Ranglisten zeigen sachlich Rang und Wert, ohne wertende Sprache.

## Konsequenzen
- Private Wettbewerbe funktionieren sofort und offline.
- Ein späterer Online-Modus (Phase 6) kann dieselbe Engine serverseitig nutzen.
- Formate (K.-o.-Duelle, Schätz-Duell), Ziel „Körpergröße“, Größenklassen, Team-Wertung und Aufstellung ergänzt
  [ADR-0017](0017-wettbewerbsformate.md) – abwärtskompatibel, ohne neue Schema-Version.
