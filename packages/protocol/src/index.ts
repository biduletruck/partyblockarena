import { z } from 'zod';

export const LangSchema = z.enum(['fr', 'en']);
export type Lang = z.infer<typeof LangSchema>;

export const PlayerStatusSchema = z.enum(['idle', 'in_game']);
export type PlayerStatus = z.infer<typeof PlayerStatusSchema>;

export const PublicUserSchema = z.object({
  id: z.string(),
  code: z.string(),
  pseudo: z.string(),
  avatar: z.number().int().min(0).max(7),
  lang: LangSchema,
  online: z.boolean(),
  status: PlayerStatusSchema,
});
export type PublicUser = z.infer<typeof PublicUserSchema>;

export const AuthDeviceSchema = z.object({
  deviceId: z.string().min(8).max(128),
  pseudo: z.string().trim().min(3).max(16).optional(),
  lang: LangSchema.default('fr'),
});
export type AuthDeviceRequest = z.infer<typeof AuthDeviceSchema>;

export const AuthResponseSchema = z.object({
  token: z.string(),
  user: PublicUserSchema,
});
export type AuthResponse = z.infer<typeof AuthResponseSchema>;

export const MatchMoveSchema = z.object({
  slot: z.number().int().min(0).max(2),
  x: z.number().int().min(0).max(7),
  y: z.number().int().min(0).max(7),
  fever: z.boolean().optional(),
  bonusScore: z.number().int().min(0).max(50).optional(),
  clearedStones: z.number().int().min(0).max(2).optional(),
  incomingStones: z.array(z.tuple([z.number().int().min(0).max(7), z.number().int().min(0).max(7)])).optional(),
  comboBroken: z.boolean().optional(),
});
export type MatchMove = z.infer<typeof MatchMoveSchema>;

export type AttackTier = 1 | 2 | 3;

export interface MatchAttack {
  matchId: string;
  tier: AttackTier;
  stones: number;
  breakCombo: boolean;
  freezeSlot: boolean;
  attackSeed: number;
}

export interface Invite {
  id: string;
  from: PublicUser;
  to: PublicUser;
  createdAt: number;
  expiresAt: number;
}

export interface MatchStart {
  matchId: string;
  seed: number;
  startAt: number;
  durationMs: number;
  opponent: PublicUser;
}

export interface MatchProgress {
  matchId: string;
  score: number;
  lines: number;
  combo: number;
}

export interface MatchPlayerResult {
  user: PublicUser;
  score: number;
  lines: number;
}

export interface MatchResult {
  matchId: string;
  winnerId: string | null;
  p1: MatchPlayerResult;
  p2: MatchPlayerResult;
}

export interface ServerToClientEvents {
  'presence:list': (users: PublicUser[]) => void;
  'presence:update': (user: PublicUser) => void;
  'friend:list': (users: PublicUser[]) => void;
  'friend:pending': (users: PublicUser[]) => void;
  'friend:request': (user: PublicUser) => void;
  'friend:accepted': (user: PublicUser) => void;
  'invite:received': (invite: Invite) => void;
  'invite:sent': (invite: Invite) => void;
  'invite:declined': (inviteId: string) => void;
  'match:start': (payload: MatchStart) => void;
  'match:progress': (payload: MatchProgress) => void;
  'match:attack': (payload: MatchAttack) => void;
  'match:end': (payload: MatchResult) => void;
  'server:error': (message: string) => void;
  /** Short, translatable feedback code (see client i18n `notice.*`). */
  notice: (code: string) => void;
}

export interface ClientToServerEvents {
  'presence:hello': () => void;
  'presence:set': (payload: { status: PlayerStatus; visible: boolean }) => void;
  'friend:list': () => void;
  'friend:request': (payload: { code: string }) => void;
  'friend:accept': (payload: { userId: string }) => void;
  'friend:remove': (payload: { userId: string }) => void;
  'invite:send': (payload: { toUserId: string }) => void;
  'invite:accept': (payload: { inviteId: string }) => void;
  'invite:decline': (payload: { inviteId: string }) => void;
  'match:progress': (payload: MatchProgress) => void;
  'match:attack': (payload: { matchId: string; tier: AttackTier }) => void;
  'match:end': (payload: {
    matchId: string;
    score: number;
    lines: number;
    moves: MatchMove[];
  }) => void;
}
