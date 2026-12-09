/**
 * API-Vertrag der optionalen Online-Funktionen (ADR-0018). Gemeinsam genutzt von Server (`server/`) und App (`online/`).
 *
 * Grundsätze (verbindlich):
 * - Alle Endpunkte unter `/api/v1`, JSON, Sitzungs-Cookie `visu_session` (HttpOnly, Secure in Produktion, SameSite=Strict).
 * - Jede verändernde Anfrage trägt den Header `X-Visu-Client: 1` (CSRF-Schutz zusätzlich zu SameSite und Origin-Prüfung).
 * - Keine Messwerte in URLs oder Logs. Messwerte gelangen nur über ausdrücklich veröffentlichte Modellkarten,
 *   Wettbewerbseinträge oder Ende-zu-Ende-verschlüsselte Nachrichten auf den Server.
 * - Keine Bilder/Uploads. Inhalte sind Text und strukturierte Modelldaten (synthetisch dargestellt, nie Fotos).
 * - Passwort verlässt das Gerät nie: Die App leitet daraus `authSecret` (Anmeldung) und einen Schlüssel für den privaten
 *   Nachrichtenschlüssel ab (PBKDF2-SHA-256, je eigenes Salz). Der Server speichert nur scrypt(authSecret).
 * - Fehlerantworten: `{ error: ErrorCode, message?: string }` mit passendem HTTP-Status.
 */
import { z } from 'zod';
import { CompetitionMetricSchema, CompetitionFormatSchema, TiePolicySchema } from '../competition/competition';
import { ProfileSchema, PenileStateSchema } from '../measurement/schema';

export const API_PREFIX = '/api/v1';
export const CLIENT_HEADER = 'x-visu-client';
export const SESSION_COOKIE = 'visu_session';
/** PBKDF2-Iterationen für authSecret und Schlüsselableitung (Client). */
export const KDF_ITERATIONS = 310_000;

export const ErrorCodeSchema = z.enum([
  'bad_request',
  'unauthorized',
  'forbidden',
  'not_found',
  'conflict',
  'rate_limited',
  'blocked',
  'suspended',
  'age_verification_required',
  'limit_reached',
  'locked',
  'payload_too_large',
  'internal',
]);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;
export const ErrorSchema = z.object({ error: ErrorCodeSchema, message: z.string().optional() });

// ------------------------------------------------------------------------------------------------ Grundtypen --

const id = () => z.string().min(1).max(64);
const iso = () => z.string().min(10).max(40);
const b64 = (max: number) => z.string().min(1).max(max).regex(/^[A-Za-z0-9+/=_-]+$/);

/** Pseudonym: 3–24 Zeichen, Buchstaben/Ziffern/._-, beginnt mit Buchstabe. Keine Klarnamenpflicht. */
export const PseudonymSchema = z
  .string()
  .trim()
  .min(3)
  .max(24)
  .regex(/^[\p{L}][\p{L}\p{N}._-]*$/u, 'Nur Buchstaben, Ziffern, Punkt, Unterstrich, Bindestrich; Beginn mit Buchstabe');

export const RoleSchema = z.enum(['user', 'moderator', 'admin']);
export type Role = z.infer<typeof RoleSchema>;

export const VisibilitySchema = z.enum(['public', 'members', 'private']);
export type Visibility = z.infer<typeof VisibilitySchema>;

/** Öffentlicher Schlüssel (ECDH P-256) als JWK. */
export const PublicKeyJwkSchema = z.object({ kty: z.literal('EC'), crv: z.literal('P-256'), x: b64(64), y: b64(64) }).strict();
/** Mit dem Passwort-abgeleiteten Schlüssel verschlüsselter privater Schlüssel (AES-GCM). */
export const SealedSchema = z.object({ iv: b64(32), ct: b64(4096) });

export const EntitlementsSchema = z.object({
  premium: z.boolean(),
  premiumUntil: iso().nullable(),
  limits: z.object({ cards: z.number().int(), ownedGroups: z.number().int(), groupMembers: z.number().int() }),
});

