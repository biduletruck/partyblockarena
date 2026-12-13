import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config';

export type Lang = 'fr' | 'en';

export interface UserRecord {
  id: string;
  deviceId: string;
  code: string;
  pseudo: string;
  avatar: number;
  lang: Lang;
  createdAt: number;
  lastSeenAt: number;
  bestScore: number;
}

interface UserRow {
  id: string;
  device_id: string;
  code: string;
  pseudo: string;
  avatar: number;
  lang: string;
  created_at: number;
  last_seen_at: number;
  best_score: number;
}

interface MatchRow {
  id: string;
  seed: number;
  p1_id: string;
  p2_id: string;
  started_at: number;
  duration_ms: number;
  ended_at: number | null;
  p1_score: number | null;
  p2_score: number | null;
  winner_id: string | null;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const ANIMALS = [
  'Renard',
  'Panda',
  'Loutre',
  'Koala',
  'Tigre',
  'Hérisson',
  'Pingouin',
  'Dauphin',
  'Faucon',
  'Lynx',
  'Bison',
  'Gecko',
  'Castor',
  'Hibou',
  'Écureuil',
  'Otarie',
];

const ADJECTIVES = [
  'Rapide',
  'Malin',
  'Zen',
  'Vif',
  'Doux',
  'Fier',
  'Astral',
  'Cosmique',
  'Lunaire',
  'Solaire',
];

function toRecord(row: UserRow): UserRecord {
  return {
    id: row.id,
    deviceId: row.device_id,
    code: row.code,
    pseudo: row.pseudo,
    avatar: row.avatar,
    lang: row.lang === 'en' ? 'en' : 'fr',
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
    bestScore: row.best_score,
  };
}

let database: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (database) return database;

  mkdirSync(dirname(config.databasePath), { recursive: true });
  const db = new DatabaseSync(config.databasePath);

  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA busy_timeout = 5000');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id            TEXT PRIMARY KEY,
      device_id     TEXT NOT NULL UNIQUE,
      code          TEXT NOT NULL UNIQUE,
      pseudo        TEXT NOT NULL,
      avatar        INTEGER NOT NULL DEFAULT 0,
      lang          TEXT NOT NULL DEFAULT 'fr',
      created_at    INTEGER NOT NULL,
      last_seen_at  INTEGER NOT NULL,
      best_score    INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS friend_requests (
      from_id    TEXT NOT NULL,
      to_id      TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (from_id, to_id)
    );

    CREATE TABLE IF NOT EXISTS friends (
      user_id    TEXT NOT NULL,
      friend_id  TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, friend_id)
    );

    CREATE TABLE IF NOT EXISTS matches (
      id          TEXT PRIMARY KEY,
      seed        INTEGER NOT NULL,
      p1_id       TEXT NOT NULL,
      p2_id       TEXT NOT NULL,
      started_at  INTEGER NOT NULL,
      duration_ms INTEGER NOT NULL,
      ended_at    INTEGER,
      p1_score    INTEGER,
      p2_score    INTEGER,
      winner_id   TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_users_best ON users (best_score DESC);
    CREATE INDEX IF NOT EXISTS idx_friends_user ON friends (user_id);
  `);

  database = db;
  return db;
}

export function closeDb(): void {
  database?.close();
  database = null;
}

function randomCode(): string {
  const bytes = randomBytes(6);
  let code = '';
  for (let index = 0; index < 6; index++) {
    code += CODE_ALPHABET[bytes[index]! % CODE_ALPHABET.length];
  }
  return code;
}

function randomPseudo(): string {
  const adjective = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)]!;
  const animal = ANIMALS[Math.floor(Math.random() * ANIMALS.length)]!;
  return `${adjective}${animal}`.slice(0, 16);
}

function uniqueCode(db: DatabaseSync): string {
  const exists = db.prepare('SELECT 1 AS hit FROM users WHERE code = ?');
  for (let attempt = 0; attempt < 32; attempt++) {
    const code = randomCode();
    if (!exists.get(code)) return code;
  }
  // Extremely unlikely: fall back to a longer, still human-typable code.
  return `${randomCode()}${randomCode().slice(0, 2)}`;
}

export interface EnsureUserOptions {
  deviceId: string;
  pseudo?: string;
  lang?: Lang;
}

export function ensureUser(options: EnsureUserOptions): UserRecord {
  const db = getDb();
  const now = Date.now();
  const existing = db
    .prepare('SELECT * FROM users WHERE device_id = ?')
    .get(options.deviceId) as unknown as UserRow | undefined;

  if (existing) {
    const nextPseudo = options.pseudo?.trim();
    const nextLang = options.lang;
    if ((nextPseudo && nextPseudo !== existing.pseudo) || (nextLang && nextLang !== existing.lang)) {
      db.prepare('UPDATE users SET pseudo = ?, lang = ?, last_seen_at = ? WHERE id = ?').run(
        nextPseudo && nextPseudo.length >= 3 ? nextPseudo : existing.pseudo,
        nextLang ?? existing.lang,
        now,
        existing.id,
      );
    } else {
      db.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').run(now, existing.id);
    }
    return getUser(existing.id)!;
  }

  const id = randomUUID();
  db.prepare(
    `INSERT INTO users (id, device_id, code, pseudo, avatar, lang, created_at, last_seen_at, best_score)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
  ).run(
    id,
    options.deviceId,
    uniqueCode(db),
    options.pseudo?.trim().slice(0, 16) || randomPseudo(),
    Math.floor(Math.random() * 8),
    options.lang ?? 'fr',
    now,
    now,
  );

  return getUser(id)!;
}

