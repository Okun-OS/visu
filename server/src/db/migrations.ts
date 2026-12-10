/**
 * Schema-Migrationen (SQLite). Reihenfolge ist verbindlich; jede Migration läuft genau einmal (PRAGMA user_version).
 * Zeitstempel sind ISO-8601-Texte in UTC (`toISOString`), lexikografisch sortierbar. Wahrheitswerte als 0/1.
 * Messwerte stehen ausschließlich in `cards.content`/Kennzahlspalten, `competition_entries.value` sowie
 * `verification_submissions`/`value_verifications` (ADR-0019) – nie in Protokollen, URLs oder dem Audit-Log.
 * `vaults` (ADR-0020) enthält Messwerte nur Ende-zu-Ende-verschlüsselt (der Server kann sie nicht lesen).
 */
export const MIGRATIONS: string[] = [
  `
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    pseudonym TEXT NOT NULL,
    pseudonym_key TEXT NOT NULL UNIQUE,
    role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'moderator', 'admin')),
    auth_hash TEXT NOT NULL,
    auth_salt TEXT NOT NULL,
    enc_salt TEXT NOT NULL,
    public_key TEXT NOT NULL,
    sealed_key TEXT NOT NULL,
    bio TEXT NOT NULL DEFAULT '',
    profile_visibility TEXT NOT NULL DEFAULT 'members' CHECK (profile_visibility IN ('public', 'members', 'private')),
    premium_until TEXT,
    suspended_until TEXT,
    age_verification TEXT NOT NULL CHECK (age_verification IN ('self', 'external')),
    age_verification_ref TEXT,
    consents_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );
  CREATE INDEX sessions_user ON sessions(user_id);

  CREATE TABLE blocks (
    blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    PRIMARY KEY (blocker_id, blocked_id)
  );
  CREATE INDEX blocks_blocked ON blocks(blocked_id);

  CREATE TABLE cards (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    visibility TEXT NOT NULL CHECK (visibility IN ('public', 'members', 'private')),
    ranked INTEGER NOT NULL,
    state TEXT NOT NULL,
    length_reference TEXT NOT NULL,
    provenance TEXT NOT NULL,
    m_length REAL NOT NULL,
    m_circ_mid REAL,
    m_volume REAL,
    m_height_ratio REAL,
    hidden INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX cards_owner ON cards(owner_id);
  CREATE INDEX cards_ranked ON cards(ranked, state, length_reference);

  CREATE TABLE forum_categories (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    position INTEGER NOT NULL
  );

  CREATE TABLE groups (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    visibility TEXT NOT NULL CHECK (visibility IN ('public', 'private')),
    owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    hidden INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE group_members (
    group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('owner', 'member')),
    joined_at TEXT NOT NULL,
    PRIMARY KEY (group_id, user_id)
  );
  CREATE INDEX group_members_user ON group_members(user_id);

  CREATE TABLE group_invites (
    code TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    max_uses INTEGER NOT NULL,
    uses INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE threads (
    id TEXT PRIMARY KEY,
    category_id TEXT REFERENCES forum_categories(id),
    group_id TEXT REFERENCES groups(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    author_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    last_post_at TEXT NOT NULL,
    locked INTEGER NOT NULL DEFAULT 0,
    pinned INTEGER NOT NULL DEFAULT 0,
    hidden INTEGER NOT NULL DEFAULT 0,
    CHECK ((category_id IS NULL) <> (group_id IS NULL))
  );
  CREATE INDEX threads_category ON threads(category_id, pinned, last_post_at);
  CREATE INDEX threads_group ON threads(group_id, pinned, last_post_at);

  CREATE TABLE posts (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL UNIQUE,
    thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
    author_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    body TEXT NOT NULL,
    card_id TEXT REFERENCES cards(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    edited_at TEXT,
    hidden INTEGER NOT NULL DEFAULT 0,
    deleted INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX posts_thread ON posts(thread_id, seq);
  CREATE INDEX posts_author ON posts(author_id);

  CREATE TABLE chat_messages (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL UNIQUE,
    group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    author_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL,
    hidden INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX chat_group ON chat_messages(group_id, seq);

  CREATE TABLE direct_messages (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL UNIQUE,
    sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recipient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    iv TEXT NOT NULL,
    ct TEXT NOT NULL,
    created_at TEXT NOT NULL,
    read_at TEXT
  );
  CREATE INDEX dm_pair ON direct_messages(sender_id, recipient_id, seq);
  CREATE INDEX dm_recipient ON direct_messages(recipient_id, read_at);

  CREATE TABLE notifications (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL UNIQUE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    ref TEXT NOT NULL,
    created_at TEXT NOT NULL,
    read_at TEXT
  );
  CREATE INDEX notifications_user ON notifications(user_id, read_at);

  CREATE TABLE reports (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL UNIQUE,
    reporter_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    target_type TEXT NOT NULL,
    target_id TEXT NOT NULL,
    target_owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    reason TEXT NOT NULL,
    details TEXT NOT NULL,
    excerpt TEXT,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'actioned', 'dismissed')),
    created_at TEXT NOT NULL,
    resolved_at TEXT,
    resolved_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    note TEXT
  );
  CREATE UNIQUE INDEX reports_open_once ON reports(reporter_id, target_type, target_id) WHERE status = 'open';
  CREATE INDEX reports_status ON reports(status, seq);

  CREATE TABLE audit_log (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL UNIQUE,
    actor_id TEXT,
    action TEXT NOT NULL,
    target TEXT NOT NULL,
    note TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE competitions (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    group_id TEXT REFERENCES groups(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    metric TEXT NOT NULL,
    direction TEXT NOT NULL,
    format TEXT NOT NULL,
    tie_policy TEXT NOT NULL,
    protocol TEXT NOT NULL,
    visibility TEXT NOT NULL CHECK (visibility IN ('public', 'group', 'invite')),
    participant_limit INTEGER NOT NULL,
    start_at TEXT NOT NULL,
    end_at TEXT NOT NULL,
    closed_at TEXT,
    hidden INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE competition_invites (
    code TEXT PRIMARY KEY,
    competition_id TEXT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    revoked_at TEXT
  );

  CREATE TABLE competition_entries (
    id TEXT PRIMARY KEY,
    competition_id TEXT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    value REAL NOT NULL,
    protocol TEXT NOT NULL,
    invite_code TEXT,
    consent_at TEXT NOT NULL,
    submitted_at TEXT NOT NULL,
    withdrawn_at TEXT
  );
  CREATE UNIQUE INDEX entries_one_active ON competition_entries(competition_id, user_id) WHERE withdrawn_at IS NULL;

  INSERT INTO forum_categories (id, slug, position) VALUES
    ('cat-general', 'general', 1),
    ('cat-measuring', 'measuring', 2),
    ('cat-comparisons', 'comparisons', 3),
    ('cat-competitions', 'competitions', 4),
    ('cat-app', 'app', 5),
    ('cat-feedback', 'feedback', 6);
  `,
  // 2 – Altersbestätigung über einen Anbieter und Verifizierung von Messwerten (ADR-0019).
  // Gespeichert wird nur, DASS und WANN das Alter bestätigt wurde und bei welchem Anbieter (Host) – kein Geburtsdatum,
  // kein Name, keine Dokumentdaten. Fotos liegen nur als Chiffretext vor und werden mit der Entscheidung gelöscht.
  `
  ALTER TABLE users ADD COLUMN age_verified_at TEXT;
  ALTER TABLE users ADD COLUMN age_method TEXT;
  -- Nachweise eines Altersverifikationsdienstes bei der Registrierung zählen als echte Bestätigung
  UPDATE users SET age_verified_at = created_at, age_method = 'external' WHERE age_verification = 'external';

  -- Laufende Anbieter-Abläufe (höchstens 10 Minuten; einmalig verwendbar)
  CREATE TABLE age_flows (
    state_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    binding_hash TEXT NOT NULL,
    data TEXT NOT NULL,
    redirect_uri TEXT NOT NULL,
    return_to TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );
  CREATE INDEX age_flows_user ON age_flows(user_id);

  CREATE TABLE verification_submissions (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('bodyHeight', 'penisLength', 'penisGirth')),
    value_mm REAL NOT NULL,
    protocol TEXT,
    measurement TEXT,
    iv TEXT,
    ct BLOB,
    status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'expired', 'withdrawn')),
    reason TEXT,
    decided_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    decided_at TEXT,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    -- Foto (Chiffretext) und Messpunkte nur solange offen
    CHECK (status = 'pending' OR (ct IS NULL AND iv IS NULL AND measurement IS NULL))
  );
  CREATE INDEX verification_owner ON verification_submissions(owner_id, status);
  CREATE INDEX verification_pending ON verification_submissions(status, created_at);

  -- Je Moderationsperson verpackter Inhaltsschlüssel (Einmal-ECDH-Schlüssel, IV, Chiffretext)
  CREATE TABLE verification_keys (
    submission_id TEXT NOT NULL REFERENCES verification_submissions(id) ON DELETE CASCADE,
    moderator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    epk TEXT NOT NULL,
    iv TEXT NOT NULL,
    wrapped TEXT NOT NULL,
    PRIMARY KEY (submission_id, moderator_id)
  );
  CREATE INDEX verification_keys_moderator ON verification_keys(moderator_id);

  -- Bestätigte Werte: je Konto und Art der jüngste
  CREATE TABLE value_verifications (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('bodyHeight', 'penisLength', 'penisGirth')),
    value_mm REAL NOT NULL,
    protocol TEXT,
    submission_id TEXT,
    verified_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    verified_by_pseudonym TEXT NOT NULL,
    verified_at TEXT NOT NULL,
    PRIMARY KEY (user_id, kind)
  );
  `,
  // 3 – Verschlüsselter Datentresor je Konto (ADR-0020). Nur Chiffretext und Metadaten (Größe, Version, Zeitstempel);
  // Schlüsselfächer sind verpackt (für den öffentlichen Kontoschlüssel bzw. mit dem Wiederherstellungsschlüssel).
  // `IF NOT EXISTS`: unabhängig von der Reihenfolge paralleler Migrationen.
  `
  CREATE TABLE IF NOT EXISTS vaults (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    version INTEGER NOT NULL CHECK (version >= 1),
    key_account TEXT NOT NULL,
    key_recovery TEXT,
    iv TEXT NOT NULL,
    ct BLOB NOT NULL,
    size INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    keys_updated_at TEXT NOT NULL
  );
  `,
  // 4 – Kontomodus: Wiederherstellung ohne E-Mail
  `
  -- Kontomodus: Wiederherstellung ohne E-Mail. Gespeichert werden nur scrypt(recoveryAuth) und der mit dem
  -- Wiederherstellungsschlüssel versiegelte private Schlüssel (Chiffretext) – nie der Schlüssel selbst.
  ALTER TABLE users ADD COLUMN recovery_hash TEXT;
  ALTER TABLE users ADD COLUMN recovery_sealed_key TEXT;
  ALTER TABLE users ADD COLUMN recovery_set_at TEXT;
  `,
  // 5 – Selbstauskunft mit Geburtsdatum
  `
  -- Selbstauskunft mit Geburtsdatum: Kennung der versicherten Textfassung (kein Geburtsdatum)
  ALTER TABLE users ADD COLUMN age_declaration TEXT;
  `,
  // 6 – Umriss-Prüfung der Penislänge (ADR-0019, Ergänzung 0.17.0): Was die Moderation gesehen hat – das Foto oder nur
  // ein auf dem Gerät erzeugtes Umrissbild. Bestehende Einträge waren Fotos.
  `
  ALTER TABLE verification_submissions ADD COLUMN evidence TEXT NOT NULL DEFAULT 'photo' CHECK (evidence IN ('photo', 'silhouette'));
  ALTER TABLE value_verifications ADD COLUMN evidence TEXT NOT NULL DEFAULT 'photo' CHECK (evidence IN ('photo', 'silhouette'));
  `,
];