export const UserSummarySchema = z.object({
  id: id(),
  pseudonym: z.string(),
  role: RoleSchema,
  premium: z.boolean(),
  /** Gelöschte Konten erscheinen als „[gelöscht]“. */
  deleted: z.boolean().optional(),
});
export type UserSummary = z.infer<typeof UserSummarySchema>;

export const MeSchema = z.object({
  user: UserSummarySchema,
  bio: z.string(),
  profileVisibility: VisibilitySchema,
  createdAt: iso(),
  keys: z.object({ publicKey: PublicKeyJwkSchema, encryptedPrivateKey: SealedSchema, encSalt: b64(64) }),
  entitlements: EntitlementsSchema,
  unread: z.object({ messages: z.number().int(), notifications: z.number().int() }),
  suspendedUntil: iso().nullable(),
});
export type Me = z.infer<typeof MeSchema>;

// -------------------------------------------------------------------------------------------- Konto / Anmeldung --

export const PreloginRequestSchema = z.object({ pseudonym: PseudonymSchema });
/** Für unbekannte Pseudonyme liefert der Server deterministische Schein-Salze (keine Kontoaufzählung). */
export const PreloginResponseSchema = z.object({ authSalt: b64(64), encSalt: b64(64), iterations: z.number().int() });

export const ConsentSchema = z.object({
  /** Nutzungsbedingungen und Community-Regeln gelesen und akzeptiert. */
  terms: z.literal(true),
  /** Ausdrückliche Einwilligung nach Art. 9 Abs. 2 lit. a DSGVO für freiwillig veröffentlichte Angaben zum Intimbereich. */
  sensitiveData: z.literal(true),
  /** Bestätigung, volljährig (18+) zu sein. */
  adult: z.literal(true),
});

export const RegisterRequestSchema = z.object({
  pseudonym: PseudonymSchema,
  authSecret: b64(128),
  authSalt: b64(64),
  encSalt: b64(64),
  publicKey: PublicKeyJwkSchema,
  encryptedPrivateKey: SealedSchema,
  consents: ConsentSchema,
  /** Nachweis eines Altersverifikationsdienstes (Produktion). In der Entwicklung genügt die Selbstauskunft. */
  ageVerificationToken: z.string().max(2048).optional(),
  /** Einladungscode der geschlossenen Beta (nur wenn der Server ihn verlangt). */
  registrationCode: z.string().trim().max(128).optional(),
});
export const LoginRequestSchema = z.object({ pseudonym: PseudonymSchema, authSecret: b64(128) });
export const ChangePasswordRequestSchema = z.object({
  authSecret: b64(128),
  newAuthSecret: b64(128),
  newAuthSalt: b64(64),
  newEncSalt: b64(64),
  encryptedPrivateKey: SealedSchema,
});
export const UpdateMeRequestSchema = z.object({ bio: z.string().max(500).optional(), profileVisibility: VisibilitySchema.optional() });
export const DeleteMeRequestSchema = z.object({ authSecret: b64(128) });

// ------------------------------------------------------------------------------------- Modellkarten / Galerie --

/** Veröffentlichbarer Modellinhalt (gleiches Schema wie lokale Profile; Körperdaten optional entfernbar). */
export const CardContentSchema = ProfileSchema.pick({
  measurements: true,
  shape: true,
  measurementProtocol: true,
  bodyParameters: true,
  appearance: true,
  provenance: true,
});

export const CardInputSchema = z.object({
  title: z.string().trim().min(1).max(60),
  content: CardContentSchema,
  visibility: VisibilitySchema,
  /** In öffentliche Ranglisten aufnehmen (nur bei Sichtbarkeit public/members). */
  ranked: z.boolean(),
  /** Ausdrückliche Bestätigung je Veröffentlichung (Art. 9 DSGVO). */
  publishConsent: z.literal(true),
});
export const CardSchema = z.object({
  id: id(),
  owner: UserSummarySchema,
  title: z.string(),
  content: CardContentSchema,
  visibility: VisibilitySchema,
  ranked: z.boolean(),
  createdAt: iso(),
  updatedAt: iso(),
  /** Immer unverifiziert (Selbstauskunft) bzw. synthetisch. */
  verification: z.enum(['unverified', 'synthetic']),
  /** Ergänzung: von der Moderation ausgeblendet (nur für Eigentümer und Moderation sichtbar). */
  hidden: z.boolean().optional(),
});
export type Card = z.infer<typeof CardSchema>;

