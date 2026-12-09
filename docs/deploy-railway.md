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
| `VISU_ALLOW_SELF_AGE` | `1` | Nur für die geschlossene Beta: Alter per Selbstauskunft. Für den öffentlichen Betrieb stattdessen `AGE_VERIFICATION=external` + Dienst |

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

## Grenzen

- Ein Prozess, eine SQLite-Datei: Ratenlimits und Live-Ereignisse liegen im Arbeitsspeicher. Für mehrere Instanzen
  wären PostgreSQL und ein gemeinsamer Ereignis-Bus nötig.
- Zahlungen (Premium) sind nicht angebunden; Premium vergibt ein Admin.
- Passwort vergessen = Konto nicht wiederherstellbar (Ende-zu-Ende-Verschlüsselung), siehe Community-Regeln.
