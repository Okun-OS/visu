# ADR-0020: Ende-zu-Ende-verschlüsselte Synchronisation der lokalen Daten (Datentresor)

Status: akzeptiert · Datum: 2026-12-10 · Anlass: Entscheidung des Projektinhabers vom 2026-12-10 (Anmeldung wird Pflicht –
außer für den freien Penis-Baukasten –, Personen, Vergleiche usw. sollen auf jedem Gerät im Konto verfügbar sein)

## Kontext

Visu ist local-first (ADR-0002, ADR-0006): Profile, Vergleiche, Wettbewerbe liegen unverschlüsselt in IndexedDB des
Geräts. Seit ADR-0018 gibt es Konten ohne E-Mail: Aus dem Passwort leitet die App `authSecret` (Anmeldung) und einen
Schlüssel (KEK) ab, der den privaten ECDH-Schlüssel des Kontos versiegelt; nach Anmeldung bzw. Entsperren liegt der
private Schlüssel nicht exportierbar im Arbeitsspeicher (`useOnline.privateKey`). Parallel entsteht ein
Wiederherstellungsschlüssel, der den privaten Schlüssel zusätzlich versiegelt.

Die Daten berühren das Sexualleben (Art. 9 DSGVO). Der Server darf sie deshalb nicht lesen können – auch nicht
Hoster, Backups oder die Administration.

## Entscheidung

### 1. Ein verschlüsselter Schnappschuss je Konto (statt Einzeldatensätzen)

Je Konto liegt **ein** Chiffretext („Datentresor“) auf dem Server. Begründung:

- **Weniger Metadaten:** Der Server erfährt weder Anzahl noch Kennungen der Datensätze noch, welcher Datensatz wann
  geändert wurde – nur die (auf 4 KiB gerundete) Gesamtgröße, die Versionsnummer und Zeitstempel.
- **Einfache Nebenläufigkeit:** eine Versionsnummer je Konto, `If-Match` beim Schreiben, 409 bei Konflikt.
- **Datenmengen sind klein:** eine Person sind wenige KB JSON; gzip verkleinert stark. Grenze: **5 MB** Chiffretext.
- Nachteil: Jeder Abgleich mit Änderungen überträgt den ganzen Stand. Ohne Änderungen kostet das Nachsehen nur eine
  Antwort „304 Not Modified“.

### 2. Inhalt

Synchronisiert werden die vollständigen Datensätze von `profiles`, `comparisons`, `competitions` und `entries` sowie
ein Datensatz **Einstellungen** (Sprache, Einheiten, Breiteneingabe, Farbschema, Darstellung, Raster/Maße/Mittellinie/
Körperausschnitt, Tonfall von „Vergleich in Worten“) – sobald sie auf einem Gerät geändert wurden.
**Nicht** synchronisiert: Kalibrierungen (gerätespezifisch), Verlauf, Studio-Entwurf, Vergleichsauswahl, hohe
Qualität, Vorlagenmodell, Studio-Ansicht und die Altersbestätigung des Geräts. Fotos werden nie gespeichert.

Format (Klartext, nur im Browser):

```json
{ "format": "visu-vault", "formatVersion": 1, "writtenAt": "…",
  "records": [ { "table": "profiles", "id": "…", "mt": 1796000000000, "data": { … } },
               { "table": "profiles", "id": "…", "mt": 1796000000123, "deleted": true } ] }
```

`mt` = Änderungszeit (ms), `deleted` = Grabstein. Unbekannte Bereiche (neuere App-Version) und Datensätze, die diese
Version nicht prüfen kann, bleiben unverändert im Tresor; eine neuere `formatVersion` wird nie überschrieben.

### 3. Verschlüsselung des Inhalts

JSON → gzip (`CompressionStream`) → Rahmen `[Version 1, Verfahren, Länge uint32]` → mit Nullen auf ein Vielfaches von
4 KiB aufgefüllt → **AES-256-GCM**, zufälliger 12-Byte-IV, AAD `visu-vault-v1|blob|<Konto-ID>|<Version>`. Die AAD
verhindert, dass der Server Tresore zwischen Konten tauscht oder einen alten Stand als neue Version ausgibt. Beim
Entpacken gilt eine Obergrenze von 64 MiB. Ausschließlich Web Crypto API und Compression Streams.

### 4. Schlüssel und Schlüsselfächer

Der **Tresorschlüssel** ist zufällig (32 Byte, AES-GCM). Er liegt in zwei Fächern beim Server:

- **`account`** (Pflicht): verpackt für den **eigenen öffentlichen ECDH-Schlüssel** – Einmal-ECDH (P-256) → HKDF-SHA-256
  (Salz `visu-vault-v1|<Konto-ID>`, Info `visu-vault-v1|account-slot`) → AES-GCM, AAD
  `visu-vault-v1|account|<Konto-ID>|<kid>`. `kid` ist eine zufällige Kennung des Tresorschlüssels. Öffnen kann nur, wer
  den privaten Kontoschlüssel entsperrt hat; zum **Anlegen** genügt der öffentliche Schlüssel.
- **`recovery`** (optional, `null`): Tresorschlüssel mit einem aus dem Wiederherstellungsschlüssel abgeleiteten
  AES-GCM-Schlüssel versiegelt, AAD `visu-vault-v1|recovery|<Konto-ID>|<kid>`.

**Bewusste Abweichung vom ersten Entwurf** (Fach mit dem KEK verpacken): Der KEK existiert nur während Anmeldung und
Entsperren, und Passwortwechsel bzw. Zurücksetzen müssten das Fach atomar mit dem neuen Passwort neu verpacken
(Änderung von Vertrag, `/me/password` und allen Anmeldeabläufen). Der private Kontoschlüssel ist bereits genau durch das
Passwort (KEK) und den Wiederherstellungsschlüssel geschützt; das Kontofach erbt diesen Schutz transitiv:

| Ablauf | Wirkung auf den Tresor |
|---|---|
| Registrierung | keine – der erste Abgleich legt den Tresor mit dem öffentlichen Schlüssel an |
| Anmeldung, Entsperren | privater Schlüssel im Speicher → Kontofach öffnen |
| Passwortwechsel | **keine** (nur der private Schlüssel wird neu versiegelt) |
| Zurücksetzen per Wiederherstellungsschlüssel, **gleiches** Schlüsselpaar | **keine** |
| Zurücksetzen mit **neuem** Schlüsselpaar | nur mit `recovery`-Fach: öffnen, `account` für den neuen öffentlichen Schlüssel neu verpacken, `PUT /vault/keys` |
| Passwort und Wiederherstellungsschlüssel verloren | Tresor unlesbar (wie Nachrichten); lokale Daten bleiben auf dem Gerät |

**Vertrag für das Wiederherstellungsfach** (für den Wiederherstellungs-Arbeitsstrang):

- `online/vaultCrypto.ts`: `sealRecoverySlot(privateKey, accountSlot, userId, recoveryKey)` → `{ iv, ct }`;
  `openRecoverySlot(recoveryKey, sealed, userId, kid, newPublicJwk?)` → `{ vaultKey, account? }`.
  `recoveryKey` ist ein AES-GCM-256-`CryptoKey` (`encrypt`/`decrypt`), abgeleitet aus dem Wiederherstellungsschlüssel
  mit eigener Domänentrennung (z. B. HKDF-Info `visu-vault-recovery-v1`), nicht derselbe Schlüssel, der den privaten
  Schlüssel versiegelt.
- `online/vaultApi.ts`: `getVaultApi().get()` liefert `{ version, keys: { account, recovery }, … }`;
  `putKeys(version, { recovery })` setzt, `{ recovery: null }` entfernt das Fach, `{ account }` ersetzt das Kontofach –
  jeweils mit `If-Match` (409 bei veralteter Version, dann neu lesen). Ohne Tresor: 404.
- Solange der Wiederherstellungsschlüssel den **privaten Schlüssel** wiederherstellt (aktueller Entwurf), ist das
  Fach nicht nötig.
- Ein künftiger Wechsel des ECDH-Schlüsselpaars muss das Kontofach neu verpacken.

### 5. Server: `/api/v1/vault`

| Endpunkt | Zweck |
|---|---|
| `GET /vault` | Metadaten + Schlüsselfächer + Chiffretext, `ETag: "<version>"`; mit `If-None-Match` der aktuellen Version → 304; ohne Tresor Version 0 |
| `PUT /vault` | neuer Stand `{ keys: { account, recovery? }, blob: { v, iv, ct } }` mit `If-Match: "<version>"` (`"0"` = anlegen) → neue Version; veraltet → **409** + aktueller `ETag`; > 5 MB → **413**; ohne `If-Match` → 400 |
| `PUT /vault/keys` | nur Schlüsselfächer ändern (`If-Match`), Version bleibt |

Tabelle `vaults` (Migration 3, `IF NOT EXISTS`): Konto, Version, Schlüsselfächer (JSON), IV, Chiffretext (BLOB), Größe,
Zeitstempel. Ratenbegrenzung je Konto (`rateLimits.vault`: 30 Schreib-, 60 Lesevorgänge je Minute). Nur das eigene
Konto; ohne Altersbestätigung nutzbar (eigene Daten, keine Community-Inhalte); gesperrte Konten lesen, schreiben
nicht. Im Datenexport (nur Chiffretext), gelöscht mit dem Konto (`ON DELETE CASCADE`) und bei Verdacht auf
Minderjährige. CORS erlaubt `PUT`, `If-Match`, `If-None-Match` und gibt `ETag` frei.

