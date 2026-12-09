# Implementierungsplan – Visu (Arbeitstitel)

Stand: 2026-12-08 · Grundlage: `THE_VISUALISER_CLAUDE_CODE.md` (Briefing des Auftraggebers)

Dieses Dokument beschreibt, **wie** das Briefing umgesetzt wird. Es enthält
Architektur, Module, Datenmodell, Messlogik, Teststrategie und die Reihenfolge
der Phasen. Was tatsächlich umgesetzt und getestet ist, steht in
[`TASKS.md`](../TASKS.md) und im [`CHANGELOG`](../CHANGELOG.md).

> **Abgrenzung zum historischen Vorbild.** Die frühere Website
> thevisualiser.net dient nur als Inspiration. Ihre Oberfläche, Formeln und
> Regler sind nicht dokumentiert und werden **nicht** nachgebaut. Name,
> Marke, Code und Assets werden nicht übernommen. Alle Funktionen hier sind
> eigenständige Neukonzeptionen (siehe [ADR-0001](adr/0001-eigenstaendiges-produkt.md)).

---

## 1. Ziele und Nicht-Ziele

**Ziele (MVP, Phasen 1–5)**

1. Maßgetreue, nicht wertende, synthetische anatomische Visualisierung für Erwachsene.
2. Exakte Messlogik: interne Speicherung in Millimetern, verlustfreier Einheitenwechsel,
   dokumentierte Messprotokolle, keine stillen Korrekturen.
3. Vergleich mehrerer Modelle mit identischer Skalierung und Referenzobjekten.
4. Statistik nur auf Basis belegter, zitierter Referenzdaten – Simulationen klar getrennt.
5. Lokale Wettbewerbe (Ranglisten) ohne Server, mit Einwilligung und Rückzug.
6. Datenschutz durch Architektur: lokal, offline, kein Tracking, keine Uploads.
7. Hochwertige, barrierearme, responsive Oberfläche (Desktop/Mobile, Dark/Light).

**Nicht-Ziele (bewusst ausgeschlossen)**

- Keine Online-Community, kein Chat, keine Premium-Funktionen im MVP (Phasen 6/7 nur nach Freigabe).
- Keine echten intimen Fotos, keine Fotoverifizierung, keine Identitätsnachbildung.
- Keine medizinische Diagnose, keine Attraktivitäts- oder Wertaussage.
- Keine Ableitung von Genitalmaßen aus Körpergröße/Gewicht.

---

## 2. Architektur

Schichten mit Abhängigkeitsrichtung **nur nach innen** (siehe [ADR-0003](adr/0003-schichtenarchitektur.md)):

```
app/ (Routen, Seiten)  ──►  components/ (UI)  ──►  rendering/ (Three.js/R3F)
          │                        │                        │
          └────────────►  state/ (Zustand-Stores)  ◄────────┘
                                   │
                    storage/ (Dexie, Migration, Export) 
                                   │
                         domain/ (reines TypeScript)
```

- **`domain/`** – reine Funktionen und Typen ohne React, DOM oder Three.js:
  Einheiten, Messschema (Zod), Validierung, Protokolle, Ableitungen (Volumen,
  Verhältnisse), Vergleich, Statistik, Wettbewerbe, Kalibrierung.
  100 % in Node testbar.
- **`rendering/geometry/`** – erzeugt die anatomische Geometrie als **reine
  Zahlen-Arrays** (Positionen, Normalen, Indizes) ohne Three.js-Abhängigkeit.
  Dadurch lassen sich Maßtreue (Länge, Umfang, Sehne, Volumen) direkt am Netz
  testen.
- **`rendering/`** (Rest) – R3F-Komponenten: Viewer, Kameras, Maßlinien,
  Materialien, Referenzobjekte, Avatar.
- **`storage/`** – IndexedDB über Dexie: Tabellen, Schema-Versionen,
  Migrationen, Import/Export, verschlüsselter Export (Web Crypto).
- **`state/`** – Zustand-Stores für Editor (mit Undo/Redo), Einstellungen,
  Kalibrierung.
- **`components/`** – UI-Bausteine (eigenes kleines Designsystem, native
  Formularelemente für Barrierefreiheit).
- **`app/`** – Next.js App Router, statischer Export.
- **`server/`** – leer bis Phase 6 (nur README mit Anforderungen).

