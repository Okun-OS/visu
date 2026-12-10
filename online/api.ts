/**
 * Typisierter API-Client der Online-Funktionen (ADR-0018, Vertrag `domain/online/contract.ts`).
 *
 * - Jede Anfrage: `fetch(serverUrl + API_PREFIX + pfad, { credentials: 'include' })` (Sitzungs-Cookie).
 * - Verändernde Anfragen tragen `X-Visu-Client: 1` (CSRF-Schutz) und einen JSON-Körper.
 * - Anfragekörper werden vor dem Senden mit den Vertragsschemas geprüft, Antworten danach.
 * - Fehler → `ApiError(code, status)`; Netzwerkfehler → Code `network`, ungültige Antworten → `invalid_response`.
 * - Messwerte gelangen nie in URLs: Abfrageparameter sind auf eine feste Liste von Paging-/Sortier-/Filterschlüsseln
 *   beschränkt (`QUERY_KEYS`); alles andere wird abgelehnt.
 */
import { z } from 'zod';
import type { MeasurementKind, VerificationEvidence } from '@/domain/verification/types';
import {
  AgeStartResponseSchema,
  API_PREFIX,
  CardInputSchema,
  CardSchema,
  ChangePasswordRequestSchema,
  ChatMessageInputSchema,
  ChatMessageSchema,
  CLIENT_HEADER,
  DeleteMeRequestSchema,
  DirectMessageInputSchema,
  DirectMessageSchema,
  ENDPOINTS,
  ErrorSchema,
  GroupInputSchema,
  GroupSchema,
  JoinGroupRequestSchema,
  LoginRequestSchema,
  MeSchema,
  ModeratorKeyListSchema,
  ModerateContentSchema,
  ModerateUserSchema,
  ModVerificationDetailSchema,
  MyVerificationsSchema,
  OnlineCompetitionInputSchema,
  OnlineEntryInputSchema,
  PeerKeySchema,
  PostInputSchema,
  PostSchema,
  PreloginRequestSchema,
  PreloginResponseSchema,
  RankingQuerySchema,
  RecoverRequestSchema,
  RecoverResetRequestSchema,
  RecoverResponseSchema,
  RegisterRequestSchema,
  ReportInputSchema,
  ResolveReportSchema,
  SetRecoveryRequestSchema,
  ThreadInputSchema,
  UpdateMeRequestSchema,
  VerificationDecisionResultSchema,
  VerificationDecisionSchema,
  VerificationSubmissionSchema,
  VerificationSubmitSchema,
  VisibilitySchema,
  type ErrorCode,
  type Me,
} from '@/domain/online/contract';
import {
  AuditPage,
  BlockList,
  CardPage,
  CategoryList,
  ChatPage,
  CompetitionPage,
  ConversationList,
  CreatedThreadSchema,
  DirectMessagePage,
  ExportSchema,
  GroupDetailSchema,
  GroupPage,
  HealthSchema,
  InviteSchema,
  MaybeMeSchema,
  ModVerificationPage,
  OnlineCompetitionDetailSchema,
  OnlineCompetitionSchema,
  RankingPage,
  ReportPage,
  ThreadDetailSchema,
  ThreadPage,
  UserProfileSchema,
} from './responses';

export type ApiErrorCode = ErrorCode | 'network' | 'invalid_response' | 'invalid_request';

/** Fehler einer API-Anfrage. `message` enthält nie Messwerte oder Anfragekörper. */
export class ApiError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    readonly status: number,
    readonly serverMessage?: string,
  ) {
    super(`${code} (${status})`);
    this.name = 'ApiError';
  }
}

export const CLIENT_HEADER_VALUE = '1';

/** Erlaubte Abfrageschlüssel (Paging, Sortierung, Filter-Aufzählungen, Suche). Keine Messwerte. */
/** `before`/`after` sind Nachrichten-IDs (Cursor), `inviteCode` der Einladungscode eines Wettbewerbs. */
export const QUERY_KEYS = ['page', 'sort', 'metric', 'state', 'lengthReference', 'direction', 'categoryId', 'groupId', 'q', 'owner', 'status', 'mine', 'before', 'after', 'limit', 'inviteCode', 'verified', 'kind', 'evidence'] as const;
type QueryKey = (typeof QUERY_KEYS)[number];
export type Query = Partial<Record<QueryKey, string | number | boolean | undefined>>;

