# server/ – optionale Online-Funktionen (ADR-0018)

Optionaler Server für Konten, Modellkarten/Galerie, Ranglisten, Forum, Gruppen/Chat, Ende-zu-Ende-verschlüsselte
Direktnachrichten, Melden/Blockieren/Moderation, Online-Wettbewerbe und Premium-Berechtigungen. Die App bleibt ohne
Server voll nutzbar (ADR-0002); Online-Funktionen werden in der App ausdrücklich eingeschaltet.

> **Status:** implementiert und getestet, aber **nicht für einen öffentlichen Betrieb freigegeben**. Vorher ist die
> [Betriebs-Checkliste](#betriebs-checkliste-vor-öffentlichem-betrieb) vollständig abzuarbeiten (u. a. Altersverifikation,
> juristische Prüfung, externer Sicherheitstest). **Zahlungsabwicklung ist nicht implementiert.**

## Schnellstart (lokal)

```bash
npm install
npm run server:dev                                     # http://127.0.0.1:8787/api/v1/health, Datenbank im Speicher
VISU_DB=./visu-dev.sqlite npm run server:dev           # mit Datei
VISU_SEED_DEMO=1 VISU_DB=./visu-dev.sqlite npm run server:seed   # Demodaten (nur lokal!)
npm run test:server                                    # Server-Tests (Vitest, fastify.inject, :memory:)
```

`npm run server:start` startet denselben Einstiegspunkt (`server/src/main.ts`, über `tsx`); für den Betrieb
`NODE_ENV=production` und die Variablen unten setzen. Node ≥ 22 mit eingebautem `node:sqlite` (die Warnung
„SQLite is an experimental feature“ ist erwartet).

### Demodaten

`npm run server:seed` (nur mit `VISU_SEED_DEMO=1`, nie bei `NODE_ENV=production`, nicht mit `:memory:`) legt idempotent an:

| Pseudonym    | Passwort          | Rolle |
| ------------ | ----------------- | ----- |
| `demo.admin` | `visu-demo-admin` | admin |
| `demo.alex`  | `visu-demo-alex`  | user  |
| `demo.kim`   | `visu-demo-kim`   | user  |

**Diese Zugangsdaten sind öffentlich und ausschließlich für lokale Tests.** Dazu: eine synthetische Modellkarte von
`demo.alex` und ein angeheftetes Begrüßungsthema. Die Forenkategorien legt bereits die Migration an. Die Konten
verwenden dieselbe Schlüsselableitung wie die App (`online/crypto.ts`), Anmeldung in der App ist also möglich.

## Umgebungsvariablen

