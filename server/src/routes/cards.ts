/** Modellkarten (Galerie) und Ranglisten. */
import { z } from 'zod';
import { metricResolution, rankItems, type CompetitionMetric } from '@/domain/competition/competition';
import { CardInputSchema, CardListQuerySchema, CardUpdateSchema, PAGE_SIZE, RankingQuerySchema } from '@/domain/online/contract';
import type { AppContext } from '../context';
import { bool, type Row } from '../db/database';
import { ApiError, badRequest, forbidden, notFound } from '../http/errors';
import type { Router } from '../http/route';
import { CARD_SELECT, canViewCard, cardFromRow, checkCardContent, insertCard, loadCard, visibleCardsSql, type CardRow } from '../services/cards';
import { entitlements, notBlockedBy } from '../services/users';
import { rankingVerified, withVerifiedValues } from '../services/verification';

const IdParams = z.object({ id: z.string().min(1).max(64) });

const SORT: Record<'new' | 'length' | 'circumference', string> = {
  new: 'c.created_at DESC, c.id',
  length: 'c.m_length DESC, c.created_at, c.id',
  circumference: 'c.m_circ_mid DESC NULLS LAST, c.created_at, c.id',
};

const RANK_COLUMN = { length: 'm_length', circumferenceMid: 'm_circ_mid', volume: 'm_volume', heightRatio: 'm_height_ratio' } as const;
const RANK_METRIC: Record<keyof typeof RANK_COLUMN, CompetitionMetric> = {
  length: { kind: 'length' },
  circumferenceMid: { kind: 'circumference', position: 'mid' },
  volume: { kind: 'volume' },
  heightRatio: { kind: 'heightRatio' },
};

function requireRankable(visibility: string, ranked: boolean): void {
  if (ranked && visibility === 'private') throw badRequest('Ranglisten nur bei Sichtbarkeit „öffentlich“ oder „Mitglieder“');
}