/**
 * Endpunkte, die die Server-Implementierung additiv ergänzt (siehe dort `ENDPOINTS`); hier für den Client
 * vorgehalten, bis der erweiterte Vertrag zusammengeführt ist.
 */
const EXTRA_ENDPOINTS = {
  competitionInvite: 'POST /competitions/:id/invites',
} as const;
const ALL_ENDPOINTS = { ...EXTRA_ENDPOINTS, ...ENDPOINTS } as const;
type EndpointKey = keyof typeof ALL_ENDPOINTS;

const STATUS_CODES: Record<number, ErrorCode> = {
  400: 'bad_request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  409: 'conflict',
  413: 'payload_too_large',
  423: 'locked',
  429: 'rate_limited',
};

function statusCode(status: number): ErrorCode {
  return STATUS_CODES[status] ?? (status >= 500 ? 'internal' : 'bad_request');
}

/** Pfad eines Endpunkts mit eingesetzten (kodierten) Parametern. */
export function endpointPath(key: EndpointKey, params: Record<string, string> = {}): { method: string; path: string } {
  const [method, template] = (ALL_ENDPOINTS[key] as string).split(' ') as [string, string];
  const path = template.replace(/:([A-Za-z]+)/g, (_, name: string) => {
    const v = params[name];
    if (v === undefined || v === '') throw new ApiError('invalid_request', 0);
    return encodeURIComponent(v);
  });
  return { method, path };
}

function buildQuery(query: Query | undefined): string {
  if (!query) return '';
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (!(QUERY_KEYS as readonly string[]).includes(k)) throw new ApiError('invalid_request', 0);
    if (v === undefined || v === '' || v === false) continue;
    sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

function check<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const r = schema.safeParse(value);
  if (!r.success) throw new ApiError('invalid_request', 0);
  return r.data;
}

export interface ApiOptions {
  /** Basisadresse des Servers ohne `/api/v1`, z. B. `https://community.example` (leer = gleiche Herkunft). */
  serverUrl: string;
  fetch?: typeof fetch;
}

interface RequestOptions<T extends z.ZodType | null> {
  params?: Record<string, string>;
  query?: Query;
  /** Prüft (und normalisiert) die Abfrage vor dem Senden. */
  querySchema?: z.ZodType;
  body?: unknown;
  /** Prüft den Körper vor dem Senden (Vertragsschema); ungültig → `invalid_request`, nichts wird gesendet. */
  bodySchema?: z.ZodType;
  schema: T;
}