### Technologie (Versionen am 2026-12-08 geprüft)

| Bereich | Wahl | Version |
|---|---|---|
| Framework | Next.js (App Router, `output: 'export'`) | 16.5.1 |
| UI | React | 19.3.1 |
| Sprache | TypeScript strict (+ `noUncheckedIndexedAccess`) | 6.0.3 |
| 3D | three / @react-three/fiber / @react-three/drei | 0.187 / 9.8.2 / 10.7.9 |
| State | Zustand | 5.1.0 |
| Validierung | Zod | 4.6.7 |
| Persistenz | Dexie (IndexedDB) | 4.4.7 |
| Icons | lucide-react | 1.89.0 |
| Unit/Integration | Vitest (+ fake-indexeddb, jsdom) | 5.1.2 |
| E2E | Playwright (an vorinstallierten Browser angepasst) | 1.63.0 |
| Barrierefreiheit | @axe-core/playwright | 4.14.1 |
| Lint | ESLint 9 + eslint-config-next | 9.39.5 / 16.5.1 |

Begründungen: [ADR-0002](adr/0002-statischer-export-local-first.md) (statischer Export, local-first),
[ADR-0004](adr/0004-parametrische-geometrie.md) (Geometrie),
[ADR-0005](adr/0005-messlogik-und-einheiten.md) (Messlogik),
[ADR-0006](adr/0006-persistenz-und-verschluesselung.md) (Persistenz),
[ADR-0007](adr/0007-ui-designsystem.md) (UI),
[ADR-0008](adr/0008-statistik-und-referenzdaten.md) (Statistik),
[ADR-0009](adr/0009-wettbewerbs-engine.md) (Wettbewerbe).

TypeScript 7 (nativer Compiler) und ESLint 10 sind verfügbar, werden aber von
`eslint-config-next` bzw. dessen Plugins noch nicht unterstützt – daher TS 6.0.3 und ESLint 9.

---

## 3. Datenmodell (Schema-Version 1)

Alle Längen in **Millimetern** (Zahl, keine Rundung bei Speicherung).

```ts
Profile {
  id, alias, createdAt, updatedAt, schemaVersion,
  measurements: {
    lengthMm, circumferenceBaseMm?, circumferenceMidMm?, circumferenceDistalMm?,
    glansLengthMm?, glansCircumferenceMm?
  },
  shape: { glansShape, crossSectionRatio, curvatureDeg, curvatureDirectionDeg,
           circumcision, foreskinCoverage },
  measurementProtocol: { state, lengthReference, lengthPath, circumferencePosition, notes? },
  bodyParameters?: { heightMm?, weightKg?, build?, bodyFatPct?, muscleMassKg?,
                     shoulderWidthMm?, hipWidthMm?, legLengthMm?, pubicFatPadMm? },
  appearance: { skinTone, bodyHair },
  provenance: 'selfReported' | 'synthetic' | 'reference',
  favorite, tags
}
Comparison { id, name, profileIds, cameraMode, displayMode, layout, referenceObjectIds, calibrationId?, createdAt }
Calibration { id, pixelsPerMm, method, deviceContext{dpr, screenW, screenH, viewportScale}, timestamp }
ReferenceDataset { id, sourceUrl, citation, population, sampleSize, protocol, distribution, limitations, license, version, verification }
Competition { id, ownerId, title, metric, direction, unit, protocol, visibility, participantLimit,
              startAt, endAt, tiePolicy, status, inviteCodes[],
              format?, knockout?, guess?, heightClasses?, teams? }   // optional seit ADR-0017
Entry { id, competitionId, pseudonym, consentAt, submittedValue, provenance, submittedAt, withdrawnAt?, inviteCode?,
        bodyHeightMm?, team? }                                     // nur bei Bedarf und mit Freigabe (ADR-0017)
HistoryEvent { id, kind, refId, at }   // Verlauf (Profile geöffnet/verglichen)
```

Keine echten Namen, Geburtsdaten oder Fotos. Wettbewerbsdaten (`Entry`) sind
von Profilen getrennt; übertragen wird nur ein explizit freigegebener Einzelwert.

---

## 4. Messlogik (Kurzfassung, Details: [`docs/messprotokoll.md`](messprotokoll.md))

