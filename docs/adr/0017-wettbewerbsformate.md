# ADR-0017: Wettbewerbsformate, Ziele, Größenklassen, Teams und Aufstellung

**Status:** akzeptiert · **Datum:** 2026-12-09 · ergänzt [ADR-0009](0009-wettbewerbs-engine.md)

## Kontext
Gewünscht sind Wettbewerbe mit mehreren Teilnehmenden und frei wählbarem Ziel (größter/kleinster Wert, auch
Körpergröße), Größenklassen wie Gewichtsklassen im Boxen, K.-o.-Duelle, ein Schätz-Duell mit verdecktem Zielwert,
„am nächsten am Durchschnitt“, Team-Wertung und eine 3D-Aufstellung der Rangliste. Alles weiterhin lokal, ohne Server,
mit Datenminimierung, Einwilligung je Angabe und ohne erfundene Statistik.

## Entscheidung

### Datenmodell und Abwärtskompatibilität
- Schema-Version bleibt **1**. Alle neuen Felder sind optional: `format` (`ranking` | `knockout` | `guess`, fehlt = Rangliste),
  `knockout` (Setzung), `guess` (Verpflichtung/Auflösung), `heightClasses` (Grenzen in mm), `teams` (Mindestgröße);
  bei Einträgen `bodyHeightMm` und `team`. Gespeicherte Daten und Dateien ohne diese Felder verhalten sich unverändert
  (Test: `tests/unit/competition-formats.test.ts`, „Abwärtskompatibilität“). Keine Migration nötig.
- Austauschdateien: Version 1 bleibt lesbar. Version 2 wird **nur** geschrieben, wenn eine Datei neue Felder enthält;
  ältere App-Versionen lehnen sie dann ausdrücklich ab, statt ein Schätz-Duell still als Rangliste zu deuten.

### Ziel und Kriterium
- Ziel = bisheriges `direction` („größter Wert“/„kleinster Wert“), im Formular als eigene Auswahl „Ziel“.
- Neues Kriterium **Körpergröße** (`bodyHeight`, mm): aus `bodyParameters.heightMm` des Profils oder ausdrücklich
  eingegeben; zulässig 50–280 cm (harte Grenzen der Profilprüfung). Kein Abgleich des Penis-Messprotokolls.
- **Am nächsten am Durchschnitt** (`referenceDeviation`): gewertet wird |Wert − Mittelwert| aufsteigend. Der Mittelwert
  stammt ausschließlich aus `domain/statistics/datasets.ts` und wird immer mit Quelle angezeigt. Wählbar sind nur
  Datensätze, deren Protokoll laut `datasetCompatibility` nicht „unvereinbar“ mit dem Wettbewerbsprotokoll ist
  (Validierung mit ausdrücklicher Meldung). Bei manueller Eingabe gibt man den Messwert ein; übermittelt wird nur die Abweichung.

### Formate (`domain/competition/`)
- **Rangliste** (`formats.ts`): wie bisher (`rankItems` ist die gemeinsame, deterministische Rangfunktion).
- **K.-o.-Duelle** (`bracket.ts`): Setzung nach Wert (Reihenfolge der Rangliste) oder **ausgelost per Seed**
  (Fisher-Yates mit Mulberry32 über die nach Einreichung sortierten Einträge – unabhängig von der Eingabereihenfolge;
  der Seed ist Teil des Wettbewerbs). Baumgröße = nächste Zweierpotenz; **Freilose** erhalten die bestgesetzten
  Einträge (Setzliste 1–n, 2–(n−1) …; 1 und 2 treffen frühestens im Finale). Jedes Duell entscheidet der Wert nach dem
  Ziel (Auflösung wie in der Rangliste). **Gleichstand** nach der Gleichstandsregel des Wettbewerbs:
  „früherer Eintrag gewinnt“ → früher eingereichter Eintrag kommt weiter (danach kleinere ID);
  „gleicher Rang“ (mit/ohne Lücke) → ein Duell kann nicht geteilt werden, der **besser gesetzte** Eintrag kommt weiter
  (bei Setzung nach Wert ist das ebenfalls der frühere Eintrag). Der Baum wird bis zum Ende aus den jeweils gültigen
  Einträgen berechnet und als „vorläufig“ gekennzeichnet. Nicht kombinierbar mit Klassen/Teams.
- **Schätz-Duell** (`guess.ts`): Zielwert in der Einheit der Metrik (eingegeben, aus eigenem Profil oder synthetisches,
  per Seed reproduzierbares Beispiel). Gewertet wird |Tipp − Zielwert|, kleinster Abstand gewinnt – erst nach dem Ende.
  Tipps sind keine Messungen (kein Protokollabgleich, Kennzeichnung „Tipp · unverifiziert“).

