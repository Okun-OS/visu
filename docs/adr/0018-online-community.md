# ADR-0018: Optionale Online-Funktionen (Community, Konten, Nachrichten, Online-Wettbewerbe)

Status: akzeptiert · Datum: 2026-12-09 · Freigabe durch den Projektinhaber am 2026-12-09

## Kontext

Bis Version 0.8 läuft Visu vollständig lokal (ADR-0002). Das Briefing sieht als optionale spätere Stufe eine Community
vor: Gruppen, Forum, Nachrichten, Chat, Melden/Blockieren – ohne echte intime Bilder und ohne Prominentenprofile;
außerdem Mitgliederprofile, Galerien, Ranglisten, Online-Wettbewerbe und Premium-Mitgliedschaften. Die Daten berühren
das Sexualleben (Art. 9 DSGVO); die Inhalte sind nur für Erwachsene.

## Entscheidung

1. **Optional und getrennt.** Die App bleibt ohne Server voll nutzbar. Online-Funktionen sind ausdrücklich in den
   Einstellungen einzuschalten (Server-Adresse + Einwilligung). Lokale Profile verlassen das Gerät nie automatisch.
2. **Server** unter `server/`: Node 22, Fastify 5, SQLite (`node:sqlite`, eine Datei; Repository-Schicht austauschbar,
   z. B. PostgreSQL). Gemeinsamer API-Vertrag mit Zod-Schemas: `domain/online/contract.ts`. Wiederverwendung der
   Domäne (`domain/competition`, `domain/measurement`, `domain/model`) für Validierung und Ranglisten.
3. **Konten ohne E-Mail**: Pseudonym + Passwort. Das Passwort verlässt das Gerät nie; die App leitet per PBKDF2 zwei
   unabhängige Werte ab (`authSecret` für die Anmeldung, Schlüssel für den privaten Nachrichtenschlüssel). Der Server
   speichert scrypt(authSecret). Kein Passwort-Zurücksetzen über Dritte (dokumentiert: Passwort weg = Nachrichten weg).
4. **Direktnachrichten Ende-zu-Ende verschlüsselt** (ECDH P-256 → HKDF-SHA-256 → AES-GCM). Der Server sieht nur
   Chiffretext. Meldungen zu Nachrichten enthalten nur den Klartext, den die meldende Person freiwillig offenlegt.
   Gruppenchat und Forum sind nicht Ende-zu-Ende verschlüsselt (Moderation muss lesen können) – so gekennzeichnet.
5. **Keine Bilder, keine Uploads.** Geteilt werden nur strukturierte Modelldaten („Modellkarten“), die die App synthetisch
   rendert. Veröffentlichung je Karte mit ausdrücklicher Einwilligung; Sichtbarkeit öffentlich/Mitglieder/privat;
   Aufnahme in Ranglisten getrennt wählbar; immer als „unverifiziert“ gekennzeichnet.
6. **Jugendschutz**: Registrierung nur mit Bestätigung der Volljährigkeit und ausdrücklichen Einwilligungen. Für den
   Betrieb ist ein Altersverifikationsdienst anzubinden (Schnittstelle `AgeVerifier`, Konfiguration
   `AGE_VERIFICATION=external`). Ohne Dienst läuft der Server nur im Modus `self` (Selbstauskunft) und weist das aus –
   für Entwicklung und Tests, nicht für einen öffentlichen Betrieb.
7. **Moderation & Schutz**: Melden (Gründe inkl. intime Bilder/Minderjährige/Belästigung), Blockieren (blockiert
   Nachrichten und blendet Inhalte aus), Rollen Nutzer/Moderation/Admin, Ausblenden/Sperren/Anheften, befristete
   Sperren, Audit-Log aller Moderationsaktionen, Ratenbegrenzung je Route und Konto, Längenlimits.
8. **Sicherheit**: Sitzungen als zufällige Token (gehasht gespeichert), HttpOnly/SameSite=Strict-Cookies, Pflicht-Header
   und Origin-Prüfung gegen CSRF, Zugriffskontrolle je Objekt, Eingaben strikt per Zod, keine Messwerte in Logs/URLs,
   Sicherheits-Header, Login-Drosselung, konstante Antwortzeiten bei Anmeldung (keine Kontoaufzählung).
9. **Datenschutzrechte**: Export aller eigenen Daten (JSON), Löschen des Kontos (Karten, Einträge, Nachrichten des Kontos;
   Forenbeiträge werden anonymisiert, damit Diskussionen lesbar bleiben). Hosting im EWR vorgesehen.
10. **Premium** als Berechtigung mit höheren Grenzen (Modellkarten, eigene Gruppen, Gruppengröße), von Admins vergeben.
    Keine Zahlungsabwicklung im Code – eine Anbindung erfordert Vertrag, Schlüssel und rechtliche Prüfung.

## Konsequenzen

- Erstmals serverseitige Verarbeitung sensibler Daten: Datenschutz-Folgenabschätzung, Verarbeitungsverzeichnis und
  Community-Regeln liegen als Entwürfe in `docs/`; vor öffentlichem Betrieb sind juristische Prüfung (DSGVO, JMStV/
  Jugendschutz, DSA-Pflichten für Hosting-Dienste) und ein externer Sicherheitstest nötig.