export function cardRoutes(route: Router, app: AppContext): void {
  route({
    method: 'GET',
    path: '/cards',
    auth: 'public',
    query: CardListQuerySchema,
    handler: ({ query, viewer, now }) => {
      const vis = visibleCardsSql(viewer);
      const blocked = notBlockedBy('c.owner_id', viewer);
      const where = [vis.sql, blocked.sql];
      const params: string[] = [...vis.params, ...blocked.params];
      if (query.owner) {
        where.push('u.pseudonym_key = ?');
        params.push(query.owner.trim().normalize('NFKC').toLowerCase());
      }
      const cond = where.join(' AND ');
      const total = app.db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM cards c JOIN users u ON u.id = c.owner_id WHERE ${cond}`, ...params)!.n;
      const rows = app.db.all<CardRow & Row>(`${CARD_SELECT} WHERE ${cond} ORDER BY ${SORT[query.sort]} LIMIT ? OFFSET ?`, ...params, PAGE_SIZE, (query.page - 1) * PAGE_SIZE);
      return { items: withVerifiedValues(app, rows.map((r) => cardFromRow(r, now))), page: query.page, pageSize: PAGE_SIZE, total };
    },
  });

  route({
    method: 'GET',
    path: '/cards/:id',
    auth: 'public',
    params: IdParams,
    handler: ({ params, viewer, now }) => {
      const row = loadCard(app, params.id);
      if (!row || !canViewCard(viewer, row)) throw notFound('Karte nicht gefunden');
      return withVerifiedValues(app, [cardFromRow(row, now)])[0];
    },
  });

  route({
    method: 'POST',
    path: '/cards',
    auth: 'user',
    write: true,
    status: 201,
    body: CardInputSchema,
    handler: ({ body, me, now }) => {
      requireRankable(body.visibility, body.ranked);
      const limit = entitlements(me.premiumUntil, now).limits.cards;
      const count = app.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM cards WHERE owner_id = ?', me.id)!.n;
      if (count >= limit) throw new ApiError('limit_reached', `Höchstzahl an Modellkarten erreicht (${limit})`);
      const id = insertCard(app, me.id, body);
      return withVerifiedValues(app, [cardFromRow(loadCard(app, id)!, now)])[0];
    },
  });

  route({
    method: 'PATCH',
    path: '/cards/:id',
    auth: 'user',
    write: true,
    params: IdParams,
    body: CardUpdateSchema,
    handler: ({ params, body, me, now }) => {
      const row = loadCard(app, params.id);
      if (!row || !canViewCard(me, row)) throw notFound('Karte nicht gefunden');
      if (row.owner_id !== me.id) throw forbidden('Nur die eigene Karte kann geändert werden');
      const visibility = body.visibility ?? row.visibility;
      const ranked = body.ranked ?? row.ranked === 1;
      requireRankable(visibility, ranked);
      const content = body.content ?? JSON.parse(row.content);
      const m = body.content ? checkCardContent(body.content) : null;
      const p = content.measurementProtocol;
      app.db.run(
        `UPDATE cards SET title = ?, content = ?, visibility = ?, ranked = ?, state = ?, length_reference = ?, provenance = ?,
          m_length = ?, m_circ_mid = ?, m_volume = ?, m_height_ratio = ?, updated_at = ? WHERE id = ?`,
        body.title ?? row.title,
        JSON.stringify(content),
        visibility,
        bool(ranked),
        p.state,
        p.lengthReference,
        content.provenance,
        m ? m.length : row.m_length,
        m ? m.circMid : row.m_circ_mid,
        m ? m.volume : row.m_volume,
        m ? m.heightRatio : row.m_height_ratio,
        now.toISOString(),
        row.id,
      );
      return withVerifiedValues(app, [cardFromRow(loadCard(app, row.id)!, now)])[0];
    },
  });

  route({
    method: 'DELETE',
    path: '/cards/:id',
    auth: 'user',
    write: true,
    params: IdParams,
    handler: ({ params, me }) => {
      const row = loadCard(app, params.id);
      if (!row || !canViewCard(me, row)) throw notFound('Karte nicht gefunden');
      if (row.owner_id !== me.id) throw forbidden('Nur die eigene Karte kann gelöscht werden');
      app.db.run('DELETE FROM cards WHERE id = ?', row.id);
      return { ok: true };
    },
  });

  route({
    method: 'GET',
    path: '/rankings',
    auth: 'public',
    query: RankingQuerySchema,
    handler: ({ query, viewer, now }) => {
      const col = RANK_COLUMN[query.metric];
      const blocked = notBlockedBy('c.owner_id', viewer);
      // Nur gleiches Messprotokoll (Zustand + Längenbezug) in einer Liste; „Mitglieder“-Karten nur für Angemeldete.
      const rows = app.db.all<CardRow & Row>(
        `${CARD_SELECT} WHERE c.ranked = 1 AND c.hidden = 0 AND c.state = ? AND c.length_reference = ? AND c.${col} IS NOT NULL
         AND (c.visibility = 'public' OR (c.visibility = 'members' AND ? = 1)) AND ${blocked.sql}`,
        query.state,
        query.lengthReference,
        viewer ? 1 : 0,
        ...blocked.params,
      );
      // Filter „nur verifizierte“ (ADR-0019) vor der Rangbildung: Ränge zählen nur unter verifizierten Werten
      let eligible = rows;
      if (query.verified) {
        const ok = new Set(
          withVerifiedValues(
            app,
            rows.map((r) => cardFromRow(r, now)),
          )
            .filter((c) => rankingVerified(query.metric, c.verifiedValues))
            .map((c) => c.id),
        );
        eligible = rows.filter((r) => ok.has(r.id));
      }
      const ranked = rankItems(
        eligible,
        (r) => ({ score: r[col] as number, time: Date.parse(r.created_at), id: r.id }),
        query.direction,
        'shared',
        metricResolution(RANK_METRIC[query.metric]),
      );
      const start = (query.page - 1) * PAGE_SIZE;
      const pageRows = ranked.slice(start, start + PAGE_SIZE);
      const cards = withVerifiedValues(
        app,
        pageRows.map((x) => cardFromRow(x.item, now)),
      );
      return {
        items: pageRows.map((x, i) => ({ rank: x.rank, card: cards[i]!, value: x.score })),
        page: query.page,
        pageSize: PAGE_SIZE,
        total: ranked.length,
      };
    },
  });
}
