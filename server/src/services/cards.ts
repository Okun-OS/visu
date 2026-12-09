/**
 * Modellkarten: fachliche Prüfung und Kennzahlen mit der Domäne (validateProfile, resolveModel, computeModelMetrics,
 * valueFromProfile), Darstellung und Sichtbarkeit.
 */
import type { z } from 'zod';
import { valueFromProfile } from '@/domain/competition/competition';
import { resolveModel } from '@/domain/measurement/resolve';
import { validateProfile } from '@/domain/measurement/validation';
import { computeModelMetrics } from '@/domain/model/metrics';
import type { Card, CardContentSchema } from '@/domain/online/contract';
import type { AppContext, Viewer } from '../context';
import type { Row } from '../db/database';
import { bool } from '../db/database';
import { badRequest } from '../http/errors';
import { isModerator } from '../http/route';
import { newId } from '../security/crypto';
import { summaryFrom, userCols } from './users';

export type CardContent = z.infer<typeof CardContentSchema>;

export interface CardMetrics {
  /** Länge laut Protokoll (eingegebener Wert). */
  length: number;
  /** Modellumfang an der Schaftmitte. */
  circMid: number | null;
  /** Modellvolumen des sichtbaren Teils. */
  volume: number | null;
  /** Länge / Körpergröße (nur mit Körpergröße). */
  heightRatio: number | null;
}

/** Prüft den Inhalt fachlich (Fehler → 400, Warnungen erlaubt) und berechnet die Ranglisten-Kennzahlen. */
export function checkCardContent(content: CardContent): CardMetrics {
  const v = validateProfile(content);
  if (v.hasErrors) {
    const msgs = v.issues.filter((i) => i.severity === 'error').slice(0, 5);
    throw badRequest(`Modellinhalt ungültig: ${msgs.map((i) => `${i.path}: ${i.message}`).join('; ')}`);
  }
  const r = resolveModel(content);
  if (!r.ok) throw badRequest(`Modellinhalt ungültig: ${r.field}: ${r.reason}`);
  const m = computeModelMetrics(r.model);
  return {
    length: valueFromProfile({ kind: 'length' }, content, m) ?? content.measurements.lengthMm,
    circMid: valueFromProfile({ kind: 'circumference', position: 'mid' }, content, m),
    volume: valueFromProfile({ kind: 'volume' }, content, m),
    heightRatio: valueFromProfile({ kind: 'heightRatio' }, content, m),
  };
}

export interface CardRow {
  id: string;
  owner_id: string;
  title: string;
  content: string;
  visibility: 'public' | 'members' | 'private';
  ranked: number;
  state: string;
  length_reference: string;
  provenance: string;
  m_length: number;
  m_circ_mid: number | null;
  m_volume: number | null;
  m_height_ratio: number | null;
  hidden: number;
  created_at: string;
  updated_at: string;
}

export const CARD_SELECT = `SELECT c.*, ${userCols('u', 'o_')} FROM cards c JOIN users u ON u.id = c.owner_id`;

export function cardFromRow(row: CardRow & Row, now: Date): Card {
  return {
    id: row.id,
    owner: summaryFrom(row, 'o_', now),
    title: row.title,
    content: JSON.parse(row.content),
    visibility: row.visibility,
    ranked: row.ranked === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    verification: row.provenance === 'synthetic' ? 'synthetic' : 'unverified',
    hidden: row.hidden === 1,
  };
}

export function canViewCard(viewer: Viewer | null, row: Pick<CardRow, 'owner_id' | 'visibility' | 'hidden'>): boolean {
  if (viewer && viewer.id === row.owner_id) return true;
  if (row.visibility === 'private') return false;
  if (row.hidden === 1 && !isModerator(viewer)) return false;
  return row.visibility === 'public' || viewer !== null;
}

/** SQL-Bedingung für sichtbare Karten (Alias `c`). */
export function visibleCardsSql(viewer: Viewer | null): { sql: string; params: string[] } {
  if (!viewer) return { sql: "c.visibility = 'public' AND c.hidden = 0", params: [] };
  const hidden = isModerator(viewer) ? '' : ' AND c.hidden = 0';
  return { sql: `(c.owner_id = ? OR (c.visibility <> 'private'${hidden}))`, params: [viewer.id] };
}

export function loadCard(app: AppContext, id: string): (CardRow & Row) | undefined {
  return app.db.get<CardRow & Row>(`${CARD_SELECT} WHERE c.id = ?`, id);
}

/** Karte für eine Anzeige laden – nur wenn für die anfragende Person sichtbar, sonst `null`. */
export function visibleCard(app: AppContext, viewer: Viewer | null, id: string | null): Card | null {
  if (!id) return null;
  const row = loadCard(app, id);
  return row && canViewCard(viewer, row) ? cardFromRow(row, app.now()) : null;
}

export interface NewCard {
  title: string;
  content: CardContent;
  visibility: 'public' | 'members' | 'private';
  ranked: boolean;
}

/** Karte prüfen (Domäne) und speichern; liefert die neue ID. */
export function insertCard(app: AppContext, ownerId: string, card: NewCard): string {
  const m = checkCardContent(card.content);
  const id = newId();
  const at = app.now().toISOString();
  const p = card.content.measurementProtocol;
  app.db.run(
    `INSERT INTO cards (id, owner_id, title, content, visibility, ranked, state, length_reference, provenance,
      m_length, m_circ_mid, m_volume, m_height_ratio, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    ownerId,
    card.title,
    JSON.stringify(card.content),
    card.visibility,
    bool(card.ranked),
    p.state,
    p.lengthReference,
    card.content.provenance,
    m.length,
    m.circMid,
    m.volume,
    m.heightRatio,
    at,
    at,
  );
  return id;
}
