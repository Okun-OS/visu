# ADR-0014: Oberflächendetail aus eigener Erzeugung (Variante B)

Status: akzeptiert · Datum: 2026-12-09

## Kontext

Für mehr Realismus gibt es zwei Wege: ein gekauftes, texturiertes Modell (Variante A, ADR-0013) oder Detail, das die
App selbst erzeugt (Variante B). Variante B braucht keine fremden Rechte, kann ins Repository und lässt alle Regler
wirksam. Bisher waren Venen nur aufgemalt (Schattierung), der Schaft wirkte wie ein glatter Zylinder, eine
zurückgezogene Vorhaut lag als dünne Schicht an, und der Hodensack wirkte wie ein separates Ei.

## Entscheidung

1. **Venen als echte Geometrie** (`rendering/geometry/surfaceDetail.ts`, rein und deterministisch):
   - Netz aus einer dorsalen Vene, je einer lateralen Hauptvene links und rechts (distal zur Mitte ziehend), 4–7
     schräg abgehenden Seitenästen und gelegentlich einer schwachen ventrolateralen Vene. Die ventrale Mitte bleibt frei.
   - Verlauf je Vene: Startwinkel, Schräglauf, Schlängelung; Querprofil als glatte, kompakte Erhebung.
   - Höhe abhängig von der Venenzeichnung: 0 % ≈ 0,1 mm, 50 % ≈ 0,8 mm, 100 % ≈ 1,8 mm; Breite wächst mit.
   - Musterwert (`appearance.veinPattern`): gleiches Muster → gleiches Netz. Im Studio: „Anderes Muster“.
   - Leichte organische Unregelmäßigkeit (niederfrequent, etwa ±1 % des Radius).
   - Nur in der Schaftzone, weich ein- und ausgeblendet; die Eichel bleibt unverändert.
2. **Maßtreue**: Nach dem Aufbringen der Erhebungen wird jeder Schaftring wieder exakt auf seinen Sollumfang
   (Polygonumfang ohne Detail) skaliert. Die Messringe behalten den Sollumfang. Gleicher Umfang mit Erhebungen umschließt
   etwas weniger Fläche: Das Netzvolumen liegt bei 50 % Venenzeichnung < 2 %, bei 100 % < 4,5 % unter der angezeigten
   Modellschätzung. Diese bleibt unverändert, weil sie aus dem glatten Profil integriert wird.
3. **Auflösung**: Mit Detail 192 Segmente je Ring und 1-mm-Ringabstand im Schaft (etwa 40 000 Vertices, Aufbau etwa
   0,25 s). Im Vergleich (niedrige Qualität) ohne Detail.
4. **Hautshader**: Venenfarbe aus der Geometrie (Vertexattribut, bläulich durchscheinend, Stärke nach Regler),
   feine Querfältchen der Schafthaut (zur Basis hin stärker), Farbmarmorierung, Pigment zur Basis hin, gesprenkelte
   Eichelfarbe, feuchter Glanz der Eichel über eine stärkere Klarlackschicht nur dort. Das ringförmige Studiolicht ist
   durch eine weiche Fläche ersetzt (kein Ringreflex auf der Eichel).
5. **Zurückgezogene Vorhaut**: Bei geringer Bedeckung (< 35 %) staut sich die Vorhaut hinter dem Kranz zu einem Wulst
   (bis etwa 2,6 mm) mit unregelmäßigen Längsfalten; die Lippe ist halbrund eingerollt.
6. **Hodensack**: Birnenform, Hals reicht bis in die Schaftbasis (fließender Übergang), deutlichere Hodenwölbungen.

Alle Formen sind Darstellungsannahmen, keine Messgrößen und keine Nachbildung realer Personen.

## Folgen

- Sichtbar realistischere Oberfläche ohne Lizenzfragen; alle Regler wirken weiter.
- Etwa 2,5-mal so viele Vertices im Studio. Mit Bedarfsrendering (ADR-0013-Folgearbeit) bleibt die Last gering.
- Für Fotorealismus auf Niveau handmodellierter Profi-Modelle bleibt Variante A (ADR-0013) als Option.
