import "server-only";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

/**
 * SQLite storage using Node's built-in driver (no extra dependency).
 * The file lives at DATABASE_PATH (default: ./data/guessmoji.db, git-ignored).
 */

const SCHEMA = `
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id             TEXT PRIMARY KEY,
    email          TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash  TEXT NOT NULL,
    email_verified INTEGER NOT NULL DEFAULT 0,
    failed_login_count INTEGER NOT NULL DEFAULT 0,
    locked_until   INTEGER,
    created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE TABLE IF NOT EXISTS email_verification_tokens (
    token_hash TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL,
    used_at    INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_evt_user ON email_verification_tokens(user_id);

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

  CREATE TABLE IF NOT EXISTS password_reset_tokens (
    token_hash TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL,
    used_at    INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_prt_user ON password_reset_tokens(user_id);

  -- One row per puzzle a player has solved. The primary key makes duplicate points impossible.
  CREATE TABLE IF NOT EXISTS puzzle_completions (
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    puzzle_id    TEXT NOT NULL,
    category     TEXT NOT NULL,
    points       INTEGER NOT NULL,
    completed_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, puzzle_id)
  );

  -- One row per puzzle whose answer a player chose to reveal. A revealed puzzle can no longer
  -- earn points; refreshing its category deletes the row (see resetCategory).
  CREATE TABLE IF NOT EXISTS puzzle_reveals (
    user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    puzzle_id   TEXT NOT NULL,
    category    TEXT NOT NULL,
    revealed_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, puzzle_id)
  );

  -- Per-player, per-category state that survives a category refresh. The shuffle seed sets the
  -- puzzle order inside each difficulty level; no row means the original order (never refreshed).
  CREATE TABLE IF NOT EXISTS category_state (
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category     TEXT NOT NULL,
    shuffle_seed INTEGER NOT NULL,
    refreshed_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, category)
  );
`;

// Cache on globalThis so dev-mode hot reloads don't open a new handle each time.
const globalForDb = globalThis as unknown as { guessmojiDb?: DatabaseSync };

export function getDb(): DatabaseSync {
  if (globalForDb.guessmojiDb) return globalForDb.guessmojiDb;

  const file = process.env.DATABASE_PATH || path.join(process.cwd(), "data", "guessmoji.db");
  if (file !== ":memory:") {
    fs.mkdirSync(path.dirname(file), { recursive: true });
  }
  // Wait up to 5 s for a lock instead of failing at once: in the cloud, Litestream briefly
  // locks the file while it copies changes to backup storage.
  const db = new DatabaseSync(file, { timeout: 5000 });
  if (file !== ":memory:") db.exec("PRAGMA journal_mode = WAL;");
  db.exec(SCHEMA);
  migrate(db);
  globalForDb.guessmojiDb = db;
  return db;
}

/** Test helper: close and forget the current connection. */
export function closeDb() {
  globalForDb.guessmojiDb?.close();
  globalForDb.guessmojiDb = undefined;
}

/** Run fn inside a transaction, rolling back if it throws. */
export function transaction<T>(fn: (db: DatabaseSync) => T): T {
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn(db);
    db.exec("COMMIT");
    return result;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

/** Adds columns introduced after a database file was first created. */
function migrate(db: DatabaseSync) {
  const columns = new Set(
    (db.prepare("PRAGMA table_info(users)").all() as { name: string }[]).map((c) => c.name),
  );
  if (!columns.has("failed_login_count")) {
    db.exec("ALTER TABLE users ADD COLUMN failed_login_count INTEGER NOT NULL DEFAULT 0");
  }
  if (!columns.has("locked_until")) {
    db.exec("ALTER TABLE users ADD COLUMN locked_until INTEGER");
  }
}