- 1 inch = 25,4 mm (exakt). Anzeige gerundet, Speicherung ungerundet → Roundtrip verlustfrei.
- **Länge**: Protokoll erfasst *Zustand* (erigiert / schlaff / gestreckt-schlaff),
  *Bezug* (Knochen-gedrückt = Schambein / Hautoberfläche) und *Pfad*
  (gerade Strecke / entlang der Krümmung).
  - Modell-Definition: Länge der **Mittellinie** von der Basisebene bis zur Eichelspitze.
  - „Gerade Strecke“ = Sehne zwischen Basis-Mittelpunkt und Spitze. Bei Krümmung wird die
    Bogenlänge exakt aus der Sehne berechnet: `s = c · (θ/2) / sin(θ/2)`.
  - Knochen-gedrückt: sichtbare Länge = Messwert − Fettpolster (nur wenn angegeben,
    sonst Annahme „Fettpolster 0 mm“, sichtbar markiert).
- **Umfang**: an Basis, Schaftmitte und unterhalb der Eichel. Querschnitt elliptisch mit
  Seitenverhältnis; Halbachsen so berechnet, dass der **Netz-Umfang exakt dem Eingabewert**
  entspricht (Polygon-Korrektur). Fehlende Umfänge → Annahme = vorhandener Wert, markiert.
- **Volumen**: modellbasierte Schätzung = Volumen des geschlossenen Netzes (sichtbarer Teil);
  zusätzlich Kontrollwert `L · C² / (4π)` (Zylinder). Immer als Schätzung gekennzeichnet.
- **Verhältnis zur Körpergröße** = Länge / Körpergröße (gleiche Einheit).
- **Validierung**: harte Fehler (physikalisch unmöglich, z. B. ≤ 0) und weiche Warnungen
  (außerhalb dokumentierter Plausibilitätsbereiche). Werte werden **nie** still korrigiert.
- **Vergleichbarkeit**: Werte unterschiedlicher Protokolle werden nur mit Kennzeichnung verglichen.

---

## 5. Module und Umfang je Phase

### Phase 1 – Grundgerüst (dieses Dokument, ADRs, Tooling)
- Next.js-Projekt, strenge TS-Konfiguration, ESLint, Vitest, Playwright, statischer Server für E2E.
- README, PLAN, TASKS, ADRs, Messprotokoll, Datenschutz, Quellen.

### Phase 2 – Messmodell, Validierung, Viewer, Studio
- `domain/units`, `domain/measurement` (Zod-Schemas, Protokoll, Validierung, Annahmen, Ableitungen).
- `rendering/geometry`: Mittellinie (Kreisbogen konstanter Krümmung, Parallel-Transport-Rahmen),
  Radiusprofil (Schaft mit monotoner Interpolation, Sulcus, schräge Korona, Eichelformen,
  Meatus), Vorhaut als separate Schale, Netzerzeugung, Messfunktionen am Netz.
- Viewer: orthografische Kamera, Front/Seite/Drauf/frei, Zoom, Maßlinien, Raster,
  medizinischer Darstellungsmodus, Hauttöne, Echtzeit.
- Studio: Parameterpanel (Regler + Zahlenfeld, Einheitenschalter), Messübersicht, Undo/Redo,
  Reset, Presets, Duplizieren, Favorit, Zufallsgenerator (synthetisch, gekennzeichnet).
- WebGL-Ausfall → numerische Tabelle.

### Phase 3 – Body, Kalibrierung, Compare, Library, Vault
- Body Studio: Körperparameter, neutraler synthetischer Avatar (Gliederpuppen-Stil),
  Verhältnis-Kennzahlen; keine Ableitung von Genitalmaßen.
- Kalibrierung: Abgleich mit ID-1-Karte (85,60 × 53,98 mm) oder Lineal; Gerätekontext;
  automatische Invalidierung bei DPR-/Bildschirm-/Zoomänderung; 1:1-Ansicht nur gültig kalibriert.
- Druckexport: SVG-Silhouette in echten mm mit 100-mm-Kontrollmaßstab.
- Comparison Lab: nebeneinander/Überlagerung, gemeinsame Kamera, Referenzobjekte,
  Differenztabelle absolut/prozentual, Protokoll-Warnungen, gespeicherte Gruppen, Verlauf.
- Library: Profile CRUD, Favoriten, Suche/Filter, Verlauf, Duplizieren, JSON-Import/Export
  mit Schema-Migration, verschlüsselter Export (AES-GCM, PBKDF2), Löschen einzeln/alles.