### 6. Client

- **Änderungsprotokoll** (`storage/syncTracking.ts`): Eine Dexie-Middleware (Schema-Version 2, Tabelle `syncLog`)
  vermerkt jede Änderung an den vier Tabellen **in derselben Transaktion** (`mt`, gelöscht ja/nein) – auch Wege ohne
  Repository-Funktion (Import, Favorit, Verweise beim Löschen, `clear()`). Die Uhr ist streng monoton und fällt nie
  hinter bekannte Änderungen anderer Geräte zurück.
- **Zusammenführung** (`domain/sync/vault.ts`, rein): je Datensatz „letzte Änderung gewinnt“ nach `mt`; Löschungen als
  Grabsteine (Verfall nach einem Jahr); bei Gleichstand gilt der Server-Stand (kein Pendeln). **Konflikt** = beide
  Seiten haben denselben Datensatz seit dem letzten Abgleich verschieden geändert → automatisch nach derselben Regel
  aufgelöst, gezählt und als „Konflikt gelöst“ angezeigt.
- **Abgleich** (`storage/sync.ts`): nach Anmeldung/Entsperren, 2 s nach lokalen Änderungen, „Jetzt synchronisieren“,
  beim Wieder-online-Werden und Zurückkehren in den Tab, alle 5 Minuten (bedingt, 304). Bei 409 neu laden und erneut
  zusammenführen (bis zu 4 Versuche). Offline bleibt alles im Protokoll (auch über ein Neuladen) und wird mit
  wachsendem Abstand (15 s … 5 min) erneut versucht. Server-Gewinner werden lokal nur übernommen, wenn sich der
  Datensatz seit dem Lesen nicht geändert hat.
- **Tresorschlüssel auf dem Gerät:** nicht exportierbar in IndexedDB (`meta`), damit nach einem Neuladen ohne
  Passworteingabe synchronisiert werden kann. Abwägung zu ADR-0018 (Nachrichten bleiben nach dem Neuladen gesperrt): Der
  Tresor enthält nur eigene Daten, die ohnehin unverschlüsselt in derselben Datenbank liegen; der Schlüssel ist nicht
  auslesbar. Beim Abmelden bzw. Ablauf der Sitzung wird er gelöscht.
- **Konto-Bindung:** Nach dem ersten Abgleich gehören die lokalen Daten zum Konto. Meldet sich ein anderes Konto an,
  wird nie automatisch zusammengeführt (Status `mismatch`: übernehmen oder vom Gerät löschen).
- **Ohne Anmeldung** bleibt alles wie bisher lokal; Änderungen werden protokolliert und bei der nächsten Anmeldung
  übertragen.
- **Abmelden auf diesem Gerät:** optional „lokale Daten löschen“ (ganze Datenbank, Entwürfe; Server-Adresse und
  Anzeigeeinstellungen bleiben). Vorher wird versucht, Ausstehendes hochzuladen; sonst Warnung.
- **Oberfläche** (`components/sync/SyncStatus.tsx`): `useVaultSync()` (einmal app-weit), `<SyncStatus/>` („Synchronisiert
  vor 2 Min.“, „Offline“, „Konflikt gelöst“, „Jetzt synchronisieren“, Konto-Wechsel), `<DeviceSignOut/>`.

## Konsequenzen

- Neue serverseitige Verarbeitung – nur Chiffretext; Verarbeitungsverzeichnis, DSFA und `docs/datenschutz.md` ergänzt.
  Server, Hoster und Backups sehen nur Größe (4-KiB-Raster), Version (≈ Anzahl Schreibvorgänge) und Zeitstempel.
- Verlust von Passwort **und** Wiederherstellungsschlüssel macht den Tresor unlesbar.
- „Letzte Änderung gewinnt“ nach Gerätezeit: Stark falsch gehende Uhren können eine ältere Änderung gewinnen lassen;
  die monotone Uhr mildert das.
- Ein Gerät, das länger als ein Jahr nicht abgeglichen hat, kann bereits gelöschte Datensätze zurückbringen.
- Ein böswilliger Server kann einen älteren Stand ausliefern (nicht neu beschriften: AAD); die Zusammenführung ist
  monoton, neuere lokale Stände gewinnen und werden wieder hochgeladen.
- „Alle lokalen Daten löschen“ (Einstellungen) löscht bei angemeldetem Konto nur das Gerät – beim nächsten Abgleich
  kommen die Daten zurück. Dauerhaft löschen: einzeln löschen (Grabsteine) oder das Konto löschen.
- Mehrere Tabs gleichen unabhängig ab; `If-Match` hält den Stand konsistent.