export function createApi(opts: ApiOptions) {
  const base = opts.serverUrl.replace(/\/+$/, '') + API_PREFIX;
  const doFetch = opts.fetch ?? ((...a: Parameters<typeof fetch>) => globalThis.fetch(...a));

  async function call<T extends z.ZodType | null>(key: EndpointKey, o: RequestOptions<T>): Promise<T extends z.ZodType ? z.infer<T> : void> {
    const { method, path } = endpointPath(key, o.params);
    const query = o.querySchema ? (check(o.querySchema, o.query) as Query) : o.query;
    const body = o.bodySchema ? check(o.bodySchema, o.body) : o.body;
    const url = base + path + buildQuery(query);
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (method !== 'GET') headers[CLIENT_HEADER] = CLIENT_HEADER_VALUE;
    const init: RequestInit = { method, headers, credentials: 'include', cache: 'no-store', referrerPolicy: 'no-referrer' };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    let res: Response;
    try {
      res = await doFetch(url, init);
    } catch {
      throw new ApiError('network', 0);
    }
    if (!res.ok) {
      let code = statusCode(res.status);
      let message: string | undefined;
      try {
        const err = ErrorSchema.safeParse(await res.json());
        if (err.success) {
          code = err.data.error;
          message = err.data.message?.slice(0, 300);
        }
      } catch {
        /* kein JSON – Code aus dem Status */
      }
      throw new ApiError(code, res.status, message);
    }
    if (o.schema === null) return undefined as never;
    let json: unknown;
    try {
      json = res.status === 204 ? null : await res.json();
    } catch {
      throw new ApiError('invalid_response', res.status);
    }
    const parsed = o.schema.safeParse(json);
    if (!parsed.success) throw new ApiError('invalid_response', res.status);
    return parsed.data as never;
  }

  const page = (p?: number) => (p && p > 1 ? { page: p } : {});

  return {
    serverUrl: opts.serverUrl,
    /** Adresse des Ereignisstroms (Server-Sent Events). */
    eventsUrl: () => base + endpointPath('events').path,

    // ---------------------------------------------------------------------------------------------- Konto --
    health: () => call('health', { schema: HealthSchema }),
    prelogin: (pseudonym: string) => call('prelogin', { body: { pseudonym }, bodySchema: PreloginRequestSchema, schema: PreloginResponseSchema }),
    register: (req: z.input<typeof RegisterRequestSchema>) => call('register', { body: req, bodySchema: RegisterRequestSchema, schema: z.unknown() }).then(maybeMe),
    login: (req: z.input<typeof LoginRequestSchema>) => call('login', { body: req, bodySchema: LoginRequestSchema, schema: z.unknown() }).then(maybeMe),
    logout: () => call('logout', { body: {}, schema: null }),
    me: () => call('me', { schema: MeSchema }),
    updateMe: (req: z.input<typeof UpdateMeRequestSchema>) => call('updateMe', { body: req, bodySchema: UpdateMeRequestSchema, schema: z.unknown() }).then(maybeMe),
    changePassword: (req: z.input<typeof ChangePasswordRequestSchema>) => call('changePassword', { body: req, bodySchema: ChangePasswordRequestSchema, schema: null }),
    exportMe: () => call('exportMe', { schema: ExportSchema }),
    deleteMe: (req: z.input<typeof DeleteMeRequestSchema>) => call('deleteMe', { body: req, bodySchema: DeleteMeRequestSchema, schema: null }),
    // Passwort vergessen: Wiederherstellungsschlüssel prüfen, Passwort neu setzen; Wiederherstellungsschlüssel erneuern
    recover: (req: z.input<typeof RecoverRequestSchema>) => call('recover', { body: req, bodySchema: RecoverRequestSchema, schema: RecoverResponseSchema }),
    recoverReset: (req: z.input<typeof RecoverResetRequestSchema>) => call('recoverReset', { body: req, bodySchema: RecoverResetRequestSchema, schema: z.unknown() }).then(maybeMe),
    setRecovery: (req: z.input<typeof SetRecoveryRequestSchema>) => call('setRecovery', { body: req, bodySchema: SetRecoveryRequestSchema, schema: z.unknown() }).then(maybeMe),
    user: (pseudonym: string) => call('user', { params: { pseudonym }, schema: UserProfileSchema }),
    peerKey: (id: string) => call('peerKey', { params: { id }, schema: PeerKeySchema }),
    blocks: () => call('blocks', { schema: BlockList }),
    block: (userId: string) => call('block', { params: { userId }, body: {}, schema: null }),
    unblock: (userId: string) => call('unblock', { params: { userId }, schema: null }),

    // ------------------------------------------------------------------------------------- Modellkarten --
    cards: (q: { owner?: string; sort?: 'new' | 'length' | 'circumference'; page?: number } = {}) =>
      call('cards', { query: { ...(q.owner ? { owner: q.owner } : {}), ...(q.sort && q.sort !== 'new' ? { sort: q.sort } : {}), ...page(q.page) }, schema: CardPage }),
    card: (id: string) => call('card', { params: { id }, schema: CardSchema }),
    createCard: (input: z.input<typeof CardInputSchema>) => call('createCard', { body: input, bodySchema: CardInputSchema, schema: CardSchema }),
    updateCard: (id: string, patch: { title?: string; visibility?: z.infer<typeof VisibilitySchema>; ranked?: boolean; publishConsent: true }) =>
      call('updateCard', { params: { id }, body: patch, bodySchema: CardPatchSchema, schema: CardSchema }),
    deleteCard: (id: string) => call('deleteCard', { params: { id }, schema: null }),
    rankings: (q: RankingQuery) => call('rankings', { query: q, querySchema: RankingQuerySchema, schema: RankingPage }),

    // -------------------------------------------------------------------------------------------- Forum --
    categories: () => call('categories', { schema: CategoryList }),
    threads: (q: { categoryId?: string; groupId?: string; q?: string; page?: number }) =>
      call('threads', { query: { categoryId: q.categoryId, groupId: q.groupId, q: q.q?.trim().slice(0, 80), ...page(q.page) }, schema: ThreadPage }),
    createThread: (input: z.input<typeof ThreadInputSchema>) => call('createThread', { body: input, bodySchema: ThreadInputSchema, schema: CreatedThreadSchema }),
    thread: (id: string, p?: number) => call('thread', { params: { id }, query: page(p), schema: ThreadDetailSchema }),
    reply: (id: string, input: z.input<typeof PostInputSchema>) => call('reply', { params: { id }, body: input, bodySchema: PostInputSchema, schema: PostSchema }),
    editPost: (id: string, input: z.input<typeof PostInputSchema>) => call('editPost', { params: { id }, body: input, bodySchema: PostInputSchema, schema: PostSchema }),
    deletePost: (id: string) => call('deletePost', { params: { id }, schema: null }),

    // ------------------------------------------------------------------------------------ Gruppen / Chat --
    groups: (q: { q?: string; mine?: boolean; page?: number } = {}) => call('groups', { query: { q: q.q?.trim().slice(0, 60), mine: q.mine ? 1 : undefined, ...page(q.page) }, schema: GroupPage }),
    createGroup: (input: z.input<typeof GroupInputSchema>) => call('createGroup', { body: input, bodySchema: GroupInputSchema, schema: GroupSchema }),
    group: (id: string) => call('group', { params: { id }, schema: GroupDetailSchema }),
    joinGroup: (id: string, inviteCode?: string) => call('joinGroup', { params: { id }, body: inviteCode ? { inviteCode } : {}, bodySchema: JoinGroupRequestSchema, schema: null }),
    leaveGroup: (id: string) => call('leaveGroup', { params: { id }, body: {}, schema: null }),
    groupInvite: (id: string) => call('groupInvite', { params: { id }, body: {}, schema: InviteSchema }),
    removeMember: (id: string, userId: string) => call('removeMember', { params: { id, userId }, schema: null }),
    /** Neueste Nachrichten bzw. ältere vor `before` (Nachrichten-ID); aufsteigend sortiert. */
    chat: (id: string, cursor: { before?: string } = {}) => call('chat', { params: { id }, query: { before: cursor.before }, schema: ChatPage }),
    postChat: (id: string, body: string) => call('postChat', { params: { id }, body: { body }, bodySchema: ChatMessageInputSchema, schema: ChatMessageSchema }),

    // ------------------------------------------------------------------------- Direktnachrichten (E2E) --
    conversations: () => call('conversations', { schema: ConversationList }),
    messages: (peerId: string, cursor: { before?: string } = {}) => call('messages', { params: { peerId }, query: { before: cursor.before }, schema: DirectMessagePage }),
    sendMessage: (input: z.input<typeof DirectMessageInputSchema>) => call('sendMessage', { body: input, bodySchema: DirectMessageInputSchema, schema: DirectMessageSchema }),
    markRead: (peerId: string) => call('markRead', { params: { peerId }, body: {}, schema: null }),

    // ------------------------------------------------------------------------------- Melden / Moderation --
    report: (input: z.input<typeof ReportInputSchema>) => call('report', { body: input, bodySchema: ReportInputSchema, schema: null }),
    modReports: (q: { status?: 'open' | 'actioned' | 'dismissed'; page?: number } = {}) => call('modReports', { query: { status: q.status, ...page(q.page) }, schema: ReportPage }),
    resolveReport: (id: string, input: z.input<typeof ResolveReportSchema>) => call('resolveReport', { params: { id }, body: input, bodySchema: ResolveReportSchema, schema: null }),
    modThread: (id: string, input: z.input<typeof ModerateContentSchema>) => call('modThread', { params: { id }, body: input, bodySchema: ModerateContentSchema, schema: null }),
    modPost: (id: string, input: z.input<typeof ModerateContentSchema>) => call('modPost', { params: { id }, body: input, bodySchema: ModerateContentSchema, schema: null }),
    modChat: (id: string, input: z.input<typeof ModerateContentSchema>) => call('modChat', { params: { id }, body: input, bodySchema: ModerateContentSchema, schema: null }),
    modCard: (id: string, input: z.input<typeof ModerateContentSchema>) => call('modCard', { params: { id }, body: input, bodySchema: ModerateContentSchema, schema: null }),
    modUser: (id: string, input: z.input<typeof ModerateUserSchema>) => call('modUser', { params: { id }, body: input, bodySchema: ModerateUserSchema, schema: null }),
    audit: (p?: number) => call('audit', { query: page(p), schema: AuditPage }),

    // ------------------------------------------------------------------------------- Online-Wettbewerbe --
    competitions: (p?: number) => call('competitions', { query: page(p), schema: CompetitionPage }),
    createCompetition: (input: z.input<typeof OnlineCompetitionInputSchema>) =>
      call('createCompetition', { body: input, bodySchema: OnlineCompetitionInputSchema, schema: OnlineCompetitionSchema }),
    /** `inviteCode` nur bei Wettbewerben mit Sichtbarkeit „invite“ (Einsicht vor der Teilnahme). */
    competition: (id: string, inviteCode?: string) => call('competition', { params: { id }, query: { inviteCode }, schema: OnlineCompetitionDetailSchema }),
    competitionInvite: (id: string) => call('competitionInvite', { params: { id }, body: {}, schema: InviteSchema }),
    enter: (id: string, input: z.input<typeof OnlineEntryInputSchema>) => call('enter', { params: { id }, body: input, bodySchema: OnlineEntryInputSchema, schema: null }),
    withdraw: (id: string) => call('withdraw', { params: { id }, schema: null }),
    closeCompetition: (id: string) => call('closeCompetition', { params: { id }, body: {}, schema: null }),

    // --------------------------------------------------------- Altersbestätigung und Verifizierung (ADR-0019) --
    /** Startet die Altersbestätigung beim Anbieter; die App leitet danach auf `url` weiter. */
    ageStart: () => call('ageStart', { body: {}, schema: AgeStartResponseSchema }),
    verificationKeys: (kind?: MeasurementKind, evidence?: VerificationEvidence) =>
      call('verificationKeys', { schema: ModeratorKeyListSchema, ...(kind ? { query: { kind, ...(evidence ? { evidence } : {}) } } : {}) }),
    verificationMine: () => call('verificationMine', { schema: MyVerificationsSchema }),
    verificationSubmit: (input: z.input<typeof VerificationSubmitSchema>) =>
      call('verificationSubmit', { body: input, bodySchema: VerificationSubmitSchema, schema: VerificationSubmissionSchema }),
    verificationWithdraw: (id: string) => call('verificationWithdraw', { params: { id }, schema: VerificationSubmissionSchema }),
    modVerifications: (p?: number) => call('modVerifications', { query: page(p), schema: ModVerificationPage }),
    modVerification: (id: string) => call('modVerification', { params: { id }, schema: ModVerificationDetailSchema }),
    modVerificationDecide: (id: string, input: z.input<typeof VerificationDecisionSchema>) =>
      call('modVerificationDecide', { params: { id }, body: input, bodySchema: VerificationDecisionSchema, schema: VerificationDecisionResultSchema }),
  };
}

export type Api = ReturnType<typeof createApi>;

type RankingQueryFull = z.infer<typeof RankingQuerySchema>;
export type RankingQuery = Pick<RankingQueryFull, 'metric'> & Partial<Omit<RankingQueryFull, 'metric'>>;

/** Änderbare Felder einer Karte (`PATCH /cards/:id`); jede Änderung erfordert erneut die ausdrückliche Bestätigung. */
export const CardPatchSchema = z
  .object({ title: z.string().trim().min(1).max(60).optional(), visibility: VisibilitySchema.optional(), ranked: z.boolean().optional(), publishConsent: z.literal(true) })
  .strict();

function maybeMe(v: unknown): Me | null {
  const r = MaybeMeSchema.safeParse(v);
  return r.success ? r.data : null;
}