| Variable              | Standard                                   | Bedeutung |
| --------------------- | ------------------------------------------ | --------- |
| `PORT`                | `8787`                                     | HTTP-Port |
| `HOST`                | `127.0.0.1`                                | Bind-Adresse (hinter einem Reverse-Proxy belassen) |
| `VISU_DB`             | `:memory:` (Produktion: `./visu.sqlite`)   | SQLite-Datei oder `:memory:` |
| `VISU_APP_ORIGIN`     | leer                                       | Erlaubte App-Origins, kommagetrennt (`https://app.example.org`). CORS mit Anmeldedaten **nur** für diese; verändernde Anfragen mit anderem `Origin` werden abgewiesen |
| `NODE_ENV`            | –                                          | `production` schaltet Produktionsregeln ein (HSTS, Secure-Cookies, Startrichtlinie) |
| `AGE_VERIFICATION`    | `self`                                     | `self` = nur Selbstauskunft (Entwicklung/Test) · `external` = Nachweis eines Dienstes bei der Registrierung · `oidc` = Altersbestätigung über OpenID Connect nach der Registrierung · `provider` = eigener Anbieter-Ablauf (`AGE_FLOW_MODULE`) · `mock` = Testanbieter (nie in Produktion) – ADR-0019 |
| `AGE_FLOW_MODULE`     | –                                          | Pflicht bei `provider`: Pfad zu einem Modul mit `createAgeFlowProvider(env)` (`server/src/age/flow.ts`) |
| `VISU_AGE_OIDC_ISSUER`, `VISU_AGE_OIDC_CLIENT_ID` | –                | Pflicht bei `oidc`: Aussteller (Discovery `/.well-known/openid-configuration`, exakt wie `iss`) und Client-ID |
| `VISU_AGE_OIDC_CLIENT_SECRET` | leer                               | Client-Geheimnis (leer = öffentlicher Client nur mit PKCE) |
| `VISU_AGE_OIDC_TOKEN_AUTH` | `client_secret_basic` bzw. `none`     | `client_secret_basic`, `client_secret_post` oder `none` |
| `VISU_AGE_OIDC_CLAIM` | `age_over_18`                              | Claim mit dem Ergebnis: Wahrheitswert, Alter (Zahl) oder Geburtsdatum (`birthdate`); Punkt-Pfad für verschachtelte Claims |
| `VISU_AGE_OIDC_SCOPES` | `openid`                                  | Scopes (Leerzeichen/Komma; `openid` wird ergänzt) |
| `VISU_AGE_OIDC_MIN_AGE` | `18`                                     | Mindestalter bei Geburtsdatum/Alter |
| `VISU_AGE_REDIRECT_URI` | `<erste App-Origin>/api/v1/age/callback` | Rücksprung-Adresse beim Anbieter (bei `mock` ohne Angabe aus der Anfrage) |
| `VISU_AGE_GATE`       | `all`                                      | Bei Anbieter-Ablauf: `all` = Community erst nach Altersbestätigung · `verification` = nur für die Foto-Verifizierung (Produktion nur mit `VISU_ALLOW_SELF_AGE=1`) |
| `VISU_VERIFICATION`   | `0`                                        | `1` schaltet die Verifizierung von Messwerten per Foto ein (ADR-0019) |
| `AGE_VERIFIER_MODULE` | –                                          | Pflicht bei `external`: Pfad zu einem Modul mit `createAgeVerifier(env)` |
| `VISU_ALLOW_SELF_AGE` | `0`                                        | `1` erlaubt `self` trotz `NODE_ENV=production` (nur geschlossene Tests; Warnung im Log) |
| `COOKIE_SECURE`       | `1` in Produktion, sonst `0`               | `Secure`-Attribut des Sitzungs-Cookies |
| `VISU_SERVER_SECRET`  | zufällig, in der DB abgelegt               | ≥ 32 Zeichen; Schlüssel für Schein-Salze (Kontoaufzählungsschutz) |
| `TRUST_PROXY`         | `0`                                        | Hinter Reverse-Proxy: `1`, Anzahl Hops oder Adressliste (für korrekte Client-IP in Ratenbegrenzung) |
| `VISU_LOG`            | `1`                                        | `0` schaltet das Request-Log ab |
| `VISU_RATE_LIMIT_SCALE` | `1`                                     | Nur Tests: vervielfacht alle Ratenlimits (z. B. E2E mit vielen Konten); im Produktionsbetrieb verboten |
| `VISU_REQUIRE_LOGIN`  | `0`                                        | `1`: auch öffentliche Inhalte nur für angemeldete Konten (falls die rechtliche Prüfung das verlangt) |
| `VISU_REGISTRATION_CODES` | leer                                   | Geschlossene Beta: Registrierung nur mit einem dieser Codes (kommagetrennt, je ≥ 12 Zeichen) |
| `VISU_BOOTSTRAP_ADMINS` | leer                                     | Pseudonyme, die bei der Registrierung Admin werden – nur solange es noch keinen Admin gibt |
| `VISU_STATIC_DIR`     | leer                                       | Gebaute App (`out/`) aus demselben Prozess ausliefern (eine Adresse für App und API) |
| `VISU_ACCOUNT_REQUIRED` | `1`, wenn `VISU_STATIC_DIR` gesetzt ist, sonst `0` | Kontomodus: `GET /health` meldet `accountRequired`; die App ist dann ohne Anmeldung nur als „Modell bauen“ nutzbar (Anzeige-Entscheidung der App – die lokalen Daten liegen ohnehin nur auf dem Gerät) |
| `VISU_CLIENT_IP_HEADER` | leer                                     | Header mit der echten Client-Adresse hinter einem Proxy (Railway: `x-real-ip`; erfordert `TRUST_PROXY`) |
| `RAILWAY_PUBLIC_DOMAIN` | (von Railway)                            | Wird als App-Origin genutzt, wenn `VISU_APP_ORIGIN` leer ist |
| `VISU_SEED_DEMO`      | –                                          | `1` erlaubt `npm run server:seed` |

Der Server verweigert den Start bei ungültigen Werten, bei `NODE_ENV=production` mit `AGE_VERIFICATION=self` (oder
`VISU_AGE_GATE=verification`) ohne `VISU_ALLOW_SELF_AGE=1` und bei `AGE_VERIFICATION=mock` im Produktionsbetrieb.

