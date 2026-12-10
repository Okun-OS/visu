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
| Kontoübernahme | mittel | hoch | Passwort verlässt das Gerät nicht, scrypt, Drosselung, Sitzungs-Rotation, Abmelden aller Sitzungen bei Passwortwechsel; Wiederherstellungsschlüssel (160 Bit, nur scrypt gespeichert, eigene Drosselung, nach Gebrauch ersetzt, Zurücksetzen beendet alle Sitzungen) – wer ihn besitzt, kann das Passwort neu setzen (Hinweis bei der Anzeige) |
| Unrichtige Daten (Selbstauskunft) | hoch | gering | Kennzeichnung „unverifiziert“, keine Wertaussagen |

## 3a. Ergänzung ADR-0019: Altersbestätigung über einen Dienst und Verifizierung per Foto

**Neue Verarbeitung:** intime Fotos (Penis bzw. Körper neben Zollstock/Maßband) zur Bestätigung eines Messwerts durch
die Moderation – besondere Kategorie nach Art. 9 DSGVO (Sexualleben). Standardmäßig ausgeschaltet
(`VISU_VERIFICATION=1`). Dazu eine echte Altersbestätigung über einen externen Dienst (Anbieter-Ablauf, z. B. OIDC).

**Notwendigkeit und Verhältnismäßigkeit:**

- Freiwillig; ausdrückliche Einwilligung je Einreichung (Art. 9 Abs. 2 lit. a); Rückzug jederzeit bis zur Entscheidung.
- Das Foto verlässt das Gerät nur **Ende-zu-Ende verschlüsselt** für die prüfberechtigten Moderationskonten
  (ECDH P-256 + HKDF-SHA-256 + AES-GCM-256, Schlüssel je Moderationsperson verpackt). Server, Hoster und Backups sehen
  nur Chiffretext. Entschlüsselt wird ausschließlich im Browser der Moderation, nach Klick, nicht gespeichert.
- **Kurze Fristen:** Foto, Schlüssel und Messpunkte werden mit der Entscheidung, beim Rückzug oder spätestens nach
  14 Tagen gelöscht (stündliches Aufräumen; Backups müssen innerhalb ihrer Rotation auslaufen).
- Altersbestätigung **datensparsam:** gespeichert werden nur Zeitpunkt und Dienst; kein Geburtsdatum, kein Name,
  keine Ausweis- oder Bilddaten (Selfie und Ausweis verarbeitet allein der Dienst). Bevorzugt reibungsarme Verfahren
  (Selfie-Altersschätzung, Online-Ausweis als Rückfall).

| Risiko | Eintritt | Schwere | Maßnahmen |
|---|---|---|---|
| Offenlegung intimer Fotos (Datenleck Server/Backup) | gering | sehr hoch | nur Chiffretext auf dem Server; Schlüssel nur bei den Moderationskonten (privater Schlüssel passwortversiegelt); Löschung nach Entscheidung/14 Tagen |
| Missbrauch durch Moderation (Kopien, Weitergabe) | mittel | sehr hoch | Wasserzeichen mit Pseudonym und Zeit im Bild, kein Herunterladen-Knopf, Audit-Eintrag je Öffnen und Entscheidung, Vertraulichkeitsverpflichtung, Vier-Augen-Prinzip und Schulung (organisatorisch), Entzug der Rolle löscht verpackte Schlüssel. Restrisiko: Bildschirmfotos sind technisch nicht zu verhindern |
| Bilder von Minderjährigen | gering (Altersbestätigung vorab) | sehr hoch | Einreichen nur nach echter Altersbestätigung; Entscheidung „Verdacht auf Minderjährige“: Sperre, Löschung aller Inhalte, Audit, Verfahren nach `betrieb.md` (keine weitere Speicherung, Rechtsberatung, ggf. Behörden) |
| Fremde oder nicht einvernehmliche Fotos | gering | hoch | Einwilligung „zeigt nur mich“, Kamera-Aufnahme in der App wird angezeigt, Moderation lehnt ab bzw. sperrt |
| Server vertauscht/manipuliert Fotos | gering | mittel | AAD bindet Foto an Konto, Art und Wert; Manipulation → Entschlüsselungsfehler |
| Gezielte Zuweisung an eine „befreundete“ Moderationsperson | gering | mittel | Server verlangt Verschlüsselung für **alle** prüfberechtigten Konten; Audit-Log |
| Altersbestätigung von Dritten durchlaufen lassen (Weitergabe des Links) | mittel | hoch | Bindung des Ablaufs an den startenden Browser (Cookie), einmaliger `state`, 10 Minuten; Restrisiko wie bei jeder Fern-Altersprüfung (eine erwachsene Person hilft aktiv) |
| Re-Identifizierung über bestätigte Werte | gering | mittel | Kennzeichnung nur auf ohnehin selbst veröffentlichten Karten mit exakt gleichem Wert |
| Umriss-Prüfung (0.17.0, Penislänge mit Selbstauskunft): manipulierter Client schickt Foto oder Bild statt Umriss | gering | sehr hoch | Moderations-Browser prüft vor jeder Anzeige (eigener strenger PNG-Decoder, exakte Palette, Umriss nur im Korridor und je Querschnitt ein Abschnitt, Schwarz nur im ±8-mm-Zollstock-Band, lochfrei, glatter Rand); sonst „Kein gültiges Umrissbild – nicht angezeigt“. Restrisiko: binarisierter Streifen von höchstens 16 mm Breite (ADR-0019, Ergänzung 0.17.0) |
| Mehrfachnutzung eines Ausweises für mehrere Konten | mittel | gering | bewusst in Kauf genommen (keine Kennung gespeichert, Datensparsamkeit); Regeln: ein Konto je Person |

