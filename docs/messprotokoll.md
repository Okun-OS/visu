# Messprotokoll, Messdefinitionen und Modellannahmen

Dieses Dokument definiert, **was** die Anwendung unter jeder Messgröße versteht, wie Eingaben
in die synthetische Geometrie übersetzt werden und welche Annahmen dabei gelten.
Code-Referenzen: `domain/measurement/*`, `domain/model/*`, `rendering/geometry/*`.

> Ein synthetisches Modell ist **keine** exakte Rekonstruktion einer realen Person.
> Die Anwendung trifft **keine** medizinischen Aussagen und keine Bewertungen.

## 1. Einheiten

| Größe | intern | Anzeige metrisch | Anzeige imperial |
|---|---|---|---|
| Länge, Umfang | mm (Gleitkomma, ungerundet) | cm (1 Nachkommastelle) | inch (2 Nachkommastellen) |
| Volumen | mm³ | ml (= cm³) | in³ |
| Masse | kg | kg | kg |

- 1 inch = 25,4 mm (exakt). 1 in³ = 16 387,064 mm³.
- Ein Einheitenwechsel betrifft nur die Darstellung. Gespeicherte Werte ändern sich nie (Roundtrip-Tests).
- Eingaben akzeptieren Dezimalkomma und Dezimalpunkt. Mehrdeutige Formate (z. B. „1.234,5“) werden abgelehnt, nicht geraten.
  Angezeigt wird das Dezimalzeichen der gewählten Sprache (Deutsch/Französisch Komma, Englisch Punkt).
- **Breite als Umfang oder Durchmesser:** Umfänge können wahlweise als *kreisäquivalenter Durchmesser*
  d = U ÷ π eingegeben werden (Einstellung „Breite eingeben als“). Gespeichert wird immer der Umfang U = d · π,
  ungerundet. Bei ovalem Querschnitt ist d **nicht** die gemessene Breite von Seite zu Seite; diese steht als
  „B × H“ in der Messübersicht.

## 2. Messprotokoll (pro Profil)

| Feld | Werte | Bedeutung |
|---|---|---|
| Zustand | erigiert / schlaff / gestreckt (schlaff) | Zustand während der Messung |
| Längenbezug | Knochen-gedrückt / ab Hautoberfläche / unbekannt | Knochen-gedrückt: Lineal am Schambein, Fettpolster eingedrückt (klinischer Standard nach Veale et al. 2015) |
| Längenpfad | gerade Strecke / entlang der Krümmung / unbekannt | Lineal (Sehne) bzw. Maßband (Bogen). Bei 0° Krümmung identisch |
| Primärer Umfang | Basis / Schaftmitte / unterhalb der Eichel | Position des für Statistik verwendeten Umfangs |
| Gemessen von | selbst / Fachpersonal / unbekannt | trennt klinische Messung und Selbstauskunft |
| Herkunft | eigene Angabe (unverifiziert) / synthetisch / Referenzwert | wird überall angezeigt |

„Unbekannt“ ist zulässig. Es wird als Annahme markiert, führt in Statistik und Wettbewerben zu
„eingeschränkt vergleichbar“ und schließt Vergleiche nie stillschweigend aus.

## 3. Geometrische Definitionen

**Koordinaten:** Ursprung = Mittelpunkt der Basisebene (Übergang Körper → Penis). +X entlang der
Basistangente, +Y dorsal (oben), +Z nach rechts aus Sicht der Person.

**Mittellinie:** Kreisbogen konstanter Krümmung mit Bogenlänge `L` (sichtbarer Teil) und
Gesamtwinkel `θ` zwischen Basis- und Spitzentangente. Die Krümmungsrichtung `φ` gilt in der Y-Z-Ebene
(0° dorsal, 90° rechts, 180° ventral, 270° links). Annahme: Die Krümmung verteilt sich gleichmäßig.

**Länge im Modell:** Bogenlänge der Mittellinie von der Basisebene bis zur Eichelspitze.

| Eingabe (Protokoll) | Umrechnung in `L` |
|---|---|
| entlang der Krümmung, ab Haut | `L = m` |
| gerade Strecke, ab Haut | `L = m · (θ/2) / sin(θ/2)` (exakte Inverse der Sehne) |
| Knochen-gedrückt, Fettpolster `f` angegeben, entlang Krümmung | `L = m − f` |
| Knochen-gedrückt, Fettpolster `f`, gerade Strecke | `L` löst `‖L·q + f·X‖ = m` mit `q = (sin θ/θ, (1−cos θ)/θ)` (quadratische Gleichung, exakt) |
| Knochen-gedrückt ohne Fettpolster-Angabe | Annahme `f = 0`, sichtbar markiert |

**Messübersicht:** Angezeigt werden Eingabe, sichtbare Sehne, sichtbare Bogenlänge, ggf. Fettpolster
und Strecke ab Schambein, Krümmungswinkel und Auslenkung der Spitze (`L · (1−cos θ)/θ`).

