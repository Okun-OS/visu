# Datenschutz und Datensicherheit

Stand: 2026-12-08 · gilt für den lokalen MVP (Phasen 1–5)

## Grundsätze

1. **Local-first:** Die App ist eine statische Webanwendung (`output: 'export'`). Es gibt **keinen Server**,
   der Daten empfängt. Alle Messwerte bleiben im Browser des Geräts.
2. **Kein Tracking:** keine Analyse- oder Telemetriedienste, keine externen Schriften, keine CDNs.
   Zur Laufzeit lädt die App nur ihre eigenen Dateien.
3. **Keine automatischen Uploads:** Export und Teilnahme-Dateien entstehen nur durch eine ausdrückliche Nutzeraktion.
4. **Datenminimierung:** Profile brauchen nur einen frei wählbaren Alias, keine echten Namen,
   Geburtsdaten oder Fotos. Wettbewerbe nutzen Pseudonyme.
5. **Keine Messwerte in URLs oder Logs:** Routen enthalten keine Messwerte. `console.log` ist per Lint-Regel
   und Architekturtest im Anwendungscode verboten.

## Was wird wo gespeichert?

| Daten | Ort | Inhalt |
|---|---|---|
| Profile | IndexedDB `visu` → `profiles` | Alias, Messwerte, Protokoll, Körper- und Darstellungsparameter |
| Vergleiche | IndexedDB → `comparisons` | Profil-IDs, Ansicht, Referenzobjekte |
| Kalibrierungen | IndexedDB → `calibrations` | px/mm, Pixelverhältnis, Bildschirmgröße |
| Wettbewerbe, Einträge | IndexedDB → `competitions`, `entries` | Regeln, Pseudonym, **ein** freigegebener Wert, Einwilligungszeitpunkt; nur falls benötigt und ausdrücklich freigegeben: Körpergröße (Größenklassen), Team-Name; beim Schätz-Duell lokal Zielwert + Salz der veranstaltenden Person |
| Verlauf | IndexedDB → `history` | max. 200 Ereignisse (geöffnet/gespeichert) |
| Lokale Besitzer-ID | IndexedDB → `meta` | zufällige ID für eigene Wettbewerbe |
| Einstellungen | localStorage `visu-settings` | Einheiten, Farbschema, Altersbestätigung (Zeitpunkt) |
| Studio-Entwurf | localStorage `visu-editor-draft` | aktueller, ungespeicherter Entwurf (damit ein Neuladen nichts verliert) |
| Vergleichsauswahl | localStorage `visu-compare-selection` | Profil-IDs |
| App-Dateien (offline) | Cache Storage `visu-<version>` | nur statische App-Dateien, **keine** Nutzerdaten |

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
  außerhalb des Geräts, außer bewusst erstellten Exportdateien.

## Verschlüsselung – was sie leistet und was nicht

- **Exporte** können mit Passwort verschlüsselt werden: AES-256-GCM, Schlüsselableitung PBKDF2-SHA-256 mit
  600 000 Iterationen, zufälliges Salt (16 Byte) und IV (12 Byte), ausschließlich über die Web Crypto API.
  Manipulationen werden durch GCM erkannt. Ohne Passwort ist die Datei nicht wiederherstellbar.
- **Die lokale Datenbank ist nicht verschlüsselt.** Wer Zugriff auf das Gerät bzw. Browserprofil hat, kann die Daten
  lesen. Empfehlung: eigenes, geschütztes Benutzerkonto, ggf. separates Browserprofil, Geräteverschlüsselung.
- Der Studio-Entwurf liegt im localStorage und ist ebenfalls unverschlüsselt.

## Altersbeschränkung

Beim ersten Start ist eine Bestätigung der Volljährigkeit erforderlich (lokal gespeichert, keine Verifikation).
Wettbewerbe verlangen beim Anlegen und bei jeder Teilnahme eine Bestätigung der Volljährigkeit und eine Einwilligung.

## Optionale Online-Funktionen (ab 0.9, ADR-0018)

Nur nach ausdrücklichem Einschalten in den Einstellungen. Kein Konto mit E-Mail; das Passwort verlässt das Gerät nicht;
Direktnachrichten sind Ende-zu-Ende verschlüsselt; Forum und Gruppenchat sind es nicht (Moderation). Veröffentlicht
wird nur, was ausdrücklich freigegeben wird (Modellkarten, Wettbewerbseinträge), jeweils mit Einwilligung.
Entwürfe: `docs/online/datenschutz-folgenabschaetzung.md`, `docs/online/verarbeitungsverzeichnis.md`,
`docs/online/community-regeln.md`, `docs/online/betrieb.md`.

## Vor öffentlichem Betrieb der Online-Funktionen zwingend zu klären

- DSGVO: Rechtsgrundlage (ausdrückliche Einwilligung, Art. 9 DSGVO bei Daten zum Sexualleben/Gesundheit),
  Verarbeitungsverzeichnis, Datenschutz-Folgenabschätzung, Auftragsverarbeitung, Hosting im EWR.
- Altersverifikation, Moderation, Melden/Blockieren, Missbrauchs- und Belästigungsschutz.
- Ende-zu-Ende-Verschlüsselung oder strikte Zugriffskontrolle pro Objekt, Rate Limits, Audit-Log für Admin-Aktionen.
- Lösch- und Exportrechte (Art. 15, 17, 20 DSGVO) serverseitig.

Siehe `server/README.md`.
