# Visu auf Railway veröffentlichen

Ein Railway-Dienst liefert **App und Online-Server unter derselben Adresse** aus (Dockerfile im Repository). Die
Datenbank (SQLite) liegt auf einem **Railway-Volume**. Stand der Railway-Doku: 2026-12-09.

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
| `VISU_REGISTRATION_CODES` | ein oder mehrere Codes, kommagetrennt, je ≥ 12 Zeichen | **Geschlossene Beta**: Registrierung nur mit Code |
| `VISU_BOOTSTRAP_ADMINS` | dein Pseudonym, z. B. `Chefin` (3–24 Zeichen, Beginn mit Buchstabe, nur Buchstaben/Ziffern/`._-`; reserviert und daher unzulässig: admin, moderator, visu, support, system, team …) | Dieses Konto wird bei der Registrierung Admin (nur solange es noch keinen Admin gibt) |
| `VISU_ALLOW_SELF_AGE` | `1` | Nur für die geschlossene Beta: Alter per Selbstauskunft. Für den öffentlichen Betrieb stattdessen eine echte Altersbestätigung (`AGE_VERIFICATION=oidc`, Abschnitt 8) |

Schon im Dockerfile gesetzt (nur bei Bedarf überschreiben):

| Variable | Standard | Bedeutung |
|---|---|---|
| `NODE_ENV` | `production` | Produktionsbetrieb (Secure-Cookies, HSTS, strenge Startprüfung) |
| `HOST` / `PORT` | `::` / `8080` | Railway setzt `PORT` selbst; der Server hört darauf |
| `VISU_STATIC_DIR` | `/app/out` | Gebaute App, die der Server mit ausliefert |
| `VISU_DB` | `/data/visu.sqlite` | Datenbankdatei auf dem Volume |
| `TRUST_PROXY` / `VISU_CLIENT_IP_HEADER` | `1` / `x-real-ip` | Echte Besucheradresse hinter Railways Proxy (für Ratenlimits) |

Automatisch: `RAILWAY_PUBLIC_DOMAIN` (von Railway) wird als erlaubte App-Adresse verwendet. **Eigene Domain**: zusätzlich
`VISU_APP_ORIGIN=https://deine-domain.example,https://<name>.up.railway.app` setzen.

Optional: `VISU_REQUIRE_LOGIN=1` (auch öffentliche Inhalte nur nach Anmeldung – für die geschlossene Beta empfohlen), `VISU_LOG=0` (Request-Log aus).
**Nie** setzen: `VISU_RATE_LIMIT_SCALE` (nur für Tests, im Produktionsbetrieb verweigert der Server den Start).
Alle weiteren Variablen: `server/README.md`.

## 4. Health-Check

*Settings → Deploy → Healthcheck Path* = `/api/v1/health`. Railway schaltet eine neue Version erst frei, wenn dieser
Pfad mit 2xx antwortet. Antwort z. B. `{"ok":true,"ageVerification":"self","version":"0.9.0","registration":"code"}`.

Startet der Dienst nicht, zeigt das Deploy-Log den Grund (z. B. „Start verweigert: AGE_VERIFICATION=self ist im
Produktionsbetrieb nicht zulässig“ → `VISU_ALLOW_SELF_AGE=1` für die Beta setzen).

## 5. Erste Schritte nach dem Deploy

1. `https://<name>.up.railway.app` öffnen → Altersabfrage bestätigen.
2. *Einstellungen → Online-Funktionen*: Die Server-Adresse ist bereits vorgeschlagen (dieselbe Adresse). „Verbindung
   prüfen“ → Einwilligung lesen und bestätigen → einschalten.
3. *Community → Konto → Registrieren* mit dem Pseudonym aus `VISU_BOOTSTRAP_ADMINS` und einem Einladungscode.
   Das Konto ist Admin (Reiter „Moderation“ sichtbar).
4. Einladungscodes an Beta-Teilnehmende weitergeben. Codes ändern = Variable ändern und neu deployen.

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

Für den öffentlichen Betrieb ersetzt eine **echte Altersbestätigung** die Selbstauskunft (`VISU_ALLOW_SELF_AGE` dann
entfernen). Die Person registriert sich wie bisher und tippt danach in *Konto* auf **„Alter bestätigen (dauert ca. 1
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
| `VISU_VERIFICATION` | `0` (aus) | `1` schaltet Einreichungen und die Prüfwarteschlange ein. Voraussetzungen: echte Altersbestätigung (s. o.), geschulte Moderation mit eigener Altersbestätigung, Checkliste in `docs/online/betrieb.md` |

Fotos liegen auf dem Volume nur als Chiffretext (Ende-zu-Ende für die Moderation verschlüsselt) und werden mit der
Entscheidung, spätestens nach 14 Tagen, gelöscht. Größe je Foto ≤ 3 MB; die Anfrage dafür ist größer als die übliche
Grenze von 64 KB (nur dieser eine Endpunkt).

## Grenzen

- Ein Prozess, eine SQLite-Datei: Ratenlimits und Live-Ereignisse liegen im Arbeitsspeicher. Für mehrere Instanzen
  wären PostgreSQL und ein gemeinsamer Ereignis-Bus nötig.
- Zahlungen (Premium) sind nicht angebunden; Premium vergibt ein Admin.
- Passwort vergessen = Konto nicht wiederherstellbar (Ende-zu-Ende-Verschlüsselung), siehe Community-Regeln.
