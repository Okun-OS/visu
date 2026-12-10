# ADR-0019: Echte Altersbestätigung und Verifizierung von Messwerten durch die Moderation

Status: akzeptiert · Datum: 2026-12-10 · Vorgabe des Projektinhabers vom 2026-12-10

## Kontext

Bis ADR-0018 sind alle Werte Selbstauskünfte („unverifiziert“). Der Projektinhaber wünscht, dass Körpergröße,
Penislänge und -umfang **von der Moderation anhand eines Fotos neben einem Zollstock/Maßband bestätigt** werden können.
Die Foto-Messung selbst läuft auf dem Gerät (Studio, `domain/verification/types.ts`, Sitzungsspeicher
`state/photoMeasurements.ts`). Ein solches Foto ist ein intimes Bild (Art. 9 DSGVO, Sexualleben) – bisher waren
Bilder auf dem Server ausgeschlossen (ADR-0018 Nr. 5). Bevor jemand solche Fotos einreichen darf, muss das Alter
**echt** geprüft sein, nicht per Selbstauskunft. Nur automatisierte, vom Anbieter betriebene Verfahren – keine
Prüfung durch Menschen, keine Bestätigung durch Fachpersonal. Die Altersprüfung muss für Nutzende so einfach wie
möglich sein (wenige Sekunden bis etwa eine Minute), sonst macht sie niemand.

## Entscheidung

### 1. Altersbestätigung über einen Anbieter-Ablauf (austauschbar)

- Nach der Registrierung startet die Person in der App **„Alter bestätigen (dauert ca. 1 Minute)“**. Der Browser
  wechselt zum Altersprüfdienst und kommt zurück. Welche Verfahren angeboten werden, entscheidet der Dienst; vorgesehen
  sind reibungsarme, vom Anbieter betriebene Verfahren:
  1. **Selfie-basierte Altersschätzung** aus einem Live-Kamerabild (wenige Sekunden, kein Dokument; das Bild speichert
     Visu nie – nur der Dienst verarbeitet es),
  2. **Online-Ausweis** (eID/NFC, z. B. mit der AusweisApp) als Rückfall, wenn die Schätzung nicht eindeutig ist,
  3. optional eine **automatisierte Dokument- und Selfie-Prüfung** (ohne Menschen).
- Schnittstelle `AgeFlowProvider` (`server/src/age/flow.ts`): `start({ state, redirectUri }) → { url, data }` und
  `complete({ query, data }) → { over18, method }`. Mitgeliefert: **generisches OpenID Connect** (`oidc.ts`:
  Autorisierungscode + PKCE S256, Discovery, ID-Token-Prüfung über JWKS, `iss`/`aud`/`azp`/`exp`/`nonce`, RFC 9207,
  ein konfigurierbarer Claim wie `age_over_18` oder `birthdate`, notfalls über UserInfo) und ein **Testanbieter**
  (`mock`, im Produktionsbetrieb verweigert). Eine anbieterspezifische REST-/Redirect-Schnittstelle kommt als Modul
  hinzu (`AGE_VERIFICATION=provider`, `AGE_FLOW_MODULE`), ohne den Rest zu ändern.
- **Datensparsamkeit:** gespeichert werden nur `age_verified_at` und `age_method` (Host des Dienstes). Kein
  Geburtsdatum, kein Name, keine Dokument- oder Bilddaten, kein `sub`, keine Tokens. Bewusster Zielkonflikt: Ohne
  Kennung kann ein Ausweis mehrere Konten bestätigen.
- **Sicherheit des Ablaufs:** `state` (32 Zufallsbytes, nur als Hash gespeichert, einmalig, 10 Minuten), Bindung an den
  startenden Browser über ein eigenes Cookie (`SameSite=Lax`, nur `/api/v1/age`; das Sitzungs-Cookie ist `Strict`
  und fehlt beim websiteübergreifenden Rücksprung), Rücksprung nur auf konfigurierte App-Origins.
- **Geltungsbereich:** `VISU_AGE_GATE=all` (Standard) – die Community ist erst nach der Bestätigung nutzbar
  (vorher nur Konto verwalten/exportieren/löschen, Schutzfunktionen, öffentliche Inhalte wie abgemeldet).
  `VISU_AGE_GATE=verification` – Community per Selbstauskunft, Bestätigung nur für die Verifizierung; im
  Produktionsbetrieb nur mit `VISU_ALLOW_SELF_AGE=1` (wie `self`).
