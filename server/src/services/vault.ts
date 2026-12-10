/**
 * Verschlüsselter Datentresor je Konto (ADR-0020). Der Server speichert nur Chiffretext, verpackte Schlüsselfächer und
 * Metadaten (Version, Größe, Zeitstempel) – er kann den Inhalt weder lesen noch prüfen. Optimistische Nebenläufigkeit:
 * Schreiben nur mit der zuletzt gelesenen Version (`If-Match`), sonst 409 mit der aktuellen Version im `ETag`.
 */
import { VAULT_LIMITS, vaultEtag, type Vault, type VaultKeysPut, type VaultMeta, type VaultPut } from '@/domain/online/contract';
import type { AppContext } from '../context';
import { ApiError, badRequest, notFound } from '../http/errors';

export interface VaultRow {
  user_id: string;
  version: number;
  key_account: string;
  key_recovery: string | null;
  iv: string;
  ct: Uint8Array;
  size: number;
  created_at: string;
  updated_at: string;
  keys_updated_at: string;
}

export function vaultRow(app: AppContext, userId: string): VaultRow | undefined {
  return app.db.get<VaultRow>('SELECT * FROM vaults WHERE user_id = ?', userId);
}

export function vaultMeta(row: VaultRow | undefined): VaultMeta {
  return row
    ? { version: row.version, size: row.size, createdAt: row.created_at, updatedAt: row.updated_at, keysUpdatedAt: row.keys_updated_at }
    : { version: 0, size: 0, createdAt: null, updatedAt: null, keysUpdatedAt: null };
}

export function vaultFromRow(row: VaultRow | undefined): Vault {
  if (!row) return { ...vaultMeta(undefined), keys: null, blob: null };
  return {
    ...vaultMeta(row),
    keys: { account: JSON.parse(row.key_account), recovery: row.key_recovery ? JSON.parse(row.key_recovery) : null },
    blob: { v: 1, iv: row.iv, ct: Buffer.from(row.ct).toString('base64url') },
  };
}

/** Konflikt: Die angegebene Version ist nicht (mehr) die aktuelle. Der `ETag` nennt die aktuelle Version. */
function versionConflict(current: number): ApiError {
  return new ApiError('conflict', 'Der Tresor wurde inzwischen geändert – bitte neu laden und zusammenführen', { headers: { etag: vaultEtag(current) } });
}

function decodeCiphertext(ct: string, iv: string): Buffer {
  const bytes = Buffer.from(ct, 'base64url');
  // 16 Byte GCM-Tag + Inhalt; größer als erlaubt → 413 (Body-Grenze der Route greift vorher bei grober Überschreitung)
  if (bytes.length > VAULT_LIMITS.maxBytes + 16) throw new ApiError('payload_too_large', `Tresor größer als ${VAULT_LIMITS.maxBytes} Bytes`);
  if (bytes.length <= 16) throw badRequest('Chiffretext zu kurz');
  if (Buffer.from(iv, 'base64url').length !== 12) throw badRequest('IV muss 12 Bytes lang sein');
  return bytes;
}

/** Schreibt einen neuen Stand (Version `expected + 1`). `expected = 0`: Tresor anlegen. */
export function writeVault(app: AppContext, userId: string, expected: number, body: VaultPut, now: Date): VaultMeta {
  const ct = decodeCiphertext(body.blob.ct, body.blob.iv);
  const iso = now.toISOString();
  return app.db.tx(() => {
    const row = vaultRow(app, userId);
    const current = row?.version ?? 0;
    if (current !== expected) throw versionConflict(current);
    const account = JSON.stringify(body.keys.account);
    // `recovery` weggelassen = unverändert; `null` = entfernen
    const recovery = body.keys.recovery === undefined ? (row?.key_recovery ?? null) : body.keys.recovery === null ? null : JSON.stringify(body.keys.recovery);
    const keysChanged = !row || row.key_account !== account || row.key_recovery !== recovery;
    if (!row) {
      app.db.run(
        `INSERT INTO vaults (user_id, version, key_account, key_recovery, iv, ct, size, created_at, updated_at, keys_updated_at)
         VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?)`,
        userId,
        account,
        recovery,
        body.blob.iv,
        ct,
        ct.length,
        iso,
        iso,
        iso,
      );
    } else {
      app.db.run(
        `UPDATE vaults SET version = version + 1, key_account = ?, key_recovery = ?, iv = ?, ct = ?, size = ?, updated_at = ?, keys_updated_at = ?
         WHERE user_id = ? AND version = ?`,
        account,
        recovery,
        body.blob.iv,
        ct,
        ct.length,
        iso,
        keysChanged ? iso : row.keys_updated_at,
        userId,
        expected,
      );
    }
    return vaultMeta(vaultRow(app, userId));
  });
}

/** Ändert nur Schlüsselfächer (z. B. Wiederherstellungsfach setzen). Die Version des Inhalts bleibt unverändert. */
export function writeVaultKeys(app: AppContext, userId: string, expected: number, body: VaultKeysPut, now: Date): VaultMeta {
  return app.db.tx(() => {
    const row = vaultRow(app, userId);
    if (!row) throw notFound('Kein Tresor vorhanden');
    if (row.version !== expected) throw versionConflict(row.version);
    const account = body.account !== undefined ? JSON.stringify(body.account) : row.key_account;
    const recovery = body.recovery === undefined ? row.key_recovery : body.recovery === null ? null : JSON.stringify(body.recovery);
    app.db.run('UPDATE vaults SET key_account = ?, key_recovery = ?, keys_updated_at = ? WHERE user_id = ?', account, recovery, now.toISOString(), userId);
    return vaultMeta(vaultRow(app, userId));
  });
}

/** Für den Datenexport (Art. 15/20 DSGVO): Chiffretext und Metadaten oder `null`. */
export function exportVault(app: AppContext, userId: string): Vault | null {
  const row = vaultRow(app, userId);
  return row ? vaultFromRow(row) : null;
}
