# Visu auf Railway veröffentlichen

Ein Railway-Dienst liefert **App und Online-Server unter derselben Adresse** aus (Dockerfile im Repository). Die
Datenbank (SQLite) liegt auf einem **Railway-Volume**. Stand der Railway-Doku: 2026-12-09.

**Kontomodus (Standard bei dieser Art Betrieb):** Die gehostete App ist automatisch mit ihrem Server verbunden (kein
Schalter, keine Adresse in den Einstellungen). Ohne Anmeldung ist nur **„Modell bauen“** nutzbar (kostenloser
Penis-Konfigurator mit 3D-Ansicht, Bild speichern, Druck/SVG; der Entwurf bleibt im Browser). Alles andere – Studio,
Vergleich, Statistik, Wettbewerbe, Bibliothek, Community und die meisten Einstellungen – gibt es nach kostenloser
Registrierung (Pseudonym + Passwort, ohne E-Mail). Abgemeldete Besucher sehen statt der Seiten eine Vorschau mit
„Mit kostenlosem Konto freischalten“; die Oberfläche ist vor der Registrierung Englisch, solange niemand eine Sprache
wählt. Bei der Registrierung gibt es einen **Wiederherstellungsschlüssel** (einmal angezeigt) für „Passwort vergessen?“.
Abschalten: `VISU_ACCOUNT_REQUIRED=0` (dann ist die App ohne Anmeldung voll nutzbar, die Community wie bisher).

> **Vor einem öffentlichen Start** zwingend: juristische Prüfung (DSGVO, Jugendschutz/JMStV, DSA), Anbindung eines
> Altersverifikationsdienstes und ein Sicherheitstest – siehe `docs/online/betrieb.md`. Bis dahin als **geschlossene
> Beta** betreiben (Einladungscodes, siehe unten).

## 1. Dienst anlegen

1. Railway → *New Project* → *Deploy from GitHub repo* → dieses Repository und den gewünschten Branch wählen.
2. Railway erkennt das `Dockerfile` im Wurzelverzeichnis und baut damit (Builder „Dockerfile“). Ein `railway.json`
   ist nicht nötig – Railway führt „Config as Code“ nur noch übergangsweise (laut Doku bis 2027-01-01).
3. *Settings → Networking → Generate Domain*: erzeugt `https://<name>.up.railway.app`. Eigene Domain optional.

## 2. Volume für die Datenbank (Pflicht)

*Service → Volumes → New Volume*, **Mount Path `/data`**. Ohne Volume gehen alle Konten und Inhalte bei jedem
Neustart verloren. Hinweise aus der Railway-Doku:

- Ein Dienst mit Volume läuft mit **genau einer Instanz** (keine Replikate) – passt zu SQLite.
- Beim Neu-Deployen gibt es eine kurze Unterbrechung (nur eine Instanz darf das Volume einhängen).
- **Backups**: im Volume-Menü automatische Backups einschalten.
- Der Container läuft als root; damit gibt es keine Rechteprobleme auf dem Volume (`RAILWAY_RUN_UID` nicht nötig).

## 3. Variablen (*Service → Variables*)

Pflicht:

| Variable | Wert | Zweck |
|---|---|---|
| `VISU_SERVER_SECRET` | 64 zufällige Hex-Zeichen, z. B. `openssl rand -hex 32` | Schein-Salze bleiben über Neustarts gleich (keine Kontoaufzählung) |
| `VISU_REGISTRATION_CODES` | ein oder mehrere Codes, kommagetrennt, je ≥ 12 Zeichen – **oder leer** | **Geschlossene Beta**: Registrierung nur mit Code (das Formular zeigt dann ein Feld „Einladungscode“). **Leer lassen = offene Registrierung** (jede Person kann ein kostenloses Konto anlegen) |
| `VISU_BOOTSTRAP_ADMINS` | dein Pseudonym, z. B. `Chefin` (3–24 Zeichen, Beginn mit Buchstabe, nur Buchstaben/Ziffern/`._-`; reserviert und daher unzulässig: admin, moderator, visu, support, system, team …) | Dieses Konto wird bei der Registrierung Admin (nur solange es noch keinen Admin gibt) |
| `VISU_ALLOW_SELF_AGE` | `1` | Bewusste Entscheidung des Betreibers: Alter per **Selbstauskunft** (Geburtsdatum, Versicherung, Plausibilitätsfrage; Abschnitt 8). Ohne diese Variable startet der Server im Produktionsbetrieb nur mit echter Altersbestätigung (`AGE_VERIFICATION=oidc`) |

