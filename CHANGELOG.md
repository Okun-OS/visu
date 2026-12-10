# Changelog

## 0.18.0 – 2026-12-10 (Penis-Verifizierung per Umriss)

### Hinzugefügt
- **„Als Umriss einreichen“** (Penislänge, auch mit Selbstauskunft): Das Foto der Foto-Messung verlässt das Gerät nicht.
  Die App erzeugt daraus auf dem Gerät ein Umrissbild – einfarbiger Umriss plus schwarz-weiß binarisierter
  Zollstock-Streifen, PNG mit fester Palette ohne Kantenglättung – und zeigt vor dem Senden genau dieses Bild. Eigene
  Einwilligung; bei unbrauchbarem Foto ein Hinweis zum Neu-Aufnehmen (glatter, kontrastreicher Untergrund, gutes Licht)
- **Segmentierung ohne ML** (`domain/verification/silhouette.ts`): Korridor um die Achse Ansatz→Spitze, schatten-robustes
  Hintergrundmodell, Haut- und Zollstock-Farbmodell, Querschnitt-Verfolgung mit senkrechtem Schnitt am Ansatz; das Ende
  ergibt sich aus den Pixeln, auch über die markierte Spitze hinaus. Machbarkeit auf 96 synthetischen Testbildern:
  Ende des Umrisses im Median 0,5 mm (höchstens 2,1 mm) von der wahren Spitze
- **Prüfung im Browser der Moderation vor jeder Anzeige**: eigener, strenger PNG-Decoder (genaue Palette, keine
  Zusatzblöcke), Umriss nur im Korridor, Schwarz nur im Zollstock-Band, eine lochfreie Fläche mit glattem Rand und je
  Querschnitt nur ein Abschnitt. Sonst „Kein gültiges Umrissbild – nicht angezeigt“ und nur Ablehnen
- **Moderation**: Umriss mit Skalenmarken, Ansatz/Spitze und Abstand Umriss-Ende ↔ Spitze; Bestätigen erst nach drei
  Prüfpunkten („Maßstab am Zollstock passt“, „Umriss endet an der markierten Spitze“, „Form ist plausibel“). Umrisse
  prüfen alle nicht gesperrten Moderationskonten, auch ohne echte Altersbestätigung
- **„per Umriss geprüft“** neben bestätigten Werten (Meine Verifizierungen, Kartendetails, Hinweis am Kennzeichen); das
  Kennzeichen bleibt „verifiziert“
- Server: `evidence` (`photo`|`silhouette`) bei Einreichungen, in Warteschlange, Einzelabruf, „Meine Verifizierungen“ und
  Export, `basis` an bestätigten Werten; `GET /verification/moderator-keys?kind=penisLength&evidence=silhouette`;
  Migration 6 (Spalte `evidence` in `verification_submissions` und `value_verifications`, Standard `photo`)

### Geändert
- Moderation ohne echte Altersbestätigung sieht Körpergrößen- und Umriss-Einreichungen; Penisfotos bleiben bei
  Einreichenden und Prüfenden an eine echte Altersbestätigung gebunden
- Verschlüsselung: Umrisse sind zusätzlich als „Umriss“ gebunden (AAD) – ein vertauschter Nachweis lässt sich nicht
  entschlüsseln; Foto-Bindung unverändert
## 0.17.0 – 2026-12-10 (Werbung für die Verifizierung)

### Hinzugefügt
- **Hinweise „Werte verifizieren lassen“** an mehreren Stellen – einladend, ohne Bewertung: glaubwürdige Werte,
  Abzeichen „verifiziert“ auf Modellkarten, Ranglisten „nur verifizierte“, Vergleiche mit geprüften Werten. Nur online,
  angemeldet und wenn der Server die Verifizierung anbietet (`verification: true` in `GET /health`)
  - **Community-Übersicht**: Banner mit drei Schritten („Mit Foto und Zollstock messen · Einreichen · Abzeichen“), solange
    kein Wert bestätigt ist; bei offener Einreichung „wird geprüft“
  - **Meine Modellkarten**: Banner über dem Bereich „Verifizierung“ mit dem eigenen Stand (immer sichtbar)
  - **Studio** (bei der Messübersicht): „Körpergröße/Penislänge per Foto messen“ startet die vorhandene Foto-Messung;
    nach einer Foto-Messung „Foto-Messung fertig – jetzt zur Verifizierung einreichen“
  - **Vergleich**, **Statistik** (bei „Du“), **Ranglisten** (beim Filter „nur verifizierte“) und **Bibliothek**: je eine
    Hinweiszeile
  - **Kontomenü**: Stand je Art („Körpergröße ✓ · Penis –“) mit „Verifizieren“
