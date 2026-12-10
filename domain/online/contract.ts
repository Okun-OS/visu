/**
 * API-Vertrag der optionalen Online-Funktionen (ADR-0018). Gemeinsam genutzt von Server (`server/`) und App (`online/`).
 *
 * Grundsätze (verbindlich):
 * - Alle Endpunkte unter `/api/v1`, JSON, Sitzungs-Cookie `visu_session` (HttpOnly, Secure in Produktion, SameSite=Strict).
 * - Jede verändernde Anfrage trägt den Header `X-Visu-Client: 1` (CSRF-Schutz zusätzlich zu SameSite und Origin-Prüfung).
 * - Keine Messwerte in URLs oder Logs. Messwerte gelangen nur über ausdrücklich veröffentlichte Modellkarten,
 *   Wettbewerbseinträge oder Ende-zu-Ende-verschlüsselte Nachrichten auf den Server.
 * - Keine Bilder/Uploads. Inhalte sind Text und strukturierte Modelldaten (synthetisch dargestellt, nie Fotos).
 *   Einzige Ausnahme (ADR-0019): Fotos bzw. Umrissbilder zur Verifizierung eines Messwerts – im Browser Ende-zu-Ende für
 *   die Moderation verschlüsselt, der Server speichert nur Chiffretext und löscht ihn mit der Entscheidung (spätestens
 *   nach 14 Tagen).
 * - Passwort verlässt das Gerät nie: Die App leitet daraus `authSecret` (Anmeldung) und einen Schlüssel für den privaten
 *   Nachrichtenschlüssel ab (PBKDF2-SHA-256, je eigenes Salz). Der Server speichert nur scrypt(authSecret).
 * - Fehlerantworten: `{ error: ErrorCode, message?: string }` mit passendem HTTP-Status.
 */
import { z } from 'zod';
import { CompetitionMetricSchema, CompetitionFormatSchema, TiePolicySchema } from '../competition/competition';
import { LengthReferenceSchema, ProfileSchema, PenileStateSchema } from '../measurement/schema';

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
  /**
   * Ergänzung (ADR-0019): Stand der Altersbestätigung. `verified` nur nach echter Prüfung (Anbieter-Ablauf oder
   * Nachweis bei der Registrierung) – nie bei Selbstauskunft. `method` = Anbieter (Host), kein Personenbezug.
   */
  age: z.object({ verified: z.boolean(), method: z.string().max(200).nullable(), verifiedAt: iso().nullable() }).optional(),
  /** Ergänzung (Kontomodus): Ist ein Wiederherstellungsschlüssel hinterlegt (Passwort vergessen)? Nie der Schlüssel selbst. */
  recovery: z.object({ enabled: z.boolean(), setAt: iso().nullable() }).optional(),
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
  /**
   * Ergänzung (Selbstauskunft mit Geburtsdatum): Kennung der versicherten Textfassung, z. B. `geburtsdatum-v1`.
   * Das Geburtsdatum selbst wird nie übertragen. Fehlt bei älteren App-Versionen (dann nur das Häkchen).
   */
  ageDeclaration: z.string().regex(/^[a-z0-9-]{1,40}$/).optional(),
});

/**
 * Wiederherstellung ohne E-Mail (Kontomodus): Die App erzeugt einen zufälligen Wiederherstellungsschlüssel (160 Bit) und
 * leitet daraus per HKDF-SHA-256 zwei unabhängige Werte ab – `authSecret` (der Server speichert nur scrypt davon) und
 * einen AES-GCM-Schlüssel, mit dem der private Nachrichtenschlüssel zusätzlich versiegelt wird. Der Schlüssel selbst
 * verlässt das Gerät nie.
 */