### Phase 4 – Statistics Lab
- Referenzdatensätze mit vollständiger Provenienz (Veale et al. 2015 klinisch;
  Herbenick et al. 2014 Selbstmessung, sekundär verifiziert).
- Perzentil/z-Wert unter ausgewiesener Normalverteilungsannahme, nur bei passendem Protokoll.
- Deskriptive Statistik (Mittelwert, Median, SD, Perzentile) für eigene Profilsammlungen.
- Verteilungsdiagramme (Dichte, Marker), Länge/Umfang-Analyse, Verhältnis zur Körpergröße.
- Population Simulator mit Seed (reproduzierbar), Korrelation als explizite Annahme.

### Phase 5 – Competitions (lokal)
- Engine: Metriken, Richtung, Einheit, Protokoll, Limit, Zeitraum, Sichtbarkeit, Gleichstandsregel
  (Standard: gleicher Rang „1-2-2-4“), deterministische Sortierung, Rückzug.
- Einladungscodes (widerrufbar), Einwilligung je Eintrag, Pseudonyme, Unverifiziert-Kennzeichnung.
- Dateibasierter Austausch (Wettbewerbs-Paket und Teilnahme-Datei) statt Server.
- Synthetische Testteilnehmer.

### Phasen 6/7 – nicht im MVP
Nur Anforderungen dokumentiert (`server/README.md`). Umsetzung erst nach gesonderter
Freigabe sowie Prüfung von DSGVO, Altersbeschränkung, Moderation und Sicherheit.

---

## 6. UX-Struktur

- Navigation: **Studio · Body · Compare · Statistics · Competitions · Library · Settings**
  (Seitenleiste auf Desktop, untere Leiste auf Mobile).
- Studio: Parameterpanel links (einklappbar), Viewer zentral, Messübersicht rechts;
  Mobile: Viewer oben, Panels als Akkordeon darunter.
- Tastatur: alle Regler fokussierbar; Kurzbefehle `Strg+Z`/`Strg+Shift+Z`, `1–4` Ansichten.
- Erstbesuch: Altersbestätigung (18+) und Datenschutzhinweis, lokal gespeichert.
- Systemschrift (keine externen Fonts), kein Netzwerkzugriff zur Laufzeit.

---

## 7. Teststrategie

| Ebene | Werkzeug | Inhalt |
|---|---|---|
| Unit | Vitest | Einheiten-Roundtrip, Validierung, Protokollkompatibilität, Geometrie-Maßtreue (Länge, Sehne, Umfang, Volumen), Kamera ändert Messdaten nicht, Statistik reproduzierbar, Ranglisten/Gleichstände/Rückzug, Kalibrierungs-Invalidierung, Verschlüsselung |
| Integration | Vitest + fake-indexeddb | Persistenz, Reload, Migration, Import/Export, Löschen, Trennung Profil/Wettbewerb |
| E2E | Playwright (Desktop + Mobile) | Hauptabläufe, Tastatur, WebGL-Ausfall, Offline (Service Worker), Persistenz nach Reload |

Nach jeder Phase: `npm run typecheck && npm run lint && npm run test && npm run build`.
Ergebnisse werden in `TASKS.md` mit Datum festgehalten – nur tatsächlich ausgeführte Läufe.

---

## 8. Risiken und offene Entscheidungen

| Thema | Status | Umgang |
|---|---|---|
| Projektname | offen | Arbeitstitel „Visu“; kein Rückgriff auf fremde Marke |
| Visueller Stil / lizenzierte Modelle | offen | Prozedurale Geometrie & Materialien (keine Fremd-Assets) |
| Referenzdatensätze | teilweise | Veale 2015 (Volltext geprüft), Herbenick 2014 (nur Sekundärquellen) |
| Korrelation Länge/Umfang | keine belegte Zahl gefunden | nur als einstellbare Simulationsannahme |
| Anatomische Plausibilität | Modellannahmen dokumentiert | fachliche Prüfung vor Veröffentlichung empfohlen |
| Hosting/Online | offen | statischer Export, später optional Server (Phase 6) |
| Lokale Verschlüsselung | Grenze | IndexedDB ist unverschlüsselt; nur Export verschlüsselt – transparent kommuniziert |
