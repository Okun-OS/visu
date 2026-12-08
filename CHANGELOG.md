# Changelog

## 0.2.0 – 2026-12-08 (Realismus)

### Hinzugefügt
- Realistischer, parametrischer Körper (MakeHuman hm08, CC0): exakte Körpergröße, angepasste Beinlänge/Schulter/Hüfte,
  Altersbild, entspannte Armhaltung, Haut mit Streulicht, Augen, Areola, kurzes Kopfhaar; Gliederpuppe als Ausweichdarstellung
- Anatomischer Schaftquerschnitt, Frenulum-Kerbe, abgeflachte Eichel, Meatus, Hodensack (Größe, Hängegrad)
- Hautshader: Subsurface-Näherung, Mikrorelief ohne Flimmern, Venen, Raphe, Glanz der Eichel, Fältelung
- Körperkontext im Studio (Beckenausschnitt mit weichem Rand), Umgebungsverdeckung (N8AO), Qualitätsschalter
- ADR-0010, ADR-0011; Tests für Körperkern, Armhaltung, Ansatzpunkt, E2E für Körper und Körperkontext

## 0.1.0 – 2026-12-08 (erster lokaler MVP)

### Hinzugefügt
- Studio: parametrisches, maßgetreues Modell mit Messprotokoll, orthografischem 3D-Viewer, Maßlinien,
  Messübersicht, Undo/Redo, Vorlagen, Zufallsgenerator, Druck/SVG in Originalgröße
- Body Studio mit neutralem Avatar und Proportionsannahmen
- Comparison Lab mit Referenzobjekten, Differenzen, Protokollwarnungen, CSV/SVG-Export
- Statistics Lab mit belegten Referenzdaten, Kompatibilitätsprüfung, Sammlungsstatistik, Population Simulator
- Lokale Wettbewerbe mit Einwilligung, Rückzug, Einladungscodes, Dateiaustausch
- Library, Settings, Bildschirmkalibrierung, (verschlüsselte) Sicherung, vollständige Löschung
- PWA/Offline, Dark/Light, responsive Layouts, Tastaturbedienung, axe-geprüfte Barrierefreiheit
- Dokumentation: Plan, 9 ADRs, Messprotokoll, Datenschutz, Quellen
- Tests: 139 Unit-/Integrationstests, 35 E2E-Tests