Schon im Dockerfile gesetzt (nur bei Bedarf überschreiben):

| Variable | Standard | Bedeutung |
|---|---|---|
| `NODE_ENV` | `production` | Produktionsbetrieb (Secure-Cookies, HSTS, strenge Startprüfung) |
| `HOST` / `PORT` | `::` / `8080` | Railway setzt `PORT` selbst; der Server hört darauf |
| `VISU_STATIC_DIR` | `/app/out` | Gebaute App, die der Server mit ausliefert |
| `VISU_DB` | `/data/visu.sqlite` | Datenbankdatei auf dem Volume |
| `TRUST_PROXY` / `VISU_CLIENT_IP_HEADER` | `1` / `x-real-ip` | Echte Besucheradresse hinter Railways Proxy (für Ratenlimits) |
| `VISU_ACCOUNT_REQUIRED` | an (weil `VISU_STATIC_DIR` gesetzt ist) | **Kontomodus**: ohne Anmeldung nur „Modell bauen“. `0` = App ohne Anmeldung voll nutzbar |

Automatisch: `RAILWAY_PUBLIC_DOMAIN` (von Railway) wird als erlaubte App-Adresse verwendet. **Eigene Domain**: zusätzlich
`VISU_APP_ORIGIN=https://deine-domain.example,https://<name>.up.railway.app` setzen.

Optional: `VISU_REQUIRE_LOGIN=1` (auch öffentliche Inhalte nur nach Anmeldung – für die geschlossene Beta empfohlen), `VISU_LOG=0` (Request-Log aus).
**Nie** setzen: `VISU_RATE_LIMIT_SCALE` (nur für Tests, im Produktionsbetrieb verweigert der Server den Start).
Alle weiteren Variablen: `server/README.md`.

## 4. Health-Check

*Settings → Deploy → Healthcheck Path* = `/api/v1/health`. Railway schaltet eine neue Version erst frei, wenn dieser
Pfad mit 2xx antwortet. Antwort z. B. `{"ok":true,"ageVerification":"self","version":"0.12.0","registration":"open","accountRequired":true}`.

Startet der Dienst nicht, zeigt das Deploy-Log den Grund (z. B. „Start verweigert: AGE_VERIFICATION=self …“ →
`VISU_ALLOW_SELF_AGE=1` setzen, wenn die Selbstauskunft gewollt ist).

## 5. Erste Schritte nach dem Deploy

1. `https://<name>.up.railway.app` öffnen → Altersabfrage bestätigen. Die App ist sofort mit dem Server verbunden und
   zeigt (abgemeldet) „Modell bauen“ und für alle anderen Seiten die Vorschau mit Anmelden/Registrieren.
2. Oben rechts **„Free account“** (bzw. „Kostenloses Konto“) → mit dem Pseudonym aus `VISU_BOOTSTRAP_ADMINS`
   registrieren (Einwilligungen inkl. Verbindung zum Server im Formular; Einladungscode nur, wenn
   `VISU_REGISTRATION_CODES` gesetzt ist). Den **Wiederherstellungsschlüssel** sicher ablegen (Kopieren oder „Als
   Textdatei speichern“, Bestätigung „gespeichert“). Das Konto ist Admin (Reiter „Moderation“ in der Community).
3. Geschlossene Beta: Einladungscodes an Teilnehmende weitergeben (Codes ändern = Variable ändern und neu deployen).
   Offene Registrierung: `VISU_REGISTRATION_CODES` leer lassen.

## 6. Prüfen

```bash
curl -s https://<name>.up.railway.app/api/v1/health
curl -sI https://<name>.up.railway.app/ | grep -i -E "content-security-policy|strict-transport|cache-control"
```

## 7. Lokal wie auf Railway testen (ohne Docker)

```bash
npm ci
npm run build:railway
NODE_ENV=production HOST=127.0.0.1 PORT=8080 VISU_STATIC_DIR=out VISU_DB=./visu.sqlite \
VISU_ALLOW_SELF_AGE=1 COOKIE_SECURE=0 VISU_APP_ORIGIN=http://127.0.0.1:8080 \
VISU_SERVER_SECRET=$(openssl rand -hex 32) VISU_REGISTRATION_CODES=beta-code-lokal-1 VISU_BOOTSTRAP_ADMINS=Chefin \
npm run start:railway
```

`COOKIE_SECURE=0` nur lokal (http); auf Railway läuft alles über https.

## 8. Altersbestätigung und Foto-Verifizierung (optional, standardmäßig aus – ADR-0019)

