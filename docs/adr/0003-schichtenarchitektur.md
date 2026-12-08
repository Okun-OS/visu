# ADR-0003: Schichtenarchitektur mit reiner Domäne

**Status:** akzeptiert · **Datum:** 2026-12-08

## Kontext
Das Briefing verlangt, UI, Domänenlogik, Rendering, Persistenz und Statistik zu entkoppeln.
Die Anwendung soll langfristig wartbar sein, und spätere Online-Funktionen sollen dieselbe Logik nutzen.

## Entscheidung
- `domain/` ist reines TypeScript ohne React-, DOM-, Three.js- oder Dexie-Importe.
  Diese Regel wird durch einen Test (`tests/unit/architecture.test.ts`) erzwungen.
- `rendering/geometry/` erzeugt Netze als Zahlen-Arrays und ist ebenfalls frei von Three.js.
- `storage/` kapselt Dexie. UI-Code greift über Repository-Funktionen zu, nie direkt auf Tabellen.
- `state/` enthält Zustand-Stores (Editor mit Undo/Redo, Einstellungen).
- Validierung erfolgt an den Systemgrenzen (Eingabe, Import) mit Zod.

## Konsequenzen
- Die Domänenlogik läuft in Node, im Browser und künftig auf dem Server.
- Die Geometrie lässt sich ohne GPU auf Maßtreue testen.
- Etwas mehr Code durch die Abbildung zwischen Schichten.
