# ADR-0006: IndexedDB (Dexie), Migrationen, verschlüsselter Export

**Status:** akzeptiert · **Datum:** 2026-12-08

## Entscheidung
- Dexie 4 als Wrapper für IndexedDB. Tabellen: `profiles`, `comparisons`, `calibrations`,
  `competitions`, `entries`, `history`, `settings`; ab Schema-Version 2 zusätzlich `syncLog` (Änderungsprotokoll der
  verschlüsselten Synchronisation, ADR-0020).
- Jedes Dokument trägt `schemaVersion`. Import-Dateien werden über eine Migrationskette
  (`storage/migrations.ts`) auf die aktuelle Version gebracht und danach mit Zod validiert.
- Exportformat: JSON mit Kopf `{ format: 'visu-export', formatVersion, exportedAt, kind }`.
- Optionaler verschlüsselter Export: AES-256-GCM mit einem Schlüssel aus dem Passwort
  (PBKDF2-SHA-256, 600 000 Iterationen, 16-Byte-Salt, 12-Byte-IV) über die Web Crypto API.
  Damit gibt es keine Kryptografie-Eigenbauten und keine zusätzliche Abhängigkeit.
- „Alles löschen“ entfernt die gesamte Datenbank und lokale Einstellungen.

## Konsequenzen
- **Grenze**: Die lokale Datenbank selbst ist nicht verschlüsselt. Wer Zugriff auf das Browserprofil hat,
  kann die Daten lesen. Das wird in den Einstellungen und in `docs/datenschutz.md` offen erklärt.
- Passwortverlust bedeutet, dass ein verschlüsselter Export nicht wiederherstellbar ist. Das ist gewollt.