## 3b. Ergänzung ADR-0020: Ende-zu-Ende-verschlüsselte Synchronisation (Datentresor)

**Neue Verarbeitung:** Mit der Anmeldepflicht werden die bisher nur lokalen Daten – Personen mit Körper- und
Intimmaßen, Vergleiche, lokale Wettbewerbe und Einträge, Anzeigeeinstellungen – je Konto als **ein verschlüsselter
Schnappschuss** auf dem Server abgelegt, damit sie auf allen Geräten verfügbar sind. Besondere Kategorie nach Art. 9
DSGVO, aber **nur als Chiffretext**.

**Notwendigkeit und Verhältnismäßigkeit:**

- Ende-zu-Ende-Verschlüsselung im Browser (AES-256-GCM, Tresorschlüssel zufällig, verpackt für den öffentlichen
  ECDH-Schlüssel des Kontos; der private Schlüssel ist mit dem Passwort bzw. Wiederherstellungsschlüssel versiegelt).
  Server, Hoster, Backups und Administration sehen nur Chiffretext.
- **Datenminimierung bei den Metadaten:** ein Schnappschuss statt Einzeldatensätzen – keine Anzahl, keine Kennungen,
  keine Änderungszeitpunkte einzelner Datensätze; Größe nur im 4-KiB-Raster (Auffüllung vor der Verschlüsselung).
  Nicht übertragen: Kalibrierungen, Verlauf, Entwürfe, Fotos (werden nie gespeichert).
- Keine Versionshistorie auf dem Server (jeder Abgleich ersetzt den Stand); Löschung mit dem Konto, Export als
  Chiffretext.
- Gerätebindung: Daten eines Kontos werden nie automatisch in ein anderes Konto übernommen (gemeinsam genutzte
  Geräte); „Abmelden und lokale Daten löschen“ entfernt alles vom Gerät.

| Risiko | Eintritt | Schwere | Maßnahmen |
|---|---|---|---|
| Offenlegung durch Datenleck Server/Backup | gering | sehr hoch | nur Chiffretext; Schlüssel nie beim Server; AAD bindet Konto und Version |
| Rückschlüsse aus Metadaten (Größe, Zeitpunkte, Häufigkeit) | mittel | gering | ein Schnappschuss je Konto, Größe gerundet; Zeitpunkte zeigen nur „Nutzung“, nicht Inhalte |
| Zugriff über ein fremdes/geteiltes Gerät | mittel | hoch | Tresorschlüssel nicht exportierbar und nur bis zur Abmeldung gespeichert; Abmelden mit „lokale Daten löschen“; keine automatische Übernahme in ein anderes Konto |
| Datenverlust (Passwort und Wiederherstellungsschlüssel verloren) | mittel | mittel | Hinweis bei Registrierung; lokale Daten bleiben auf vorhandenen Geräten; verschlüsselter Export (ADR-0006) |
| Manipulation/Zurückspielen eines alten Stands durch den Server | gering | gering | AAD (Konto, Version) erkennt Vertauschen/Umbeschriften; monotone Zusammenführung – neuere lokale Stände gewinnen |
| Ungewollte Wiederherstellung gelöschter Daten (Gerät > 1 Jahr offline) | gering | mittel | Grabsteine 1 Jahr; dokumentiert |

## 4. Restrisiko und Entscheidung

Offen bis zur Prüfung: Wahl und Vertrag des AVS-Anbieters, Hosting-Auftragsverarbeitung (EWR), Löschfristen für
Meldungen/Audit-Log, Sicherheitsüberprüfung durch Dritte. Ohne diese Punkte kein öffentlicher Betrieb.
Für die Foto-Verifizierung (ADR-0019) zusätzlich: Abschluss dieser Ergänzung mit der/dem Datenschutzbeauftragten,
Vertraulichkeitsverpflichtung und Schulung der Moderation, festgelegtes Verfahren bei Verdacht auf Minderjährige,
Prüfung der Backup-Rotation (≤ 14 Tage Überhang). Bis dahin `VISU_VERIFICATION` ausgeschaltet lassen.
Für die Synchronisation (ADR-0020) zusätzlich: Klärung, ob die Einwilligung bei der Registrierung die verschlüsselte
Ablage der lokalen Daten abdeckt oder eine eigene Einwilligung/Information nötig ist; Aufnahme in die
Datenschutzerklärung; externe Prüfung der Kryptografie.