- Nachweise eines Dienstes bei der Registrierung (`external`, ADR-0018) zählen ebenfalls als echte Bestätigung.

### 2. Verifizierung von Messwerten (`VISU_VERIFICATION=1`, Standard aus)

- **Voraussetzungen:** Einreichende und Prüfende brauchen eine echte Altersbestätigung (nie `self`); Prüfende sind
  Moderation/Admin und nicht gesperrt. In der App zusätzlich: online, angemeldet, Schlüssel entsperrt.
- **Ende-zu-Ende-Verschlüsselung für die Moderation** (`online/crypto.ts`): zufälliger Inhaltsschlüssel, AES-GCM-256;
  AAD bindet Konto, Art und Wert (vertauscht der Server Fotos, scheitert die Entschlüsselung). Der Inhaltsschlüssel
  wird je Moderationsperson verpackt: Einmal-ECDH-Schlüssel (P-256) mit ihrem vorhandenen öffentlichen Schlüssel →
  HKDF-SHA-256 (Salz Konto-ID + Moderations-ID, Info `visu-verify-v1`) → AES-GCM. Empfänger sind **alle** zu diesem
  Zeitpunkt prüfberechtigten Konten (der Server erzwingt die vollständige Liste – niemand wählt „seine“ Prüferin).
- **Server speichert nur** Chiffretext, verpackte Schlüssel, die Messung als JSON (Skalenmarken, Messpunkte, Bildgröße –
  kein Bild), Art, Wert, Messprotokoll, Konto. Grenzen: 3 MB je Foto, 3 offene Einreichungen je Konto, 10 Einreichungen
  je Stunde.
- **Löschen:** Entscheidung (bestätigen/ablehnen), Rückzug oder Ablauf nach **14 Tagen** löschen Chiffretext,
  Schlüssel und Messpunkte sofort. Metadaten (Art, Wert, Status, Begründung) bleiben 90 Tage für die Einreichenden
  sichtbar. Rolle entzogen → verpackte Schlüssel dieser Person gelöscht.
- **Prüfen:** Das Foto wird erst auf Klick geladen und nur im Browser entschlüsselt; Anzeige auf einem Canvas mit
  Skalenmarken, Messpunkten und Wasserzeichen (Pseudonym, Zeit) in denselben Pixeln; kein Herunterladen-Knopf.
  Öffnen und Entscheidungen stehen im Audit-Log (ohne Messwerte).
- **Verdacht auf Minderjährige:** Konto dauerhaft gesperrt, Sitzungen beendet, Altersbestätigung entzogen,
  Einreichungen, bestätigte Werte, Modellkarten und Wettbewerbseinträge gelöscht, Audit-Eintrag; weiteres Vorgehen
  nach `docs/online/betrieb.md` (keine weitere Speicherung, Leitung/Rechtsberatung, ggf. Behörden).
- **Ergebnis:** `ValueVerification` (Art, Wert, Datum, Pseudonym der Moderation, bei Penismaßen Messprotokoll); je
  Konto und Art gilt der zuletzt bestätigte Wert. Eine Modellkarte trägt **„verifiziert“**, wenn ihr Wert exakt (±0,05 mm)
  übereinstimmt – Penislänge samt Zustand und Längenbezug, Umfang (Schaftmitte) samt Zustand. Ranglisten: Filter
  „nur verifizierte“ (Volumen braucht Länge und Umfang, Verhältnis Länge und Körpergröße).

## Konsequenzen

- ADR-0018 Nr. 5 („keine Bilder“) gilt weiter für alle öffentlichen Inhalte; einzige Ausnahme sind diese
  verschlüsselten, kurzlebigen Verifizierungsfotos, die nur die Moderation sieht.
- Neue Verarbeitungen im Verzeichnis und in der DSFA (intime Bilder, Art. 9, E2E, Fristen); vor dem Einschalten:
  Vertrag mit einem nach KJM-Kriterien positiv bewerteten Altersprüfdienst, juristische Prüfung (DSGVO, JMStV),
  Schulung der Moderation, Verfahren bei Verdacht auf Minderjährige.
