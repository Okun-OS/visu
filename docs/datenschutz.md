# Datenschutz und Datensicherheit

Stand: 2026-12-10 · gilt für den lokalen MVP (Phasen 1–5)

## Grundsätze

1. **Local-first:** Die App ist eine statische Webanwendung (`output: 'export'`). Ohne Anmeldung gibt es **keinen
   Server**, der Daten empfängt; alle Messwerte bleiben im Browser des Geräts. Angemeldet werden sie zusätzlich
   Ende-zu-Ende-verschlüsselt mit dem Konto synchronisiert – der Server kann sie nicht lesen (ADR-0020).
2. **Kein Tracking:** keine Analyse- oder Telemetriedienste, keine externen Schriften, keine CDNs.
   Zur Laufzeit lädt die App nur ihre eigenen Dateien.
3. **Keine automatischen Uploads im Klartext:** Export und Teilnahme-Dateien entstehen nur durch eine ausdrückliche
   Nutzeraktion. Automatisch übertragen wird ausschließlich der verschlüsselte Datentresor des angemeldeten Kontos.
4. **Datenminimierung:** Profile brauchen nur einen frei wählbaren Alias, keine echten Namen,
   Geburtsdaten oder Fotos. Wettbewerbe nutzen Pseudonyme.
5. **Keine Messwerte in URLs oder Logs:** Routen enthalten keine Messwerte. `console.log` ist per Lint-Regel
   und Architekturtest im Anwendungscode verboten.

## Was wird wo gespeichert?

| Daten | Ort | Inhalt |
|---|---|---|
| Profile | IndexedDB `visu` → `profiles` | Alias, Messwerte, Protokoll, Körper- und Darstellungsparameter; optional je Wert ein Nachweis („foto-gemessen“/„verifiziert“: Art, Wert, Datum – **kein** Foto) |
| Vergleiche | IndexedDB → `comparisons` | Profil-IDs, Ansicht, Referenzobjekte |
| Kalibrierungen | IndexedDB → `calibrations` | px/mm, Pixelverhältnis, Bildschirmgröße |
| Wettbewerbe, Einträge | IndexedDB → `competitions`, `entries` | Regeln, Pseudonym, **ein** freigegebener Wert, Einwilligungszeitpunkt; nur falls benötigt und ausdrücklich freigegeben: Körpergröße (Größenklassen), Team-Name; beim Schätz-Duell lokal Zielwert + Salz der veranstaltenden Person |
| Verlauf | IndexedDB → `history` | max. 200 Ereignisse (geöffnet/gespeichert) |
| Lokale Besitzer-ID | IndexedDB → `meta` | zufällige ID für eigene Wettbewerbe |
| Änderungsprotokoll der Synchronisation | IndexedDB → `syncLog` | je Person/Vergleich/Wettbewerb/Eintrag: Kennung, Änderungszeit, gelöscht ja/nein (keine Inhalte) – ADR-0020 |
| Stand und Schlüssel der Synchronisation | IndexedDB → `meta` (`sync.state`, `sync.key`) | Konto-ID, Tresor-Version, Zeitpunkt, Änderungszeiten je Datensatz; Tresorschlüssel **nicht exportierbar**, nur solange angemeldet |
| Einstellungen | localStorage `visu-settings` | Einheiten, Farbschema, Altersbestätigung (Zeitpunkt) |
| Studio-Entwurf | localStorage `visu-editor-draft` | aktueller, ungespeicherter Entwurf (damit ein Neuladen nichts verliert) |
| Vergleichsauswahl | localStorage `visu-compare-selection` | Profil-IDs |
| App-Dateien (offline) | Cache Storage `visu-<version>` | nur statische App-Dateien, **keine** Nutzerdaten |

## Foto-Messung („Mit Foto messen“)

Körpergröße, Penislänge und -umfang lassen sich im Studio aus einem Foto mit Zollstock, Lineal bzw. Maßband messen.

- **Auswertung nur auf dem Gerät:** Das Foto wird ausschließlich im Arbeitsspeicher des Browsers ausgewertet. Diese
  Funktion lädt nichts hoch; die Live-Kamera (`getUserMedia`, Rückkamera) wird beim Verlassen des Schritts bzw.
  Schließen des Dialogs gestoppt.
- **Ohne Metadaten:** Jedes Foto (Live-Kamera, Kamera-App oder Galerie) wird sofort über ein Canvas neu als JPEG
  codiert. EXIF, GPS-Position, Geräteangaben und eingebettete Vorschaubilder gehen dabei verloren.
