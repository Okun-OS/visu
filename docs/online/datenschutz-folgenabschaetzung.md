# Datenschutz-Folgenabschätzung (DSFA) – Online-Funktionen (Entwurf, Art. 35 DSGVO)

> **Entwurf zur Vorbereitung.** Eine DSFA ist hier voraussichtlich erforderlich (besondere Kategorien nach Art. 9,
> Bezug zum Sexualleben, potenziell große Nutzerzahl). Vor Betriebsbeginn mit Datenschutzbeauftragter/m abschließen.

## 1. Beschreibung

Optionale Community-Funktionen der App Visu (ADR-0018): Pseudonyme Konten, Forum, Gruppen mit Chat, Ende-zu-Ende-
verschlüsselte Direktnachrichten, freiwillig veröffentlichte Modellkarten (Maße und Form, synthetisch dargestellt),
Ranglisten, Online-Wettbewerbe, Melden/Blockieren/Moderation. Die lokale App bleibt ohne Konto nutzbar.

## 2. Notwendigkeit und Verhältnismäßigkeit

- **Datenminimierung**: keine E-Mail, kein Klarname, keine Bilder, keine Standortdaten, kein Tracking/Analytics.
  Körperdaten auf Modellkarten standardmäßig nicht enthalten.
- **Zweckbindung**: Daten nur für die jeweilige Funktion; keine Profilbildung, keine Werbung, keine Weitergabe.
- **Einwilligung**: ausdrücklich bei Registrierung (Art. 9) und erneut bei jeder Veröffentlichung/Teilnahme;
  Widerruf durch Löschen jederzeit.
- **Betroffenenrechte**: Export (Art. 15/20) und Löschen (Art. 17) direkt in der App.

## 3. Risiken für Betroffene

| Risiko | Eintritt | Schwere | Maßnahmen |
|---|---|---|---|
| Offenlegung intimer Angaben (Datenleck) | mittel | hoch | Pseudonyme, keine Klarnamen/E-Mails; Nachrichten E2E; Hash-Speicherung; Zugriffskontrolle je Objekt; Pentest; Verschlüsselung der Datenträger beim Hoster |
| Re-Identifizierung über Pseudonym/Inhalte | mittel | hoch | Regeln gegen personenbezogene Angaben, Melden, Löschen; Sichtbarkeit „Mitglieder/privat“ |
| Belästigung, ungewollte Kontaktaufnahme | hoch | mittel | Blockieren, Melden, Ratenbegrenzung, Sperren, Audit-Log |
| Minderjährige auf der Plattform | mittel | sehr hoch | Altersverifikation (AVS) im Betrieb, Meldegrund „minderjährig“, sofortige Sperre |
| Missbrauch durch Administration | gering | hoch | E2E für Direktnachrichten, Audit-Log, Rollen-Trennung, Vier-Augen-Prinzip (organisatorisch) |
| Kontoübernahme | mittel | hoch | Passwort verlässt das Gerät nicht, scrypt, Drosselung, Sitzungs-Rotation, Abmelden aller Sitzungen bei Passwortwechsel |
| Unrichtige Daten (Selbstauskunft) | hoch | gering | Kennzeichnung „unverifiziert“, keine Wertaussagen |

## 4. Restrisiko und Entscheidung

Offen bis zur Prüfung: Wahl und Vertrag des AVS-Anbieters, Hosting-Auftragsverarbeitung (EWR), Löschfristen für
Meldungen/Audit-Log, Sicherheitsüberprüfung durch Dritte. Ohne diese Punkte kein öffentlicher Betrieb.
