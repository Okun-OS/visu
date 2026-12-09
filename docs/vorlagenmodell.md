# Fotorealistisches Vorlagenmodell einbinden

Visu kann statt des parametrischen Modells ein **lizenziertes, texturiertes Modell** zeigen, das exakt auf die
eingegebenen Maße verformt wird (ADR-0013). Das Repository ist öffentlich: **Modell- und Texturdateien dürfen nie
eingecheckt werden.** Die Ordner `assets-private/` und `public/assets/genital-template/` sind deshalb in `.gitignore`.

## 1. Modell auswählen

| Kriterium | Anforderung |
|---|---|
| Herkunft | künstlerisch modelliert. **Kein 3D-Scan und keine Nachbildung einer realen Person.** |
| Inhalt | nur Penis (Schaft und Eichel). Ein Hodensack sollte ein eigenes Objekt sein und wird entfernt. Visu zeigt seinen eigenen, einstellbaren Hodensack. |
| Pose | erigiert und gestreckt, Eigenkrümmung höchstens etwa 30°. Krümmung, Länge und Umfänge stellt Visu selbst ein. |
| Variante | beschnitten oder unbeschnitten. Die Variante wird angegeben; passt sie nicht zur Einstellung, zeigt Visu das parametrische Modell. |
| Netz | geschlossene Oberfläche, Basis als Schnittkante, UV-Mapping, Größenordnung 30 000 bis 300 000 Dreiecke |
| Texturen | Farbe (Albedo), Normalen, Rauheit, je 2K oder 4K, als PNG, JPG oder WebP |
| Format | OBJ (Texturen als Dateien) oder GLB ohne Draco-Kompression (Texturen eingebettet). FBX oder BLEND vorher als OBJ oder GLB exportieren. |

## 2. Lizenz prüfen (vor dem Kauf)

Alle Punkte müssen mit „ja“ beantwortet sein. Bei Zweifeln den Anbieter um eine schriftliche Bestätigung bitten.

1. Ist **Bearbeitung** erlaubt? Die Verformung auf die Maße ist eine Bearbeitung.
2. Ist die **Auslieferung in einer Anwendung an Endnutzer** erlaubt, auch in einer Web-App?
   - Web-Apps laden die Dateien in den Browser. Viele Stock-Lizenzen verbieten die Weitergabe als eigenständige Datei.
   - Visu packt Netz und Texturen in ein eigenes, maskiertes Format. Das ist **kein Kopierschutz**. Ob es den Lizenzbedingungen genügt, muss die Lizenz oder der Anbieter bestätigen.
3. Ist die Nutzung in einer **Anwendung für Erwachsene** erlaubt?
4. Ist eine **Namensnennung** verlangt? Dann wird der Text im Studio angezeigt (`attributionText`).
5. Ist die geplante Verwendung abgedeckt (privat, später ggf. kommerziell)?

### Marktplätze im Vergleich (Stand 2026-12-09, keine Rechtsberatung)

| Marktplatz | Web-App erlaubt? | Bearbeitung | Hinweise |
|---|---|---|---|
| RenderHub | ja, mit **Extended Use License** („computer/web/mobile games … software“). Eine Pflicht zu einem nicht extrahierbaren Format wurde im Lizenztext nicht gefunden. | ja | Weitergabe nur als Teil eines größeren Werks. „Personal Use Only“ gilt nur für nicht-kommerzielle Nutzung. Quelle: renderhub.com/info/3d-content-licensing |
| TurboSquid | WebGL nur als Export aus Unity, Unreal, Lumberyard oder Stingray. Andere WebGL-Anwendungen brauchen eine Freigabe über use@turbosquid.com. | ja | Verbietet „pornographic, obscene“ Zwecke. Ohne schriftliche Freigabe nicht geeignet. |
| CGTrader | als „Incorporated Product“, das ohne Reverse Engineering nicht extrahierbar ist | ja | Viele Angebote sind **3D-Scans realer Personen**; diese sind ausgeschlossen. |
| Sketchfab-Store / Fab | in Apps und Spielen, solange das Modell nicht einzeln herunterladbar ist | ja | Store-Lizenzen gehen in Fab über; die aktuellen Bedingungen dort prüfen. |

## 3. Einbinden

1. Dateien nach `assets-private/genital-template/` kopieren, z. B. `model.obj`, `albedo.jpg`, `normal.png`, `roughness.png`.
2. Platzierungshinweise ermitteln: `node scripts/build-genital-template.mjs --suggest`. Die Ausgabe nennt die Hauptachse
   und beide Enden. Prüfen, welches Ende die Spitze ist.
3. `assets-private/genital-template/template.config.json` anlegen:

```json
{
  "model": "model.obj",
  "circumcision": "circumcised",
  "textures": { "albedo": "albedo.jpg", "normal": "normal.png", "roughness": "roughness.png" },
  "hints": {
    "base": [0.0, 0.0, 0.0],
    "tip": [0.0, 0.0, 0.15],
    "dorsal": [0.0, 1.0, 0.0]
  },
  "license": {
    "title": "Name des Modells",
    "author": "Urheber/Shop",
    "source": "https://…",
    "license": "Name der Lizenz",
    "licenseUrl": "https://…",
    "acquired": "2026-12-09, Bestellnummer …",
    "allowsModification": true,
    "allowsDistributionInApp": true,
    "isScanOfRealPerson": false,
    "adultContentAllowed": true,
    "attributionRequired": false
  }
}
```

   - `base`: Mittelpunkt der Basisfläche (Modellkoordinaten). `tip`: Spitze der Eichel. `dorsal`: Richtung nach oben (Rückseite).
   - Optional `hints.coronaDorsalFraction` (0 bis 1): Lage des dorsalen Kranzscheitels als Anteil der Länge. Nur nötig,
     wenn die Automatik daneben liegt, etwa bei einem Vorhautwulst, der breiter ist als der Kranz.
4. Bauen: `node scripts/build-genital-template.mjs` und danach `npm run build`. Das Ergebnis liegt in
   `public/assets/genital-template/` und `out/`, **nicht im Repository**.
5. Im Studio erscheint unter „Haut & Details“ der Schalter „Fotorealistische Vorlage verwenden“ mit der Quellenangabe.

Claude kann die Schritte 2 bis 5 übernehmen, wenn die Dateien in der Arbeitsumgebung liegen (z. B. hochgeladen) und die
Lizenzangaben vorliegen. Die Dateien werden dabei nicht eingecheckt.

## 4. Was maßtreu ist und was von der Vorlage kommt

| Aus den Eingaben (exakt) | Aus der Vorlage |
|---|---|
| sichtbare Länge, Umfänge an Basis, Mitte und unterhalb der Eichel (Abweichung höchstens 0,6 %) | Feinform: Venen, Hautfalten, Form von Eichel, Kranz und Meatus |
| Eichelumfang (höchstens 2 %), dorsale Eichellänge, Krümmung, Seitenverhältnis | Hautbild: Farbe, Relief, Glanz (Texturen) |
| Messübersicht, Maßlinien, Vergleich, Statistik: immer aus dem parametrischen Modell | Hautton: über einen Farbfaktor angenähert |

Die Regler für Kranz-Ausprägung, Unterseitenwulst, Eichelfarbe und Vorhaut-Bedeckung wirken nur auf das parametrische
Modell. Der Regler für die Venenzeichnung steuert bei der Vorlage die Stärke der Normalenkarte.