export const CardListQuerySchema = z.object({
  owner: z.string().max(24).optional(),
  sort: z.enum(['new', 'length', 'circumference']).default('new'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});

// -------------------------------------------------------------------------------------------------- Ranglisten --

export const RankingMetricSchema = z.enum(['length', 'circumferenceMid', 'volume', 'heightRatio']);
export const RankingQuerySchema = z.object({
  metric: RankingMetricSchema,
  state: PenileStateSchema.default('erect'),
  /** Nur gleiches Messprotokoll in einer Liste (Längenbezug). */
  lengthReference: z.enum(['bonePressed', 'skinSurface', 'unknown']).default('bonePressed'),
  direction: z.enum(['desc', 'asc']).default('desc'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});
export const RankingRowSchema = z.object({ rank: z.number().int(), card: CardSchema, value: z.number() });

// ------------------------------------------------------------------------------------------------------- Forum --

export const ForumCategorySchema = z.object({ id: id(), slug: z.string(), position: z.number().int() });
export const PostBodySchema = z.string().trim().min(1).max(10_000);
export const ThreadInputSchema = z
  .object({
    categoryId: id().optional(),
    groupId: id().optional(),
    title: z.string().trim().min(3).max(120),
    body: PostBodySchema,
    /** Optional angehängte eigene Modellkarte. */
    cardId: id().optional(),
  })
  .refine((t) => !!t.categoryId !== !!t.groupId, 'Entweder Kategorie oder Gruppe');
export const PostInputSchema = z.object({ body: PostBodySchema, cardId: id().optional() });
export const PostSchema = z.object({
  id: id(),
  threadId: id(),
  author: UserSummarySchema,
  body: z.string(),
  card: CardSchema.nullable(),
  createdAt: iso(),
  editedAt: iso().nullable(),
  hidden: z.boolean(),
  /** Ergänzung: vom Verfasser gelöscht (Text „[gelöscht]“). */
  deleted: z.boolean().optional(),
});
export const ThreadSchema = z.object({
  id: id(),
  categoryId: id().nullable(),
  groupId: id().nullable(),
  title: z.string(),
  author: UserSummarySchema,
  createdAt: iso(),
  lastPostAt: iso(),
  postCount: z.number().int(),
  locked: z.boolean(),
  pinned: z.boolean(),
  hidden: z.boolean(),
});
export const ThreadListQuerySchema = z.object({
  categoryId: id().optional(),
  groupId: id().optional(),
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});

// ----------------------------------------------------------------------------------------------- Gruppen / Chat --

export const GroupInputSchema = z.object({
  name: z.string().trim().min(3).max(60),
  description: z.string().trim().max(500).default(''),
  visibility: z.enum(['public', 'private']),
});
export const GroupSchema = z.object({
  id: id(),
  name: z.string(),
  description: z.string(),
  visibility: z.enum(['public', 'private']),
  owner: UserSummarySchema,
  memberCount: z.number().int(),
  /** Rolle des anfragenden Kontos: null = kein Mitglied. */
  myRole: z.enum(['owner', 'member']).nullable(),
  createdAt: iso(),
});
export const JoinGroupRequestSchema = z.object({ inviteCode: z.string().max(64).optional() });
export const ChatMessageInputSchema = z.object({ body: z.string().trim().min(1).max(2000) });
export const ChatMessageSchema = z.object({ id: id(), groupId: id(), author: UserSummarySchema, body: z.string(), createdAt: iso(), hidden: z.boolean() });

// ------------------------------------------------------------------------------- Direktnachrichten (Ende-zu-Ende) --

/** Server sieht nur Chiffretext (AES-GCM mit ECDH-P-256-abgeleitetem Schlüssel, HKDF-SHA-256, Info „visu-dm-v1“). */
export const DirectMessageInputSchema = z.object({ to: id(), iv: b64(32), ct: b64(16_000) });
export const DirectMessageSchema = z.object({ id: id(), from: id(), to: id(), iv: z.string(), ct: z.string(), createdAt: iso(), readAt: iso().nullable() });
export const ConversationSchema = z.object({ peer: UserSummarySchema, lastAt: iso(), unread: z.number().int() });
export const PeerKeySchema = z.object({ userId: id(), publicKey: PublicKeyJwkSchema });

// ------------------------------------------------------------------------------- Melden / Blockieren / Moderation --

export const ReportTargetSchema = z.object({ type: z.enum(['post', 'thread', 'user', 'card', 'chat', 'message', 'group', 'competition']), id: id() });
export const ReportReasonSchema = z.enum(['intimateImage', 'minor', 'harassment', 'hate', 'spam', 'impersonation', 'privacy', 'other']);
export const ReportInputSchema = z.object({
  target: ReportTargetSchema,
  reason: ReportReasonSchema,
  details: z.string().trim().max(1000).default(''),
  /** Nur bei E2E-Nachrichten: vom meldenden Konto freiwillig offengelegter Klartext (wird gekennzeichnet). */
  excerpt: z.string().max(4000).optional(),
});
export const ReportSchema = z.object({
  id: id(),
  target: ReportTargetSchema,
  reason: ReportReasonSchema,
  details: z.string(),
  excerpt: z.string().nullable(),
  reporter: UserSummarySchema,
  status: z.enum(['open', 'actioned', 'dismissed']),
  createdAt: iso(),
  resolvedAt: iso().nullable(),
  note: z.string().nullable(),
});
export const ResolveReportSchema = z.object({
  status: z.enum(['actioned', 'dismissed']),
  action: z.enum(['none', 'hide', 'suspendUser', 'deleteContent']).default('none'),
  note: z.string().max(500).default(''),
  /** Ergänzung: Dauer der Sperre bei `suspendUser` (Tage). */
  suspendDays: z.number().int().min(1).max(3650).default(7),
});
export const ModerateContentSchema = z.object({ hidden: z.boolean().optional(), locked: z.boolean().optional(), pinned: z.boolean().optional() });
export const ModerateUserSchema = z.object({
  suspendedUntil: iso().nullable().optional(),
  role: RoleSchema.optional(),
  premiumUntil: iso().nullable().optional(),
  note: z.string().max(500).default(''),
});
export const AuditEntrySchema = z.object({ id: id(), actor: UserSummarySchema, action: z.string(), target: z.string(), note: z.string(), createdAt: iso() });

// ------------------------------------------------------------------------------------------- Online-Wettbewerbe --

export const OnlineCompetitionInputSchema = z.object({
  title: z.string().trim().min(1).max(80),
  description: z.string().max(500).default(''),
  metric: CompetitionMetricSchema,
  direction: z.enum(['desc', 'asc']),
  format: CompetitionFormatSchema.default('ranking'),
  tiePolicy: TiePolicySchema.default('shared'),
  protocol: ProfileSchema.shape.measurementProtocol.omit({ notes: true }),
  visibility: z.enum(['public', 'group', 'invite']),
  groupId: id().optional(),
  participantLimit: z.number().int().min(2).max(1000).default(100),
  startAt: iso(),
  endAt: iso(),
});
export const OnlineEntryInputSchema = z.object({
  /** Wert in der Basiseinheit der Metrik; Herkunft immer Selbstauskunft (unverifiziert). */
  value: z.number().refine(Number.isFinite),
  protocol: ProfileSchema.shape.measurementProtocol.omit({ notes: true }),
  inviteCode: z.string().max(64).optional(),
  /** Einwilligung je Eintrag. */
  consent: z.literal(true),
});

// -------------------------------------------------------------------------------------------------- Ereignisse --

/** Server-Sent Events unter `GET /api/v1/events` (nur angemeldet). Daten sind JSON. */
export const ServerEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('message'), from: id(), messageId: id() }),
  z.object({ type: z.literal('chat'), groupId: id(), messageId: id() }),
  z.object({ type: z.literal('notification'), kind: z.enum(['reply', 'report', 'moderation', 'group']), ref: z.string() }),
  z.object({ type: z.literal('ping') }),
]);

