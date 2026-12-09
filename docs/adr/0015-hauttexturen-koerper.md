# ADR-0015: Hauttexturen für den Körper (MakeHuman-Community, CC0)

Status: akzeptiert · Datum: 2026-12-09

## Kontext

Der Körper (ADR-0010) hatte bisher nur prozedurale Haut (ADR-0011): gleichmäßiger Farbton, Feinrelief per Rauschen,
gemalte Areola. Neben der fotorealistischen Vorlage (ADR-0013) wirkte er dadurch puppenhaft. Das MakeHuman-Basismesh
hm08 hat ein festes UV-Layout; die MakeHuman-Community stellt dafür Hauttexturen bereit, viele davon unter CC0.

## Entscheidung

1. **Quelle**: Asset-Paket „skins02“ (natürliche männliche Häute) der MakeHuman-Community. Verwendet werden nur
   Assets, deren Eintrag in `packs/skins02.json` die Lizenz **CC0** nennt; das Build-Skript bricht sonst ab.
   - hell: Farbe „young lightskinned male“, Variante mit dezenten Sommersprossen (MargaretToigo), Relief „Aksel“ (Mindfront)
   - dunkel: Farbe und Relief „skin male african middleage“ (Mindfront)
   Nicht gewählt: „Bronze“ (zu orange, sehr helle Töne wären nicht erreichbar), „Aksel“-Farbe (geschminktes Auge),
   Varianten mit Tattoos/Make-up/gemalter Körperbehaarung. Herkunft, Autoren, Quellseiten und SHA-256 stehen in
   `public/assets/human/skins/skins.json` und `LICENSE.md`. Die Texturen zeigen keine Genitalien.
2. **Build** (`scripts/build-human-skins.py`, Pillow): Download des Pakets, Lizenzprüfung, Umwandlung in JPEG
   (2048², zusammen etwa 2,7 MB), mittlere Hautfarbe auf Brust/Bauch je Textur.
3. **UV-Geometrie**: `scripts/build-human-assets.mjs` exportiert zusätzlich Render-Vertices je (Vertex, UV) und die
   Dreiecke darauf. Positionen und Normalen werden zur Laufzeit vom Körper-Vertex übernommen (`expandForUV`), die
   Normalen auf dem ungeteilten Netz berechnet: keine sichtbaren Nähte, **Maße unverändert**.
4. **Hautton bleibt Wahl der Person**: Es wird die Textur mit der ähnlichsten Helligkeit gewählt; der Farbfaktor
   „Ziel ÷ mittlere Texturfarbe“ (linear, begrenzt auf 0,2 … 2,5) bringt die Textur auf den gewählten Ton. Keine
   Zuordnung zu Ethnien; die Textur liefert nur Struktur (Poren, Relief, natürliche Farbschwankung).
5. **Shader**: Modus „body“ mit `SKIN_TEX`: Farbe/Relief aus den Texturen, Areola aus der Textur, prozedurales
   Feinrelief nur noch schwach für Nahansichten; Streulicht, Kopfhaar und Körperbehaarung wie bisher.
   Ohne Texturen (Ladefehler) oder in der medizinischen Ansicht: bisherige prozedurale Haut.

## Konsequenzen

- Deutlich realistischerer Körper ohne fremde Rechte; offline verfügbar (Service-Worker-Liste).
- Etwa 2,7 MB zusätzliche App-Dateien, nur geladen, wenn ein Körper angezeigt wird.
- Tests: UV-Daten gültig, Positionen identisch, Normalen an Nähten identisch, Farbfaktor trifft jeden Hautton,
  Lizenzvermerke vorhanden.