- „Später“ blendet einen Hinweis 14 Tage lang aus (je Ort, `visu-promo-verify-<ort>` in localStorage; „Alle lokalen
  Daten löschen“ entfernt es mit). Kontomenü und „Meine Modellkarten“ zeigen immer den Stand
- Der eigene Stand (`GET /verification/mine`) wird einmal geladen und von allen Hinweisen geteilt (höchstens einmal pro
  Minute neu); Foto-Messungen dieser Sitzung, die noch nicht eingereicht sind, werden erkannt

### Geändert
- Teaser vor der Registrierung: Kachel und Vorteil „verifiziert“ erklären jetzt Ablauf und Nutzen (Foto mit Zollstock,
  Bestätigung durch die Moderation, Abzeichen, Ranglisten „nur verifizierte“)

## 0.16.0 – 2026-12-10 (Körpergröße verifizieren mit Selbstauskunft)

### Geändert
- **Körpergröße verifizieren** geht jetzt mit der Selbstauskunft: Foto mit Zollstock (in Kleidung), die Moderation prüft
  und bestätigt. Eigene Einwilligung für das Körpergrößen-Foto
- Penismaße bleiben an eine echte Altersbestätigung gebunden – für Einreichende und Prüfende; Hinweis direkt am Eintrag
- Moderation ohne echte Altersbestätigung sieht und prüft nur Körpergrößen-Einreichungen
- Server: Schlüssel der Moderation je Art (`GET /verification/moderator-keys?kind=…`)

## 0.15.0 – 2026-12-10 (Altersprüfung: Selbstauskunft mit Geburtsdatum)

### Hinzugefügt
- **Altersabfrage mit Geburtsdatum**: beim ersten Start Tag/Monat/Jahr (drei beschriftete Felder) und die Versicherung,
  dass es stimmt und man mindestens 18 ist; unmögliche Daten werden erklärt. Das Geburtsdatum bleibt auf dem Gerät
- **Zweite Stufe bei der Registrierung**: Geburtsdatum (vorausgefüllt) plus „Wie alt bist du?“ – muss zusammenpassen
- **Unter 18**: Hinweis „nur für Erwachsene“ und 24 Stunden Sperre auf dem Gerät (kein schnelles Umtippen)
- **Dokumentation der Versicherung** auf dem Server: Kennung der versicherten Textfassung (`age_declaration`,
  Migration 5) neben dem Zeitpunkt der Einwilligungen, im Datenexport enthalten – kein Geburtsdatum auf dem Server
- Hinweis in Nutzungsbedingungen und Verifizierung: Bei Verdacht auf Minderjährigkeit wird das Konto dauerhaft gesperrt
  und der Fall gemeldet

### Geändert
- Selbstauskunft ist eine bewusst wählbare Betriebsart (`AGE_VERIFICATION=self` + `VISU_ALLOW_SELF_AGE=1`); die
  Hinweise „Testbetrieb“ entfallen (bleiben nur beim Testanbieter `mock`)
- Foto-Verifizierung intimer Maße bleibt an eine echte Altersbestätigung gebunden (ADR-0019, Ergänzung)

## 0.14.0 – 2026-12-10 (Konten: „Modell bauen“ kostenlos, alles andere mit Konto, verschlüsselte Synchronisation)

### Hinzugefügt
- **Verschlüsselte Synchronisation (Datentresor)**: Personen, Vergleiche und Wettbewerbe Ende-zu-Ende-verschlüsselt im
  Konto, auf jedem Gerät nach der Anmeldung verfügbar; der Server sieht nur Chiffretext, Größe und Zeitstempel
- **Kontomodus** für den gehosteten Betrieb (App und Server unter einer Adresse, z. B. Railway): Online automatisch an,
  ohne Schalter und Adresse; ohne Anmeldung nur **„Modell bauen“**, alles andere mit **kostenlosem Konto**. Server meldet
  `accountRequired` in `GET /health` (`VISU_ACCOUNT_REQUIRED`, Standard an, wenn der Server die App ausliefert)