- Die statische App bleibt offline-fähig; der Service Worker cacht keine API-Antworten.

## Nachtrag 2026-12-10: Kontomodus („Modell bauen“ frei, alles andere nach Anmeldung)

Entscheidung des Projektinhabers: „Registrierung und Anmeldung müssen jetzt wirklich funktionieren. Das eigene Modell
bauen (nur Penis) ist kostenlos, in einer eigenen Ansicht. Alles andere nur nach Anmeldung.“

1. **Gehostet = Kontomodus.** Läuft die App unter derselben Adresse wie der Server (Build mit
   `NEXT_PUBLIC_VISU_SAME_ORIGIN=1`, z. B. Railway), sind die Online-Funktionen automatisch an – ohne Schalter und ohne
   Adresse in den Einstellungen; die Einwilligung zur Verbindung wird im Registrierungsformular eingeholt (ersetzt für
   diesen Betrieb Entscheidung 1 „ausdrücklich einzuschalten“). Der Server meldet `accountRequired` in `GET /health`
   (`VISU_ACCOUNT_REQUIRED`, Standard an, wenn er die App mit ausliefert). Die App sperrt nur, wenn der verbundene Server
   `accountRequired: true` meldet; ein rein statischer Build ohne Server bleibt local-first (nichts gesperrt).
2. **„Modell bauen“ (`/modell/`)** ist ohne Konto nutzbar: Penisabschnitte des Studios, Detail-Viewer (Körperkontext
   standardmäßig aus), Messübersicht, Bild speichern, Druck/SVG. Eigener lokaler Entwurf (`visu-builder-draft`),
   getrennt vom Studio. Nach der Registrierung „Mein Modell übernehmen“ (als neue Person ins Studio).
3. **Sperre mit Teasern:** Abgemeldet zeigen alle anderen Seiten statt ihres Inhalts eine unscharfe Vorschau mit
   „Mit kostenlosem Konto freischalten“, Vorteile, Anmelden/Registrieren und animierte Kacheln (reines SVG/CSS, keine
   Assets, „Bewegung reduzieren“ wird beachtet). Die Navigation zeigt gesperrte Seiten mit Schloss, „Modell bauen“
   zuerst; Einstellungen bleiben für Sprache, Einheiten/Darstellung und Altersbestätigung offen. Die Sperre ist eine
   Anzeige-Entscheidung, kein Zugriffsschutz (lokale Daten liegen ohnehin nur im Browser); Server-Inhalte schützt
   weiterhin der Server. Der zuletzt gemeldete Kontomodus wird je Adresse gemerkt (kein Aufblitzen, offline gesperrt).
4. **Sprache vor der Registrierung:** Englisch, solange niemand ausdrücklich eine Sprache wählt (die Browser-Erkennung
   gilt im Kontomodus nicht). Nach der Anmeldung bleibt es bei dieser Sprache, bis eine andere gewählt wird
   (Kontinuität – keine plötzlich andere Sprache nach dem Login). Ohne Kontomodus wie bisher die erkannte Sprache.
5. **Wiederherstellungsschlüssel statt E-Mail** (ändert Entscheidung 3 „kein Zurücksetzen“): Bei der Registrierung
   erzeugt die App 160 Zufallsbits (32 Zeichen Crockford-Base32), zeigt sie einmal an (Kopieren/Textdatei, Bestätigung
   „gespeichert“) und leitet per HKDF-SHA-256 `recoveryAuth` und einen AES-GCM-Schlüssel ab. Der Server speichert nur
   scrypt(`recoveryAuth`) und den damit zusätzlich versiegelten privaten Schlüssel. „Passwort vergessen?“: Pseudonym +
   Schlüssel + neues Passwort → der Server prüft (gleiche Arbeit und Antwort für unbekannte Pseudonyme, eigene
   Drosselung, Ratenlimit) und liefert den versiegelten Schlüssel; die App versiegelt ihn mit dem neuen Passwort neu
   (Schlüsselpaar und Nachrichten bleiben) und hinterlegt einen **neuen** Wiederherstellungsschlüssel; alle Sitzungen
   enden. Ein neuer Schlüssel lässt sich mit dem Passwort jederzeit erstellen. Wer den Schlüssel besitzt, kann das Konto
   übernehmen – das sagt die Anzeige ausdrücklich.
6. **Alter:** Im Kontomodus bestätigen Besucher ihr Alter bei der Registrierung per Selbstauskunft – zulässig nur für
   geschlossene Tests (`VISU_ALLOW_SELF_AGE=1`). Vor einem öffentlichen Start ist ein echter Altersprüfdienst Pflicht
   (`AGE_VERIFICATION=oidc`, `VISU_AGE_GATE=all`, ADR-0019) sowie die juristische Prüfung, ob „Modell bauen“ ohne Konto
   eine geschlossene Benutzergruppe erfordert.