**Bereitstellung:** App und API müssen *same-site* sein (gleiche Origin über Reverse-Proxy oder Subdomains derselben
registrierbaren Domain), weil das Sitzungs-Cookie `SameSite=Strict` ist. TLS terminiert der Reverse-Proxy.

## Aufbau

```
server/src/
  main.ts            Einstieg: Umgebung lesen, Startrichtlinie, listen
  app.ts             buildApp(config, deps) → FastifyInstance (kein listen; Tests nutzen inject)
  config.ts          Konfiguration, Startrichtlinie
  context.ts         AppContext (DB, Ereignisbus, Drosselung, Uhr)
  seed.ts            Demodaten
  age/verifier.ts    AgeVerifier-Schnittstelle (Nachweis bei der Registrierung), Selbstauskunft, Laden einer Anbindung
  age/flow.ts        AgeFlowProvider (Anbieter-Ablauf: start → URL, Rücksprung → { over18, method }), Testanbieter
  age/oidc.ts        Generisches OpenID Connect (Code + PKCE, Discovery, JWKS, Claim-Auswertung)
  db/                node:sqlite-Hülle (Db), Migrationen
  events/bus.ts      Ereignisbus je Konto (SSE)
  http/              Fehler (ErrorSchema), Routen-Helfer (Zugriffsstufe, Sperre, Zod)
  security/          Krypto (scrypt, Token, Schein-Salze), Sitzungen, CSRF/CORS/Header, Login-Drosselung
  services/          Fachlogik und Darstellung je Bereich (Konten, Karten, Forum, Gruppen, Nachrichten, Meldungen, Wettbewerbe)
  routes/            Endpunkte je Bereich
```

- **API-Vertrag:** `domain/online/contract.ts` (Pfad-Präfix `/api/v1`, Zod-Schemas für alle Anfragen/Antworten,
  `ENDPOINTS` als Prüfliste – ein Test stellt sicher, dass jeder Endpunkt registriert ist).
- **Domäne wird wiederverwendet:** `validateProfile`/`resolveModel`/`computeModelMetrics`/`valueFromProfile` für
  Modellkarten und Ranglisten-Kennzahlen, `rankItems`/`metricResolution` für Ränge, `validateCompetition`,
  `submitEntry`, `competitionRanking`, `computeBracket` für Online-Wettbewerbe. `domain/` importiert keinen Server-Code.
- **Client-Kryptografie:** `online/crypto.ts` (WebCrypto, auch vom Seed genutzt): `authSecret` = base64url(PBKDF2-SHA-256(Passwort,
  authSalt, 310 000, 256 Bit)); Versiegelungsschlüssel aus PBKDF2(Passwort, encSalt) für den privaten ECDH-P-256-Schlüssel;
  Direktnachrichten ECDH → HKDF-SHA-256 (Salz: sortierte Konto-IDs, Info „visu-dm-v1“) → AES-GCM mit Richtung als AAD. Salze: 16 Zufallsbytes base64url (Schein-Salze
  haben dasselbe Format).

## Datenmodell (SQLite, `db/migrations.ts`)