/** Endpunkte (Pfad relativ zu API_PREFIX). Dient als Prüfliste für Server und App. */
export const ENDPOINTS = {
  health: 'GET /health',
  prelogin: 'POST /auth/prelogin',
  register: 'POST /auth/register',
  login: 'POST /auth/login',
  logout: 'POST /auth/logout',
  me: 'GET /me',
  updateMe: 'PATCH /me',
  changePassword: 'POST /me/password',
  exportMe: 'GET /me/export',
  deleteMe: 'DELETE /me',
  user: 'GET /users/:pseudonym',
  peerKey: 'GET /users/:id/key',
  blocks: 'GET /blocks',
  block: 'POST /blocks/:userId',
  unblock: 'DELETE /blocks/:userId',
  cards: 'GET /cards',
  card: 'GET /cards/:id',
  createCard: 'POST /cards',
  updateCard: 'PATCH /cards/:id',
  deleteCard: 'DELETE /cards/:id',
  rankings: 'GET /rankings',
  categories: 'GET /forum/categories',
  threads: 'GET /forum/threads',
  createThread: 'POST /forum/threads',
  thread: 'GET /forum/threads/:id',
  reply: 'POST /forum/threads/:id/posts',
  editPost: 'PATCH /forum/posts/:id',
  deletePost: 'DELETE /forum/posts/:id',
  groups: 'GET /groups',
  createGroup: 'POST /groups',
  group: 'GET /groups/:id',
  joinGroup: 'POST /groups/:id/join',
  leaveGroup: 'POST /groups/:id/leave',
  groupInvite: 'POST /groups/:id/invites',
  removeMember: 'DELETE /groups/:id/members/:userId',
  chat: 'GET /groups/:id/chat',
  postChat: 'POST /groups/:id/chat',
  conversations: 'GET /conversations',
  messages: 'GET /conversations/:peerId/messages',
  sendMessage: 'POST /messages',
  markRead: 'POST /conversations/:peerId/read',
  events: 'GET /events',
  report: 'POST /reports',
  modReports: 'GET /mod/reports',
  resolveReport: 'POST /mod/reports/:id',
  modThread: 'POST /mod/threads/:id',
  modPost: 'POST /mod/posts/:id',
  modChat: 'POST /mod/chat/:id',
  modCard: 'POST /mod/cards/:id',
  modUser: 'POST /mod/users/:id',
  audit: 'GET /mod/audit',
  competitions: 'GET /competitions',
  createCompetition: 'POST /competitions',
  competition: 'GET /competitions/:id',
  enter: 'POST /competitions/:id/entries',
  withdraw: 'DELETE /competitions/:id/entries/me',
  closeCompetition: 'POST /competitions/:id/close',
  // --- Ergänzungen (Server-Implementierung) ---
  notifications: 'GET /notifications',
  readNotifications: 'POST /notifications/read',
  competitionInvite: 'POST /competitions/:id/invites',
} as const;