export const RecoveryDataSchema = z.object({ authSecret: b64(128), encryptedPrivateKey: SealedSchema });
export type RecoveryData = z.infer<typeof RecoveryDataSchema>;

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
  /** Ergänzung (Kontomodus): Wiederherstellungsdaten (Verifizierer + mit dem Wiederherstellungsschlüssel versiegelter Schlüssel). */
  recovery: RecoveryDataSchema.optional(),
});
export const LoginRequestSchema = z.object({ pseudonym: PseudonymSchema, authSecret: b64(128) });
export const ChangePasswordRequestSchema = z.object({
  authSecret: b64(128),
  newAuthSecret: b64(128),
  newAuthSalt: b64(64),
  newEncSalt: b64(64),
  encryptedPrivateKey: SealedSchema,
});
/** `POST /me/recovery`: neuen Wiederherstellungsschlüssel hinterlegen (ersetzt den alten); verlangt das aktuelle Passwort. */
export const SetRecoveryRequestSchema = z.object({ authSecret: b64(128), recovery: RecoveryDataSchema });
/** `POST /auth/recover`: Wiederherstellungsschlüssel prüfen. Unbekanntes Pseudonym und falscher Schlüssel antworten gleich. */
export const RecoverRequestSchema = z.object({ pseudonym: PseudonymSchema, recoveryAuth: b64(128) });
/** Antwort: der mit dem Wiederherstellungsschlüssel versiegelte private Schlüssel (zum Neu-Versiegeln mit dem neuen Passwort). */
export const RecoverResponseSchema = z.object({ encryptedPrivateKey: SealedSchema });
/**
 * `POST /auth/recover/reset`: neues Passwort setzen (neue Salze, neues authSecret, neu versiegelter Schlüssel) und einen neuen
 * Wiederherstellungsschlüssel hinterlegen – der alte wird damit ungültig. Beendet alle Sitzungen und meldet neu an.
 */
