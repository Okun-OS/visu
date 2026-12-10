/**
 * Verschlüsselter Datentresor (ADR-0020): `GET /vault`, `PUT /vault`, `PUT /vault/keys`.
 *
 * - Nur das eigene Konto; auch ohne Altersbestätigung nutzbar (eigene Daten, keine Community-Inhalte).
 * - `ETag: "<version>"`; `PUT` verlangt `If-Match: "<version>"` (`"0"` = anlegen), sonst 400; veraltete Version → 409.
 * - `GET` mit `If-None-Match: "<version>"` der aktuellen Version → 304 ohne Inhalt (günstiges Nachsehen).
 * - Größe ≤ `VAULT_LIMITS.maxBytes` (413), Ratenbegrenzung je Konto, keine Inhalte in Protokollen.
 */
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { parseVaultEtag, VAULT_MAX_CT_CHARS, VaultBlobSchema, vaultEtag, VaultKeysPutSchema, VaultPutSchema } from '@/domain/online/contract';
import type { AppContext } from '../context';
import { badRequest } from '../http/errors';
import type { Router } from '../http/route';
import { vaultFromRow, vaultRow, writeVault, writeVaultKeys } from '../services/vault';

const MINUTE = 60_000;
/** Body-Grenze: Chiffretext (base64url) + Schlüsselfächer und JSON-Rahmen. */
const PUT_BODY_LIMIT = VAULT_MAX_CT_CHARS + 64 * 1024;
/** Wie der Vertrag, aber die Länge prüft der Dienst selbst – zu groß ist 413, nicht 400. */
const PutBodySchema = VaultPutSchema.extend({ blob: VaultBlobSchema.extend({ ct: z.string().min(1).regex(/^[A-Za-z0-9_-]+$/) }) });

function requireIfMatch(req: FastifyRequest): number {
  const v = parseVaultEtag(req.headers['if-match']);
  if (v === null) throw badRequest('Header If-Match mit der Tresor-Version fehlt (z. B. If-Match: "0")');
  return v;
}

export function vaultRoutes(route: Router, app: AppContext): void {
  const rl = app.config.rateLimits;

  route({
    method: 'GET',
    path: '/vault',
    auth: 'user',
    ageExempt: true,
    rateLimit: { max: rl.vault * 2, timeWindow: MINUTE },
    handler: ({ me, req, reply }) => {
      const row = vaultRow(app, me.id);
      const version = row?.version ?? 0;
      reply.header('etag', vaultEtag(version));
      const known = parseVaultEtag(req.headers['if-none-match']);
      if (known !== null && known === version) return reply.code(304).send();
      return vaultFromRow(row);
    },
  });

  route({
    method: 'PUT',
    path: '/vault',
    auth: 'user',
    write: true,
    ageExempt: true,
    bodyLimit: PUT_BODY_LIMIT,
    body: PutBodySchema,
    rateLimit: { max: rl.vault, timeWindow: MINUTE },
    handler: ({ me, req, reply, body, now }) => {
      const meta = writeVault(app, me.id, requireIfMatch(req), body, now);
      reply.header('etag', vaultEtag(meta.version));
      return meta;
    },
  });

  route({
    method: 'PUT',
    path: '/vault/keys',
    auth: 'user',
    write: true,
    ageExempt: true,
    body: VaultKeysPutSchema,
    rateLimit: { max: rl.vault, timeWindow: MINUTE },
    handler: ({ me, req, reply, body, now }) => {
      const meta = writeVaultKeys(app, me.id, requireIfMatch(req), body, now);
      reply.header('etag', vaultEtag(meta.version));
      return meta;
    },
  });
}