/** Grenzen je Konto (Premium erhöht sie). Keine Zahlungsabwicklung im Code – Premium wird von Admins vergeben. */
export const LIMITS = {
  free: { cards: 3, ownedGroups: 1, groupMembers: 50 },
  premium: { cards: 20, ownedGroups: 10, groupMembers: 500 },
} as const;

// ------------------------------------------------------------------- Ergänzungen (Server-Implementierung, additiv) --
// Antwort- und Abfrageschemas, die der ursprüngliche Vertrag offen ließ. Bestehende Schemas bleiben unverändert gültig.

/** Seitengröße aller seitenweise gelieferten Listen. */
export const PAGE_SIZE = 20;
export const OkSchema = z.object({ ok: z.literal(true) });
export const PageQuerySchema = z.object({ page: z.coerce.number().int().min(1).max(1000).default(1) });
/** Seitenweise Liste: `total` = Anzahl aller Treffer für die anfragende Person. */
export function pageOf<T extends z.ZodType>(item: T) {
  return z.object({ items: z.array(item), page: z.number().int(), pageSize: z.number().int(), total: z.number().int() });
}

export const HealthSchema = z.object({
  ok: z.literal(true),
  ageVerification: z.enum(['self', 'external']),
  version: z.string(),
  /** `code` = geschlossene Beta: Registrierung nur mit Einladungscode. */
  registration: z.enum(['open', 'code']).optional(),
});