- **„Modell bauen“** (`/modell/`): kostenloser Penis-Konfigurator mit 3D-Ansicht, Messübersicht, Bild speichern,
  Druck/SVG; eigener lokaler Entwurf; nach der Registrierung **„Mein Modell übernehmen“** als neue Person ins Studio
- **Anmelden/Registrieren in der Kopfzeile** (Dialog) und Kontomenü (Pseudonym, Konto verwalten, Abmelden);
  Einwilligung zur Verbindung im Registrierungsformular; Anmeldung bleibt nach dem Neuladen erhalten
- **Teaser statt leerer Sperre**: unscharfe Vorschau jeder gesperrten Seite mit „Mit kostenlosem Konto freischalten“,
  Vorteile, animierte Kacheln (Ganzkörper-Vergleich, Rücken an Rücken, Füße, „Du“ in der Statistik, Vergleich in
  Worten, Abzeichen „verifiziert“, Show-Modus) – reines SVG/CSS, „Bewegung reduzieren“ wird beachtet; gesperrte
  Navigationspunkte mit Schloss, „Modell bauen“ zuerst; Einladungen zum kostenlosen Konto im Kopf von „Modell bauen“,
  nach der ersten Änderung und beim Speichern
- **Englisch vor der Registrierung** (im Kontomodus, solange keine Sprache gewählt wurde); Sprachauswahl bleibt
- **Wiederherstellungsschlüssel („Passwort vergessen?“ ohne E-Mail)**: bei der Registrierung einmal angezeigt (Kopieren,
  Textdatei, Bestätigung „gespeichert“); Zurücksetzen mit Pseudonym + Schlüssel + neuem Passwort, danach neuer Schlüssel;
  Nachrichten bleiben lesbar; neuer Schlüssel jederzeit unter Konto. Server: `POST /auth/recover`,
  `POST /auth/recover/reset`, `POST /me/recovery` (nur scrypt des Verifizierers gespeichert, gleiche Antwort für
  unbekannte Pseudonyme, eigene Drosselung, Ratenlimit)

### Geändert
- Einstellungen: gehostet ohne Server-Adresse und Schalter (nur Anzeige der Verbindung); im Kontomodus abgemeldet nur
  Sprache, Einheiten/Darstellung und Altersbestätigung
- Passworthinweis: „kein Zurücksetzen“ ersetzt durch den Wiederherstellungsschlüssel
- Kontomenü: Synchronisationsstatus („Jetzt synchronisieren“) und Abmelden mit Rückfrage (ausstehende Änderungen
  hochladen, lokale Daten auf diesem Gerät optional löschen)
- „Alle lokalen Daten löschen“ erklärt jetzt, dass die verschlüsselte Kontokopie erhalten bleibt und erst mit dem Konto
  gelöscht wird
- Datenschutztexte an die Synchronisation angepasst (Einwilligung bei der Registrierung, Altersabfrage, Online-Hinweis,
  Vorteile-Liste): Personen, Vergleiche und Wettbewerbe werden mit Konto Ende-zu-Ende-verschlüsselt gesichert; lesbar
  verlässt das Gerät nur, was man selbst veröffentlicht oder exportiert. „Es gibt keinen Server“ entfällt

## 0.13.0 – 2026-12-10 (Animierter Ganzkörper-Vergleich und Show-Modus)

### Hinzugefügt
- **Animationen im Ganzkörper-Vergleich** (Personen mit Skelett, echte Geh- und Armbewegungen): Einlauf, sichtbares
  Umsortieren, Messlatte wie beim Arzt, Wachsen, Absätze/Podest fahren hoch, Rücken an Rücken als Szene mit Hand über
  den Köpfen, Begegnung mit Blickkontakt, Arm-hoch-Wettbewerb, durch die Tür gehen (Ducken nur, wenn nötig)
- **Bühne**: Drehbühne, Sonne mit Schatten, Überlagern (alle an einem Fleck, durchscheinend), Höhenlinien
- **Ich-Perspektive** mit Kamerafahrt in die Augen einer Person, **Fotobox** mit Countdown und Blitz,
  **Was-wäre-wenn**-Regler für die Körpergröße (nur Vorschau, nie gespeichert)
