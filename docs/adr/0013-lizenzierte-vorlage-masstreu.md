# ADR-0013: Lizenziertes Vorlagenmodell, maßtreu verformt

Status: akzeptiert · Datum: 2026-12-09

## Kontext

Das parametrische Modell (ADR-0004, ADR-0011) ist maßgenau und anatomisch plausibel. An die Wirkung fotorealistischer,
texturierter Modelle kommt es aber nicht heran: Hautbild, Venen, Glanz und Feinform der Eichel entstehen dort aus
modellierten Netzen und Fotostruktur-Texturen. Gewünscht ist diese Qualität, ohne die Maßtreue aufzugeben.

Recherche (2026-12-09): Ein frei lizenziertes (CC0/CC-BY), künstlerisch modelliertes und texturiertes Modell war nicht zu
finden. Frei verfügbare Modelle sind entweder „keine Bearbeitung“ (CC BY-ND), „Weitergabe unter gleichen Bedingungen“
(CC BY-SA, meist schematische Anatomie-Atlanten aus Daten realer Körper) oder sehr einfach. Realistische Modelle gibt
es als Kaufmodelle (Stock-Marktplätze). Deren Lizenzen erlauben die Nutzung in Anwendungen, verbieten aber häufig die
Weitergabe als eigenständige Datei.

Das Repository ist öffentlich. Ein gekauftes Modell darf deshalb nie eingecheckt werden.

## Entscheidung

1. **Optionales Vorlagenmodell, lokal gebaut.** `scripts/build-genital-template.mjs` liest ein Modell (OBJ oder GLB ohne
   Draco) mit Texturen aus `assets-private/genital-template/` und schreibt ein eigenes, maskiertes Binärformat nach
   `public/assets/genital-template/`. Beide Ordner stehen in `.gitignore`. Fehlt die Vorlage, zeigt die App das
   parametrische Modell (keine Fehlermeldung, kein Unterschied in der Funktion).
2. **Lizenz als Bauvoraussetzung.** Ohne vollständige Angaben in `template.config.json` wird nichts gebaut: Titel, Autor,
   Quelle, Lizenz, Erwerb; ausdrücklich bestätigt: Bearbeitung erlaubt, Auslieferung in einer App erlaubt, Inhalte für
   Erwachsene erlaubt, **kein Scan einer realen Person**. Die Laufzeit prüft dieselben Angaben erneut. Die Quellenangabe
   (oder der verlangte Namensnennungstext) wird im Studio angezeigt.
3. **Maßtreue Verformung zur Laufzeit** (`rendering/template/`, reine Funktionen, unit-getestet):
   - Parametrisierung: Mittellinie als glatte Kurve durch Basis und Spitze, angepasst an die Querschnitte des Schafts
     (die Eichel nicht, ihr schräger Rand verzerrt die Mittelpunkte). Je Vertex Bogenlänge, Umfangswinkel (0 = dorsal)
     und Radius; je Station die äußere Hüllkurve; Koronarand als Ort größter Ausdehnung im distalen Abschnitt.
   - Verformung: Bogenlänge stückweise linear (Basis, Scheitel des dorsalen Koronarands, Spitze → Modellwerte);
     Eigenkrümmung der Vorlage entfernt, Modellkrümmung übernommen; Querschnitte je Station auf den Sollumfang
     skaliert (Basis/Mitte/distal und dazwischen); Eichel einheitlich skaliert, Faktor per Bisektion so, dass der
     Koronarand den Eichelumfang hat; Seitenverhältnis des Modells als anisotrope Skalierung.
   - Gemessen am verformten Netz (Tests mit synthetischer Vorlage in fremder Einheit, Lage und Eigenkrümmung):
     Schaftumfänge ≤ 0,6 %, Eichelumfang ≤ 2 %, Spitze ≤ 1,5 mm vom Sollort.
   - Messwerte, Messübersicht und Maßlinien kommen weiterhin aus dem parametrischen Modell; die Vorlage ändert nur
     die Darstellung.
4. **Grenzen ehrlich behandeln.** Passt der Beschneidungsstatus nicht zur Vorlage, zeigt die App das parametrische Modell
   und sagt das. Regler für Kranz, Unterseitenwulst, Eichelfarbe und Vorhaut-Bedeckung wirken nur parametrisch.
   Medizinischer Modus und eingefärbte Überlagerungen bleiben parametrisch.