/** Öffentliches Profil (`GET /users/:pseudonym`); Karten über `GET /cards?owner=…`. */
export const PublicProfileSchema = z.object({ user: UserSummarySchema, bio: z.string(), createdAt: iso(), cardCount: z.number().int() });
export const BlockSchema = z.object({ user: UserSummarySchema, createdAt: iso() });
export const BlockListSchema = z.object({ items: z.array(BlockSchema) });

/** `PATCH /cards/:id`: Teiländerung; jede Änderung erfordert erneut die ausdrückliche Bestätigung. */
export const CardUpdateSchema = z.object({
  title: z.string().trim().min(1).max(60).optional(),
  content: CardContentSchema.optional(),
  visibility: VisibilitySchema.optional(),
  ranked: z.boolean().optional(),
  publishConsent: z.literal(true),
});

export const ForumCategoryListSchema = z.object({ items: z.array(ForumCategorySchema) });
export const ThreadDetailSchema = z.object({
  thread: ThreadSchema,
  posts: z.array(PostSchema),
  page: z.number().int(),
  pageSize: z.number().int(),
  total: z.number().int(),
});

export const GroupListQuerySchema = z.object({
  /** Nur Gruppen, in denen die anfragende Person Mitglied ist. */
  mine: z.stringbool().optional(),
  q: z.string().trim().max(60).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});
export const GroupMemberSchema = z.object({ user: UserSummarySchema, role: z.enum(['owner', 'member']), joinedAt: iso() });
/** `members` nur für Mitglieder (sonst `null`). */
export const GroupDetailSchema = GroupSchema.extend({ members: z.array(GroupMemberSchema).nullable() });
/** Einladungscodes privater Gruppen: standardmäßig einmalig und 7 Tage gültig. */
export const GroupInviteInputSchema = z.object({
  maxUses: z.number().int().min(1).max(100).default(1),
  expiresInHours: z.number().int().min(1).max(720).default(168),
});
export const GroupInviteSchema = z.object({ groupId: id(), code: z.string(), maxUses: z.number().int(), uses: z.number().int(), expiresAt: iso(), createdAt: iso() });

