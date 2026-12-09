# Betrieb der Online-Funktionen (Checkliste, Entwurf)

## Vor dem öffentlichen Start (Pflicht)

- [ ] Juristische Prüfung: DSGVO (DSFA, Verarbeitungsverzeichnis, Datenschutzerklärung), Jugendschutz (JMStV:
      Einstufung der Inhalte, ggf. geschlossene Benutzergruppe mit Altersverifikation), DSA-Pflichten für
      Hosting-Dienste (Kontaktstelle, Melde- und Abhilfeverfahren, Begründungen), Impressum, AGB.
- [ ] Altersverifikationsdienst anbinden (`AGE_VERIFICATION=external`, Implementierung von `AgeVerifier`).
- [ ] Externer Sicherheitstest (Pentest) und Behebung der Befunde.
- [ ] Hosting im EWR, Auftragsverarbeitungsvertrag, verschlüsselte Datenträger, tägliche verschlüsselte Backups mit
      Wiederherstellungstest, TLS (nur HTTPS), HSTS am Reverse-Proxy.
- [ ] Moderationsteam, Vertretungsregel, Erreichbarkeit für Behörden, Prozess für Meldungen zu Minderjährigen.
- [ ] Löschfristen festlegen (Meldungen, Audit-Log) und im Server konfigurieren.

## Laufender Betrieb

- Logs enthalten keine Anfrageinhalte, keine Abfrageparameter und keine Messwerte.
- Monitoring nur technischer Kennzahlen (Fehlerraten, Latenzen), kein Nutzer-Tracking.
- Sicherheitsupdates für Node.js und Abhängigkeiten zeitnah einspielen.
- Zahlungen sind nicht implementiert; Premium wird von Admins vergeben.