**Umfang:** Der Querschnitt ist eine Ellipse mit Seitenverhältnis `e = Breite/Höhe`. Die Halbachsen
folgen aus dem Umfang (Ramanujan II). Im Netz wird das Polygon so skaliert, dass sein Umfang **exakt**
dem Sollumfang entspricht. Das Seitenverhältnis ändert also nur die Form, nicht den Umfang.

| Position | Bogenlänge `s` |
|---|---|
| Basis | `s = 0` |
| Schaftmitte | `s = (L − G) / 2` (G = dorsale Eichellänge) |
| unterhalb der Eichel | 3 mm proximal vom Beginn der Kranzfurche (dorsal) |

Zwischen den drei Stützstellen wird monoton kubisch interpoliert (Fritsch–Carlson). Dadurch gibt es kein
Überschwingen. Fehlende Umfänge werden so ergänzt: Mitte = Mittel aus Basis und distal bzw. der einzige
Wert, Basis bzw. distal = Mitte. Jede Ergänzung wird als Annahme ausgewiesen.

**Eichelumfang:** Umfang entlang des **schräg** verlaufenden Koronarands (dorsal proximaler als ventral).
Die Randskalierung wird per Bisektion so gelöst, dass die 3D-Randkurve genau den Sollumfang hat.

**Volumen (Schätzung):** `V = ∫ A(s) ds` über die Querschnittsflächen (Simpson, 400 Schritte), bei
gekrümmter Mittellinie nach Pappus/Guldin. Als Kontrollwert dient der Zylinder `L · C²/(4π)` mit dem Umfang
der Schaftmitte. Beide werden immer als „Modellschätzung“ gekennzeichnet.

**Verhältnis zur Körpergröße:** `Länge (Eingabe laut Protokoll) / Körpergröße` in gleichen Einheiten. Ohne
Körpergröße wird kein Wert angezeigt.

## 4. Modellannahmen (keine Messdaten)

Diese Werte steuern die Form, wenn keine Messung vorliegt (`domain/measurement/model-constants.ts`).
Sie sind gestalterische Annahmen für eine plausible Darstellung und stammen **nicht** aus Studien:

| Annahme | Wert |
|---|---|
| Eichellänge (dorsal), falls nicht angegeben | 21 % der sichtbaren Länge × „Eichelgröße“ |
| Eichelumfang, falls nicht angegeben | 106 % des Distalumfangs × „Eichelgröße“ |
| ventrale Eichellänge (schräge Korona) | 62 % der dorsalen |
| Kranzfurche: Breite / Tiefe | 12 % der Eichellänge (min. 2 mm) / 7 % Radiusreduktion |
| Anstieg des Koronarands | 12 % der Eichellänge |
| Eichelprofil (Superellipsen-Exponent) | abgerundet 1,65 · konisch 1,3 · ausgeprägt 2,4 |
| Meatus | senkrechte Öffnung an der Spitze, ventral auslaufend; Tiefe ≤ 1,2 mm und ≤ 35 % des lokalen Radius, die Spitze selbst bleibt am Ort |
| Querschnitt (Anatomie) | dorsale Mittelrinne −3,5 %, Corpora cavernosa +1,8 %, Corpus spongiosum (ventral) +5,5 %, seitliche Furchen −2 % (relative Radiusänderung, an Basis und vor der Kranzfurche ausgeblendet); jeder Ring auf den Sollumfang normiert |
| Frenulum | V-förmige Kerbe der Korona in der ventralen Mittellinie (Eichellänge dort −30 %) |
| Eichelquerschnitt | 8 % breiter als hoch (zusätzlich zum Seitenverhältnis) |
| Hodensack | separates Netz, Standard 58 × 46 × 52 mm (Breite × Tiefe × Höhe) bei Basisumfang 117 mm, Größe und Hängegrad einstellbar; zwei Hodenwölbungen, Raphe, linke Seite 3 mm tiefer; **keine Messgröße** |
| Vorhaut | separate Schale, 1,6 mm stark, Bedeckung 0–100 % (Längen beziehen sich immer auf die Eichelspitze) |
| Kranz-Ausprägung (0–100 %, Standard 50 %) | Kranzfurche: Tiefe 7 % × (0,3 + 1,4 · k), Anstieg des Koronarands 12 % × (1,5 − k) der Eichellänge; der Eichelumfang bleibt exakt |
| Wulst der Unterseite (0–100 %, Standard 50 %) | skaliert Corpus spongiosum und seitliche Furchen mit 2 · w; jeder Ring bleibt auf den Sollumfang normiert |
| Venenzeichnung (0–100 %), Venenmuster | Venen als Geometrie im Schaft (Höhe 0,1 … 1,8 mm), jeder Schaftring danach exakt auf den Sollumfang skaliert; Netzvolumen dadurch < 2 % (50 %) bzw. < 4,5 % (100 %) unter der Modellschätzung (ADR-0014) |
| Organische Unregelmäßigkeit | etwa ±1 % des Radius, niederfrequent, nur Schaft, umfangserhaltend |
| Zurückgezogene Vorhaut (Bedeckung < 35 %) | Wulst hinter dem Kranz bis etwa 2,6 mm mit Längsfalten, halbrund eingerollte Lippe |
| Eichelfarbe (−100 … +100) | reine Schattierung, keine Geometrie |
| Pose (Darstellungswinkel) | nur Darstellung, kein Messwert |

