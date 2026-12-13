import { randomInt, randomUUID } from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import type { Socket } from 'socket.io';
import { replay } from '@blockparty/game-core';
import type {
  ClientToServerEvents,
  Invite,
  MatchMove,
  MatchProgress,
  PlayerStatus,
  PublicUser,
  ServerToClientEvents,
} from '@blockparty/protocol';
import { verifyToken } from './auth';
import { config } from './config';
import {
  acceptFriend,
  areFriends,
  createMatch,
  finishMatch as finishMatchRecord,
  getUser,
  getUserByCode,
  listFriendRequests,
  listFriends,
  pendingRequestFrom,
  recordBestScore,
  removeFriend,
  requestFriend,
  touchUser,
  type UserRecord,
} from './db';

interface SocketData {
  userId: string;
}

type InterEvents = Record<string, never>;
type IO = Server<ClientToServerEvents, ServerToClientEvents, InterEvents, SocketData>;
type ClientSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterEvents, SocketData>;

interface Session {
  userId: string;
  socket: ClientSocket;
  status: PlayerStatus;
  visible: boolean;
}

interface PendingInvite extends Invite {
  fromId: string;
  toId: string;
}

interface Side {
  userId: string;
  score: number;
  lines: number;
  ended: boolean;
  moves: MatchMove[];
}

interface ActiveMatch {
  id: string;
  seed: number;
  startAt: number;
  durationMs: number;
  sides: [Side, Side];
  timer: NodeJS.Timeout | null;
  finished: boolean;
}

const MAX_MOVES = 2_000;
const MAX_SCORE = 10_000_000;

export interface RealtimeHandle {
  io: IO;
  stats(): { online: number; matches: number; invites: number };
  close(): Promise<void>;
}

