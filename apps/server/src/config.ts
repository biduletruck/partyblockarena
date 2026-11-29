import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';

function num(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function list(value: string | undefined, fallback: string[]): string[] {
  if (!value) return fallback;
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

const isProd = process.env.NODE_ENV === 'production';

/**
 * In development the JWT secret is generated once per process, which is fine
 * because tokens only have to survive a single dev session. In production it
 * must be provided, otherwise every restart logs everybody out silently.
 */
function resolveSecret(): string {
  const provided = process.env.JWT_SECRET?.trim();
  if (provided && provided.length >= 16) return provided;
  if (isProd) {
    throw new Error('JWT_SECRET must be set to at least 16 characters in production.');
  }
  return randomBytes(32).toString('hex');
}

export const config = {
  isProd,
  host: process.env.HOST ?? '0.0.0.0',
  port: num(process.env.PORT, 3000),
  databasePath: resolve(process.env.DATABASE_PATH ?? 'data/blockparty.db'),
  publicDir: process.env.PUBLIC_DIR ? resolve(process.env.PUBLIC_DIR) : null,
  jwtSecret: resolveSecret(),
  tokenTtl: process.env.TOKEN_TTL ?? '30d',
  corsOrigins: list(process.env.CORS_ORIGINS, [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:4173',
    'capacitor://localhost',
    'https://localhost',
  ]),
  inviteTtlMs: num(process.env.INVITE_TTL_MS, 60_000),
  matchDurationMs: num(process.env.MATCH_DURATION_MS, 90_000),
  matchCountdownMs: num(process.env.MATCH_COUNTDOWN_MS, 4_000),
  matchGraceMs: num(process.env.MATCH_GRACE_MS, 8_000),
  maxPlayers: num(process.env.MAX_PLAYERS, 5_000),
} as const;