- **Show-Modus**: Einlauf → Messlatte → Sortieren → Rücken an Rücken → Arm hoch → Drehbühne → Ergebnistafel → Foto
- Bei „Bewegung reduzieren“ erscheinen sofort die Endzustände

## 0.12.0 – 2026-12-10 (Größenvergleich erweitert, Foto-Messung, Altersprüfung und Verifizierung)

### Hinzugefügt
- **Männer zum Größenvergleich** (Mann Ø 180,3 cm laut Mikrozensus 2025, 18–59 Jahre; klein 169,0 / groß 191,6 cm)
- **Einordnung der Körpergröße** („größer als etwa 80 % der Männer in Deutschland“) und **Proportionen-Vergleich**
  (Innenbein, Hüfthöhe, Schulter- und Hüftbreite, Fuß im Verhältnis zur Größe, mit Mittelwerten von Männern/Frauen)
- **Schuhe/Absätze und Podest** je Person, „Auf Augenhöhe bringen“, **Raum-Referenzen** in Originalgröße
  (Türrahmen mit lichter Höhe 1,97 m nach DIN 18100, Küchenarbeitsplatte, Bartisch, Basketballkorb, Decke, Hängeschrank)
- **Skelett und Posen** für den realistischen Körper (Gehen, Arm hoch, Ducken, Kopf drehen, Blickkontakt) als
  Grundlage für Animationen
- **Bild speichern**: 3D-Ansicht mit Beschriftungen als PNG
- **Mit Foto messen** (Studio): Körpergröße, Penislänge und -umfang per Foto mit Zollstock/Maßband; Maßstab über zwei
  Skalenmarken, Punkte mit Lupe; das Foto bleibt auf dem Gerät; Kennzeichnung „foto-gemessen“
- **Echte Altersprüfung** über einen externen Anbieter (austauschbar, z. B. OpenID Connect; Selfie-Altersschätzung oder
  Online-Ausweis), gespeichert wird nur „bestätigt am … über …“
- **Verifizierung durch Moderation**: Foto Ende-zu-Ende-verschlüsselt für Moderatoren einreichen, Prüfung im Browser,
  Foto wird nach Entscheidung sofort gelöscht (spätestens nach 14 Tagen); Abzeichen „verifiziert“ in Galerie und
  Ranglisten, Filter „nur verifizierte“; abgeschaltet, bis ein Altersprüfdienst angebunden ist (`VISU_VERIFICATION`)

## 0.11.0 – 2026-12-10 (Frauen zum Größenvergleich, Rücken an Rücken mit Berührung, direktere Kommentare)

### Hinzugefügt
- **Frauen zum Größenvergleich** (ohne Modell) mit weiblichem Körper und langen Haaren (MakeHuman, CC0):
  Ø 167,1 cm (Mikrozensus 2025, Frauen 18–59), klein 156,5 cm, groß 177,7 cm; Proportionen aus ANSUR II
- Fußvergleich „Sohle an Sohle“ (zwei Füße gegenüber, von der Seite) und „Aufrecht“ (Reihe, Zehen oben)
- „Vergleich in Worten“ direkter: Zahlen zuerst, Rangliste (Länge, Umfang, Volumen), schlaff → erigiert in Prozent
  (verspielt mit „Grower“/„Shower“), Reihenfolge-Wechsel zwischen den Zuständen, Einordnung in Veale 2015 nur bei
  passendem bzw. eingeschränkt passendem Protokoll (gekennzeichnet); Alltagsvergleiche erst danach

### Geändert
- Rücken an Rücken: Abstand aus dem Rückenprofil je Höhe und Seite – die Körper berühren sich wirklich
- Mehr Platz über den Köpfen für versetzte Namensschilder

## 0.10.0 – 2026-12-09 (Personen-Studio, Füße, viele Personen im Vergleich, echte Statistik)

### Hinzugefügt
- **Ein Studio für die ganze Person**: Körper, Beine & Füße und Penis in einem Panel (Filter Alles/Körper/Penis),
  Ansicht „Ganzer Körper“ oder „Penis-Detail“, Körperkennzahlen mit Annahmen
- **Personenleiste**: alle gespeicherten Personen im Studio, Wechsel per Klick, „Neue Person“, Rückfrage bei
  ungespeicherten Änderungen (speichern/verwerfen)