> **Selbstauskunft (`AGE_VERIFICATION=self` mit `VISU_ALLOW_SELF_AGE=1`):** Beim ersten Start Geburtsdatum +
> Versicherung, bei der Registrierung zusätzlich das Alter in Jahren (muss zum Geburtsdatum passen); unter 18 → 24 Stunden
> Sperre auf dem Gerät. Der Server dokumentiert je Konto, welche Versicherung wann abgegeben wurde (`age_declaration`,
> `consents_at`), aber kein Geburtsdatum. **Rechtlich:** Eine Selbstauskunft ist keine Altersverifikation nach JMStV
> und verlagert die Verantwortung nicht auf die Nutzer. Sie genügt nur, wenn die Inhalte nicht als pornografisch
> (geschlossene Benutzergruppe) eingestuft werden – das gehört in die juristische Prüfung (z. B. FSM oder
> Medienrechtsanwalt). **Foto-Verifizierung intimer Maße** bleibt ohne echte Altersprüfung gesperrt: Sonst bekäme die
> Moderation früher oder später Nacktfotos Minderjähriger zu sehen. Ab 0.17.0 lässt sich die **Penislänge per Umriss**
> prüfen: Das Foto bleibt auf dem Gerät, gesendet wird nur ein Umrissbild (ADR-0019, Ergänzung 0.17.0).

Wer statt der Selbstauskunft eine **echte Altersbestätigung** will (Pflicht für die Foto-Verifizierung), bindet einen
Dienst an (`VISU_ALLOW_SELF_AGE` dann entfernen). Die Person registriert sich wie bisher und tippt danach in *Konto* auf **„Alter bestätigen (dauert ca. 1
Minute)“**; der Browser wechselt zum Altersprüfdienst und kommt zurück. Gespeichert werden nur Zeitpunkt und Dienst.

### Welche Verfahren? (neutral, keine Empfehlung)

Für Nutzende am einfachsten sind vom Anbieter betriebene, automatisierte Verfahren:

| Verfahren | Ablauf für Nutzende | Hinweise |
|---|---|---|
| **Selfie-basierte Altersschätzung** | Live-Kamerabild, wenige Sekunden, kein Dokument | Der Dienst schätzt das Alter mit Sicherheitsabstand (z. B. „deutlich über 18“); ist das Ergebnis nicht eindeutig, bietet er ein zweites Verfahren an. Visu erhält und speichert kein Bild. Die KJM hat solche Systeme positiv bewertet – maßgeblich ist das konkrete System. |
| **Online-Ausweis (eID)** | Personalausweis/eID-Karte per NFC am Smartphone (z. B. mit der AusweisApp) und PIN | Rückfall, wenn die Schätzung nicht eindeutig ist. Angebunden über einen eID-Service-Anbieter (dieser benötigt ein Berechtigungszertifikat); es genügt die Altersbestätigung („über 18“), weitere Ausweisdaten sind nicht nötig. |
| **Automatisierte Dokument- und Selfie-Prüfung** | Foto des Ausweises und Selfie, automatisch abgeglichen | Optional; ohne Menschen in der Prüfung. |

Weitere automatisierte Verfahren sind möglich, sofern sie die Anforderungen erfüllen. Viele Anbieter bieten dafür einen
**OpenID-Connect- oder Redirect-Ablauf** an; Visu bindet OIDC generisch an (unten). Für eine anbieterspezifische
REST-/Redirect-Schnittstelle genügt ein kleines Modul mit `createAgeFlowProvider(env)` (`AGE_VERIFICATION=provider`,
`AGE_FLOW_MODULE`, Schnittstelle in `server/src/age/flow.ts`).

**Pflichten des Betreibers:** ein nach den Kriterien der **KJM positiv bewertetes Altersverifikationssystem** wählen,
einen **Vertrag** mit dem Anbieter schließen (inkl. Datenschutz/Auftragsverarbeitung, Zertifikate/Zugangsdaten) und die
Einbindung **rechtlich prüfen** lassen (JMStV, DSGVO). Visu nennt bewusst keine Anbieter.

### Einrichtung (OIDC)

1. Beim Anbieter eine Anwendung („Client“) anlegen, Rücksprung-Adresse **`https://<name>.up.railway.app/api/v1/age/callback`**
   (bzw. die eigene Domain) eintragen; Client-ID und -Geheimnis notieren; erfragen, welcher Claim das Ergebnis trägt
   (am datensparsamsten ein Wahrheitswert wie `age_over_18`; sonst `birthdate`) und welcher Scope ihn anfordert.