export function createRealtime(httpServer: HttpServer): RealtimeHandle {
  const io: IO = new Server(httpServer, {
    cors: { origin: config.isProd ? config.corsOrigins : true, credentials: true },
    pingInterval: 20_000,
    pingTimeout: 25_000,
    maxHttpBufferSize: 256 * 1024,
  });

  const sessions = new Map<string, Session>();
  const invites = new Map<string, PendingInvite>();
  const matches = new Map<string, ActiveMatch>();
  const userMatch = new Map<string, string>();

  let presenceTimer: NodeJS.Timeout | null = null;

  function toPublic(user: UserRecord): PublicUser {
    const session = sessions.get(user.id);
    return {
      id: user.id,
      code: user.code,
      pseudo: user.pseudo,
      avatar: user.avatar,
      lang: user.lang,
      online: Boolean(session),
      status: session?.status ?? 'idle',
    };
  }

  function publicUser(userId: string): PublicUser | null {
    const record = getUser(userId);
    return record ? toPublic(record) : null;
  }

  function onlineUsers(excludeId?: string): PublicUser[] {
    const list: PublicUser[] = [];
    for (const session of sessions.values()) {
      if (!session.visible) continue;
      if (session.userId === excludeId) continue;
      const record = getUser(session.userId);
      if (record) list.push(toPublic(record));
    }
    return list.sort((a, b) => a.pseudo.localeCompare(b.pseudo));
  }

  function broadcastPresence(): void {
    if (presenceTimer) return;
    presenceTimer = setTimeout(() => {
      presenceTimer = null;
      for (const session of sessions.values()) {
        session.socket.emit('presence:list', onlineUsers(session.userId));
      }
    }, 200);
    presenceTimer.unref?.();
  }

  function emitTo(userId: string, event: keyof ServerToClientEvents, payload: unknown): void {
    const session = sessions.get(userId);
    if (!session) return;
    // Socket.IO's typed emit cannot be narrowed through a variable event name.
    (session.socket.emit as (name: string, body: unknown) => void)(event, payload);
  }

  function notice(userId: string, code: string): void {
    emitTo(userId, 'notice', code);
  }

  function fail(userId: string, code: string): void {
    emitTo(userId, 'server:error', code);
  }

  // ---------------------------------------------------------------- matches

  function sideOf(match: ActiveMatch, userId: string): Side | null {
    return match.sides.find((side) => side.userId === userId) ?? null;
  }

  function startMatch(a: UserRecord, b: UserRecord): ActiveMatch {
    const now = Date.now();
    const seed = randomInt(1, 2_147_483_647);
    const startAt = now + config.matchCountdownMs;
    const record = createMatch({
      seed,
      p1Id: a.id,
      p2Id: b.id,
      startedAt: startAt,
      durationMs: config.matchDurationMs,
    });

    const match: ActiveMatch = {
      id: record.id,
      seed,
      startAt,
      durationMs: config.matchDurationMs,
      sides: [
        { userId: a.id, score: 0, lines: 0, ended: false, moves: [] },
        { userId: b.id, score: 0, lines: 0, ended: false, moves: [] },
      ],
      timer: null,
      finished: false,
    };

    matches.set(match.id, match);
    userMatch.set(a.id, match.id);
    userMatch.set(b.id, match.id);

    const aPublic = toPublic(a);
    const bPublic = toPublic(b);

    const starts: Array<[UserRecord, PublicUser]> = [
      [a, bPublic],
      [b, aPublic],
    ];

    for (const [self, opponentPublic] of starts) {
      const session = sessions.get(self.id);
      if (!session) continue;
      session.status = 'in_game';
      session.socket.emit('match:start', {
        matchId: match.id,
        seed,
        startAt,
        durationMs: match.durationMs,
        opponent: opponentPublic,
      });
    }

    const deadline = startAt + match.durationMs + config.matchGraceMs;
    match.timer = setTimeout(() => finalize(match, 'timeout'), Math.max(1_000, deadline - Date.now()));
    match.timer.unref?.();

    broadcastPresence();
    return match;
  }

  function finalize(match: ActiveMatch, reason: string): void {
    if (match.finished) return;
    match.finished = true;
    if (match.timer) {
      clearTimeout(match.timer);
      match.timer = null;
    }

    const [first, second] = match.sides;
    const p1Score = Math.max(0, Math.trunc(first.score));
    const p2Score = Math.max(0, Math.trunc(second.score));
    const winnerId = p1Score === p2Score ? null : p1Score > p2Score ? first.userId : second.userId;

    finishMatchRecord(match.id, p1Score, p2Score, winnerId);

    const p1User = publicUser(first.userId);
    const p2User = publicUser(second.userId);
    if (!p1User || !p2User) {
      // One account vanished from the database: nothing sensible to broadcast.
      matches.delete(match.id);
      userMatch.delete(first.userId);
      userMatch.delete(second.userId);
      return;
    }

    recordBestScore(first.userId, p1Score);
    recordBestScore(second.userId, p2Score);

    const payload = {
      matchId: match.id,
      winnerId,
      p1: { user: p1User, score: p1Score, lines: first.lines },
      p2: { user: p2User, score: p2Score, lines: second.lines },
    };

    emitTo(first.userId, 'match:end', payload);
    emitTo(second.userId, 'match:end', payload);

    for (const side of match.sides) {
      userMatch.delete(side.userId);
      const session = sessions.get(side.userId);
      if (session) session.status = 'idle';
    }
    matches.delete(match.id);

    if (reason !== 'completed') {
      for (const side of match.sides) notice(side.userId, `match:${reason}`);
    }

    broadcastPresence();
  }

  function submitResult(userId: string, matchId: string, moves: MatchMove[], claimedScore: number): void {
    const match = matches.get(matchId);
    if (!match || match.finished) return;

    const side = sideOf(match, userId);
    if (!side || side.ended) return;

    const clean: MatchMove[] = moves
      .slice(0, MAX_MOVES)
      .filter(
        (move) =>
          Number.isInteger(move?.slot) &&
          Number.isInteger(move?.x) &&
          Number.isInteger(move?.y) &&
          move.slot >= 0 &&
          move.slot <= 2 &&
          move.x >= 0 &&
          move.x <= 7 &&
          move.y >= 0 &&
          move.y <= 7,
      )
      .map((move) => {
        const sanitized: MatchMove = { slot: move.slot, x: move.x, y: move.y };
        if (move.fever === true) sanitized.fever = true;
        if (typeof move.bonusScore === 'number' && Number.isFinite(move.bonusScore) && move.bonusScore > 0) {
          sanitized.bonusScore = Math.min(50, Math.trunc(move.bonusScore));
        }
        if (
          typeof move.clearedStones === 'number' &&
          Number.isFinite(move.clearedStones) &&
          move.clearedStones > 0
        ) {
          sanitized.clearedStones = Math.min(2, Math.trunc(move.clearedStones));
        }
        if (Array.isArray(move.incomingStones) && move.incomingStones.length > 0) {
          sanitized.incomingStones = move.incomingStones
            .slice(0, 12)
            .filter(
              (cell): cell is [number, number] =>
                Array.isArray(cell) &&
                cell.length === 2 &&
                Number.isInteger(cell[0]) &&
                Number.isInteger(cell[1]) &&
                cell[0] >= 0 &&
                cell[0] <= 7 &&
                cell[1] >= 0 &&
                cell[1] <= 7,
            );
        }
        if (move.comboBroken === true) sanitized.comboBroken = true;
        return sanitized;
      });

    // The replay is authoritative: the client's claimed score is only a fallback
    // when the log cannot be replayed at all (for example a corrupted payload).
    const replayed = replay(match.seed, clean);
    const validated = replayed.state.score;
    side.score = Math.max(0, Math.min(MAX_SCORE, validated));
    side.lines = replayed.state.lines;
    side.moves = clean;
    side.ended = true;

    if (!replayed.ok) {
      notice(userId, 'match:invalid-moves');
    }
    if (Math.abs(claimedScore - side.score) > 1) {
      notice(userId, 'match:score-adjusted');
    }

    if (match.sides.every((entry) => entry.ended)) finalize(match, 'completed');
  }

  // ---------------------------------------------------------------- invites

  function sweepInvites(): void {
    const now = Date.now();
    for (const [id, invite] of invites) {
      if (invite.expiresAt > now) continue;
      invites.delete(id);
      emitTo(invite.fromId, 'invite:declined', id);
      emitTo(invite.toId, 'invite:declined', id);
    }
  }

  const sweeper = setInterval(sweepInvites, 5_000);
  sweeper.unref?.();

  function sendInvite(from: UserRecord, toUserId: string): void {
    if (from.id === toUserId) return fail(from.id, 'invite:self');
    if (userMatch.has(from.id)) return fail(from.id, 'invite:busy');
    if (userMatch.has(toUserId)) return fail(from.id, 'invite:target-busy');

    const target = getUser(toUserId);
    if (!target) return fail(from.id, 'invite:not-found');
    if (!sessions.has(toUserId)) return fail(from.id, 'invite:target-offline');

    // One live invite per pair.
    for (const [id, invite] of invites) {
      if (invite.fromId === from.id && invite.toId === toUserId) {
        invites.delete(id);
        emitTo(toUserId, 'invite:declined', id);
      }
    }

    const now = Date.now();
    const invite: PendingInvite = {
      id: randomUUID(),
      from: toPublic(from),
      to: toPublic(target),
      fromId: from.id,
      toId: toUserId,
      createdAt: now,
      expiresAt: now + config.inviteTtlMs,
    };
    invites.set(invite.id, invite);

    emitTo(toUserId, 'invite:received', invite);
    emitTo(from.id, 'invite:sent', invite);
  }

  function acceptInvite(userId: string, inviteId: string): void {
    sweepInvites();
    const invite = invites.get(inviteId);
    if (!invite || invite.toId !== userId) return fail(userId, 'invite:expired');

    invites.delete(inviteId);

    const challenger = getUser(invite.fromId);
    const accepter = getUser(userId);
    if (!challenger || !accepter) return fail(userId, 'invite:not-found');
    if (!sessions.has(invite.fromId)) return fail(userId, 'invite:target-offline');
    if (userMatch.has(userId) || userMatch.has(invite.fromId)) {
      return fail(userId, 'invite:busy');
    }

    startMatch(challenger, accepter);
  }

  // ---------------------------------------------------------------- socket wiring

  io.use(async (socket, next) => {
    const token = (socket.handshake.auth as { token?: unknown } | undefined)?.token;
    const userId = await verifyToken(token);
    if (!userId) return next(new Error('unauthorized'));
    const user = getUser(userId);
    if (!user) return next(new Error('unauthorized'));
    socket.data.userId = user.id;
    next();
  });

  io.on('connection', (socket: ClientSocket) => {
    const userId = socket.data.userId;
    const user = getUser(userId);
    if (!user) {
      socket.disconnect(true);
      return;
    }

    const previous = sessions.get(userId);
    if (previous && previous.socket.id !== socket.id) {
      previous.socket.disconnect(true);
    }

    touchUser(userId);

    const session: Session = {
      userId,
      socket,
      status: 'idle',
      visible: true,
    };
    sessions.set(userId, session);

    socket.emit('presence:list', onlineUsers(userId));
    socket.emit('friend:list', listFriends(userId).map(toPublic));
    socket.emit('friend:pending', listFriendRequests(userId).map(toPublic));

    const pendingInvite = [...invites.values()].find((invite) => invite.toId === userId);
    if (pendingInvite) socket.emit('invite:received', pendingInvite);

    broadcastPresence();

    socket.on('presence:hello', () => {
      socket.emit('presence:list', onlineUsers(userId));
    });

    socket.on('presence:set', (payload) => {
      const status: PlayerStatus = payload?.status === 'in_game' ? 'in_game' : 'idle';
      const visible = payload?.visible !== false;
      session.status = status;
      session.visible = visible;
      broadcastPresence();
    });

    socket.on('friend:list', () => {
      socket.emit('friend:list', listFriends(userId).map(toPublic));
      socket.emit('friend:pending', listFriendRequests(userId).map(toPublic));
    });

    socket.on('friend:request', (payload) => {
      const code = typeof payload?.code === 'string' ? payload.code.trim() : '';
      if (!code) return notice(userId, 'friend:code-required');

      const target = code.length >= 4 && /^[A-Za-z0-9]+$/.test(code) ? getUserByCode(code) : null;
      if (!target) return notice(userId, 'friend:not-found');

      const outcome = requestFriend(userId, target.id);
      if (outcome === 'requested') {
        const me = getUser(userId);
        if (me) emitTo(target.id, 'friend:request', toPublic(me));
        notice(userId, 'friend:requested');
      } else if (outcome === 'already-friends') {
        const me = getUser(userId);
        if (me) {
          emitTo(target.id, 'friend:accepted', toPublic(me));
          socket.emit('friend:accepted', toPublic(target));
        }
        notice(userId, 'friend:accepted');
      } else {
        notice(userId, `friend:${outcome}`);
      }
    });

    socket.on('friend:accept', (payload) => {
      const fromId = typeof payload?.userId === 'string' ? payload.userId : '';
      if (!fromId || !pendingRequestFrom(fromId, userId)) {
        return notice(userId, 'friend:no-request');
      }
      if (!acceptFriend(fromId, userId)) return notice(userId, 'friend:not-found');

      const me = getUser(userId);
      const other = getUser(fromId);
      if (me && other) {
        emitTo(fromId, 'friend:accepted', toPublic(me));
        socket.emit('friend:accepted', toPublic(other));
      }
      notice(userId, 'friend:accepted');
      socket.emit('friend:list', listFriends(userId).map(toPublic));
      socket.emit('friend:pending', listFriendRequests(userId).map(toPublic));
      emitTo(fromId, 'friend:list', listFriends(fromId).map(toPublic));
    });

    socket.on('friend:remove', (payload) => {
      const targetId = typeof payload?.userId === 'string' ? payload.userId : '';
      if (!targetId) return;
      removeFriend(userId, targetId);
      socket.emit('friend:list', listFriends(userId).map(toPublic));
      emitTo(targetId, 'friend:list', listFriends(targetId).map(toPublic));
      notice(userId, 'friend:removed');
    });

    socket.on('invite:send', (payload) => {
      const toUserId = typeof payload?.toUserId === 'string' ? payload.toUserId : '';
      const me = getUser(userId);
      if (!me || !toUserId) return fail(userId, 'invite:not-found');
      if (!areFriends(userId, toUserId)) {
        // Keep 1v1 open to strangers too, but make the intent explicit.
        notice(userId, 'invite:stranger');
      }
      sendInvite(me, toUserId);
    });

    socket.on('invite:accept', (payload) => {
      const inviteId = typeof payload?.inviteId === 'string' ? payload.inviteId : '';
      if (!inviteId) return fail(userId, 'invite:expired');
      acceptInvite(userId, inviteId);
    });

    socket.on('invite:decline', (payload) => {
      const inviteId = typeof payload?.inviteId === 'string' ? payload.inviteId : '';
      const invite = invites.get(inviteId);
      if (!invite || invite.toId !== userId) return;
      invites.delete(inviteId);
      emitTo(invite.fromId, 'invite:declined', inviteId);
      emitTo(invite.toId, 'invite:declined', inviteId);
    });

    socket.on('match:progress', (payload: MatchProgress) => {
      const matchId = typeof payload?.matchId === 'string' ? payload.matchId : '';
      const match = matches.get(matchId);
      if (!match || match.finished) return;
      const side = sideOf(match, userId);
      if (!side || side.ended) return;

      const score = Number.isFinite(payload.score) ? Math.max(0, Math.min(MAX_SCORE, Math.trunc(payload.score))) : 0;
      const lines = Number.isFinite(payload.lines) ? Math.max(0, Math.trunc(payload.lines)) : 0;
      const combo = Number.isFinite(payload.combo) ? Math.max(0, Math.trunc(payload.combo)) : 0;

      // Progress is cosmetic only; the final score always comes from the replay.
      if (score < side.score) return;
      side.score = score;
      side.lines = lines;

      const opponent = match.sides.find((entry) => entry.userId !== userId);
      if (opponent) {
        emitTo(opponent.userId, 'match:progress', { matchId, score, lines, combo });
      }
    });

    socket.on('match:attack', (payload) => {
      const matchId = typeof payload?.matchId === 'string' ? payload.matchId : '';
      const match = matches.get(matchId);
      if (!match || match.finished) return;
      const side = sideOf(match, userId);
      if (!side || side.ended) return;

      const rawTier = payload?.tier;
      const tier = rawTier === 3 ? 3 : rawTier === 2 ? 2 : rawTier === 1 ? 1 : null;
      if (!tier) return;

      const opponent = match.sides.find((entry) => entry.userId !== userId);
      if (!opponent || opponent.ended) return;

      emitTo(opponent.userId, 'match:attack', {
        matchId,
        tier,
        stones: tier,
        breakCombo: tier === 2,
        freezeSlot: tier === 3,
        attackSeed: Math.floor(Math.random() * 0xffffffff) >>> 0,
      });
    });

    socket.on('match:end', (payload) => {
      const matchId = typeof payload?.matchId === 'string' ? payload.matchId : '';
      if (!matchId) return;
      const moves = Array.isArray(payload.moves) ? payload.moves : [];
      const claimed = Number.isFinite(payload.score) ? Math.trunc(payload.score) : 0;
      submitResult(userId, matchId, moves as MatchMove[], claimed);
    });

    socket.on('disconnect', () => {
      if (sessions.get(userId)?.socket.id !== socket.id) return;
      sessions.delete(userId);

      const matchId = userMatch.get(userId);
      if (matchId) {
        const match = matches.get(matchId);
        if (match) {
          const side = sideOf(match, userId);
          if (side) side.ended = true;
          finalize(match, 'opponent-left');
        }
      }

      for (const [id, invite] of invites) {
        if (invite.fromId === userId || invite.toId === userId) {
          invites.delete(id);
          emitTo(invite.fromId, 'invite:declined', id);
          emitTo(invite.toId, 'invite:declined', id);
        }
      }

      broadcastPresence();
    });
  });

  return {
    io,
    stats: () => ({ online: sessions.size, matches: matches.size, invites: invites.size }),
    close: async () => {
      clearInterval(sweeper);
      if (presenceTimer) clearTimeout(presenceTimer);
      for (const match of matches.values()) {
        if (match.timer) clearTimeout(match.timer);
      }
      await io.close();
    },
  };
}