5. **Maskierung ist kein Kopierschutz.** Sie verhindert nur, dass die ausgelieferte Datei ein direkt verwendbares
   3D- oder Bildformat ist. Ob das für eine konkrete Lizenz genügt, muss vor der Veröffentlichung geprüft werden
   (am besten schriftliche Bestätigung des Anbieters).

## Verworfene Alternativen

- **Texturen auf das parametrische Netz übertragen („Baking“)**: Die Feinform der Vorlage ginge verloren, und es
  bräuchte eine 3D-Software im Build.
- **Vorlage ohne Verformung nur skalieren**: nicht maßtreu (Umfangsverlauf, Eichel und Krümmung der Vorlage blieben).
- **Modell aus Fotos oder Scans realer Personen**: ausgeschlossen (Briefing).

## Folgen

- Die realistische Qualität hängt vom gekauften Modell ab; die Maßtreue nicht.
- Deployment: Die Vorlage gehört zum gebauten `out/`, nie ins Repository. Wer aus dem Repository baut, erhält die App
  ohne Vorlage.
- Anleitung für Auswahl, Lizenzprüfung und Einbindung: `docs/vorlagenmodell.md`.

## Nachtrag (2026-12-09): Vorschau, Zusatzteile, Eichelmaske

- Unbestätigte Lizenz-/Herkunftsangaben sind nur in einer gekennzeichneten lokalen Vorschau zulässig (`--preview`,
  `license.unverified`); die App zeigt den Status sichtbar an und lehnt solche Vorlagen ohne Kennzeichen ab.
- Zusatzteil Hodensack: starr am Schaftrahmen der Basis, skaliert mit dem Basisumfang; ersetzt den parametrischen Hodensack.
- Eichelmaske des Urhebers für eine robuste Kranz-Erkennung.
- Erster echter Kandidat: „Realistic Penis Rigged“ (ThineCrawler), Lizenz laut Referenzseite CC BY-SA 4.0 – Bestätigung durch
  den Urheber und Herkunft (Skulptur, kein Scan) stehen aus.

## Nachtrag 2 (2026-12-09): Vorlage im Repository

- Die Lizenz CC BY-SA 4.0 wurde vom Projektinhaber bestätigt; das Modell ist nicht als Scan ausgewiesen. Damit ist die
  Weitergabe erlaubt: Die gebaute, bearbeitete Vorlage liegt in `public/assets/genital-template/` (CC BY-SA 4.0,
  `LICENSE.md` mit Namensnennung, Lizenzlink und Änderungen). Die Regel „gekaufte Modelle nie einchecken“ bleibt bestehen;
  Quelldateien bleiben in `assets-private/`.
- Texturen verkleinert (JPEG): 4,4 MB statt 22,8 MB. Namensnennung im Studio und unter Einstellungen → „Lizenzen & Quellen“.

## Nachtrag 3 (2026-12-09): Vorhaut über der Eichel

- Die Vorlage hat einen Vorhaut-Regler (Steuerknochen „Foreskin_CTRL“ → Formschlüssel „Foreskin_Fwd_1 … 5“). Exportiert
  werden Stufen 50 % und 100 % mit gleicher Topologie (`penis.foreskin-050/100.bin`, Format: Zusatzformen `buffers.morphs`).
- Zur Laufzeit werden die Stufen im Rahmen der **Grundform** parametrisiert (`parameterizeMorph`: gleiche Mittellinie,
  Hüllkurven und Koronarand) und mit derselben maßtreuen Abbildung verformt; zwischen den beiden nächsten Stufen wird
  linear überblendet (Regler „Bedeckung der Eichel“). Messwerte bleiben unverändert (sie kommen aus dem parametrischen Modell).

## Nachtrag 4 (2026-12-09): Vorlage auch für „beschnitten“

- Eine unbeschnittene Vorlage dient auch für beschnittene Modelle – in der Grundstellung mit ganz zurückgezogener
  Vorhaut (0 % Bedeckung) als Annäherung (`templateFits` in `rendering/template/format.ts`). Eine beschnittene Vorlage
  kann dagegen keine Vorhaut darstellen und wird für unbeschnittene Modelle nicht verwendet.
- Damit zeigt das Studio schon beim Standard-Entwurf die fotorealistische Vorlage.