export function getUser(id: string): UserRecord | null {
  const row = getDb().prepare('SELECT * FROM users WHERE id = ?').get(id) as unknown as
    | UserRow
    | undefined;
  return row ? toRecord(row) : null;
}

export function getUserByCode(code: string): UserRecord | null {
  const row = getDb()
    .prepare('SELECT * FROM users WHERE code = ?')
    .get(code.trim().toUpperCase()) as unknown as UserRow | undefined;
  return row ? toRecord(row) : null;
}

export function searchUsers(query: string, excludeId: string, limit = 10): UserRecord[] {
  const term = query.trim();
  if (!term) return [];
  const rows = getDb()
    .prepare(
      `SELECT * FROM users
       WHERE id <> ? AND (code = ? OR pseudo LIKE ?)
       ORDER BY last_seen_at DESC
       LIMIT ?`,
    )
    .all(excludeId, term.toUpperCase(), `${term}%`, limit) as unknown as UserRow[];
  return rows.map(toRecord);
}

export interface UserPatch {
  pseudo?: string;
  avatar?: number;
  lang?: Lang;
}

export function updateUser(id: string, patch: UserPatch): UserRecord | null {
  const current = getUser(id);
  if (!current) return null;

  const pseudo = patch.pseudo?.trim().slice(0, 16) || current.pseudo;
  const avatar =
    typeof patch.avatar === 'number' ? Math.max(0, Math.min(7, Math.trunc(patch.avatar))) : current.avatar;
  const lang = patch.lang ?? current.lang;

  getDb()
    .prepare('UPDATE users SET pseudo = ?, avatar = ?, lang = ? WHERE id = ?')
    .run(pseudo, avatar, lang, id);

  return getUser(id);
}

export function touchUser(id: string): void {
  getDb().prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').run(Date.now(), id);
}

export function recordBestScore(id: string, score: number): number {
  const db = getDb();
  const current = getUser(id);
  if (!current) return 0;
  if (score > current.bestScore) {
    db.prepare('UPDATE users SET best_score = ? WHERE id = ?').run(Math.trunc(score), id);
    return Math.trunc(score);
  }
  return current.bestScore;
}

export function topPlayers(limit = 20): UserRecord[] {
  const rows = getDb()
    .prepare('SELECT * FROM users WHERE best_score > 0 ORDER BY best_score DESC, last_seen_at ASC LIMIT ?')
    .all(limit) as unknown as UserRow[];
  return rows.map(toRecord);
}

export function playerRank(userId: string): { rank: number | null; bestScore: number } | null {
  const user = getUser(userId);
  if (!user) return null;
  if (user.bestScore <= 0) return { rank: null, bestScore: 0 };

  const row = getDb()
    .prepare(
      `SELECT COUNT(*) as ahead FROM users
       WHERE best_score > ?
          OR (best_score = ? AND last_seen_at < ?)`,
    )
    .get(user.bestScore, user.bestScore, user.lastSeenAt) as unknown as { ahead: number };

  return { rank: Number(row.ahead) + 1, bestScore: user.bestScore };
}

export function listFriends(userId: string): UserRecord[] {
  const rows = getDb()
    .prepare(
      `SELECT u.* FROM friends f
       JOIN users u ON u.id = f.friend_id
       WHERE f.user_id = ?
       ORDER BY u.last_seen_at DESC`,
    )
    .all(userId) as unknown as UserRow[];
  return rows.map(toRecord);
}

export function areFriends(a: string, b: string): boolean {
  const row = getDb()
    .prepare('SELECT 1 AS hit FROM friends WHERE user_id = ? AND friend_id = ?')
    .get(a, b);
  return Boolean(row);
}

export type FriendRequestOutcome = 'requested' | 'already-friends' | 'already-requested' | 'self' | 'not-found';

