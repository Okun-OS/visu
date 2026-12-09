/**
 * Online-Wettbewerbe: Sichtbarkeit öffentlich / Gruppe (nur Mitglieder) / Einladung (Codes). Prüfung und Wertung mit
 * der lokalen Engine (`validateCompetition`, `submitEntry`, `competitionRanking`, `computeBracket`).
 */
import { z } from 'zod';
import { submitEntry, validateCompetition, type Competition } from '@/domain/competition/competition';
import { CompetitionListQuerySchema, CompetitionQuerySchema, OnlineCompetitionInputSchema, OnlineEntryInputSchema, PAGE_SIZE } from '@/domain/online/contract';
import type { AppContext, Viewer } from '../context';
import type { Param, Row } from '../db/database';
import { ApiError, badRequest, conflict, forbidden, notFound, unauthorized } from '../http/errors';
import { isModerator, type Router } from '../http/route';
import { newId, newInviteCode } from '../security/crypto';
import {
  activeEntries,
  canSeeCompetition,
  COMPETITION_SELECT,
  competitionFromRow,
  ENTRY_SELECT,
  entryFromRow,
  entryValueProblem,
  loadCompetition,
  phaseOf,
  standings,
  toDomainCompetition,
  toDomainEntry,
  validInvite,
  type CompetitionRow,
  type EntryRow,
} from '../services/competitions';
import { membership } from '../services/groups';
import { notBlockedBy } from '../services/users';

const IdParams = z.object({ id: z.string().min(1).max(64) });

function detail(app: AppContext, viewer: Viewer | null, row: CompetitionRow & Row) {
  return { ...competitionFromRow(app, viewer, row), ...standings(app, row) };
}

function createInvite(app: AppContext, competitionId: string, now: Date): { code: string; createdAt: string } {
  const code = newInviteCode();
  const createdAt = now.toISOString();
  app.db.run('INSERT INTO competition_invites (code, competition_id, created_at) VALUES (?, ?, ?)', code, competitionId, createdAt);
  return { code, createdAt };
}

function organized(app: AppContext, me: Viewer, id: string): CompetitionRow & Row {
  const row = loadCompetition(app, id);
  if (!row || !canSeeCompetition(app, me, row)) throw notFound('Wettbewerb nicht gefunden');
  if (row.owner_id !== me.id) throw forbidden('Nur für die veranstaltende Person');
  return row;
}