| Tabelle | Inhalt |
| --- | --- |
| `users` | Pseudonym (+ Vergleichsschlüssel NFKC/klein), Rolle, `scrypt$N$r$p$salt$hash` des authSecret, authSalt/encSalt, öffentlicher Schlüssel, versiegelter privater Schlüssel, Wiederherstellung (scrypt des Verifizierers, zweiter versiegelter Schlüssel, Zeitpunkt), Bio, Profil-Sichtbarkeit, `premium_until`, `suspended_until`, Altersnachweis-Verfahren + Referenz, Einwilligungszeitpunkt |
| `sessions` | SHA-256 des Tokens, Konto, Ablauf |
| `blocks` | blockierend → blockiert |
| `cards` | Modellkarte (Inhalt als JSON), Sichtbarkeit, Rangliste ja/nein, Protokoll (Zustand, Längenbezug), Kennzahlen (Länge, Mittenumfang, Volumen, Verhältnis zur Körpergröße), ausgeblendet |
| `forum_categories`, `threads`, `posts` | Forum (Kategorie- oder Gruppenthemen), gesperrt/angeheftet/ausgeblendet, weiches Löschen |
| `groups`, `group_members`, `group_invites`, `chat_messages` | Gruppen, Mitgliedschaft, Einladungscodes (Nutzungen/Ablauf), Chat |
| `direct_messages` | nur IV + Chiffretext, Absender, Empfänger, Zeit, gelesen |
| `notifications` | Antwort, Meldung erledigt, Moderation, Gruppe (nur Referenzen) |
| `reports`, `audit_log` | Meldungen (inkl. Verantwortlichem zum Meldezeitpunkt), Audit aller Moderationsaktionen |
| `competitions`, `competition_invites`, `competition_entries` | Online-Wettbewerbe, Codes, Einträge (ein aktiver je Konto) |
| `users.age_verified_at`, `users.age_method` | Migration 2 (ADR-0019): Zeitpunkt und Dienst (Host) einer echten Altersbestätigung – nichts weiter |
| `age_flows` | laufende Anbieter-Abläufe (≤ 10 min): Hash von `state` und Bindungs-Cookie, Anbieterdaten (PKCE-Verifier, Nonce), Rücksprung |
| `verification_submissions` | Einreichungen: Konto, Art, Wert, Messprotokoll, Messung (JSON, ohne Bild), Chiffretext + IV (nur solange offen), Status, Begründung, Frist |
| `verification_keys` | je Moderationsperson verpackter Inhaltsschlüssel (Einmal-ECDH-Schlüssel, IV, Chiffretext) |
| `value_verifications` | bestätigte Werte je Konto und Art (Wert, Protokoll, Datum, Pseudonym der Moderation) |
| `vaults` | Migration 3 (ADR-0020): verschlüsselter Datentresor je Konto – Version, Schlüsselfächer (`account` für den öffentlichen Kontoschlüssel, optional `recovery`), IV, Chiffretext (BLOB), Größe, Zeitstempel. Kein Klartext |

Alle Zeitstempel ISO-8601 (UTC). Die Repository-Schicht ist auf `Db` (`db/database.ts`) begrenzt; ein Wechsel auf
PostgreSQL betrifft SQL-Dialekt und diese Hülle.

## Zugriffsregeln (Kurzfassung)

- **Modellkarten:** `public` für alle, `members` nur angemeldet, `private` nur Eigentümer; ausgeblendete nur Eigentümer
  und Moderation. Ändern/Löschen nur Eigentümer; jede Änderung erneut mit `publishConsent`. Rangliste nur bei
  `public`/`members`. Grenzen aus `LIMITS` (Premium höher). Kennzeichnung `synthetic` bzw. `unverified`.
- **Ranglisten:** nur Karten mit `ranked`, gleicher Zustand und Längenbezug je Liste, `members`-Karten nur angemeldet,
  Gleichstand = gleicher Rang (1, 2, 2, 4). Länge = eingegebener Wert laut Protokoll; Umfang/Volumen aus dem Modell.
- **Profile:** `private` → 404 für andere; `members` → nur angemeldet; wer blockiert wurde, sieht das Profil nicht.
- **Forum:** Kategoriethemen öffentlich lesbar; Gruppenthemen nur, wenn die Gruppe sichtbar ist (private: Mitglieder);
  Schreiben in Gruppen nur Mitglieder; gesperrte Themen nur Moderation; Ausgeblendetes nur Moderation; angehängte Karte
  muss eigene, veröffentlichte Karte sein. Bearbeiten ersetzt Text und Karte.
- **Gruppen/Chat:** nur angemeldet; private Gruppen nur für Mitglieder sichtbar, Beitritt nur mit gültigem Code
  (Standard: einmalig, 7 Tage). Chat nur Mitglieder (Moderation liest zur Prüfung mit – Chat ist **nicht** E2E).
  Verlässt die Eigentümerin die Gruppe, geht der Besitz an das älteste Mitglied; ohne Mitglieder wird gelöscht.
- **Direktnachrichten:** nur Beteiligte; blockiert (in einer Richtung) → `blocked` in beiden Richtungen.
- **Blockieren:** Inhalte blockierter Konten (Themen, Beiträge, Chat, Karten, Ranglisten, Gruppen, Wettbewerbe)
  werden für die blockierende Person ausgeblendet; kein Beitritt zu Gruppen der blockierenden Person.
- **Gesperrte Konten** lesen, schreiben aber nicht (`suspended`). Weiter möglich: Abmelden, Passwort ändern, Konto
  löschen/exportieren, Blockieren, Melden, Gruppe verlassen, Wettbewerbseintrag zurückziehen.