- **Nie gespeichert:** Das Foto landet weder in IndexedDB noch im localStorage, im Cache oder auf einem Server.
  Die Objekt-URL zur Anzeige wird beim Schließen freigegeben. Nach „Übernehmen“ liegen Messung und Foto nur im
  Sitzungsspeicher (`state/photoMeasurements.ts`, Arbeitsspeicher), damit man es optional zur Verifizierung einreichen
  kann; Schließen oder Neuladen der App verwirft beides. „Verwerfen“ verwirft sofort.
- **Gespeichert wird nur das Ergebnis:** Wert im Profil und der Nachweis „foto-gemessen“ (Art, Wert, Datum,
  bei Penismaßen die Messbedingungen). Messpunkte, Maßstab und Bildgröße werden nicht im Profil gespeichert.
  Der Studio-Entwurf im localStorage enthält dieselben Angaben (ohne Foto).
- **Keine Werte in Logs:** Es gibt keine Protokollierung von Messwerten (Architekturtest gegen `console.log`).
- **Hinweis im Dialog:** Bei Penismaßen wird empfohlen, so zu fotografieren, dass kein Gesicht und nichts
  Identifizierendes zu sehen ist.
- **Veraltete Nachweise:** Wird ein foto-gemessener Wert später von Hand geändert, gilt der Nachweis nicht mehr
  („Foto-Messung veraltet“) und wird beim Speichern entfernt.
- Lokale Nachweise sind Angaben auf dem eigenen Gerät (eine Exportdatei ließe sich bearbeiten). Eine vertrauenswürdige
  Bestätigung („verifiziert“) kann nur die optionale Moderation liefern; die Einreichung ist eine eigene, ausdrücklich
  auszulösende Funktion mit Ende-zu-Ende-Verschlüsselung (siehe `domain/verification/types.ts`).

## Penislänge per Umriss prüfen lassen (optional, online – ab 0.17.0)

Ohne echte Altersbestätigung lässt sich die Penislänge statt mit dem Foto **als Umriss** zur Prüfung einreichen
(ADR-0019, Ergänzung 0.17.0).

- **Das Foto verlässt das Gerät nicht.** Aus dem Foto der Foto-Messung und den angetippten Punkten erzeugt die App im
  Arbeitsspeicher ein Umrissbild (`domain/verification/silhouette.ts`). Das Foto wird dafür nur im Arbeitsspeicher
  decodiert und weder gespeichert noch gesendet.
- **Was gesendet wird:** ausschließlich dieses Umrissbild – ein PNG mit genau drei Farben: weißer Hintergrund, der
  Umriss in **einer** Farbe und ein **schwarz-weißer Streifen des Zollstocks** (±8 mm um die Linie der beiden
  Skalenmarken, damit die Teilstriche lesbar bleiben). Keine Graustufen, keine Hauttöne, keine Metadaten. Dazu wie bei
  Fotos die Messung (Skalenmarken, Ansatz, Spitze, Bildgröße), Art, Wert, Messprotokoll. Vor dem Senden zeigt die App
  genau dieses Bild; die Einwilligung nennt es ausdrücklich.
- **Verschlüsselung und Fristen** wie bei Verifizierungsfotos: Ende-zu-Ende für alle prüfberechtigten
  Moderationskonten verschlüsselt, der Server sieht nur Chiffretext; gelöscht mit der Entscheidung bzw. dem Rückzug,
  spätestens nach 14 Tagen. Gespeichert bleibt nur das Ergebnis mit der Grundlage „per Umriss geprüft“
  (`evidence`/`basis`, im Datenexport enthalten).
- **Prüfen** dürfen alle nicht gesperrten Moderationskonten. Deren App prüft das Bild vor jeder Anzeige (nur die drei
  Farben, Umriss nur entlang der Messachse, Schwarz nur im Zollstock-Streifen, eine glatte, lochfreie Fläche) und zeigt
  andernfalls nichts an.
- **Schmaler Streifen:** Der binarisierte Zollstock-Streifen kann am Ansatz ein paar Millimeter Haut/Behaarung in
  Schwarz-Weiß zeigen. Ein Foto ist das nicht; wer das vermeiden will, hält den Zollstock so, dass seine Teilstriche
  nicht an Haut grenzen, oder nutzt die Foto-Verifizierung mit echter Altersbestätigung.