### Verpflichtung (Commitment) beim Schätz-Duell
- Nutzlast `visu-guess-v1|<Wettbewerbs-ID>|<Zielwert>|<Salz>` (Zielwert in der Basiseinheit, kanonische
  JavaScript-Zahlschreibweise; Salz = 16 Zufallsbytes, hex). Fingerabdruck = SHA-256 (Web Crypto, `storage/commitment.ts`).
- Einladungspakete enthalten **nur** `algorithm` und `commitment`. Zielwert und Salz (`guess.reveal`) liegen nur in den
  lokalen Daten der veranstaltenden Person; beim Import einer Einladung wird eine etwa enthaltene Auflösung verworfen.
- Die Oberfläche zeigt den Zielwert erst nach dem Ende. Dann exportiert die veranstaltende Person eine
  **Auflösungs-Datei** (`visu-guess-result`: Wettbewerbs-ID, Fingerabdruck, Zielwert, Salz – keine Einträge). Beim Import
  wird der Fingerabdruck neu berechnet und mit dem der Einladung verglichen; abweichende oder manipulierte Auflösungen
  werden mit ausdrücklicher Meldung abgelehnt. Die Domäne bleibt rein (Hash-Funktion als Parameter).
- Das Salz verhindert das Durchprobieren plausibler Zielwerte; die Wettbewerbs-ID bindet die Verpflichtung an genau
  einen Wettbewerb. Die Verpflichtung beweist nur, dass der Zielwert nach dem Versand nicht geändert wurde – nicht, dass
  er „richtig“ ist.

### Größenklassen und Teams (`formats.ts`)
- Größenklassen: aufsteigende Grenzen (Standard 170 und 185 cm → „unter 170“, „170 bis unter 185“, „ab 185“);
  untere Grenze inklusive, obere exklusive. Rangliste je Klasse; Einträge ohne Körpergröße stehen unter „ohne Klasse“.
  Bei der Metrik „Körpergröße“ bestimmt der Wert selbst die Klasse.
- Teams: Name getrimmt, max. 40 Zeichen; Zuordnung ohne Groß-/Kleinschreibung und mit zusammengefasstem Leerraum;
  angezeigt wird die Schreibweise des frühesten Mitglieds. Teamwert = Mittelwert der gewerteten Werte (beim
  Schätz-Duell: der Abstände), n wird angezeigt. Teams unter der Mindestgröße (Standard 2) werden aufgeführt, aber nicht
  gewertet. Gleichstände nach der Gleichstandsregel (Zeitpunkt = frühestes Mitglied).

### Datenminimierung und Einwilligung
- Ein Eintrag trägt genau die Werte, die der Wettbewerb braucht. `bodyHeightMm` nur bei Größenklassen, `team` nur bei
  Team-Wertung – jeweils optional und mit **eigener Freigabe** im Formular; die Einwilligung nennt die zusätzlich
  übermittelten Angaben. Fehlt die Freigabe oder wird eine Angabe gesendet, die der Wettbewerb nicht nutzt, lehnt
  `submitEntry` den Eintrag mit ausdrücklicher Meldung ab (keine stille Übernahme oder Kürzung). Teilnahme-Dateien
  enthalten die Zusatzangaben nur, wenn sie gegeben wurden.
- Bei Körpergröße, Tipp und freiem Kriterium übernimmt der Eintrag das Protokoll des Wettbewerbs statt des Profilprotokolls.

### Aufstellung (`lineup.ts`)
- Nur für Länge und Umfang (sonst bleibt es bei der Rangliste als Text), nicht beim Schätz-Duell. Höchstens die ersten 12
  in Rangfolge. Jedes Modell = `defaultContent()` + Protokoll des Wettbewerbs + **nur** der eingereichte Wert; im Viewer
  aufrecht (`elevationRad = π/2`), nebeneinander (Abstand aus der größten Modellbreite), ohne Grundfläche, mit Rang und
  Pseudonym. Deutlich beschriftet: „Darstellung aus den eingereichten Werten; nicht eingereichte Maße sind Standardwerte.“

## Konsequenzen
- Bestehende Wettbewerbe, Einträge und Austauschdateien funktionieren unverändert weiter.
- K.-o.-Duelle sind deterministisch; ihr Sieger ist bei eindeutigen Werten stets der beste Wert. Das Format ändert die
  Darstellung (Duelle, Platzierungen), nicht die Wertungslogik.
- Austauschdateien bleiben unsigniert; Teilnahme-Werte bleiben unverifizierte Selbstauskünfte. Signaturen erst im Online-Modus.