- **Innenbeinlänge** (statt „Beinlänge“), optionale **Hüfthöhe** (bestimmt ohne Innenbeinlänge die Beinlänge des
  Modells), **Fußlänge** oder **Schuhgröße** EU/UK/US (gekennzeichnete Näherung); Füße des 3D-Körpers exakt auf Länge
- **Compare**: bis zu 12 Personen, Personen im Bild greifen und über den Boden verschieben, Reihenfolge nach
  Körpergröße/Penislänge, ◀ ▶ in der Liste, Aufstellung zurücksetzen; neue Szene **Füße** mit Fußlänge, Schuhgröße
  und Maßband; **„Vergleich in Worten“** sachlich oder verspielt (DE/EN/FR), Zahlen exakt, Humor ohne Wertung
- **Statistik-Dashboard**: echte Referenzverteilungen mit dir und deinen Personen eingezeichnet; Körpermaße aus
  ANSUR II (empirische Perzentile, selbst aus den Rohdaten berechnet), Penismaße nach Veale 2015/Herbenick 2014
- Beispielpersonen mit konstruierter Fußlänge (Körpergröße × 0,154, ANSUR-II-Verhältnis)

### Geändert
- Fußvergleich: neue Standard-Aufstellung „Aufrecht“ – je Person ein Fuß, Ferse auf dem Boden, Zehen nach oben,
  nebeneinander mit senkrechtem Maßband; neu „Sohle an Sohle“ – zwei Füße gegenüber, Fußsohlen aneinander, von der
  Seite, Unterschied der Zehenspitzen markiert; „Draufsicht“ (Raster) weiterhin wählbar
- Körpergröße im Studio von 1,00 bis 2,30 m per Regler (Eingabe 0,50–2,80 m); Warnbereiche und Regler für
  Innenbeinlänge, Hüfthöhe, Fuß, Schulter- und Hüftbreite entsprechend erweitert
- Statistik am unteren Rand: „kleiner als mehr als 99,9 %“ statt „größer als weniger als 0,1 %“
- Seite „Body“ entfällt; frühere Links öffnen das Studio in der Ganzkörperansicht
- Design aufgefrischt: Farbverläufe mit zweitem Akzent, Navigation mit Akzentbalken, Karten mit Tiefe, Bühne mit
  Vignette, sanftes Einblenden (reduzierte Bewegung respektiert)
- Maßlinien am Körper im hellen Thema gut sichtbar

## 0.9.0 – 2026-12-09 (Online-Funktionen und Railway)

### Hinzugefügt
- Optionale Online-Funktionen (ADR-0018), nur nach ausdrücklichem Einschalten in den Einstellungen:
  Konten ohne E-Mail (Passwort verlässt das Gerät nie), Forum, Gruppen mit Chat, **Ende-zu-Ende-verschlüsselte
  Direktnachrichten**, Galerie mit Modellkarten (Veröffentlichung je Karte mit Einwilligung), Ranglisten (nur gleiches
  Messprotokoll), Online-Wettbewerbe, Profile, Melden/Blockieren, Moderation mit Audit-Log, Premium-Berechtigungen
  (von Admins vergeben, keine Zahlungen)
- Server unter `server/` (Fastify, SQLite), API-Vertrag `domain/online/contract.ts`, Datenexport und Kontolöschung
- Geschlossene Beta: Registrierung nur mit Einladungscode (`VISU_REGISTRATION_CODES`), Admin-Ersteinrichtung
  (`VISU_BOOTSTRAP_ADMINS`)
- Railway: ein Dienst liefert App und API unter derselben Adresse (`Dockerfile`, `npm run build:railway`,
  `start:railway`), App mit Content-Security-Policy, Kompression und Cache-Regeln; Anleitung `docs/deploy-railway.md`
- Entwürfe: Datenschutz-Folgenabschätzung, Verarbeitungsverzeichnis, Community-Regeln, Betriebs-Checkliste
- Tests: Server (Konten, Rechte je Objekt, CSRF, Blockieren, Moderation, Wettbewerbe, Export/Löschung, Beta-Modus,
  statische Auslieferung), App (Kryptografie, API-Client, Sitzung), Browser-Ablauf mit zwei Konten gegen den echten Server

### Behoben
- Schein-Salze für unbekannte Pseudonyme im selben Format wie echte (keine Kontoaufzählung über die Salzlänge)
- Blockierung verhindert nur noch das Senden; der bisherige verschlüsselte Verlauf bleibt lesbar