- Die Moderation sieht intime Bilder – Vier-Augen-Prinzip und Vertraulichkeitsverpflichtung sind organisatorisch
  festzulegen. Bildschirmfotos lassen sich technisch nicht verhindern (Wasserzeichen benennt die prüfende Person).
- Wer mit der Moderation zusammenwirkt, kann einen falschen Wert bestätigen lassen – das Audit-Log macht es nachvollziehbar.

## Ergänzung (0.15.0): Selbstauskunft mit Geburtsdatum als Altersprüfung der App

**Entscheidung des Betreibers:** Ohne Drittanbieter und ohne Ausweisprüfung gilt für App und Community die
Selbstauskunft (`AGE_VERIFICATION=self`, `VISU_ALLOW_SELF_AGE=1`):

1. Erster Start: Geburtsdatum (drei beschriftete Zahlenfelder) + Versicherung „stimmt, mindestens 18“. Geprüft wird auf
   dem Gerät (`domain/age/declaration.ts`, auch Schalttage und der Tag des 18. Geburtstags). Das Datum bleibt lokal.
2. Zweite Stufe (Plausibilität) bei der Registrierung: Alter in Jahren muss zum Geburtsdatum passen.
3. Unter 18: 24 Stunden Sperre auf dem Gerät (gegen schnelles Umtippen).
4. Dokumentation: Der Server speichert die Kennung der versicherten Textfassung (`users.age_declaration`, Migration 5)
   neben `consents_at`; im Datenexport enthalten. Kein Geburtsdatum auf dem Server (Datenminimierung).

**Grenze:** `age_verified_at` bleibt bei der Selbstauskunft leer. Die Foto-Verifizierung intimer Maße setzt weiterhin
eine echte Altersbestätigung voraus. Begründung: Penisgröße beschäftigt viele Jugendliche; mit bloßer Selbstauskunft
würde die Moderation früher oder später Nacktfotos Minderjähriger ansehen. Das wäre strafbar (§ 184c StGB), und
sofortiges Löschen danach ändert daran nichts. Ein Hinweis „bei Verdacht wird gemeldet“ schreckt ab, verhindert aber
nicht, dass das Foto zuerst angesehen wird.

### Körpergröße mit Selbstauskunft (0.16.0)

Körpergröße (Foto in Kleidung, mit Zollstock) lässt sich mit der Selbstauskunft einreichen; prüfen dürfen alle nicht
gesperrten Moderationskonten. Penismaße bleiben bei Einreichenden **und** Prüfenden an `age_verified_at` gebunden
(`isIntimateKind`, `requireAgeForKind`, `eligibleModerators(…, kind)`, `canReviewKind`). Die Schlüsselliste der
Moderation wird je Art abgefragt (`GET /verification/moderator-keys?kind=…`, ohne Angabe streng wie bei Penismaßen);
Moderationskonten ohne echte Altersbestätigung sehen in der Warteschlange nur Körpergrößen-Einreichungen.

## Ergänzung (0.17.0): Penislänge per Umriss („Silhouetten-Prüfung“)

**Entscheidung des Betreibers:** Die Penislänge soll auch ohne echte Altersbestätigung von der Moderation geprüft werden
können. Dabei bleibt der Grundsatz dieses ADR unangetastet: **Die Moderation sieht nie ein Nacktfoto einer Person, deren
Alter nur per Selbstauskunft angegeben ist.** Deshalb verlässt das Foto das Gerät nicht – gesendet wird nur ein daraus
auf dem Gerät erzeugtes **Umrissbild**. Fotos intimer Maße erfordern weiterhin `age_verified_at` (Einreichende und
Prüfende); der Umfang (Ablesung am Maßband) hat keine Umriss-Prüfung.

### So funktioniert es