export function competitionRoutes(route: Router, app: AppContext): void {
  route({
    method: 'GET',
    path: '/competitions',
    auth: 'public',
    query: CompetitionListQuerySchema,
    handler: ({ query, viewer }) => {
      const where: string[] = [];
      const params: Param[] = [];
      const entered = 'EXISTS (SELECT 1 FROM competition_entries e WHERE e.competition_id = c.id AND e.user_id = ?)';
      if (query.mine) {
        if (!viewer) throw unauthorized();
        where.push(`(c.owner_id = ? OR ${entered})`);
        params.push(viewer.id, viewer.id);
      }
      if (!viewer) {
        where.push("c.hidden = 0 AND c.visibility = 'public'");
      } else if (!isModerator(viewer)) {
        // wie canSeeCompetition: Ausgeblendete nur für die Veranstalterin, sonst Teilnahme oder Sichtbarkeit.
        where.push(
          `(c.owner_id = ? OR (c.hidden = 0 AND (${entered} OR c.visibility = 'public' OR (c.visibility = 'group'
            AND EXISTS (SELECT 1 FROM group_members m WHERE m.group_id = c.group_id AND m.user_id = ?)))))`,
        );
        params.push(viewer.id, viewer.id, viewer.id);
      }
      const blocked = notBlockedBy('c.owner_id', viewer);
      where.push(blocked.sql);
      params.push(...blocked.params);
      const cond = where.join(' AND ');
      const total = app.db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM competitions c WHERE ${cond}`, ...params)!.n;
      const rows = app.db.all<CompetitionRow & Row>(`${COMPETITION_SELECT} WHERE ${cond} ORDER BY c.created_at DESC, c.id LIMIT ? OFFSET ?`, ...params, PAGE_SIZE, (query.page - 1) * PAGE_SIZE);
      return { items: rows.map((r) => competitionFromRow(app, viewer, r)), page: query.page, pageSize: PAGE_SIZE, total };
    },
  });

  route({
    method: 'POST',
    path: '/competitions',
    auth: 'user',
    write: true,
    status: 201,
    body: OnlineCompetitionInputSchema,
    handler: ({ body, me, now }) => {
      if (body.format === 'guess') throw badRequest('Schätz-Duelle sind online nicht verfügbar (Zielwert bleibt lokal)');
      if (body.visibility === 'group') {
        if (!body.groupId) throw badRequest('groupId erforderlich');
        if (membership(app.db, body.groupId, me.id) === null) throw forbidden('Nur Mitglieder der Gruppe können dort Wettbewerbe anlegen');
      } else if (body.groupId) {
        throw badRequest('groupId nur bei Sichtbarkeit „group“');
      }
      const start = Date.parse(body.startAt);
      const end = Date.parse(body.endAt);
      if (!Number.isFinite(start) || !Number.isFinite(end)) throw badRequest('Ungültiger Zeitraum');
      if (end <= now.getTime()) throw badRequest('Das Ende muss in der Zukunft liegen');
      const id = newId();
      const at = now.toISOString();
      const domain: Competition = {
        id,
        schemaVersion: 1,
        ownerId: me.id,
        title: body.title,
        description: body.description,
        metric: body.metric,
        direction: body.direction,
        protocol: body.protocol,
        visibility: 'private',
        participantLimit: body.participantLimit,
        startAt: new Date(start).toISOString(),
        endAt: new Date(end).toISOString(),
        tiePolicy: body.tiePolicy,
        inviteCodes: [],
        status: 'active',
        createdAt: at,
        updatedAt: at,
        format: body.format,
      };
      const errors = validateCompetition(domain);
      if (errors.length > 0) throw badRequest(errors.map((e) => `${e.field}: ${e.message}`).join('; '));
      app.db.tx(() => {
        app.db.run(
          `INSERT INTO competitions (id, owner_id, group_id, title, description, metric, direction, format, tie_policy, protocol,
            visibility, participant_limit, start_at, end_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          id,
          me.id,
          body.groupId ?? null,
          body.title,
          body.description,
          JSON.stringify(body.metric),
          body.direction,
          body.format,
          body.tiePolicy,
          JSON.stringify(body.protocol),
          body.visibility,
          body.participantLimit,
          domain.startAt,
          domain.endAt,
          at,
          at,
        );
        if (body.visibility === 'invite') createInvite(app, id, now);
      });
      return detail(app, me, loadCompetition(app, id)!);
    },
  });

  route({
    method: 'GET',
    path: '/competitions/:id',
    auth: 'public',
    params: IdParams,
    query: CompetitionQuerySchema,
    handler: ({ params, query, viewer }) => {
      const row = loadCompetition(app, params.id);
      if (!row || !canSeeCompetition(app, viewer, row, query.inviteCode)) throw notFound('Wettbewerb nicht gefunden');
      return detail(app, viewer, row);
    },
  });

  route({
    method: 'POST',
    path: '/competitions/:id/entries',
    auth: 'user',
    write: true,
    status: 201,
    params: IdParams,
    body: OnlineEntryInputSchema,
    handler: ({ params, body, me, now }) => {
      const row = loadCompetition(app, params.id);
      if (!row || !canSeeCompetition(app, me, row, body.inviteCode)) throw notFound('Wettbewerb nicht gefunden');
      const phase = phaseOf(row, now);
      if (phase !== 'open') throw conflict(phase === 'scheduled' ? 'Der Wettbewerb hat noch nicht begonnen' : 'Der Wettbewerb ist beendet');
      const isOwner = row.owner_id === me.id;
      const priorEntry = !!app.db.get('SELECT 1 AS x FROM competition_entries WHERE competition_id = ? AND user_id = ?', row.id, me.id);
      if (row.visibility === 'invite' && !isOwner && !priorEntry && !(body.inviteCode && validInvite(app, row.id, body.inviteCode))) {
        throw forbidden('Gültiger Einladungscode erforderlich');
      }
      if (row.visibility === 'group' && !isOwner && (!row.group_id || membership(app.db, row.group_id, me.id) === null)) {
        throw forbidden('Nur für Mitglieder der Gruppe');
      }
      const entries = activeEntries(app, row.id);
      if (entries.some((e) => e.user_id === me.id)) throw conflict('Es gibt bereits einen aktiven Eintrag');
      if (entries.length >= row.participant_limit) throw new ApiError('limit_reached', 'Teilnahmegrenze erreicht');
      const comp = toDomainCompetition(row);
      const problem = entryValueProblem(comp.metric, comp.protocol.state, body.value);
      if (problem) throw badRequest(problem);
      const id = newId();
      const res = submitEntry(
        comp,
        entries.map(toDomainEntry),
        { pseudonym: me.pseudonym, value: body.value, protocol: body.protocol, provenance: 'selfReported', consent: body.consent },
        now,
        id,
        { ownerLocal: true },
      );
      if (!res.ok) throw badRequest(res.errors.join('; '));
      const at = now.toISOString();
      try {
        app.db.run(
          'INSERT INTO competition_entries (id, competition_id, user_id, value, protocol, invite_code, consent_at, submitted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          id,
          row.id,
          me.id,
          body.value,
          JSON.stringify(body.protocol),
          body.inviteCode ? body.inviteCode.trim().toUpperCase() : null,
          at,
          at,
        );
      } catch (e) {
        if (String((e as Error).message).includes('UNIQUE')) throw conflict('Es gibt bereits einen aktiven Eintrag');
        throw e;
      }
      return entryFromRow(app.db.get<EntryRow & Row>(`${ENTRY_SELECT} WHERE e.id = ?`, id)!, now);
    },
  });

  route({
    method: 'DELETE',
    path: '/competitions/:id/entries/me',
    auth: 'user',
    params: IdParams,
    handler: ({ params, me, now }) => {
      const n = app.db.run('UPDATE competition_entries SET withdrawn_at = ? WHERE competition_id = ? AND user_id = ? AND withdrawn_at IS NULL', now.toISOString(), params.id, me.id);
      if (n === 0) throw notFound('Kein aktiver Eintrag');
      return { ok: true };
    },
  });

  route({
    method: 'POST',
    path: '/competitions/:id/close',
    auth: 'user',
    write: true,
    params: IdParams,
    handler: ({ params, me, now }) => {
      const row = organized(app, me, params.id);
      if (phaseOf(row, now) === 'closed') throw conflict('Der Wettbewerb ist bereits beendet');
      app.db.run('UPDATE competitions SET closed_at = ?, updated_at = ? WHERE id = ?', now.toISOString(), now.toISOString(), row.id);
      return detail(app, me, loadCompetition(app, row.id)!);
    },
  });

  route({
    method: 'POST',
    path: '/competitions/:id/invites',
    auth: 'user',
    write: true,
    status: 201,
    params: IdParams,
    handler: ({ params, me, now }) => {
      const row = organized(app, me, params.id);
      if (row.visibility !== 'invite') throw badRequest('Einladungscodes nur bei Sichtbarkeit „invite“');
      const count = app.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM competition_invites WHERE competition_id = ?', row.id)!.n;
      if (count >= 200) throw new ApiError('limit_reached', 'Höchstzahl an Einladungscodes erreicht');
      return createInvite(app, row.id, now);
    },
  });
}