## 0.8.0 – 2026-12-09 (Lebendiger Vergleich, Vorhaut in der Vorlage, Vorlage im Repository)

### Hinzugefügt
- Fotorealistische Vorlage „Realistic Penis Rigged“ (ThineCrawler, CC BY-SA 4.0) im Repository, mit Lizenzdatei und
  Bereich „Lizenzen & Quellen“ in den Einstellungen
- Vorhaut stufenlos über die Eichel (Regler „Bedeckung der Eichel“), aus dem Vorhaut-Regler der Vorlage exportiert und
  maßtreu mitverformt
- Vergleich: „Aufrecht am Boden“, Zustand erigiert/schlaff gesamt und je Modell (nur mit eingegebenen Maßen),
  Überblenden A → B, Querschnitt-Scheiben, Ratemodus mit Aufdecken
- Animierte Übergänge: Modelle wachsen beim Erscheinen und wachsen/schrumpfen bei Zustandswechsel; sanfte Kamerafahrten;
  Karten blenden ein (bei „Bewegung reduzieren“ ohne Animation)
- Maßband zum Anlegen (rollt sich ab, cm- bzw. inch-Skala), im Vergleich und im Studio
- Datenleiste unter dem Viewer: Werte je Modell nebeneinander, Zahlen laufen bei Änderungen mit
- Ganzer Körper: Zoom auf das Becken (Schalter oder Klick auf einen Körper), keine Zahlen am Penis
- Studio: zweiter Zustand (z. B. schlaff) eingeben und verlustfrei umschalten

### Geändert
- Handbreiten nur noch als Ringe (ohne Füllung); Ratemodus mit echter Haut statt dunkler Silhouetten
- Am ganzen Körper gilt immer die echte Pose (schlaff hängend)

### Wettbewerbe (hinzugefügt)
- Format wählbar – Rangliste, K.-o.-Duelle (Turnierbaum mit Setzung nach Wert oder per Seed, Freilose,
  Gleichstand nach Gleichstandsregel), Schätz-Duell (verdeckter Zielwert, kleinster Abstand gewinnt)
- Ziel als eigene Auswahl („größter Wert“/„kleinster Wert“); neues Kriterium Körpergröße (aus Profil oder eingegeben)
- „Am nächsten am Durchschnitt“ mit Quelle (Veale et al. 2015 u. a.); nur Datensätze mit passendem Messprotokoll wählbar;
  bei Eingabe wird der Messwert eingegeben und nur die Abweichung übermittelt
- Schätz-Duell: Einladung enthält nur einen gesalzenen SHA-256-Fingerabdruck; nach dem Ende Auflösungs-Datei mit Prüfung
- Größenklassen nach Körpergröße (Standard < 170, 170–< 185, ≥ 185 cm; editierbar) mit Rangliste je Klasse
- Team-Wertung (Mittelwert, n, Mindestgröße; Team-Namen ohne Beachtung der Groß-/Kleinschreibung)
- Körpergröße und Team als optionale, einzeln freigegebene Zusatzangaben (nur wenn der Wettbewerb sie nutzt)
- 3D-Aufstellung der ersten 12 nach Rang (Länge/Umfang), beschriftet „nicht eingereichte Maße sind Standardwerte“
- ADR-0017, Tests für Turnierbaum (2/3/5/8 Einträge, Freilose, Gleichstand, Determinismus), Klassen, Teams,
  Verpflichtung (inkl. manipulierter Auflösung), Körpergröße und Abwärtskompatibilität

### Wettbewerbe (geändert)
- Austauschdateien mit neuen Feldern tragen `formatVersion: 2`; Dateien ohne neue Felder bleiben Version 1

## 0.7.0 – 2026-12-09 (Hauttexturen, neue Vergleichsarten, Beispielpersonen)

### Hinzugefügt
- Körper mit Hauttexturen der MakeHuman-Community (CC0, je Asset geprüft), helle und dunkle Variante mit Relief;
  der gewählte Hautton bleibt maßgeblich (Farbfaktor), Texturkoordinaten ohne sichtbare Nähte (ADR-0015)
- Vergleich „Ganzer Körper“: Personen nebeneinander, Rücken an Rücken oder gegenüber, jede mit eigenem, an ihre
  Körperdaten angepasstem Körper; Namen und Körpergröße über dem Kopf
