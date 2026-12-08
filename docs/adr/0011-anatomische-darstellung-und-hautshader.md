# ADR-0011: Anatomische Detaillierung und prozeduraler Hautshader

**Status:** akzeptiert · **Datum:** 2026-12-08

## Kontext
Das Penismodell soll realistischer wirken, ohne Fotos oder Fremd-Assets und ohne die Maßtreue zu verlieren.

## Entscheidung
- **Geometrie** (Modellannahmen, `domain/measurement/model-constants.ts`):
  - Anatomischer Schaftquerschnitt: dorsal Corpora cavernosa mit flacher Mittelrinne, ventral Corpus spongiosum als
    Wulst mit seitlichen Furchen. Jeder Ring wird auf den Sollumfang normiert, die Messringe sind also weiterhin **exakt**.
  - Frenulum-Kerbe an der ventralen Korona, leicht abgeflachte Eichel, senkrechter Meatus. Die Tiefe des Meatus ist durch
    den lokalen Radius begrenzt, deshalb bleibt die Spitze (Messpunkt) unverändert.
  - Hodensack als separates parametrisches Netz (Größe, Hängegrad), unabhängig von der Penis-Pose, **keine Messgröße**,
    ausblendbar. Im Vergleich ausgeblendet.
- **Material** (`rendering/materials/skin.ts`): Erweiterung von MeshPhysicalMaterial um Wrap-Lighting mit Streulicht
  (Subsurface-Näherung), Mikrorelief mit Detailabschwächung nach Bildschirmauflösung (kein Flimmern), Venen und ventrale
  Raphe, glänzendere Eichel, Fältelung des Hodensacks, Areola und kurzes Kopfhaar beim Körper. **Nur Schattierung, keine
  Geometrieänderung.** Die Maße bleiben deshalb unberührt, was die Tests am Netz belegen.
- **Licht**: Umgebungsverdeckung (N8AO, kompatibel mit orthografischer Kamera) und ACES-Tone-Mapping im realistischen
  Modus. Über „Hohe Darstellungsqualität“ abschaltbar.
- **Körperkontext im Studio**: realistischer Beckenausschnitt mit weich ausgeblendeten Rändern, schaltbar.

## Konsequenzen
- Deutlich realistischere Darstellung bei unveränderten Messgarantien.
- Höhere GPU-Last im realistischen Modus. Der medizinische Modus bleibt schlicht und schnell.
- Schamhaar ist nicht modelliert (rasiert dargestellt). Mögliche Erweiterung.