1. **Segmentierung auf dem Gerät** (`domain/verification/silhouette.ts`, reines TypeScript, kein ML, keine neue
   Abhängigkeit). Eingabe: Pixel des gemessenen Fotos und die Messung (Skalenmarken A/B, Ansatz, Spitze). Der Bereich um
   die Achse Ansatz→Spitze wird entlang der Achse „aufgerollt“ (Korridor ±55 mm, Raster 0,25 mm, Verlängerung über die
   markierte Spitze hinaus: mindestens 30 mm bzw. 30 % der Länge).
   - Robustes **Hintergrundmodell** aus dem Rand des Korridors und dem Bereich hinter der Spitze: Chromatizität r/g
     (linear) und log-Helligkeit, Median/MAD, bis zu zwei Komponenten; dunklere Abweichungen zählen weniger
     (**Schatten** bleiben Hintergrund). Die Schwelle passt sich dem Kontrast des Schafts an (Grenze bei etwa 30 % des
     Abstands Haut ↔ Hintergrund), JPEG-Farbsäume fallen so heraus.
   - **Hautmodell** (Lab) aus dem Schaftquerschnitt in der Mitte; **Zollstock-Zeilen** (parallel zu A–B) werden erkannt,
     im zweiten Durchgang mit eigenem Farbmodell. Im Band um A–B zählt nur, was eher Haut als Zollstock ist.
   - **Querschnitt-Verfolgung** (Region-Growing entlang der Achse): Start in der Mitte, Richtung Ansatz mit kleinem
     erlaubtem Wachstum (Körper, Hodensack, Oberschenkel bleiben draußen) und **senkrechtem Schnitt am Ansatzpunkt**,
     Richtung Spitze bis der Querschnitt endet – **auch über die markierte Spitze hinaus**. Das Ende ergibt sich aus den
     Pixeln, nicht aus dem angetippten Punkt; die Moderation sieht, ob die Spitze zu weit oder zu kurz gesetzt wurde.
   - Glätten (gleitender Median), Plausibilität. **Fehler mit Grund** (`low-contrast`, `no-end`, `leak`,
     `base-not-found`, `too-small`, `too-large`, `ruler-hidden`, `outside-image`) → die App bittet um ein neues Foto vor
     glattem, einfarbigem, kontrastreichem Untergrund (Handtuch/Laken) bei gutem Licht, ohne Hand neben dem Schaft.
2. **Umrissbild** (`renderSilhouette`, `domain/verification/png.ts`): gleiche Pixelgröße wie das (verkleinerte)
   Messfoto, **PNG mit fester Palette und 2 Bit je Pixel**, ohne Kantenglättung und ohne Metadaten: Hintergrund `#FFFFFF`,
   Umriss `#1F6F78`, Zollstock als **schwarz-weiß binarisiertes Band** (±8 mm um die Linie A–B, über A, B, Ansatz und
   das Korridorende hinaus; adaptiver Schwellwert nach Bradley) – Teilstriche bleiben lesbar. Umrisspixel im Band bleiben
   Umrissfarbe. Sonst bleibt nichts vom Foto übrig. Vor dem Senden sieht die Person **genau dieses Bild** (aus den
   PNG-Bytes zurückgelesen) und willigt eigens ein.
3. **Ende-zu-Ende** wie bei Fotos; die AAD bindet zusätzlich `|silhouette` (Foto-Bindung unverändert). Gibt der Server
   einen Umriss als Foto aus oder umgekehrt, scheitert die Entschlüsselung.
4. **Prüfung im Browser der Moderation, bevor etwas angezeigt wird** (`inspectSilhouettePng`): eigener, strenger
   PNG-Decoder (nie der Bilddecoder des Browsers): Signatur, genau `IHDR`/`PLTE`/`IDAT`/`IEND`, Palette exakt, 2 Bit,
   kein Interlacing, Prüfsummen, Filter 0, Füllbits 0, Entpacken begrenzt. Dann: Größe = Messung; **Umrissfarbe nur im
   Korridor, Schwarz nur im Band** (beides aus der Messung nachgerechnet); eine zusammenhängende Fläche (≥ 98 %), keine
   Löcher, Randpixel ≤ 30 % der Fläche und **je Querschnitt senkrecht zur Achse höchstens ein Abschnitt**. Damit kann
   der Umriss nur zwei eindimensionale Randverläufe tragen – kein gerastertes Foto, kein Halbton, keine Strichzeichnung.
   Sonst: „Kein gültiges Umrissbild – nicht angezeigt“, nur Ablehnen (Begründung vorbelegt). Angezeigt wird aus den
   selbst decodierten Palettenindizes, mit Skalenmarken, Ansatz/Spitze und Wasserzeichen.
5. **Bestätigen** erst nach drei ausdrücklichen Prüfpunkten: „Maßstab am Zollstock passt“, „Umriss endet an der
   markierten Spitze“ (die App zeigt den Abstand Umriss-Ende ↔ Spitze in mm), „Form ist plausibel“.