Eine fachliche Prüfung der anatomischen Plausibilität vor einer Veröffentlichung wird empfohlen.

**Breite × Höhe** in der Messübersicht werden aus der tatsächlichen (anatomischen) Querschnittsform gemessen.

**Hautshader:** Venen, Raphe, Poren, Glanz und Fältelung sind reine Schattierung (Normalen/Farbe). Sie verändern
keine Geometrie und damit keine Maße (ADR-0011).

## 4a. Körpermodell (Body Studio, Körperkontext)

- Grundlage: MakeHuman hm08 (CC0), siehe ADR-0010. Die Körpergröße wird **exakt** erreicht (gleichmäßige Skalierung,
  Scheitel bis Fußsohle).
- Beinlänge (Schritthöhe), Schulterbreite (Abstand der Akromion-Punkte) und Hüftbreite (größte Breite der Hüftlinie)
  werden über Mess-Targets innerhalb 1 mm angepasst. Ist ein Wert nicht erreichbar, zeigt die App Soll- und Ist-Wert.
- Körperform aus Gewicht/BMI, Körperbau, Körperfett, Muskelmasse und Altersbild: **Darstellungsannahme**
  (Abbildung auf MakeHuman-Formparameter), keine Messung. Altersbild ab 25 Jahren.
- Ansatz des Penismodells: Mittellinie im Schambereich. Die dorsale Basis liegt auf der Hautoberfläche.

## 5. Plausibilitätsbereiche (Warnungen, keine Normen)

Werte außerhalb dieser Bereiche erzeugen eine **Warnung**. Der Wert bleibt unverändert erhalten.
Harte Grenzen (z. B. ≤ 0, > 400 mm) sind **Fehler**: Das Modell wird dann nicht erzeugt, die Eingabe bleibt aber stehen.

| Größe | erigiert | schlaff | gestreckt | Herleitung |
|---|---|---|---|---|
| Länge | 4–26 cm | 3–15,5 cm | 5,5–21 cm | erigiert: Spannweite Herbenick 2014; sonst Mittelwert ± 4 SD (Veale 2015) |
| Umfang | 3–19 cm | 5,5–13 cm | 5,5–13 cm | wie oben |

Weitere Prüfungen: Eichellänge < Gesamtlänge (Fehler), Eichellänge 8–45 % (Warnung), Eichelumfang 80–140 %
des Distalumfangs (Warnung), Streuung der Schaftumfänge ≤ Faktor 1,6 (Warnung), Biegeradius > Querschnitt
(Fehler), Körpermaße in sich widerspruchsfrei (Fehler), Muskelmasse < Gewicht (Fehler).

## 6. Bildschirmkalibrierung und 1:1-Darstellung

- Abgleich einer Bildschirmform mit einer ID-1-Karte (85,60 × 53,98 mm, ISO/IEC 7810) oder einem Lineal (100 mm).
- Ergebnis: CSS-Pixel pro mm und Gerätekontext (Pixelverhältnis, Bildschirmgröße, Pinch-Zoom).
- Die Kalibrierung ist **ungültig**, sobald sich Pixelverhältnis (Browser-Zoom), Bildschirm oder Pinch-Zoom ändern.
  Dann ist 1:1 gesperrt und der Viewer zeigt einen Hinweis.
- Im 1:1-Modus ist der orthografische Zoom = kalibrierte px/mm. Zoomen ist dabei gesperrt.
- Druck/SVG: Seitensilhouette in echten mm mit 100-mm-Kontrollmaßstab. Drucken mit „Tatsächliche Größe / 100 %“.

## 7. Vergleichbarkeit

- **Vergleich:** Unterschiedliche Protokollfelder werden pro Modell gelistet („nicht direkt vergleichbar“ bzw.
  „Vergleichbarkeit unsicher“). Alle Modelle nutzen denselben Maßstab und dieselbe Kamera. Optional gilt eine
  einheitliche horizontale Pose.
- **Statistik:** Eine Einordnung erfolgt nur bei passendem Zustand, Längenbezug bzw. Umfangsposition (siehe
  `domain/statistics/reference.ts`). Selbstmessung gegenüber klinischer Messung gilt als „eingeschränkt vergleichbar“.
- **Wettbewerbe:** Ein verbindliches Protokoll pro Wettbewerb. Abweichende Einträge werden abgelehnt,
  unsichere (unbekannte Felder) zugelassen und markiert.