export const RecoverResetRequestSchema = z.object({
  pseudonym: PseudonymSchema,
  recoveryAuth: b64(128),
  newAuthSecret: b64(128),
  newAuthSalt: b64(64),
  newEncSalt: b64(64),
  encryptedPrivateKey: SealedSchema,
  recovery: RecoveryDataSchema,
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
  /**
   * Ergänzung (ADR-0019): Werte dieser Karte, die exakt mit einer von der Moderation bestätigten Foto-Messung der
   * Eigentümerin übereinstimmen („verifiziert“). Fehlt oder leer = alles Selbstauskunft.
   */
  verifiedValues: z.array(z.lazy(() => ValueVerificationSchema)).optional(),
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
  /** Ergänzung (ADR-0019): nur Karten, deren Ranglistenwert von der Moderation verifiziert ist. */
  verified: z.union([z.boolean(), z.stringbool()]).optional(),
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
  // --- Altersbestätigung über einen Anbieter-Ablauf und Verifizierung von Werten (ADR-0019) ---
  ageStart: 'POST /age/start',
  ageCallback: 'GET /age/callback',
  ageMockAuthorize: 'GET /age/mock/authorize',
  verificationKeys: 'GET /verification/moderator-keys',
  verificationMine: 'GET /verification/mine',
  verificationSubmit: 'POST /verification/submissions',
  verificationWithdraw: 'DELETE /verification/submissions/:id',
  modVerifications: 'GET /mod/verification',
  modVerification: 'GET /mod/verification/:id',
  modVerificationDecide: 'POST /mod/verification/:id',
  // --- Verschlüsselte Synchronisation (Datentresor, ADR-0020) ---
  vault: 'GET /vault',
  vaultPut: 'PUT /vault',
  vaultKeys: 'PUT /vault/keys',
  // --- Kontomodus: Wiederherstellung ohne E-Mail ---
  recover: 'POST /auth/recover',
  recoverReset: 'POST /auth/recover/reset',
  setRecovery: 'POST /me/recovery',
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

/**
 * Verfahren der Altersprüfung: `self` (Selbstauskunft, nur Test/Beta), `external` (Nachweis bei der Registrierung),
 * `oidc`/`provider` (Anbieter-Ablauf nach der Registrierung, ADR-0019), `mock` (Testanbieter, nie im Produktionsbetrieb).
 */
export const AgeModeSchema = z.enum(['self', 'external', 'oidc', 'provider', 'mock']);
export type AgeMode = z.infer<typeof AgeModeSchema>;

export const HealthSchema = z.object({
  ok: z.literal(true),
  ageVerification: AgeModeSchema,
  version: z.string(),
  /** `code` = geschlossene Beta: Registrierung nur mit Einladungscode. */
  registration: z.enum(['open', 'code']).optional(),
  /** Bei Anbieter-Ablauf: `all` = Community erst nach Altersbestätigung, `verification` = nur für Foto-Verifizierung nötig. */
  ageGate: z.enum(['all', 'verification']).optional(),
  /** Foto-Verifizierung durch die Moderation eingeschaltet (`VISU_VERIFICATION=1`). */
  verification: z.boolean().optional(),
  /**
   * Kontomodus (`VISU_ACCOUNT_REQUIRED`, Standard: an, wenn der Server die App mit ausliefert): Die App ist ohne Anmeldung
   * nur als „Modell bauen“ nutzbar, alles andere nach Anmeldung.
   */
  accountRequired: z.boolean().optional(),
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
    /** Ergänzung (ADR-0019): Zeitpunkt und Anbieter (Host) einer echten Altersbestätigung. */
    ageVerifiedAt: iso().nullable().optional(),
    ageMethod: z.string().nullable().optional(),
    /** Ergänzung (Selbstauskunft): versicherte Textfassung bei der Registrierung (`checkbox` = altes Häkchen). */
    ageDeclaration: z.string().nullable().optional(),
    /** Ergänzung (Kontomodus): Zeitpunkt, zu dem der Wiederherstellungsschlüssel hinterlegt wurde. */
    recoverySetAt: iso().nullable().optional(),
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
  /** Ergänzung (ADR-0019): eigene Einreichungen (ohne Foto – das liegt nie im Klartext vor) und bestätigte Werte. */
  verification: z.lazy(() => z.object({ submissions: z.array(VerificationSubmissionSchema), verified: z.array(ValueVerificationSchema) })).optional(),
  /** Ergänzung (ADR-0020): verschlüsselter Datentresor – nur Chiffretext und Metadaten (`null` = kein Tresor). */
  vault: z.lazy(() => VaultSchema.nullable()).optional(),
});

// ------------------------------------------------------------- Altersbestätigung und Verifizierung (ADR-0019) --

/** `POST /age/start`: Adresse des Anbieters, zu der die App den Browser weiterleitet. */
export const AgeStartResponseSchema = z.object({ url: z.string().min(1).max(4096) });
/** Ergebnis der Altersbestätigung in der Rücksprung-Adresse der App (`?view=account&age=…`), ohne Details. */
export const AGE_RESULT_PARAM = 'age';
export const AgeResultSchema = z.enum(['ok', 'denied', 'cancelled', 'error']);
export type AgeResult = z.infer<typeof AgeResultSchema>;

/** Grenzen der Foto-Verifizierung. */
export const VERIFICATION_LIMITS = {
  /** Höchstgröße des Fotos (JPEG, Klartext) in Bytes. */
  maxImageBytes: 3 * 1024 * 1024,
  /** Offene Einreichungen je Konto. */
  maxPending: 3,
  /** Einreichungen werden nach dieser Frist samt Foto automatisch gelöscht (Tage). */
  retentionDays: 14,
  /** Höchstzahl Empfänger (Moderationskonten) je Einreichung. */
  maxRecipients: 50,
  /** Einreichungen je Stunde und Konto. */
  submissionsPerHour: 10,
} as const;

/** Länge eines base64url-Textes für `bytes` Bytes (ohne Auffüllung). */
export function base64Length(bytes: number): number {
  return Math.ceil((bytes * 4) / 3);
}
/** Höchstlänge des Chiffretexts (Foto + 16 Byte GCM-Tag) als base64url. */
export const VERIFICATION_MAX_CT_CHARS = base64Length(VERIFICATION_LIMITS.maxImageBytes + 16);

export const MeasurementKindSchema = z.enum(['bodyHeight', 'penisLength', 'penisGirth']);
/**
 * Ergänzung (0.17.0): Was die Moderation sieht. `photo` = das Foto der Foto-Messung (JPEG); `silhouette` = nur ein auf
 * dem Gerät erzeugtes Umrissbild (PNG mit fester Palette: Umriss + binarisierter Zollstock, kein Foto). Umrisse gibt es
 * nur für die Penislänge; sie gehen mit der Selbstauskunft und werden von allen Moderationskonten geprüft.
 */
export const VerificationEvidenceSchema = z.enum(['photo', 'silhouette']);
export type VerificationEvidence = z.infer<typeof VerificationEvidenceSchema>;
export const VerificationStatusSchema = z.enum(['pending', 'approved', 'rejected', 'expired', 'withdrawn']);

/** Grobe Schranken je Art (mm) gegen Fehleingaben – keine Bewertung. */
export const MEASUREMENT_KIND_RANGES: Record<z.infer<typeof MeasurementKindSchema>, { min: number; max: number }> = {
  bodyHeight: { min: 500, max: 2800 },
  penisLength: { min: 10, max: 400 },
  penisGirth: { min: 10, max: 300 },
};

const ImagePointSchema = z.object({ x: z.number().finite().min(0).max(20_000), y: z.number().finite().min(0).max(20_000) });

/** Ergebnis der Foto-Messung (`PhotoMeasurement`, domain/verification/types.ts) – ohne Foto. */
export const PhotoMeasurementSchema = z
  .object({
    kind: MeasurementKindSchema,
    valueMm: z.number().finite(),
    scale: z.object({ a: ImagePointSchema, b: ImagePointSchema, distanceMm: z.number().finite().positive().max(5000) }),
    points: z.array(ImagePointSchema).min(1).max(16),
    image: z.object({ width: z.number().int().min(1).max(20_000), height: z.number().int().min(1).max(20_000) }),
    liveCapture: z.boolean(),
    capturedAt: iso(),
    warnings: z.array(z.string().max(300)).max(20),
  })
  .refine((m) => m.valueMm >= MEASUREMENT_KIND_RANGES[m.kind].min && m.valueMm <= MEASUREMENT_KIND_RANGES[m.kind].max, {
    message: 'Wert außerhalb des zulässigen Bereichs',
    path: ['valueMm'],
  });

/** Messprotokoll der Penismaße (Zustand, Längenbezug), damit die Moderation weiß, was zu prüfen ist. */
export const VerificationProtocolSchema = z.object({ state: PenileStateSchema, lengthReference: LengthReferenceSchema });
export type VerificationProtocol = z.infer<typeof VerificationProtocolSchema>;

/** Für eine Moderationsperson verpackter Inhaltsschlüssel (ECDH mit Einmalschlüssel → HKDF → AES-GCM). */
export const WrappedKeySchema = z.object({ moderatorId: id(), epk: PublicKeyJwkSchema, iv: b64(32), wrapped: b64(128) });
export type WrappedKey = z.infer<typeof WrappedKeySchema>;

/**
 * Ende-zu-Ende-verschlüsseltes Foto: AES-GCM-256 mit zufälligem Inhaltsschlüssel (AAD bindet Konto, Art und Wert),
 * der Inhaltsschlüssel je Moderationsperson verpackt. Der Server sieht nur Chiffretext.
 */
export const VerificationEnvelopeSchema = z.object({
  v: z.literal(1),
  iv: b64(32),
  ct: b64(VERIFICATION_MAX_CT_CHARS),
  keys: z.array(WrappedKeySchema).min(1).max(VERIFICATION_LIMITS.maxRecipients),
});
export type VerificationEnvelope = z.infer<typeof VerificationEnvelopeSchema>;

export const VerificationSubmitSchema = z
  .object({
    measurement: PhotoMeasurementSchema,
    /** Pflicht bei Penismaßen, bei Körpergröße nicht angeben. */
    protocol: VerificationProtocolSchema.optional(),
    envelope: VerificationEnvelopeSchema,
    /** Ausdrückliche Einwilligung (Art. 9 DSGVO): Foto bzw. Umriss verschlüsselt an die Moderation, Löschung nach Entscheidung. */
    consent: z.literal(true),
    /** Ergänzung (0.17.0): Foto (Standard) oder nur Umrissbild (nur Penislänge). */
    evidence: VerificationEvidenceSchema.default('photo'),
  })
  .refine((b) => (b.measurement.kind === 'bodyHeight') === (b.protocol === undefined), {
    message: 'Messprotokoll nur und immer bei Penismaßen',
    path: ['protocol'],
  })
  .refine((b) => b.evidence !== 'silhouette' || b.measurement.kind === 'penisLength', {
    message: 'Umriss nur bei der Penislänge',
    path: ['evidence'],
  });

/** Bestätigter Wert (`ValueVerification`, domain/verification/types.ts). */
export const ValueVerificationSchema = z.object({
  kind: MeasurementKindSchema,
  evidence: z.literal('verified'),
  valueMm: z.number(),
  at: iso(),
  /** Pseudonym der bestätigenden Moderationsperson. */
  by: z.string().optional(),
  /** Messprotokoll (nur Penismaße). */
  protocol: VerificationProtocolSchema.optional(),
  /** Ergänzung (0.17.0): Grundlage der Prüfung – Foto oder nur Umriss („per Umriss geprüft“). Fehlt = Foto. */
  basis: VerificationEvidenceSchema.optional(),
});
export type ValueVerificationDto = z.infer<typeof ValueVerificationSchema>;

/** Eigene Einreichung (ohne Foto und Messpunkte). */
export const VerificationSubmissionSchema = z.object({
  id: id(),
  kind: MeasurementKindSchema,
  valueMm: z.number(),
  protocol: VerificationProtocolSchema.nullable(),
  status: VerificationStatusSchema,
  /** Begründung einer Ablehnung (Freitext der Moderation). */
  reason: z.string().nullable(),
  createdAt: iso(),
  /** Spätestens dann wird das Foto gelöscht. */
  expiresAt: iso(),
  decidedAt: iso().nullable(),
  /** Ergänzung (0.17.0): Foto oder Umriss. */
  evidence: VerificationEvidenceSchema.default('photo'),
});
export type VerificationSubmission = z.infer<typeof VerificationSubmissionSchema>;

export const MyVerificationsSchema = z.object({
  enabled: z.boolean(),
  submissions: z.array(VerificationSubmissionSchema),
  verified: z.array(ValueVerificationSchema),
});

/**
 * Abfrage der Moderationsschlüssel je Art und Nachweis: Körpergröße und Umrisse → alle nicht gesperrten
 * Moderationskonten; Penisfotos → nur mit echter Altersbestätigung. Ohne Angabe streng (Penisfoto).
 */
export const ModeratorKeysQuerySchema = z.object({ kind: MeasurementKindSchema.optional(), evidence: VerificationEvidenceSchema.optional() });
/** Öffentliche Schlüssel der Moderationskonten, für die ein Foto bzw. Umriss verschlüsselt wird (ohne das eigene Konto). */
export const ModeratorKeySchema = z.object({ moderatorId: id(), publicKey: PublicKeyJwkSchema });
export const ModeratorKeyListSchema = z.object({ items: z.array(ModeratorKeySchema) });

/** Eintrag der Prüfwarteschlange (ohne Chiffretext). */
export const ModVerificationItemSchema = z.object({
  id: id(),
  owner: UserSummarySchema,
  kind: MeasurementKindSchema,
  valueMm: z.number(),
  protocol: VerificationProtocolSchema.nullable(),
  measurement: PhotoMeasurementSchema,
  createdAt: iso(),
  expiresAt: iso(),
  /** Für diese Moderationsperson verschlüsselt (sonst nicht prüfbar). */
  canDecrypt: z.boolean(),
  /** Ergänzung (0.17.0): Foto oder Umriss. */
  evidence: VerificationEvidenceSchema.default('photo'),
});
export type ModVerificationItem = z.infer<typeof ModVerificationItemSchema>;
/** Einzelabruf: Chiffretext und nur der eigene verpackte Schlüssel. */
export const ModVerificationDetailSchema = ModVerificationItemSchema.extend({
  envelope: z.object({ v: z.literal(1), iv: b64(32), ct: b64(VERIFICATION_MAX_CT_CHARS), key: WrappedKeySchema }),
});
export type ModVerificationDetail = z.infer<typeof ModVerificationDetailSchema>;

/**
 * Entscheidung: `approve` (Wert bestätigt), `reject` (mit Begründung), `minor` (Verdacht auf Minderjährige:
 * Konto gesperrt, Inhalte gelöscht, Audit-Eintrag). In jedem Fall werden Foto und Schlüssel sofort gelöscht.
 */
export const VerificationDecisionSchema = z
  .object({ decision: z.enum(['approve', 'reject', 'minor']), reason: z.string().trim().max(500).default('') })
  .refine((d) => d.decision !== 'reject' || d.reason.length >= 3, { message: 'Begründung erforderlich', path: ['reason'] });
export const VerificationDecisionResultSchema = z.object({ id: id(), status: VerificationStatusSchema });

/**
 * Welche bestätigten Werte eine Ranglisten-Kennzahl tragen: Länge ← Penislänge, Umfang ← Penisumfang,
 * Volumen ← Länge und Umfang, Verhältnis zur Körpergröße ← Länge und Körpergröße.
 */
export const RANKING_VERIFIED_KINDS: Record<z.infer<typeof RankingMetricSchema>, readonly z.infer<typeof MeasurementKindSchema>[]> = {
  length: ['penisLength'],
  circumferenceMid: ['penisGirth'],
  volume: ['penisLength', 'penisGirth'],
  heightRatio: ['penisLength', 'bodyHeight'],
};

/** Ist der Ranglistenwert einer Karte durch bestätigte Werte gedeckt? */
export function rankingValueVerified(metric: z.infer<typeof RankingMetricSchema>, verifiedValues: readonly { kind: z.infer<typeof MeasurementKindSchema> }[] | undefined): boolean {
  const kinds = new Set((verifiedValues ?? []).map((v) => v.kind));
  return RANKING_VERIFIED_KINDS[metric].every((k) => kinds.has(k));
}

// ------------------------------------------------- Verschlüsselte Synchronisation (Datentresor, ADR-0020) --
//
// Die lokalen Daten (Personen, Vergleiche, lokale Wettbewerbe und Einträge, Einstellungen ohne Kalibrierung) liegen je
// Konto als **ein** Ende-zu-Ende-verschlüsselter Schnappschuss auf dem Server. Der Server sieht nur Chiffretext, dessen
// (aufgefüllte) Größe, Versionsnummer und Zeitstempel. Schlüssel: zufälliger Tresorschlüssel (AES-GCM 256), verpackt
//  - `account`: für den eigenen öffentlichen ECDH-Schlüssel (Einmal-ECDH P-256 → HKDF-SHA-256 → AES-GCM). Öffnen kann
//    nur, wer den privaten Kontoschlüssel entsperrt hat (Passwort bzw. Wiederherstellungsschlüssel, der den privaten
//    Schlüssel freigibt). Ein Passwortwechsel versiegelt nur den privaten Schlüssel neu; der Tresor bleibt unverändert.
//  - `recovery` (optional): mit einem aus dem Wiederherstellungsschlüssel abgeleiteten AES-GCM-Schlüssel versiegelt.
// Optimistische Nebenläufigkeit: `GET` liefert `ETag: "<version>"`, `PUT` verlangt `If-Match: "<version>"`
// (`"0"` = es gibt noch keinen Tresor) und antwortet bei abweichender Version mit 409 und dem aktuellen `ETag`.

/** Grenzen des Datentresors. */
export const VAULT_LIMITS = {
  /** Höchstgröße des Chiffretexts (komprimiert, aufgefüllt, verschlüsselt) in Bytes. */
  maxBytes: 5 * 1024 * 1024,
  /** Der Klartext wird vor der Verschlüsselung auf ein Vielfaches davon aufgefüllt (verbirgt die genaue Größe). */
  padBlock: 4096,
} as const;
/** Höchstlänge des Chiffretexts (inkl. 16 Byte GCM-Tag) als base64url. */
export const VAULT_MAX_CT_CHARS = base64Length(VAULT_LIMITS.maxBytes + 16);

/** Tresorschlüssel, verpackt für den öffentlichen Kontoschlüssel. `kid` = zufällige Kennung des Tresorschlüssels. */
export const VaultAccountSlotSchema = z.object({
  v: z.literal(1),
  kid: z
    .string()
    .min(8)
    .max(64)
    .regex(/^[A-Za-z0-9_-]+$/),
  epk: PublicKeyJwkSchema,
  iv: b64(32),
  wrapped: b64(128),
});
export type VaultAccountSlot = z.infer<typeof VaultAccountSlotSchema>;
/** Schlüsselfächer des Tresors. `recovery` = mit dem Wiederherstellungsschlüssel versiegelt (oder `null`). */
export const VaultKeysSchema = z.object({ account: VaultAccountSlotSchema, recovery: SealedSchema.nullable() });
export type VaultKeys = z.infer<typeof VaultKeysSchema>;
/** Chiffretext des Schnappschusses (AES-GCM; AAD bindet Konto und Version). */
export const VaultBlobSchema = z.object({ v: z.literal(1), iv: b64(32), ct: b64(VAULT_MAX_CT_CHARS) });
export type VaultBlob = z.infer<typeof VaultBlobSchema>;

/** `PUT /vault` (mit `If-Match`): `recovery` weglassen = unverändert, `null` = entfernen. */
export const VaultPutSchema = z.object({
  keys: z.object({ account: VaultAccountSlotSchema, recovery: SealedSchema.nullable().optional() }),
  blob: VaultBlobSchema,
});
export type VaultPut = z.infer<typeof VaultPutSchema>;
/** `PUT /vault/keys` (mit `If-Match`): nur Schlüsselfächer ändern; die Version des Inhalts bleibt. */
export const VaultKeysPutSchema = z
  .object({ account: VaultAccountSlotSchema.optional(), recovery: SealedSchema.nullable().optional() })
  .refine((b) => b.account !== undefined || b.recovery !== undefined, { message: 'account oder recovery angeben' });
export type VaultKeysPut = z.infer<typeof VaultKeysPutSchema>;

/** Metadaten (alles, was der Server über den Tresor weiß). `version` 0 = kein Tresor. */
export const VaultMetaSchema = z.object({
  version: z.number().int().min(0),
  /** Größe des Chiffretexts in Bytes (aufgefüllt). */
  size: z.number().int().min(0),
  createdAt: iso().nullable(),
  updatedAt: iso().nullable(),
  keysUpdatedAt: iso().nullable(),
});
export type VaultMeta = z.infer<typeof VaultMetaSchema>;
/** `GET /vault` (bzw. 304 ohne Inhalt bei `If-None-Match` mit der aktuellen Version). */
export const VaultSchema = VaultMetaSchema.extend({ keys: VaultKeysSchema.nullable(), blob: VaultBlobSchema.nullable() });
export type Vault = z.infer<typeof VaultSchema>;

/** ETag einer Tresor-Version (`"3"`). */
export function vaultEtag(version: number): string {
  return `"${version}"`;
}

/** Liest eine Version aus `ETag`/`If-Match`/`If-None-Match` (`"3"`, `W/"3"` oder `3`); sonst `null`. */
export function parseVaultEtag(value: string | null | undefined): number | null {
  if (typeof value !== 'string') return null;
  const m = /^\s*(?:W\/)?"?(\d{1,15})"?\s*$/.exec(value);
  return m ? Number(m[1]) : null;
}
