# Verzeichnis von Verarbeitungstätigkeiten – Online-Funktionen (Entwurf, Art. 30 DSGVO)

> **Entwurf.** Verantwortliche Stelle, Kontaktdaten, Datenschutzbeauftragte/r und Auftragsverarbeiter (Hosting) sind
> vor Betriebsbeginn einzutragen.

| Verarbeitung | Zweck | Daten | Rechtsgrundlage | Empfänger | Speicherdauer |
|---|---|---|---|---|---|
| Konto | Anmeldung, Pseudonym-Identität | Pseudonym, scrypt-Hash des abgeleiteten Anmeldegeheimnisses, Salze, öffentlicher Schlüssel, verschlüsselter privater Schlüssel, Rolle, Zeitstempel | Art. 6 Abs. 1 lit. b | keine | bis Kontolöschung |
| Sitzungen | Angemeldet bleiben | Sitzungs-Token (nur Hash), Ablaufzeit | Art. 6 Abs. 1 lit. b | keine | 30 Tage gleitend |
| Modellkarten | Veröffentlichen, Galerie, Ranglisten | Maße, Form, Messprotokoll, Erscheinung, optional Körperdaten | **Art. 9 Abs. 2 lit. a** (ausdrückliche Einwilligung je Karte) | andere Nutzer gemäß Sichtbarkeit | bis Löschung durch Nutzer/Konto |
| Forum, Gruppen, Gruppenchat | Austausch | Texte, Zeitstempel, Gruppenmitgliedschaften | Art. 6 Abs. 1 lit. b; ggf. Art. 9 Abs. 2 lit. a | Mitglieder bzw. Öffentlichkeit gemäß Bereich | bis Löschung; bei Kontolöschung anonymisiert |
| Direktnachrichten | Private Kommunikation | nur Chiffretext, Absender, Empfänger, Zeit, Lesestatus | Art. 6 Abs. 1 lit. b | Empfänger (Server kann nicht entschlüsseln) | bis Kontolöschung einer Seite |
| Online-Wettbewerbe | Teilnahme, Rangliste | Pseudonym, eingereichter Wert, Protokoll, Einwilligungszeitpunkt | Art. 9 Abs. 2 lit. a | Teilnehmende gemäß Sichtbarkeit | bis Rückzug/Löschung |
| Meldungen, Moderation | Schutz, DSA-Pflichten | Meldung, Grund, ggf. offengelegter Nachrichtentext, Moderationsaktionen (Audit-Log) | Art. 6 Abs. 1 lit. c/f | Moderation | Meldungen 12 Monate nach Abschluss; Audit-Log 24 Monate (zu prüfen) |
| Ratenbegrenzung | Missbrauchsschutz | IP-Adresse flüchtig im Arbeitsspeicher | Art. 6 Abs. 1 lit. f | keine | Minuten, nicht persistent |
| Altersverifikation (Produktion) | Jugendschutz | Ergebnis/Token des Dienstes, keine Ausweisdaten | Art. 6 Abs. 1 lit. c | AVS-Anbieter (Auftragsverarbeitung prüfen) | Ergebnis bis Kontolöschung |

Technische und organisatorische Maßnahmen: siehe `datenschutz-folgenabschaetzung.md` und `server/README.md`.
