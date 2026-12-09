# Penis-Vorlage – Herkunft und Lizenz

**„Realistic Penis Rigged“** von **ThineCrawler**
Quelle: ThineCrawler's Archive (öffentlicher Ordner des Urhebers), Datei `Models/Realistic_Penis_Rigged.zip`
Lizenz: **Creative Commons Namensnennung – Weitergabe unter gleichen Bedingungen 4.0 International (CC BY-SA 4.0)**
https://creativecommons.org/licenses/by-sa/4.0/deed.de

Die Lizenz wurde am 2026-12-09 vom Projektinhaber bestätigt. Das Modell ist vom Urheber als 3D-Modell veröffentlicht
und nicht als Scan einer realen Person ausgewiesen.

## Änderungen (Bearbeitung im Sinne der Lizenz)

- In Blender in Penis und Hodensack getrennt, Eichelbereich als Maske exportiert (`scripts/blender/export-template.py`)
- Farbtextur als JPEG (4096², Qualität 86), Normalentextur auf 2048² verkleinert (JPEG, Qualität 92)
- Vorhaut-Stufen 50 % und 100 % (über der Eichel) über den Steuerknochen „Foreskin_CTRL“ der Vorlage exportiert;
  die App blendet je nach Regler „Bedeckung der Eichel“ zwischen Grundform und Stufen
- In ein eigenes Binärformat gepackt (`scripts/build-genital-template.mjs`)
- Zur Laufzeit maßtreu auf die eingegebenen Maße verformt (Länge, Umfänge, Eichel, Krümmung; ADR-0013)

## Lizenz dieser Dateien

`template.bin` und `template.json` sind eine Bearbeitung des Originals und stehen ebenfalls unter **CC BY-SA 4.0**
(Weitergabe unter gleichen Bedingungen). Diese Lizenz gilt nur für diese Asset-Dateien, nicht für den Programmcode der App.