- Größenverhältnis „reicht bis“: Scheitel, Augenhöhe und Penisansatz am Körper der anderen Person (Kinn, Schultern,
  Brustwarzen, Bauchnabel, Schritt, Knie …) mit Abstand und Anteil der Körpergröße – aus den jeweiligen Proportionen
- Nur Modelle: neue Anordnung „Spitze an Spitze“
- Handbreiten einer durchschnittlichen Frauen- bzw. Männerhand (ANSUR II) im Studio und im Vergleich, mit Zählung
- Bibliothek: 10 synthetische Beispielpersonen (160–200 cm × kleiner/großer Penis, Mittelwert ± 1,5 SD nach Veale 2015)
  mit Schnellvergleichen; im Vergleich direkt auswählbar
- Hinweis im Vergleich, welche Modelle ohne fotorealistische Vorlage dargestellt werden (andere Variante, Überlagerung)
- ADR-0016, Quellen (ANSUR II mit Prüfsummen), Tests für Anordnung, Messpunkte, Handbreiten, Beispielpersonen, Armhaltung

### Geändert
- Arme hängen natürlich seitlich; die Hände verdecken den Penisansatz in Profilansichten nicht mehr
- Kamera mit größerer Tiefe (ganze Personen nebeneinander)

## 0.6.0 – 2026-12-09 (Vorlage aus dem Archiv des Künstlers, Vorschau)

### Hinzugefügt
- Vorlagen-Pipeline: Vorschaumodus für noch unbestätigte Lizenz/Herkunft (deutlicher Hinweis in der App),
  Hodensack als starres Zusatzteil, Eichelmaske, Blender-Export ohne eingebettete Skripte (`scripts/blender/export-template.py`)
- Studio: Knopf „Auf ‚unbeschnitten‘ umstellen“, wenn die Vorlage nur diese Variante hat
- Größenvergleich mit Alltagsgegenständen: 27 Gegenstände von microSD-Karte bis Basketball mit festgelegten Maßen
  (Normen, Regelwerke, Ausgabestellen), gruppiert nach klein/mittel/groß, im Viewer per Maus oder Finger verschiebbar,
  im Vergleich und neu auch im Studio („Größenvergleich“); die Kamera passt sich beim Verschieben nicht neu an
- Tests: Vorschaumodus, Zusatzteil, Eichelmaske, starre Platzierung; Katalog der Gegenstände; E2E Größenvergleich

### Behoben
- Körperkontext: ausgeblendete Körperteile (z. B. die Hand in der freien Ansicht) verdecken nichts mehr

## 0.5.0 – 2026-12-09 (Variante B: Realismus aus eigener Erzeugung)

### Hinzugefügt
- Venen als echte Geometrie: dorsale Vene, laterale Hauptvenen, Seitenäste; Höhe und Breite über die Venenzeichnung,
  wählbares Venenmuster („Anderes Muster“); die Umfänge bleiben exakt (ADR-0014)
- Organische Unregelmäßigkeit des Schafts, feine Querfältchen, Farbmarmorierung, feucht glänzende Eichel
- Zurückgezogene Vorhaut als Wulst mit Falten und eingerollter Lippe
- Hodensack in Birnenform mit fließendem Ansatz und deutlicheren Hodenwölbungen
- Tests: Umfangstreue mit Venen, Relief je Venenzeichnung, unveränderte Eichel, Volumenabweichung, Determinismus, Vorhautwulst

### Geändert
- Ringförmiges Studiolicht durch weiche Fläche ersetzt (kein Ringreflex auf der Eichel)
- E2E-Test des Vorlagenmodus blockiert den Service Worker (sonst zeitabhängig)

## 0.4.0 – 2026-12-09 (Vorlagenmodell, Variante A)

### Hinzugefügt
- Optionales, lizenziertes Vorlagenmodell (fotorealistisch, texturiert), maßtreu auf die Eingaben verformt:
  Länge, Umfänge, Eichelumfang/-länge, Krümmung und Seitenverhältnis aus dem Modell; Feinform und Hautbild aus der Vorlage
  (ADR-0013, Anleitung `docs/vorlagenmodell.md`)
- Build-Skript mit Lizenzprüfung (Bearbeitung, Auslieferung in Apps, Erwachsenen-Inhalte, kein Scan realer Personen);
  OBJ- und GLB-Import, eigenes maskiertes Format; Vorlagen werden nie eingecheckt (`.gitignore`)