- **Online-Wettbewerbe:** `public` (alle), `group` (Mitglieder), `invite` (Code; Codes sieht nur die Veranstalterin).
  Werte werden gegen die harten Grenzen der Profilprüfung und mit `submitEntry` (Protokoll, Vorzeichen, Einwilligung)
  geprüft; Einträge immer `unverified`. Schätz-Duelle sind online nicht verfügbar (Zielwert bleibt lokal).

## Sicherheitsmaßnahmen

- **Anmeldung ohne Passwort-Übertragung:** Server speichert nur `scrypt(authSecret)` (N = 32768, r = 8, p = 1, je Konto
  eigenes Salz; Kosten je Hash gespeichert). Konstantzeit-Vergleich; unbekannte Pseudonyme durchlaufen denselben
  scrypt-Aufwand und dieselbe Antwort. `prelogin` liefert für unbekannte Pseudonyme deterministische Schein-Salze
  (HMAC-SHA-256 mit Server-Schlüssel). Reservierte Pseudonyme (Admin, Moderation, Visu …) sind gesperrt.
- **Passwort vergessen (ohne E-Mail):** Bei der Registrierung erzeugt die App einen Wiederherstellungsschlüssel
  (160 Bit, 32 Zeichen Crockford-Base32) und leitet per HKDF-SHA-256 `recoveryAuth` und einen AES-GCM-Schlüssel ab. Der
  Server speichert nur `scrypt(recoveryAuth)` und den damit zusätzlich versiegelten privaten Schlüssel
  (`recovery_hash`, `recovery_sealed_key`, `recovery_set_at`). `POST /auth/recover` prüft den Schlüssel und liefert den
  versiegelten Schlüssel; `POST /auth/recover/reset` setzt Passwort, Salze, neu versiegelten Schlüssel **und** einen neuen
  Wiederherstellungsschlüssel (der alte wird ungültig), beendet alle Sitzungen und meldet neu an. Unbekannte Pseudonyme,
  Konten ohne Schlüssel und falsche Schlüssel: gleicher scrypt-Aufwand, gleiche Antwort (401). Eigene Drosselung je
  Pseudonym/IP (wie die Anmeldung, sperrt aber nicht die Anmeldung mit Passwort) plus `rateLimits.recover` (10 je 15 min
  und IP). `POST /me/recovery` (mit aktuellem authSecret) ersetzt den Wiederherstellungsschlüssel.
- **Login-Drosselung:** je Pseudonym ab 5 Fehlversuchen in 15 min exponentielle Wartezeit (30 s … 15 min, auch für
  unbekannte Pseudonyme), je IP ab 30 Fehlversuchen Sperre bis Fensterende; zusätzlich Routen-Ratenbegrenzung.
  (Bewusster Zielkonflikt: gezielte Fehlversuche können ein Konto bis zu 15 min ausbremsen.)
- **Sitzungen:** 32 Zufallsbytes, in der DB nur SHA-256; Cookie `visu_session` HttpOnly, `SameSite=Strict`, `Path=/api/v1`,
  `Secure` in Produktion; 30 Tage gleitend; neue Sitzung bei jeder Anmeldung (alte endet); Passwortwechsel beendet alle
  anderen Sitzungen.
- **CSRF:** Pflicht-Header `X-Visu-Client: 1` für alle nicht lesenden Anfragen, Origin-Prüfung gegen `VISU_APP_ORIGIN`,
  `Sec-Fetch-Site: cross-site` wird abgewiesen, nur `application/json` (keine „einfachen“ Anfragen ohne Preflight).