2. Variablen setzen (Geheimnis als Railway-Secret):

| Variable | Beispiel | Bedeutung |
|---|---|---|
| `AGE_VERIFICATION` | `oidc` | Anbieter-Ablauf über OpenID Connect (`provider` = eigenes Modul, `mock` = Testanbieter, nie im Produktionsbetrieb) |
| `VISU_AGE_OIDC_ISSUER` | `https://login.anbieter.example` | Aussteller; Discovery über `/.well-known/openid-configuration`; exakt wie im Token (`iss`) |
| `VISU_AGE_OIDC_CLIENT_ID` | `visu-prod` | Client-ID |
| `VISU_AGE_OIDC_CLIENT_SECRET` | *(Secret)* | Client-Geheimnis; leer = öffentlicher Client nur mit PKCE |
| `VISU_AGE_OIDC_TOKEN_AUTH` | `client_secret_basic` | oder `client_secret_post` / `none` (Standard: `basic` mit Geheimnis, sonst `none`) |
| `VISU_AGE_OIDC_CLAIM` | `age_over_18` | Claim mit dem Ergebnis: Wahrheitswert, Alter (Zahl) oder Geburtsdatum (`birthdate`); verschachtelt mit Punkten |
| `VISU_AGE_OIDC_SCOPES` | `openid age_over_18` | Angeforderte Scopes (`openid` wird ergänzt) |
| `VISU_AGE_OIDC_MIN_AGE` | `18` | Mindestalter bei Geburtsdatum/Alter |
| `VISU_AGE_REDIRECT_URI` | *(leer)* | Nur nötig, wenn die API nicht unter der ersten App-Adresse läuft; sonst `<App-Adresse>/api/v1/age/callback` |
| `VISU_AGE_GATE` | `all` | `all` (Standard): Community erst nach Bestätigung · `verification`: nur für die Foto-Verifizierung (im Produktionsbetrieb nur mit `VISU_ALLOW_SELF_AGE=1`) |

3. Neu deployen; `GET /api/v1/health` meldet dann `"ageVerification":"oidc","ageGate":"all"`. Mit einem Testkonto
   den Ablauf einmal durchspielen (Konto → „Alter bestätigen“).

### Foto-Verifizierung durch die Moderation

| Variable | Standard | Bedeutung |
|---|---|---|
| `VISU_VERIFICATION` | `0` (aus) | `1` schaltet Einreichungen und die Prüfwarteschlange ein. Mit Selbstauskunft: **Körpergröße** (Foto in Kleidung) und **Penislänge per Umriss** (kein Foto – nur Umriss und binarisierter Zollstock, ab 0.17.0); jede nicht gesperrte Moderation prüft. **Penisfotos** (Länge und Umfang) nur mit echter Altersbestätigung für Einreichende und Prüfende. Moderation: `VISU_BOOTSTRAP_ADMINS` bzw. Rollen in der App; Checkliste in `docs/online/betrieb.md`. Keine neue Variable für Umrisse; Migration 6 läuft beim Start automatisch |

Fotos liegen auf dem Volume nur als Chiffretext (Ende-zu-Ende für die Moderation verschlüsselt) und werden mit der
Entscheidung, spätestens nach 14 Tagen, gelöscht. Größe je Foto ≤ 3 MB; die Anfrage dafür ist größer als die übliche
Grenze von 64 KB (nur dieser eine Endpunkt).

## Grenzen

- Ein Prozess, eine SQLite-Datei: Ratenlimits und Live-Ereignisse liegen im Arbeitsspeicher. Für mehrere Instanzen
  wären PostgreSQL und ein gemeinsamer Ereignis-Bus nötig.
- Zahlungen (Premium) sind nicht angebunden; Premium vergibt ein Admin.
- Passwort vergessen: nur mit dem **Wiederherstellungsschlüssel** aus der Registrierung (es gibt keine E-Mail). Ohne
  Schlüssel ist das Konto nicht wiederherstellbar (Ende-zu-Ende-Verschlüsselung). Angemeldete Personen können unter
  *Community → Konto → Wiederherstellungsschlüssel* jederzeit einen neuen erstellen (ältere Konten ohne Schlüssel sehen
  dort einen Hinweis).
- Der Kontomodus ist eine Anzeige-Entscheidung der App, kein Zugriffsschutz für lokale Daten (die liegen ohnehin nur
  im Browser). Offline (PWA) bleibt die App gesperrt, bis der Server wieder erreichbar ist.