- Studio: Schalter „Fotorealistische Vorlage verwenden“ mit Quellenangabe (nur sichtbar, wenn eine Vorlage gebaut wurde)
- Tests: Parametrisierung und Verformung mit synthetischer Vorlage (fremde Einheit, Lage, Eigenkrümmung), Import/Format,
  Lizenzprüfung, E2E für den Vorlagenmodus

### Behoben
- Abweichung zwischen vorgerendertem und hydriertem Text (React-Fehler 418): Die Sprache ist bis zur Hydration Deutsch,
  die Browsersprache wird nur im Browser erkannt

## 0.3.0 – 2026-12-09 (Sprachen und Einstellungen)

### Hinzugefügt
- Oberfläche auf Deutsch, Englisch und Französisch: Sprachwahl in Einstellungen, Kopfzeile und Altersabfrage;
  Erkennung der Browsersprache; Zahlen- und Datumsformat folgen der Sprache (ADR-0012)
- Fachliche Meldungen (Validierung, Annahmen, Vergleichbarkeit, Wettbewerb, Import, Kalibrierung) in allen drei Sprachen
- Studio-Einstellungen nach Anatomie gegliedert: Schaft, Eichel, Vorhaut, Hodensack, Haut & Details,
  Krümmung & Pose, Messprotokoll, Körperbezug
- Breite wahlweise als Umfang oder Durchmesser eingeben (gespeichert wird immer der Umfang)
- Neue Regler: Ausprägung des Eichelkranzes, Wulst der Unterseite (beide maßerhaltend), Eichelfarbe, Venenzeichnung
- Einheiten in den Einstellungen klarer benannt: „Zentimeter (metrisch)“ / „Inch (imperial)“
- Tests: Katalog-Vollständigkeit, sprachabhängige Meldungen, E2E für Sprachwechsel, Durchmesser-Eingabe und Formregler

### Geändert
- Messübersicht beginnt im zweispaltigen Layout direkt unter dem Viewer
- Englische Texte in US-Schreibweise

## 0.2.0 – 2026-12-08 (Realismus)

### Hinzugefügt
- Realistischer, parametrischer Körper (MakeHuman hm08, CC0): exakte Körpergröße, angepasste Beinlänge/Schulter/Hüfte,
  Altersbild, entspannte Armhaltung, Haut mit Streulicht, Augen, Areola, kurzes Kopfhaar; Gliederpuppe als Ausweichdarstellung
- Anatomischer Schaftquerschnitt, Frenulum-Kerbe, abgeflachte Eichel, Meatus, Hodensack (Größe, Hängegrad)
- Hautshader: Subsurface-Näherung, Mikrorelief ohne Flimmern, Venen, Raphe, Glanz der Eichel, Fältelung
- Körperkontext im Studio (Beckenausschnitt mit weichem Rand), Umgebungsverdeckung (N8AO), Qualitätsschalter
- ADR-0010, ADR-0011; Tests für Körperkern, Armhaltung, Ansatzpunkt, E2E für Körper und Körperkontext

## 0.1.0 – 2026-12-08 (erster lokaler MVP)

### Hinzugefügt
- Studio: parametrisches, maßgetreues Modell mit Messprotokoll, orthografischem 3D-Viewer, Maßlinien,
  Messübersicht, Undo/Redo, Vorlagen, Zufallsgenerator, Druck/SVG in Originalgröße
- Body Studio mit neutralem Avatar und Proportionsannahmen
- Comparison Lab mit Referenzobjekten, Differenzen, Protokollwarnungen, CSV/SVG-Export
- Statistics Lab mit belegten Referenzdaten, Kompatibilitätsprüfung, Sammlungsstatistik, Population Simulator
- Lokale Wettbewerbe mit Einwilligung, Rückzug, Einladungscodes, Dateiaustausch
- Library, Settings, Bildschirmkalibrierung, (verschlüsselte) Sicherung, vollständige Löschung
- PWA/Offline, Dark/Light, responsive Layouts, Tastaturbedienung, axe-geprüfte Barrierefreiheit
- Dokumentation: Plan, 9 ADRs, Messprotokoll, Datenschutz, Quellen
- Tests: 139 Unit-/Integrationstests, 35 E2E-Tests
