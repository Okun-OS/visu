# Fotorealistisches Vorlagenmodell einbinden

Visu kann statt des parametrischen Modells ein **lizenziertes, texturiertes Modell** zeigen, das exakt auf die
eingegebenen Maße verformt wird (ADR-0013). Das Repository ist öffentlich: **Gekaufte oder nicht bestätigte Modelle dürfen
nie eingecheckt werden.** Quelldateien liegen in `assets-private/` (in `.gitignore`). Eingecheckt wird nur eine gebaute
Vorlage mit bestätigter, die Weitergabe erlaubender Lizenz und beigelegter `LICENSE.md` – derzeit „Realistic Penis Rigged“
von ThineCrawler (CC BY-SA 4.0) in `public/assets/genital-template/`.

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

| Weg | Stand | Hinweise |
|---|---|---|
| RenderHub | **keine Erwachseneninhalte mehr** | Seit Juli 2026 von der Plattform genommen (Ankündigung im RenderHub-Forum, Thread 14774). Frühere Angebote sind nicht mehr erreichbar (404). |
| CGTrader | ungeeignet | Die Content Policy unterstützt keine Erwachseneninhalte („We also do not support adult or violent content“), die AGB verbieten „pornographic, obscene“ Uploads. Viele noch auffindbare Angebote sind zudem **3D-Scans realer Personen**; diese sind ausgeschlossen. |
| TurboSquid | nur mit schriftlicher Freigabe | WebGL nur als Export aus Unity, Unreal, Lumberyard oder Stingray, andere Web-Anwendungen nur nach Freigabe über use@turbosquid.com. Die Lizenz verbietet „pornographic, obscene“ Zwecke. |
| Daz 3D | je Produkt prüfen | Für Apps ist eine **Interactive License** nötig. Ob sie angeboten wird, entscheidet der Urheber je Produkt. Die Inhalte dürfen Endnutzern nicht im Originalformat zugänglich sein, und der Lizenznehmer muss sie bestmöglich schützen (z. B. Verschlüsselung). Die Maskierung in Visu ist kein solcher Schutz und müsste dafür verstärkt werden. Ein offizielles Genital-Produkt für Genesis 9 konnte nicht bestätigt werden. |
| Sketchfab-Store / Fab | ungeklärt | Die Store-Lizenzen gehen in Fab über. Ob Fab Erwachseneninhalte zulässt und ob die Standardlizenz Web-Apps abdeckt, war nicht prüfbar. |
| **Auftragsarbeit** | empfehlenswert, falls A gewünscht | Eine 3D-Künstlerin oder ein 3D-Künstler modelliert ein Modell nach Vorgabe. Der Vertrag regelt die Rechte ausdrücklich: Bearbeitung, Auslieferung in einer Web-App an Endnutzer, Erwachsenen-Kontext, keine Vorlage nach einer realen Person. |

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
   `public/assets/genital-template/` und `out/`. Einchecken nur bei bestätigter Lizenz, die Weitergabe erlaubt (z. B. CC BY,
   CC BY-SA), mit `LICENSE.md` (Namensnennung, Lizenzlink, Änderungen); gekaufte Modelle nie.
5. Im Studio erscheint unter „Haut & Details“ der Schalter „Fotorealistische Vorlage verwenden“ mit der Quellenangabe.

Claude kann die Schritte 2 bis 5 übernehmen, wenn die Dateien in der Arbeitsumgebung liegen (z. B. hochgeladen) und die
Lizenzangaben vorliegen.

## 3a. Vorschau, Zusatzteile, Eichelmaske

- **Vorschau:** Stehen Angaben noch nicht fest (z. B. Lizenz nur aus zweiter Hand, Herkunft „Skulptur, kein Scan“ unbestätigt),
  werden sie in `license.unverified` aufgeführt. Gebaut wird dann nur mit `--preview`. Die App zeigt einen deutlichen
  Hinweis „Vorschau – nicht veröffentlichen“. Ohne Vorschau-Kennzeichen lehnt die App solche Vorlagen ab.
- **Hodensack als eigenes Teil:** `"parts": { "scrotum": "scrotum.obj" }`. Er wird nicht verformt, sondern starr an der
  Basis angesetzt (am Schaftrahmen ausgerichtet), mit dem Basisumfang und dem Größenregler skaliert; der Hängegrad streckt
  ihn nach unten. Ist er vorhanden, ersetzt er den parametrischen Hodensack.
- **Eichelmaske:** `"glansMask": "penis.glans.bin"` (1 Byte je Vertex, 1 = Eichel). Damit wird der Eichelkranz auch dann
  sicher erkannt, wenn der Schaft breiter ist als die Eichel.
- **Blender-Dateien:** `scripts/blender/export-template.py` öffnet die Datei ohne eingebettete Skripte, wertet das Netz mit
  allen Modifikatoren aus und schreibt die Dateien oben (bisher für „Realistic Penis Rigged“ von ThineCrawler eingerichtet).

### Aktueller Kandidat (Stand 2026-12-09)

„Realistic Penis Rigged“ von **ThineCrawler** (öffentliches Archiv des Künstlers). Die Referenzseite peniscomparator.com
nennt in ihrem Impressum (Abschnitt 8) für ihr Penismodell den Urheber ThineCrawler und die Lizenz **CC BY-SA 4.0**.
**Lizenz am 2026-12-09 vom Projektinhaber bestätigt.** Vom Urheber als 3D-Modell veröffentlicht, nicht als Scan ausgewiesen.
Die bearbeitete Vorlage liegt im Repository (`public/assets/genital-template/`, CC BY-SA 4.0 mit `LICENSE.md`); die
Namensnennung steht im Studio und in den Einstellungen unter „Lizenzen & Quellen“. Farbtextur als JPEG 4096², Normalentextur
2048² (zusammen 1,3 MB statt 19,5 MB). Vorhaut-Stufen 50 %/100 % aus dem Regler der Vorlage (ADR-0013, Nachtrag 3).

## 4. Was maßtreu ist und was von der Vorlage kommt

| Aus den Eingaben (exakt) | Aus der Vorlage |
|---|---|
| sichtbare Länge, Umfänge an Basis, Mitte und unterhalb der Eichel (Abweichung höchstens 0,6 %) | Feinform: Venen, Hautfalten, Form von Eichel, Kranz und Meatus |
| Eichelumfang (höchstens 2 %), dorsale Eichellänge, Krümmung, Seitenverhältnis | Hautbild: Farbe, Relief, Glanz (Texturen) |
| Messübersicht, Maßlinien, Vergleich, Statistik: immer aus dem parametrischen Modell | Hautton: über einen Farbfaktor angenähert |

Die Regler für Kranz-Ausprägung, Unterseitenwulst, Eichelfarbe und Vorhaut-Bedeckung wirken nur auf das parametrische
Modell. Der Regler für die Venenzeichnung steuert bei der Vorlage die Stärke der Normalenkarte.
