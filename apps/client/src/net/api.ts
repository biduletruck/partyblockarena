import type { AuthResponse, PublicUser } from '@blockparty/protocol';
import { loadSave, updateSave } from '../storage';

const TOKEN_KEY = 'blockparty.token.v1';

function isNative(): boolean {
  const capacitor = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return Boolean(capacitor?.isNativePlatform?.());
}

/**
 * Development-only identity override: `?device=<id>` gives a tab its own
 * account so two windows can duel each other locally. Ignored in production.
 */
function deviceOverride(): string | null {
  if (!import.meta.env.DEV) return null;
  const value = new URLSearchParams(window.location.search).get('device');
  return value && value.length >= 8 ? value : null;
}

function tokenKey(): string {
  const override = deviceOverride();
  return override ? `${TOKEN_KEY}:${override}` : TOKEN_KEY;
}

/**
 * Base URL of the game server.
 *
 * - Vite dev: talk to the API on the same host, port 3000 (works on localhost
 *   and on a LAN IP when testing from a phone).
 * - Android emulator build without VITE_API_URL: 10.0.2.2 reaches the host.
 * - Production web build served by the API: same origin.
 */
export function apiBase(): string {
  const fromEnv = (import.meta.env.VITE_API_URL as string | undefined)?.trim();
  if (fromEnv) return fromEnv.replace(/\/+$/, '');

  if (import.meta.env.DEV) {
    return `http://${window.location.hostname}:3000`;
  }

  if (isNative()) return 'http://localhost:3000';

  return '';
}

function url(path: string): string {
  return `${apiBase()}${path}`;
}

export function getToken(): string | null {
  try {
    return localStorage.getItem(tokenKey());
  } catch {
    return null;
  }
}

export function setToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(tokenKey(), token);
    else localStorage.removeItem(tokenKey());
  } catch {
    // Storage can be unavailable in private mode; the in-memory token still works.
  }
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`${code} (${status})`);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body) headers.set('Content-Type', 'application/json');

  const token = getToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(url(path), { ...init, headers });
  } catch {
    throw new ApiError(0, 'network');
  }

  if (!response.ok) {
    let code = 'request-failed';
    try {
      const body = (await response.json()) as { error?: string };
      if (body.error) code = body.error;
    } catch {
      // Non-JSON error body.
    }
    throw new ApiError(response.status, code);
  }

  return (await response.json()) as T;
}

function deviceId(): string {
  const override = deviceOverride();
  if (override) return override;

  const save = loadSave();
  if (save.deviceId) return save.deviceId;
  const generated =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `dev-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  updateSave({ deviceId: generated });
  return generated;
}

export interface Session {
  token: string;
  user: PublicUser;
}

let cached: Session | null = null;

export async function ensureSession(): Promise<Session> {
  if (cached) return cached;

  const token = getToken();
  if (token) {
    try {
      const me = await request<PublicUser & { bestScore: number }>('/api/me');
      cached = { token, user: { ...me, online: true } };
      return cached;
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) throw error;
      setToken(null);
    }
  }

  const auth = await request<AuthResponse>('/api/auth/device', {
    method: 'POST',
    body: JSON.stringify({
      deviceId: deviceId(),
      lang: loadSave().lang,
    }),
  });

  setToken(auth.token);
  cached = { token: auth.token, user: auth.user };
  return cached;
}

export async function updateProfile(patch: {
  pseudo?: string;
  avatar?: number;
  lang?: 'fr' | 'en';
}): Promise<PublicUser> {
  const result = await request<{ user: PublicUser }>('/api/me', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  if (cached) cached = { ...cached, user: { ...result.user, online: true } };
  return result.user;
}

export async function submitSoloScore(score: number): Promise<number> {
  const result = await request<{ best: number }>('/api/score', {
    method: 'POST',
    body: JSON.stringify({ score: Math.max(0, Math.trunc(score)) }),
  });
  return result.best;
}

export interface LeaderboardEntry {
  id: string;
  code: string;
  pseudo: string;
  avatar: number;
  lang: 'fr' | 'en';
  bestScore: number;
}

export interface LeaderboardResponse {
  players: LeaderboardEntry[];
  me: { rank: number | null; bestScore: number } | null;
}

export async function fetchLeaderboard(limit = 20): Promise<LeaderboardResponse> {
  return request<LeaderboardResponse>(`/api/leaderboard?limit=${limit}`);
}

export interface MatchHistoryEntry {
  id: string;
  startedAt: number;
  endedAt: number | null;
  myScore: number;
  opponentScore: number;
  outcome: 'win' | 'loss' | 'draw';
  opponent: {
    id: string;
    code: string;
    pseudo: string;
    avatar: number;
  };
}

export async function fetchMatchHistory(): Promise<MatchHistoryEntry[]> {
  const result = await request<{ matches: MatchHistoryEntry[] }>('/api/matches');
  return result.matches;
}

export function resetSession(): void {
  cached = null;
  setToken(null);
}