### Server und Vertrag

- `VerificationSubmitSchema.evidence`: `photo` (Standard) | `silhouette` (nur `penisLength`). Fotos intimer Maße weiter
  nur mit `age_verified_at`; Umrisse mit der Selbstauskunft (`needsRealAgeVerification(kind, evidence)`).
- Empfänger und Prüfende für Umrisse: **alle nicht gesperrten Moderationskonten** (wie Körpergröße);
  `GET /verification/moderator-keys?kind=penisLength&evidence=silhouette`. Ohne echte Altersbestätigung sieht die
  Moderation Körpergröße und Umrisse, nie Penisfotos (Warteschlange, Einzelabruf, Entscheidung).
- **Migration 6:** Spalte `evidence` (`photo`|`silhouette`, Standard `photo`) in `verification_submissions` und
  `value_verifications`. Ausgegeben als `evidence` (Einreichungen, Warteschlange, Einzelabruf, `/verification/mine`,
  Export) bzw. `basis` an bestätigten Werten (Karten, „Meine Verifizierungen“, Export). Das Kennzeichen bleibt
  „verifiziert“; in den Details steht „per Umriss geprüft“.
- Unverändert: Grenzen (3 MB, 3 offen, 10/Stunde), Ablauf nach 14 Tagen, Löschen von Chiffretext und Schlüsseln mit der
  Entscheidung, Audit-Log (Öffnen eines Umrisses mit Vermerk „Umriss“, ohne Werte), „Verdacht auf Minderjährige“.

### Machbarkeit (synthetische Testbilder, keine echten Fotos)

`tests/unit/silhouette-segmentation.test.ts`: 96 Fälle – drei Hauttöne × vier Untergründe (Weiß, Blau, Grün,
Dunkelgrau) × Grundfall, Drehung ±6–9°, Zollstock oben/unten, Teilstriche innen/außen, gelber/weißer Zollstock, Spitze
15 mm zu weit bzw. 25 mm zu kurz markiert, Hodensack und Körper 8 mm vor dem Nullpunkt, starker Helligkeitsverlauf,
JPEG-Qualität 60 (8×8-DCT, 4:2:0) und Rauschen, 3 px/mm. Ergebnis: **96/96** segmentiert und von der Prüfung der
Moderation angenommen; |Ende des Umrisses − wahre Spitze| **Median 0,5 mm, 90 % ≤ 0,9 mm, höchstens 2,1 mm**;
Zollstock im Umriss 0 % (bei 3 px/mm < 5 %); Teilstriche bleiben lesbar. Hautfarbener Untergrund und leerer Korridor
scheitern geordnet. Rechenzeit auf dem Gerät: Segmentierung ≈ 0,15 s unabhängig von der Fotogröße.

### Grenzen

- **Täuschbar:** Ein geformter Gegenstand (oder ein Foto eines Penis) vor dem Zollstock ergibt einen plausiblen Umriss;
  ein **manipulierter Client** kann einen beliebigen röhrenförmigen Umriss und ein beliebiges schwarz-weißes Band
  senden. „verifiziert per Umriss“ heißt: Maßstab, Länge und Form passen zusammen – nicht, dass es ein echter Penis
  der Person ist. Deshalb weist die App die Grundlage aus („per Umriss geprüft“).
- Das binarisierte Band (±8 mm) ist der einzige zweidimensionale Bildinhalt; nahe dem Ansatz kann es einen schmalen
  schwarz-weißen Streifen Haut/Behaarung zeigen. Kein Foto, aber auch kein reiner Umriss.
- Der Server kann Umrissbilder nicht prüfen (Ende-zu-Ende); die Prüfung liegt im Browser der Moderation. Ältere
  App-Versionen der Moderation können Umrisse wegen der Bindung `|silhouette` nicht entschlüsseln und zeigen nichts an
  („Entschlüsselung fehlgeschlagen“) – App und Server gemeinsam aktualisieren.
- Finger am Schaft, ein Untergrund in Hautfarbe, ein Holz-Zollstock oder sehr kleine Fotos (unter ~3 px/mm) führen
  eher zu „neues Foto“. Gekrümmte Penisse werden bis etwa zur Korridorbreite erfasst.
- Der Umfang (Ablesung am Maßband) bleibt Foto-Verifizierung mit echter Altersbestätigung.