## Trennung Profil ↔ Wettbewerb

Wettbewerbseinträge sind in einer eigenen Tabelle gespeichert und enthalten **keine** Profil-ID. Bei der Teilnahme
wird genau ein Wert angezeigt und erst nach ausdrücklicher Einwilligung übernommen. Teilnahme-Dateien enthalten nur
Wettbewerbs-ID, Pseudonym, Wert, Protokoll, Herkunft und Zeitstempel (Test: `tests/unit/competition.test.ts`).
Körpergröße bzw. Team-Name stehen nur darin, wenn der Wettbewerb Größenklassen bzw. Team-Wertung nutzt und die Angabe
einzeln freigegeben wurde; andernfalls wird der Eintrag mit Meldung abgelehnt (ADR-0017).
Einladungspakete enthalten weder die Besitzer-ID noch andere Einladungscodes. Beim Schätz-Duell enthalten sie nur einen
gesalzenen SHA-256-Fingerabdruck des Zielwerts; die Auflösungs-Datei nach dem Ende enthält Zielwert und Salz, aber keine
Teilnahmen.

## Löschung und Aufbewahrung

- Einzelne Profile, Vergleiche, Wettbewerbe und Einträge lassen sich jederzeit löschen. Profile werden dabei
  auch aus Verlauf und Vergleichen entfernt.
- **„Alle lokalen Daten löschen“** (Settings) entfernt die gesamte IndexedDB-Datenbank sowie alle `visu-*`-Einträge
  im localStorage, einschließlich der Altersbestätigung. Eine Bestätigung per Eingabe „LÖSCHEN“ ist erforderlich.
- Aufbewahrung: Daten bleiben lokal, bis sie gelöscht werden oder der Browser den Speicher leert. Es gibt keine Kopien
  außerhalb des Geräts, außer bewusst erstellten Exportdateien und – nur angemeldet – dem Ende-zu-Ende-verschlüsselten
  Datentresor des Kontos (siehe „Synchronisation mit dem Konto“).

## Verschlüsselung – was sie leistet und was nicht

- **Exporte** können mit Passwort verschlüsselt werden: AES-256-GCM, Schlüsselableitung PBKDF2-SHA-256 mit
  600 000 Iterationen, zufälliges Salt (16 Byte) und IV (12 Byte), ausschließlich über die Web Crypto API.
  Manipulationen werden durch GCM erkannt. Ohne Passwort ist die Datei nicht wiederherstellbar.
- **Die lokale Datenbank ist nicht verschlüsselt.** Wer Zugriff auf das Gerät bzw. Browserprofil hat, kann die Daten
  lesen. Empfehlung: eigenes, geschütztes Benutzerkonto, ggf. separates Browserprofil, Geräteverschlüsselung.
- Der Studio-Entwurf liegt im localStorage und ist ebenfalls unverschlüsselt.

## Altersbeschränkung

Beim ersten Start ist eine **Selbstauskunft** nötig: Geburtsdatum (Tag, Monat, Jahr) und die Versicherung, dass es
stimmt und man mindestens 18 ist. Das Geburtsdatum bleibt **nur auf dem Gerät** (Einstellungen im Browser, nicht
synchronisiert, nicht übertragen; „Alle lokalen Daten löschen“ entfernt es) und füllt das Registrierungsformular vor.
Ergibt es ein Alter unter 18, zeigt die App 24 Stunden lang nur den Hinweis „nur für Erwachsene“ (lokale Sperre,
`visu-age-minor-until`).

Bei der **Registrierung** gibt man das Geburtsdatum (vorausgefüllt) und zusätzlich das Alter in Jahren an; beides
muss zusammenpassen (Plausibilitätsfrage). Der Server speichert **kein Geburtsdatum**, sondern nur die Kennung der
versicherten Textfassung (`users.age_declaration`, z. B. `geburtsdatum-alter-v1`) und den Zeitpunkt der Einwilligungen
(`consents_at`) – als Nachweis, dass und wann die Volljährigkeit versichert wurde (im Datenexport enthalten). Das ist
**keine Altersverifikation**: Die Foto-Verifizierung intimer Maße bleibt an eine echte Altersprüfung gebunden
(ADR-0019); die Penislänge lässt sich mit der Selbstauskunft nur als Umriss prüfen (siehe oben, kein Foto).
Wettbewerbe verlangen beim Anlegen und bei jeder Teilnahme eine Bestätigung der Volljährigkeit und eine Einwilligung.

