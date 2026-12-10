/**
 * Antwortformen der API, soweit der ursprüngliche Vertrag (`domain/online/contract.ts`) sie offen ließ.
 *
 * Abgeglichen mit den additiven Ergänzungen der Server-Implementierung (Seiten `{ items, page, pageSize, total }`,
 * Cursor-Seiten `{ items, hasMore }`, flache Detailantworten). Elemente (Karte, Beitrag, Gruppe, Nachricht …)
 * werden streng mit den Vertragsschemas geprüft; nur die Hüllen sind tolerant (Array oder `{ items, … }`,
 * eingebettet oder flach). Unbekannte Felder werden verworfen.
 */
import { z } from 'zod';
import {
  AgeModeSchema,
  AuditEntrySchema,
  CardSchema,
  ChatMessageSchema,
  ConversationSchema,
  DirectMessageSchema,
  ForumCategorySchema,
  GroupSchema,
  MeSchema,
  ModVerificationItemSchema,
  OnlineCompetitionInputSchema,
  PostSchema,
  RankingRowSchema,
  ReportSchema,
  ThreadSchema,
  UserSummarySchema,
} from '@/domain/online/contract';
import { CompetitionFormatSchema, CompetitionMetricSchema, TiePolicySchema } from '@/domain/competition/competition';

export interface Page<T> {
  items: T[];
  page: number;
  hasMore: boolean;
  total: number | null;
}

const PageMeta = {
  page: z.number().int().optional(),
  pageSize: z.number().int().optional(),
  hasMore: z.boolean().optional(),
  total: z.number().int().nullable().optional(),
};

function hasMoreOf(v: { items: unknown[]; page?: number | undefined; pageSize?: number | undefined; hasMore?: boolean | undefined; total?: number | null | undefined }): boolean {
  if (typeof v.hasMore === 'boolean') return v.hasMore;
  if (typeof v.total === 'number' && typeof v.page === 'number' && typeof v.pageSize === 'number') return v.page * v.pageSize < v.total;
  return v.items.length >= (v.pageSize ?? 20);
}

/**
 * Liste: Array, `{ items, page, pageSize, total }` (seitenweise) oder `{ items, hasMore }` (Cursor).
 * `hasMore` wird aus `total` berechnet, falls nicht angegeben.
 */
export function pageOf<T extends z.ZodType>(item: T) {
  const envelope = z.object({ items: z.array(item), ...PageMeta });
  return z.union([z.array(item).transform((items) => ({ items })), envelope]).transform(
    (v): Page<z.infer<T>> => ({
      items: v.items,
      page: 'page' in v && typeof v.page === 'number' ? v.page : 1,
      hasMore: hasMoreOf(v),
      total: 'total' in v && typeof v.total === 'number' ? v.total : null,
    }),
  );
}

/** `GET /health`: Erreichbarkeit und Modus der Altersverifikation. */
export const HealthSchema = z.object({
  ok: z.boolean().optional(),
  version: z.string().max(40).optional(),
  ageVerification: AgeModeSchema,
  /** `code` = geschlossene Beta (Registrierung nur mit Einladungscode). */
  registration: z.enum(['open', 'code']).optional(),
  /** Anbieter-Ablauf (ADR-0019): Altersbestätigung für die ganze Community (`all`) oder nur für die Foto-Verifizierung. */
  ageGate: z.enum(['all', 'verification']).optional(),
  /** Foto-Verifizierung durch die Moderation eingeschaltet. */
  verification: z.boolean().optional(),
  /** Kontomodus: ohne Anmeldung nur „Modell bauen“, alles andere nach Anmeldung. */
  accountRequired: z.boolean().optional(),
});
export type Health = z.infer<typeof HealthSchema>;

/** Login/Registrierung/Profiländerung: Kontoangaben (falls geliefert, sonst folgt `GET /me`). */
export const MaybeMeSchema = z.union([MeSchema, z.object({ me: MeSchema }).transform((v) => v.me)]);

/** `GET /users/:pseudonym`: öffentliches Profil. Karten kommen über `GET /cards?owner=…`. */
export const UserProfileSchema = z.object({
  user: UserSummarySchema,
  bio: z.string().default(''),
  createdAt: z.string().optional(),
  cardCount: z.number().int().optional(),
});
export type UserProfile = z.infer<typeof UserProfileSchema>;

/** `GET /blocks`: `{ items: [{ user, createdAt }] }` (oder direkt Kontoangaben) → Kontoangaben. */
const BlockEntry = z.union([z.object({ user: UserSummarySchema, createdAt: z.string().optional() }).transform((b) => b.user), UserSummarySchema]);
export const BlockList = pageOf(BlockEntry);

/** `GET /forum/threads/:id`: Thema mit einer Seite Beiträge. */
export const ThreadDetailSchema = z.object({ thread: ThreadSchema, posts: z.array(PostSchema), ...PageMeta }).transform((v) => ({
  thread: v.thread,
  posts: v.posts,
  page: v.page ?? 1,
  hasMore: hasMoreOf({ ...v, items: v.posts }),
}));
export type ThreadDetail = z.infer<typeof ThreadDetailSchema>;

/** `POST /forum/threads`: neues Thema (direkt oder als `{ thread }`). */
export const CreatedThreadSchema = z.union([ThreadSchema, z.object({ thread: ThreadSchema }).transform((v) => v.thread)]);

export const GroupMemberSchema = z.object({
  user: UserSummarySchema,
  role: z.enum(['owner', 'member']),
  joinedAt: z.string().optional(),
});
export type GroupMember = z.infer<typeof GroupMemberSchema>;

