# Betrieb der Online-Funktionen (Checkliste, Entwurf)

## Vor dem öffentlichen Start (Pflicht)

- [ ] Juristische Prüfung: DSGVO (DSFA, Verarbeitungsverzeichnis, Datenschutzerklärung), Jugendschutz (JMStV:
      Einstufung der Inhalte, ggf. geschlossene Benutzergruppe mit Altersverifikation), DSA-Pflichten für
      Hosting-Dienste (Kontaktstelle, Melde- und Abhilfeverfahren, Begründungen), Impressum, AGB.
- [ ] Altersverifikationsdienst anbinden: Anbieter-Ablauf (`AGE_VERIFICATION=oidc` bzw. `provider`, ADR-0019) oder
      Nachweis bei der Registrierung (`AGE_VERIFICATION=external`). Nur ein nach KJM-Kriterien positiv bewertetes
      Altersverifikationssystem mit Vertrag; Einrichtung siehe `docs/deploy-railway.md`.
- [ ] Externer Sicherheitstest (Pentest) und Behebung der Befunde.
- [ ] Hosting im EWR, Auftragsverarbeitungsvertrag, verschlüsselte Datenträger, tägliche verschlüsselte Backups mit
      Wiederherstellungstest, TLS (nur HTTPS), HSTS am Reverse-Proxy.
- [ ] Moderationsteam, Vertretungsregel, Erreichbarkeit für Behörden, Prozess für Meldungen zu Minderjährigen.
- [ ] Löschfristen festlegen (Meldungen, Audit-Log) und im Server konfigurieren.

## Zusätzlich vor dem Einschalten der Foto-Verifizierung (`VISU_VERIFICATION=1`, ADR-0019)

- [ ] Ergänzung der DSFA (Abschnitt 3a) mit der/dem Datenschutzbeauftragten abgeschlossen; Datenschutzerklärung ergänzt.
- [ ] Echte Altersbestätigung aktiv (`oidc`/`provider`/`external`) – bei `self` sind Penisfotos technisch unmöglich;
      Körpergröße und die Penislänge **per Umriss** (kein Foto, ADR-0019 Ergänzung 0.17.0) gehen mit der Selbstauskunft.
- [ ] Prüfende Moderationskonten: Vertraulichkeitsverpflichtung unterschrieben, Schulung (Prüfkriterien, keine Kopien,
      kein Weitergeben, Verfahren bei Verdacht auf Minderjährige), eigene Altersbestätigung erledigt, Geräte mit
      Bildschirmsperre. Möglichst wenige, namentlich bekannte Personen.
- [ ] Backup-Rotation so, dass Chiffretexte gelöschter Einreichungen nach spätestens 14 Tagen auch aus Backups
      verschwinden (Server löscht stündlich; Backups enthalten ohnehin nur Chiffretext).
- [ ] Moderationsrichtlinie „Prüfen“: Skala lesbar und im Bild, Messpunkte plausibel gesetzt, Messprotokoll passt,
      Foto zeigt erkennbar eine erwachsene Person und nur die einreichende Person; im Zweifel ablehnen (mit Begründung,
      ohne Messwerte im Text).
- [ ] Umrisse (Penislänge, 0.17.0): Teilstriche im schwarz-weißen Streifen passen zu den Skalenmarken A/B, der Umriss
      endet an der markierten Spitze (die App zeigt den Abstand in mm), die Form ist plausibel (Schaft mit Eichel, kein
      Rechteck oder Gegenstand). Alle drei Punkte abhaken; im Zweifel ablehnen. „Kein gültiges Umrissbild“ → ablehnen.

## Verfahren bei Verdacht auf Minderjährige (Verifizierungsfoto)

1. **In der App** „Verdacht auf Minderjährige“ wählen. Der Server sperrt das Konto dauerhaft, beendet alle Sitzungen,
   entzieht die Altersbestätigung und löscht sofort alle Einreichungen (Chiffretexte, Schlüssel, Messpunkte),
   bestätigten Werte, Modellkarten und Wettbewerbseinträge des Kontos. Im Audit-Log entsteht ein Eintrag
   `verification.minorSuspicion` (Konto-ID, Einreichungs-ID, Freitext der Moderation – **ohne** Bildbeschreibung).
2. **Keine weitere Speicherung:** keine Bildschirmfotos, keine Kopien, keine Weitergabe des Bildes – auch nicht an das
   eigene Team oder „zur Beweissicherung“. Das Bild existiert danach nirgends mehr bei Visu.
3. **Sofort melden** an die verantwortliche Leitung (Betreiber) mit Konto-ID, Zeitpunkt und Audit-Eintrag – nicht mit
   dem Bild.
4. Die Leitung holt **unverzüglich Rechtsberatung** ein und entscheidet über die **Benachrichtigung der zuständigen
   Behörden** (Polizei/LKA, Jugendschutzstellen) sowie mögliche Meldepflichten (z. B. Art. 18 DSA – rechtlich zu
   prüfen). Visu hält dafür nur die Metadaten (Konto, Zeitpunkte, Audit-Log) vor; Inhalte sind gelöscht. Ob und wie
   lange diese Metadaten zusätzlich zu sichern sind, legt die Rechtsberatung fest.
5. Bei Verdacht gegen ein Moderations- oder Admin-Konto entscheidet nur die Administration (der Server verlangt das).
6. Nachbereitung: Wie kam das Konto durch die Altersbestätigung? Ggf. Anbieter informieren, Regeln/Verfahren schärfen.

## Laufender Betrieb

- Logs enthalten keine Anfrageinhalte, keine Abfrageparameter und keine Messwerte.
- Monitoring nur technischer Kennzahlen (Fehlerraten, Latenzen), kein Nutzer-Tracking.
- Sicherheitsupdates für Node.js und Abhängigkeiten zeitnah einspielen.
- Zahlungen sind nicht implementiert; Premium wird von Admins vergeben.
- Verifizierung: Warteschlange regelmäßig (mindestens wöchentlich) abarbeiten – nach 14 Tagen verfallen Einreichungen
  samt Foto automatisch. Audit-Einträge `verification.view` stichprobenartig prüfen (Vier-Augen-Prinzip).