## Optionale Online-Funktionen (ab 0.9, ADR-0018)

Nur nach ausdrücklichem Einschalten in den Einstellungen. Kein Konto mit E-Mail; das Passwort verlässt das Gerät nicht;
Direktnachrichten sind Ende-zu-Ende verschlüsselt; Forum und Gruppenchat sind es nicht (Moderation). Veröffentlicht
wird nur, was ausdrücklich freigegeben wird (Modellkarten, Wettbewerbseinträge), jeweils mit Einwilligung.
Entwürfe: `docs/online/datenschutz-folgenabschaetzung.md`, `docs/online/verarbeitungsverzeichnis.md`,
`docs/online/community-regeln.md`, `docs/online/betrieb.md`.

## Synchronisation mit dem Konto (Ende-zu-Ende verschlüsselt, ADR-0020)

Angemeldet erscheinen Personen, Vergleiche, lokale Wettbewerbe und Einträge sowie geänderte Anzeigeeinstellungen auf
allen Geräten des Kontos. Ohne Anmeldung bleibt alles wie oben beschrieben nur auf dem Gerät.

- **Der Server kann die Daten nicht lesen.** Die App verschlüsselt den gesamten Stand im Browser (AES-256-GCM mit einem
  zufälligen Tresorschlüssel). Den Tresorschlüssel kann nur öffnen, wer den privaten Schlüssel des Kontos entsperrt
  hat – also das Passwort (bzw. den Wiederherstellungsschlüssel) kennt. Ein Passwortwechsel ändert daran nichts.
- **Was der Server sieht:** einen Chiffretext je Konto, dessen Größe (auf 4 KiB gerundet), eine Versionsnummer und
  Zeitpunkte. Nicht: Anzahl, Namen oder Werte der Personen, welche Person wann geändert wurde.
- **Nicht synchronisiert:** Kalibrierung (gerätespezifisch), Verlauf, Studio-Entwurf, Vergleichsauswahl,
  Qualitäts-/Ansichtseinstellungen, Altersbestätigung des Geräts, Fotos (werden ohnehin nie gespeichert).
- **Auf dem Gerät** bleibt der Tresorschlüssel nicht exportierbar in IndexedDB, damit nach einem Neuladen ohne erneute
  Passworteingabe synchronisiert werden kann. Er schützt nur, was ohnehin unverschlüsselt in derselben Datenbank liegt
  (siehe „Verschlüsselung“), und wird beim Abmelden gelöscht.
- **Abmelden auf diesem Gerät:** wahlweise mit „lokale Daten löschen“ – empfohlen auf fremden oder gemeinsam genutzten
  Geräten. Die Daten bleiben verschlüsselt im Konto.
- **Anderes Konto auf demselben Gerät:** Lokale Daten werden nie automatisch in ein anderes Konto übernommen; die App
  fragt („in dieses Konto übernehmen“ oder „vom Gerät löschen“).
- **Löschen:** Einzelne Löschungen erreichen alle Geräte. „Alle lokalen Daten löschen“ in den Einstellungen löscht nur
  dieses Gerät – angemeldet kommen die Daten beim nächsten Abgleich zurück. Endgültig: Konto löschen (der Tresor wird
  mitgelöscht). Der Datenexport des Kontos enthält den Tresor als Chiffretext.
- **Verlust:** Ohne Passwort und Wiederherstellungsschlüssel ist der Tresor nicht mehr zu öffnen; vorhandene Geräte
  behalten ihre lokalen Daten.

## Vor öffentlichem Betrieb der Online-Funktionen zwingend zu klären

- DSGVO: Rechtsgrundlage (ausdrückliche Einwilligung, Art. 9 DSGVO bei Daten zum Sexualleben/Gesundheit),
  Verarbeitungsverzeichnis, Datenschutz-Folgenabschätzung, Auftragsverarbeitung, Hosting im EWR.
- Altersverifikation, Moderation, Melden/Blockieren, Missbrauchs- und Belästigungsschutz.
- Ende-zu-Ende-Verschlüsselung oder strikte Zugriffskontrolle pro Objekt, Rate Limits, Audit-Log für Admin-Aktionen.
- Lösch- und Exportrechte (Art. 15, 17, 20 DSGVO) serverseitig.

Siehe `server/README.md`.