/** Blättern in Chat und Nachrichten: `before`/`after` = ID einer Nachricht; ohne Angabe die neuesten. Aufsteigend sortiert. */
export const CursorQuerySchema = z
  .object({
    before: id().optional(),
    after: id().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((q) => !(q.before && q.after), 'Entweder before oder after');
export const ChatPageSchema = z.object({ items: z.array(ChatMessageSchema), hasMore: z.boolean() });
export const MessagePageSchema = z.object({ items: z.array(DirectMessageSchema), hasMore: z.boolean() });
export const ConversationListSchema = z.object({ items: z.array(ConversationSchema) });

export const NotificationSchema = z.object({
  id: id(),
  kind: z.enum(['reply', 'report', 'moderation', 'group']),
  /** Bezug, z. B. `thread:<id>`, `report:<id>`, `group:<id>`. Enthält nie Messwerte. */
  ref: z.string(),
  createdAt: iso(),
  readAt: iso().nullable(),
});
/** `POST /notifications/read`: ohne `ids` alle als gelesen markieren. */
export const ReadNotificationsSchema = z.object({ ids: z.array(id()).max(100).optional() });

export const ReportListQuerySchema = z.object({
  status: z.enum(['open', 'actioned', 'dismissed']).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});
export const ModUserResultSchema = z.object({ user: UserSummarySchema, suspendedUntil: iso().nullable(), premiumUntil: iso().nullable() });

export const OnlineEntrySchema = z.object({
  id: id(),
  competitionId: id(),
  user: UserSummarySchema,
  value: z.number(),
  protocol: ProfileSchema.shape.measurementProtocol.omit({ notes: true }),
  submittedAt: iso(),
  withdrawnAt: iso().nullable(),
  /** Selbstauskunft – immer unverifiziert. */
  verification: z.literal('unverified'),
});
export const OnlineCompetitionSchema = z.object({
  id: id(),
  title: z.string(),
  description: z.string(),
  metric: CompetitionMetricSchema,
  direction: z.enum(['desc', 'asc']),
  format: CompetitionFormatSchema,
  tiePolicy: TiePolicySchema,
  protocol: ProfileSchema.shape.measurementProtocol.omit({ notes: true }),
  visibility: z.enum(['public', 'group', 'invite']),
  groupId: id().nullable(),
  participantLimit: z.number().int(),
  startAt: iso(),
  endAt: iso(),
  organizer: UserSummarySchema,
  phase: z.enum(['scheduled', 'open', 'closed']),
  closedAt: iso().nullable(),
  entryCount: z.number().int(),
  /** Eigener aktiver Eintrag der anfragenden Person. */
  myEntry: OnlineEntrySchema.nullable(),
  /** Nur für die veranstaltende Person (Sichtbarkeit `invite`), sonst `null`. */
  inviteCodes: z.array(z.object({ code: z.string(), createdAt: iso(), revokedAt: iso().nullable() })).nullable(),
  hidden: z.boolean(),
  createdAt: iso(),
});
export const OnlineRankingRowSchema = z.object({ rank: z.number().int(), tied: z.boolean(), entry: OnlineEntrySchema });
export const OnlineBracketSchema = z.object({
  size: z.number().int(),
  seeds: z.array(z.object({ entryId: id(), seed: z.number().int() })),
  rounds: z.array(
    z.array(
      z.object({
        round: z.number().int(),
        index: z.number().int(),
        a: id().nullable(),
        b: id().nullable(),
        winner: id().nullable(),
        bye: z.boolean(),
        tie: z.boolean(),
      }),
    ),
  ),
  winner: id().nullable(),
});
export const OnlineCompetitionDetailSchema = OnlineCompetitionSchema.extend({
  ranking: z.array(OnlineRankingRowSchema),
  /** Nur bei Format `knockout`. */
  bracket: OnlineBracketSchema.nullable(),
});
export const CompetitionListQuerySchema = z.object({
  /** Nur selbst veranstaltete oder eigene Teilnahmen. */
  mine: z.stringbool().optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});
/** `GET /competitions/:id?inviteCode=…`: Einsicht in Einladungs-Wettbewerbe vor der Teilnahme. */
export const CompetitionQuerySchema = z.object({ inviteCode: z.string().max(64).optional() });
export const CompetitionInviteSchema = z.object({ code: z.string(), createdAt: iso() });

/** Datenexport (`GET /me/export`, Art. 15/20 DSGVO). */
export const AccountExportSchema = z.object({
  format: z.literal('visu-account-export'),
  formatVersion: z.literal(1),
  exportedAt: iso(),
  account: z.object({
    user: UserSummarySchema,
    bio: z.string(),
    profileVisibility: VisibilitySchema,
    createdAt: iso(),
    consentsAt: iso(),
    ageVerification: z.enum(['self', 'external']),
    premiumUntil: iso().nullable(),
    suspendedUntil: iso().nullable(),
    keys: MeSchema.shape.keys,
    authSalt: b64(64),
  }),
  cards: z.array(CardSchema),
  threads: z.array(ThreadSchema),
  posts: z.array(PostSchema),
  groups: z.array(GroupSchema),
  chatMessages: z.array(ChatMessageSchema),
  directMessages: z.array(DirectMessageSchema),
  competitions: z.array(OnlineCompetitionSchema),
  entries: z.array(OnlineEntrySchema),
  reports: z.array(ReportSchema),
  blocks: z.array(BlockSchema),
  notifications: z.array(NotificationSchema),
});