- **CORS:** nur konfigurierte Origins, mit Anmeldedaten, `Vary: Origin`; Preflights anderer Origins → 403.
- **Header:** `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, CSP `default-src 'none'; frame-ancestors 'none'`,
  COOP/CORP, `Cache-Control: no-store`, HSTS in Produktion.
- **Ratenbegrenzung** (je Konto, sonst je IP): global 300/min; prelogin 30/min, login 10/min, Registrierung 5/h,
  Meldungen 10/10 min, Direktnachrichten 60/min, Forum 20/min, Chat 60/min, Verifizierungs-Einreichungen 10/h,
  Altersbestätigung starten 10/10 min; max. 5 Ereignisverbindungen je Konto.
- **Eingaben:** Zod für Pfad, Abfrage und Body; einheitliche Fehler `{ error, message? }` (ohne übermittelte Werte);
  Body ≤ 64 KB (einzige Ausnahme: Verifizierungsfoto als Chiffretext ≤ 3 MB Klartext); Chiffretext ≤ 16 000 Zeichen;
  Suchbegriffe für `LIKE` maskiert.
- **Zugriffskontrolle je Objekt** in jeder Route (fremde/unsichtbare Objekte → 404, sichtbare ohne Recht → 403).
- **Protokolle:** nur Methode, Routenmuster (z. B. `/api/v1/users/:pseudonym` – keine Pseudonyme, IDs oder Query-Strings),
  Status, Dauer – keine Bodies, Header, Cookies oder Messwerte (Test vorhanden). Ereignisse (SSE) enthalten nur IDs.
- **Moderation:** Rollen user/moderator/admin; Rollen und Premium nur durch Admins; Moderation kann keine Moderations-
  oder Admin-Konten sperren; niemand ändert die eigene Rolle; jede Moderationsaktion im Audit-Log.

## Altersverifikation – Stand

- **Anbieter-Ablauf (ADR-0019, empfohlen):** Nach der Registrierung „Alter bestätigen“ → `POST /age/start` liefert die
  Adresse des Dienstes → Rücksprung auf `GET /age/callback` → `age_verified_at`/`age_method` gesetzt. Eingebaut:
  generisches OIDC (`oidc`) und Testanbieter (`mock`); eigene Anbindungen über `AgeFlowProvider` (`provider`). Bindung
  an den startenden Browser über das Cookie `visu_age_flow` (SameSite=Lax, Pfad `/api/v1/age`), `state` einmalig und
  10 Minuten gültig, Rücksprung nur auf App-Origins. Mit `VISU_AGE_GATE=all` beantwortet der Server Anfragen ohne
  Altersbestätigung mit `age_verification_required` (ausgenommen: Konto lesen/exportieren/löschen, Passwort,
  Benachrichtigungen, Blockieren, Ereignisse, eigene Verifizierungen); öffentliche Inhalte wie für Abgemeldete.
- **Nachweis bei der Registrierung:** Schnittstelle `AgeVerifier { mode; verify(token) → { ok, reference?, reason? } }`, Modus `self`
  (Selbstauskunft + Pflicht-Einwilligungen `terms`, `sensitiveData`, `adult`), Modus `external` mit nachladbarer Anbindung,
  Startverweigerung in Produktion ohne Dienst. Gespeichert werden nur Verfahren und Referenz – kein Geburtsdatum,
  kein Ausweisbild, nicht das Token.
- **Betreiberpflicht:** Für den öffentlichen Betrieb ist ein nach KJM-Kriterien positiv bewertetes
  Altersverifikationssystem (AVS) zu beauftragen (Vertrag, rechtliche Prüfung) und per OIDC, als `AgeFlowProvider`
  oder als `AgeVerifier`-Modul einzubinden (Anbieterüberblick ohne Empfehlung: `docs/deploy-railway.md`, Abschnitt 8):

```ts
// avs-anbieter.ts  →  AGE_VERIFICATION=external AGE_VERIFIER_MODULE=./avs-anbieter.ts
import type { AgeVerifier } from './server/src/age/verifier';
export function createAgeVerifier(env: Record<string, string | undefined>): AgeVerifier {
  return {
    mode: 'external',
    async verify(token) {
      if (!token) return { ok: false, reason: 'Altersnachweis fehlt' };
      // Token serverseitig beim Anbieter prüfen (Signatur, Ablauf, Einmaligkeit, Ergebnis „18+“) …
      return { ok: true, reference: 'transaktions-id' };
    },
  };
}
```

## Verifizierung von Messwerten (ADR-0019, `VISU_VERIFICATION=1`)

| Endpunkt | Wer | Zweck |
| --- | --- | --- |
| `GET /verification/moderator-keys` | angemeldet, Alter bestätigt | öffentliche Schlüssel aller prüfberechtigten Konten (Moderation/Admin, Alter bestätigt, nicht gesperrt), ohne das eigene |
| `POST /verification/submissions` | angemeldet, Alter bestätigt, nicht gesperrt | Einreichen: Messung + Chiffretext + verpackte Schlüssel für **alle** prüfberechtigten Konten (sonst 409); ≤ 3 MB, ≤ 3 offen, 10/h |
| `GET /verification/mine` | angemeldet | eigene Einreichungen (ohne Foto) und bestätigte Werte |
| `DELETE /verification/submissions/:id` | Eigentümerin | Rückzug (nur offen) – Foto sofort gelöscht |
| `GET /mod/verification` | Moderation, Alter bestätigt | Warteschlange (ohne eigene Einreichungen, `canDecrypt`) |
| `GET /mod/verification/:id` | Moderation, Alter bestätigt, für sie verschlüsselt | Chiffretext + nur der eigene verpackte Schlüssel; Audit `verification.view` |
| `POST /mod/verification/:id` | wie oben, nicht gesperrt | `approve` · `reject` (Begründung) · `minor` (Konto dauerhaft gesperrt, Inhalte gelöscht, Audit) |

- Jede Entscheidung, jeder Rückzug und der Ablauf nach 14 Tagen löschen Chiffretext, Schlüssel und Messpunkte sofort;
  Metadaten bleiben 90 Tage. Rollenentzug löscht die verpackten Schlüssel der Person.
- Karten erhalten `verifiedValues`, wenn ein bestätigter Wert exakt passt (Länge: + Zustand + Längenbezug; Umfang in
  Schaftmitte: + Zustand; Körpergröße); Ranglisten `?verified=true` zählen nur gedeckte Werte.
- Kryptografie im Client (`online/crypto.ts`): AES-GCM-256 mit zufälligem Inhaltsschlüssel, AAD = Konto, Art, Wert;
  je Moderationsperson Einmal-ECDH P-256 → HKDF-SHA-256 (Salz Konto-ID + Moderations-ID, Info `visu-verify-v1`) → AES-GCM.

## Verschlüsselter Datentresor (ADR-0020)

Die App synchronisiert die lokalen Daten (Personen, Vergleiche, lokale Wettbewerbe/Einträge, Anzeigeeinstellungen)
als **einen** im Browser verschlüsselten Schnappschuss je Konto. Der Server speichert und liefert nur Chiffretext.

| Endpunkt | Wer | Zweck |
| --- | --- | --- |
| `GET /vault` | angemeldet (auch ohne Altersbestätigung, auch gesperrt) | `{ version, size, createdAt, updatedAt, keysUpdatedAt, keys: { account, recovery } \| null, blob: { v, iv, ct } \| null }`, `ETag: "<version>"`; `If-None-Match: "<version>"` der aktuellen Version → 304 ohne Inhalt; ohne Tresor `version: 0` |
| `PUT /vault` | angemeldet, nicht gesperrt | neuer Stand `{ keys: { account, recovery? }, blob }` mit **`If-Match: "<version>"`** (`"0"` = anlegen) → `{ version, size, … }` + `ETag`; veraltete Version → **409** `conflict` mit aktuellem `ETag`; Chiffretext > 5 MB → **413**; ohne `If-Match` → 400. `recovery` weglassen = unverändert, `null` = entfernen |
| `PUT /vault/keys` | angemeldet, nicht gesperrt | nur Schlüsselfächer `{ account?, recovery? }` (mit `If-Match`, Version bleibt); ohne Tresor 404 |

- Ratenbegrenzung je Konto: `rateLimits.vault` Schreibvorgänge/Minute (Standard 30), doppelt so viele Abrufe.
- CORS: `PUT`, `If-Match`, `If-None-Match` erlaubt, `ETag` freigegeben. Antworten `Cache-Control: no-store`.
- Gelöscht mit dem Konto (`ON DELETE CASCADE`) und bei Verdacht auf Minderjährige; im Datenexport als Chiffretext.
- Verfahren (im Client, `online/vaultCrypto.ts`): JSON → gzip → Auffüllung auf 4 KiB → AES-256-GCM (AAD: Konto-ID und
  Version). Tresorschlüssel zufällig; Kontofach: Einmal-ECDH P-256 mit dem öffentlichen Kontoschlüssel → HKDF-SHA-256 →
  AES-GCM. Ein Passwortwechsel ändert am Tresor nichts.

## Datenschutz

- `GET /me/export`: alle eigenen Daten als JSON (Konto, Karten, Themen, Beiträge, Gruppen, eigene Chatnachrichten,
  gesendete und empfangene Direktnachrichten als Chiffretext, Wettbewerbe, Einträge, eigene Meldungen, Blockaden,
  Benachrichtigungen, Zeitpunkt/Dienst der Altersbestätigung, eigene Verifizierungs-Einreichungen ohne Foto, bestätigte
  Werte, verschlüsselter Datentresor als Chiffretext).
- `DELETE /me` (mit authSecret): löscht Konto, Karten, Einträge und eigene Wettbewerbe, Mitgliedschaften, gesendete und
  empfangene Direktnachrichten, Sitzungen, Blockaden, Benachrichtigungen, Datentresor. Themen, Beiträge und Chatnachrichten bleiben
  lesbar, Verfasser „[gelöscht]“. Eigene Gruppen gehen an das älteste Mitglied oder werden gelöscht. Eigene Meldungen
  bleiben für die Moderation erhalten (meldende Person „[gelöscht]“).
- **Aufbewahrung (automatisch, stündlich):** abgelaufene Sitzungen, abgelaufene/aufgebrauchte Gruppeneinladungen und
  gelesene Benachrichtigungen älter als 90 Tage werden gelöscht; abgelaufene Anbieter-Abläufe; offene
  Verifizierungs-Einreichungen nach 14 Tagen (Foto, Schlüssel, Messpunkte), deren Metadaten nach weiteren 90 Tagen. Fristen für Meldungen und Audit-Log sind in der
  rechtlichen Prüfung festzulegen (DSA-Nachweispflichten) – derzeit unbegrenzt.
- Kein Passwort-Zurücksetzen über Dritte (keine E-Mail): Passwort weg = Konto und Nachrichten weg (dokumentiert in der App).

## Bekannte Grenzen

- Ein Prozess: Ratenbegrenzung, Login-Drosselung und Ereignisbus liegen im Speicher. Für mehrere Instanzen sind ein
  gemeinsamer Speicher (z. B. Redis für `@fastify/rate-limit`) und ein verteilter Ereignisbus nötig.
- SQLite (eine Datei, WAL). Für höhere Last die Repository-Schicht auf PostgreSQL umstellen.
- Keine Zahlungsabwicklung: Premium vergeben Admins (`POST /mod/users/:id` mit `premiumUntil`). Eine Anbindung erfordert
  Vertrag, Schlüssel und rechtliche Prüfung.
- Schätz-Duelle nur lokal; Größenklassen/Team-Wertung nicht online.
- Keine E-Mail, keine Push-Benachrichtigungen außerhalb der App (nur SSE bei geöffneter App).

## Betriebs-Checkliste vor öffentlichem Betrieb

- [ ] **Juristische Prüfung:** DSGVO (Art. 9 – Einwilligung, Datenschutz-Folgenabschätzung, Verarbeitungsverzeichnis,
      Auftragsverarbeitung, Datenschutzerklärung), JMStV/Jugendschutz (Zulässigkeit, Einstufung der Inhalte, ob öffentliche
      Inhalte ohne Anmeldung lesbar sein dürfen → ggf. `VISU_REQUIRE_LOGIN=1`), DSA (Melde- und Abhilfeverfahren,
      Begründungen, Transparenz, Kontaktstelle), TMG/DDG-Impressum, Nutzungsbedingungen und Community-Regeln.
- [ ] **Altersverifikation:** KJM-positiv bewertetes AVS beauftragen (Vertrag), Anbindung per `AGE_VERIFICATION=oidc`
      (oder `provider`/`external`), `VISU_AGE_GATE=all`.
- [ ] **Foto-Verifizierung** (`VISU_VERIFICATION=1`) erst nach der Checkliste in `docs/online/betrieb.md`.
- [ ] **Externer Sicherheitstest (Pentest)** inkl. Autorisierungs- und Missbrauchsszenarien; Abhängigkeiten prüfen (`npm audit`).
- [ ] **Hosting im EWR**, TLS (Reverse-Proxy), `NODE_ENV=production`, `COOKIE_SECURE=1`, `VISU_APP_ORIGIN`, `TRUST_PROXY`,
      `VISU_SERVER_SECRET` aus einem Geheimnisspeicher, Server nur an `127.0.0.1` hinter dem Proxy.
- [ ] **Backups:** regelmäßige, verschlüsselte Sicherung der SQLite-Datei (z. B. `sqlite3 visu.sqlite ".backup …"` oder
      Volume-Snapshots), Wiederherstellung testen; Löschungen müssen auch in Backups fristgerecht auslaufen.
- [ ] **Aufbewahrungsfristen** für Meldungen, Audit-Log und Protokolle festlegen und umsetzen.
- [ ] **Moderation:** Team, Erreichbarkeit, Eskalationswege (z. B. Meldungen „Minderjährige“/„intime Bilder“ sofort),
      Moderationsrichtlinien; erstes Admin-Konto über die Datenbank anlegen (`UPDATE users SET role = 'admin' …`).
- [ ] **Monitoring** ohne Inhaltsdaten (Verfügbarkeit, Fehlerraten), Log-Rotation.
- [ ] **Zahlungen** (falls Premium verkauft werden soll): separates Projekt mit Vertrag und Prüfung – nicht Teil dieses Servers.