/** `GET /groups/:id`: Gruppe (flach mit `members`, `null` für Nicht-Mitglieder) oder `{ group, members }`. */
export const GroupDetailSchema = z.union([
  GroupSchema.extend({ members: z.array(GroupMemberSchema).nullable().optional() }).transform(({ members, ...group }) => ({ group, members: members ?? undefined })),
  z.object({ group: GroupSchema, members: z.array(GroupMemberSchema).nullable().optional() }).transform((v) => ({ group: v.group, members: v.members ?? undefined })),
]);
export type GroupDetail = z.infer<typeof GroupDetailSchema>;

/** Einladungscode (Gruppe oder Wettbewerb). */
export const InviteSchema = z
  .union([z.object({ code: z.string().min(1).max(64), expiresAt: z.string().nullable().optional() }), z.object({ inviteCode: z.string().min(1).max(64) })])
  .transform((v) => ('code' in v ? { code: v.code, expiresAt: v.expiresAt ?? null } : { code: v.inviteCode, expiresAt: null }));

const ProtocolSchema = OnlineCompetitionInputSchema.shape.protocol;

/** Ranglistenzeile eines Online-Wettbewerbs: `{ rank, tied, entry: { user, value, … } }` oder flach. */
export const OnlineRankingRowSchema = z
  .union([
    z.object({
      rank: z.number().int(),
      tied: z.boolean().optional(),
      entry: z.object({ id: z.string().optional(), user: UserSummarySchema, value: z.number(), submittedAt: z.string().optional(), verification: z.enum(['unverified', 'synthetic']).optional() }),
    }),
    z.object({ rank: z.number().int(), tied: z.boolean().optional(), user: UserSummarySchema, value: z.number(), verification: z.enum(['unverified', 'synthetic']).optional() }),
  ])
  .transform((r) => {
    const e = 'entry' in r ? r.entry : r;
    return { rank: r.rank, tied: r.tied ?? false, user: e.user, value: e.value, verification: e.verification ?? ('unverified' as const) };
  });
export type OnlineRankingRow = z.infer<typeof OnlineRankingRowSchema>;

const OnlineCompetitionBase = z.object({
  id: z.string().min(1).max(64),
  title: z.string(),
  description: z.string().default(''),
  metric: CompetitionMetricSchema,
  direction: z.enum(['desc', 'asc']),
  format: CompetitionFormatSchema.default('ranking'),
  tiePolicy: TiePolicySchema.default('shared'),
  protocol: ProtocolSchema,
  visibility: z.enum(['public', 'group', 'invite']),
  groupId: z.string().nullable().optional(),
  participantLimit: z.number().int(),
  startAt: z.string(),
  endAt: z.string(),
  organizer: UserSummarySchema,
  phase: z.string().max(20).optional(),
  status: z.string().max(20).optional(),
  entryCount: z.number().int().optional(),
  myEntry: z.object({ value: z.number() }).nullable().optional(),
  joined: z.boolean().optional(),
  inviteCodes: z.array(z.object({ code: z.string(), revokedAt: z.string().nullable().optional() })).nullable().optional(),
  inviteCode: z.string().max(64).nullable().optional(),
  hidden: z.boolean().optional(),
  createdAt: z.string().optional(),
});

/** Normalisierung: `status` aus `phase`, `joined` aus `myEntry`, aktive Einladungscodes als Liste. */
function normalizeCompetition({ phase, status, myEntry, joined, inviteCodes, inviteCode, ...c }: z.infer<typeof OnlineCompetitionBase>) {
  return {
    ...c,
    status: phase ?? status ?? 'open',
    joined: joined ?? (myEntry !== undefined ? myEntry !== null : undefined),
    myValue: myEntry?.value ?? null,
    inviteCodes: [...(inviteCodes ?? []).filter((i) => !i.revokedAt).map((i) => i.code), ...(inviteCode ? [inviteCode] : [])],
  };
}

/** Online-Wettbewerb (Antwort), normalisiert. */
export const OnlineCompetitionSchema = OnlineCompetitionBase.transform(normalizeCompetition);
export type OnlineCompetition = z.infer<typeof OnlineCompetitionSchema>;

/** `GET /competitions/:id`: flach mit `ranking` oder `{ competition, ranking }`. */
export const OnlineCompetitionDetailSchema = z.union([
  OnlineCompetitionBase.extend({ ranking: z.array(OnlineRankingRowSchema).default([]) }).transform(({ ranking, ...c }) => ({ competition: normalizeCompetition(c), ranking })),
  z.object({ competition: OnlineCompetitionSchema, ranking: z.array(OnlineRankingRowSchema).default([]) }),
]);
export type OnlineCompetitionDetail = z.infer<typeof OnlineCompetitionDetailSchema>;

/** `GET /me/export`: beliebiges JSON (wird nur als Datei gespeichert). */
export const ExportSchema = z.unknown();

export const CardPage = pageOf(CardSchema);
export const RankingPage = pageOf(RankingRowSchema);
export const ThreadPage = pageOf(ThreadSchema);
export const GroupPage = pageOf(GroupSchema);
export const ChatPage = pageOf(ChatMessageSchema);
export const DirectMessagePage = pageOf(DirectMessageSchema);
export const ConversationList = pageOf(ConversationSchema);
export const CategoryList = pageOf(ForumCategorySchema);
export const ReportPage = pageOf(ReportSchema);
export const AuditPage = pageOf(AuditEntrySchema);
export const CompetitionPage = pageOf(OnlineCompetitionSchema);
export const ModVerificationPage = pageOf(ModVerificationItemSchema);
