# ADR-0004: Prozedurale, testbare Geometrie ohne Fremd-Assets

**Status:** akzeptiert · **Datum:** 2026-12-08

## Kontext
Gefordert ist eine anatomisch plausible, maßgetreue Darstellung statt eines Zylinders.
Lizenzierte 3D-Modelle sind nicht festgelegt. Fremd-Assets bergen Rechte- und Maßtreue-Risiken.

## Entscheidung
Die Geometrie wird prozedural aus Parametern erzeugt:

1. **Mittellinie**: Kreisbogen konstanter Krümmung (Gesamtwinkel θ, Richtung φ) mit
   rotationsminimierendem Rahmen. Bei θ = 0 ist sie eine Gerade.
   Sehne `c = s · sin(θ/2)/(θ/2)` ist analytisch, daher lässt sich jede Längendefinition exakt lösen.
2. **Querschnitt**: Ellipse mit Seitenverhältnis (Breite/Höhe). Die Halbachsen werden über die
   Ramanujan-II-Formel bestimmt, danach wird das Polygon auf den **exakten Zielumfang** skaliert.
3. **Radiusprofil** entlang der Mittellinie: monotone kubische Interpolation (Fritsch-Carlson)
   zwischen Basis-, Mitten- und Distalumfang, sodass zwischen den Stützstellen kein Überschwingen auftritt.
   Danach folgen der Sulcus (Kranzfurche), eine **schräge Korona** (dorsal weiter proximal als ventral),
   die Eichel mit wählbarer Form (abgerundet, konisch, ausgeprägt) als Superellipsen-Profil und ein
   angedeuteter Meatus.
4. **Vorhaut** (falls nicht beschnitten): separate Schale mit Bedeckungsgrad 0–1.
5. Messstellen-Ringe liegen exakt auf den Messpositionen, damit Umfänge am Netz geprüft werden können.

Rendering-Materialien verändern keine Geometrie. Die Kamera ist für Messansichten orthografisch.

## Konsequenzen
- Maße sind am Netz beweisbar (Tests: Länge, Sehne, Umfang, Volumen).
- Realismus ist begrenzt (keine Fotomaterialien). Hauttöne und Shading erfolgen prozedural, eine spätere
  Erweiterung um lizenzierte Texturen ist vorgesehen (Material-Schicht austauschbar).
- Modellannahmen (Eichel-Proportionen, Sulcus-Tiefe, Koronaneigung) sind dokumentiert
  (`docs/messprotokoll.md`, Abschnitt Modellannahmen) und keine Messwerte realer Personen.