export function requestFriend(fromId: string, toId: string): FriendRequestOutcome {
  if (fromId === toId) return 'self';
  if (!getUser(toId)) return 'not-found';
  if (areFriends(fromId, toId)) return 'already-friends';

  const db = getDb();
  // If the other side already asked, accept instead of stacking requests.
  const reverse = db
    .prepare('SELECT 1 AS hit FROM friend_requests WHERE from_id = ? AND to_id = ?')
    .get(toId, fromId);

  if (reverse) {
    acceptFriend(fromId, toId);
    return 'already-friends';
  }

  const existing = db
    .prepare('SELECT 1 AS hit FROM friend_requests WHERE from_id = ? AND to_id = ?')
    .get(fromId, toId);
  if (existing) return 'already-requested';

  db.prepare('INSERT INTO friend_requests (from_id, to_id, created_at) VALUES (?, ?, ?)').run(
    fromId,
    toId,
    Date.now(),
  );
  return 'requested';
}

export function listFriendRequests(toId: string): UserRecord[] {
  const rows = getDb()
    .prepare(
      `SELECT u.* FROM friend_requests r
       JOIN users u ON u.id = r.from_id
       WHERE r.to_id = ?
       ORDER BY r.created_at DESC`,
    )
    .all(toId) as unknown as UserRow[];
  return rows.map(toRecord);
}

export function pendingRequestFrom(fromId: string, toId: string): boolean {
  const row = getDb()
    .prepare('SELECT 1 AS hit FROM friend_requests WHERE from_id = ? AND to_id = ?')
    .get(fromId, toId);
  return Boolean(row);
}

export function acceptFriend(fromId: string, toId: string): boolean {
  const db = getDb();
  if (!getUser(fromId) || !getUser(toId)) return false;

  const now = Date.now();
  const insert = db.prepare(
    'INSERT OR IGNORE INTO friends (user_id, friend_id, created_at) VALUES (?, ?, ?)',
  );
  insert.run(fromId, toId, now);
  insert.run(toId, fromId, now);
  db.prepare('DELETE FROM friend_requests WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)').run(
    fromId,
    toId,
    toId,
    fromId,
  );
  return true;
}

export function removeFriend(fromId: string, toId: string): boolean {
  const db = getDb();
  db.prepare('DELETE FROM friends WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)').run(
    fromId,
    toId,
    toId,
    fromId,
  );
  db.prepare('DELETE FROM friend_requests WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)').run(
    fromId,
    toId,
    toId,
    fromId,
  );
  return true;
}

export interface MatchRecord {
  id: string;
  seed: number;
  p1Id: string;
  p2Id: string;
  startedAt: number;
  durationMs: number;
  endedAt: number | null;
  p1Score: number | null;
  p2Score: number | null;
  winnerId: string | null;
}

function toMatch(row: MatchRow): MatchRecord {
  return {
    id: row.id,
    seed: row.seed,
    p1Id: row.p1_id,
    p2Id: row.p2_id,
    startedAt: row.started_at,
    durationMs: row.duration_ms,
    endedAt: row.ended_at,
    p1Score: row.p1_score,
    p2Score: row.p2_score,
    winnerId: row.winner_id,
  };
}

export function createMatch(input: {
  seed: number;
  p1Id: string;
  p2Id: string;
  startedAt: number;
  durationMs: number;
}): MatchRecord {
  const id = randomUUID();
  getDb()
    .prepare(
      `INSERT INTO matches (id, seed, p1_id, p2_id, started_at, duration_ms)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(id, input.seed, input.p1Id, input.p2Id, input.startedAt, input.durationMs);
  return getMatch(id)!;
}

export function getMatch(id: string): MatchRecord | null {
  const row = getDb().prepare('SELECT * FROM matches WHERE id = ?').get(id) as unknown as
    | MatchRow
    | undefined;
  return row ? toMatch(row) : null;
}

export function finishMatch(id: string, p1Score: number, p2Score: number, winnerId: string | null): void {
  getDb()
    .prepare('UPDATE matches SET ended_at = ?, p1_score = ?, p2_score = ?, winner_id = ? WHERE id = ?')
    .run(Date.now(), p1Score, p2Score, winnerId, id);
}

export function matchHistory(userId: string, limit = 20): MatchRecord[] {
  const rows = getDb()
    .prepare(
      `SELECT * FROM matches
       WHERE (p1_id = ? OR p2_id = ?) AND ended_at IS NOT NULL
       ORDER BY ended_at DESC
       LIMIT ?`,
    )
    .all(userId, userId, limit) as unknown as MatchRow[];
  return rows.map(toMatch);
}
