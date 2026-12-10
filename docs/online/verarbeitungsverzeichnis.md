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
| Altersbestätigung über Anbieter-Ablauf (ADR-0019) | Jugendschutz; Voraussetzung der Community (`VISU_AGE_GATE=all`) und der Foto-Verifizierung | **gespeichert nur** Zeitpunkt der Bestätigung und Dienst (Host); kurzzeitig (≤ 10 min) Ablaufzustand: Hash von `state` und Bindungs-Cookie, PKCE-Verifier, Nonce, Rücksprung-Origin. Ergebnis-Claim (z. B. „18+“ oder Geburtsdatum) wird nur im Arbeitsspeicher ausgewertet | Art. 6 Abs. 1 lit. c (JMStV) | Altersprüfdienst (eigener Verantwortlicher bzw. Auftragsverarbeitung – vertraglich klären); der Dienst verarbeitet Selfie/Ausweis, Visu nie | Zeitpunkt/Dienst bis Kontolöschung oder Entzug (Verdacht auf Minderjährige); Ablaufzustand 10 Minuten |
| Verifizierung von Messwerten (ADR-0019, `VISU_VERIFICATION=1`) | Bestätigung eines Messwerts durch die Moderation | **Intimes Foto nur als Chiffretext** (Ende-zu-Ende für die Moderation verschlüsselt), je Moderationsperson verpackter Schlüssel, Messung (Skalenmarken, Messpunkte, Bildgröße, Aufnahmezeit, Hinweise), Art, Wert, Messprotokoll, Konto, Status, Begründung | **Art. 9 Abs. 2 lit. a** (ausdrückliche Einwilligung je Einreichung) | Moderation (nur sie kann entschlüsseln); Server/Hoster sehen nur Chiffretext | Foto, Schlüssel und Messpunkte: **sofort mit der Entscheidung**, beim Rückzug, spätestens **14 Tage**; Metadaten (Art, Wert, Status, Begründung) 90 Tage nach Abschluss |
| Bestätigte Werte (ADR-0019) | Kennzeichnung „verifiziert“ auf passenden Modellkarten und in Ranglisten | Art, Wert, Messprotokoll, Datum, Pseudonym der bestätigenden Moderation | Art. 9 Abs. 2 lit. a (Einwilligung bei Einreichung; sichtbar nur zusammen mit einer selbst veröffentlichten Karte gleichen Werts) | andere Nutzer gemäß Sichtbarkeit der Karte | bis Kontolöschung, neuer Bestätigung derselben Art oder Entzug |
| Prüfprotokoll der Verifizierung | Nachvollziehbarkeit (wer hat welches Foto geöffnet/entschieden) | Audit-Einträge ohne Messwerte und ohne Bildinhalt | Art. 6 Abs. 1 lit. c/f | Moderation | wie Audit-Log (zu prüfen) |

Technische und organisatorische Maßnahmen: siehe `datenschutz-folgenabschaetzung.md` und `server/README.md`.
