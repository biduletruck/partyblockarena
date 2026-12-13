import { io, type Socket } from 'socket.io-client';
import type {
  AttackTier,
  ClientToServerEvents,
  Invite,
  MatchAttack,
  MatchMove,
  MatchProgress,
  MatchResult,
  MatchStart,
  PublicUser,
  ServerToClientEvents,
} from '@blockparty/protocol';
import { apiBase, ensureSession, resetSession } from './api';

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export type ConnectionState = 'offline' | 'connecting' | 'online' | 'error';

export interface OpponentProgress {
  score: number;
  lines: number;
  combo: number;
}

type Listener = () => void;

class NetStore {
  connection: ConnectionState = 'offline';
  me: PublicUser | null = null;
  players: PublicUser[] = [];
  friends: PublicUser[] = [];
  pending: PublicUser[] = [];
  incoming: Invite | null = null;
  outgoing: Invite | null = null;
  match: MatchStart | null = null;
  result: MatchResult | null = null;
  opponentProgress: OpponentProgress = { score: 0, lines: 0, combo: 0 };
  notice: { code: string; at: number } | null = null;

  private listeners = new Set<Listener>();
  private matchListeners = new Set<(match: MatchStart) => void>();
  private attackListeners = new Set<(attack: MatchAttack) => void>();
  private socket: GameSocket | null = null;
  private connecting: Promise<void> | null = null;
  private inviteTimer: ReturnType<typeof setTimeout> | null = null;

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onMatchStart(listener: (match: MatchStart) => void): () => void {
    this.matchListeners.add(listener);
    return () => this.matchListeners.delete(listener);
  }

  onMatchAttack(listener: (attack: MatchAttack) => void): () => void {
    this.attackListeners.add(listener);
    return () => this.attackListeners.delete(listener);
  }

  get connected(): boolean {
    return this.connection === 'online';
  }

  get socketId(): string | null {
    return this.socket?.id ?? null;
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }

  private setConnection(state: ConnectionState): void {
    if (this.connection === state) return;
    this.connection = state;
    this.notify();
  }

  async connect(): Promise<void> {
    if (this.socket?.connected) return;
    if (this.connecting) return this.connecting;

    this.setConnection('connecting');

    this.connecting = (async () => {
      try {
        const session = await ensureSession();
        this.me = { ...session.user, online: true };

        const socket: GameSocket = io(apiBase() || window.location.origin, {
          auth: { token: session.token },
          transports: ['websocket', 'polling'],
          reconnection: true,
          reconnectionDelay: 700,
          reconnectionDelayMax: 5000,
          timeout: 8000,
        });

        this.bind(socket);
        this.socket = socket;

        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('connect-timeout')), 9000);
          socket.once('connect', () => {
            clearTimeout(timer);
            resolve();
          });
          socket.once('connect_error', (error: Error) => {
            clearTimeout(timer);
            reject(error);
          });
        });

        this.setConnection('online');
        socket.emit('presence:hello');
        socket.emit('friend:list');
      } catch {
        this.setConnection('error');
        throw new Error('offline');
      } finally {
        this.connecting = null;
      }
    })();

    return this.connecting;
  }

  private bind(socket: GameSocket): void {
    socket.on('connect', () => {
      this.setConnection('online');
      socket.emit('presence:hello');
      socket.emit('friend:list');
    });

    socket.on('disconnect', () => {
      this.setConnection('offline');
      this.players = [];
      this.notify();
    });

    socket.on('connect_error', (error: Error) => {
      if (error.message === 'unauthorized') {
        resetSession();
        socket.disconnect();
        this.socket = null;
      }
      this.setConnection('error');
    });

    socket.on('presence:list', (users) => {
      this.players = users;
      this.notify();
    });

    socket.on('presence:update', (user) => {
      const index = this.players.findIndex((entry) => entry.id === user.id);
      if (!user.online) {
        if (index >= 0) this.players.splice(index, 1);
      } else if (index >= 0) {
        this.players[index] = user;
      } else {
        this.players.push(user);
      }
      this.notify();
    });

    socket.on('friend:list', (users) => {
      this.friends = users;
      this.notify();
    });

    socket.on('friend:pending', (users) => {
      this.pending = users;
      this.notify();
    });

    socket.on('friend:request', (user) => {
      if (!this.pending.some((entry) => entry.id === user.id)) this.pending.push(user);
      this.notify();
    });

    socket.on('friend:accepted', (user) => {
      if (!this.friends.some((entry) => entry.id === user.id)) this.friends.push(user);
      this.pending = this.pending.filter((entry) => entry.id !== user.id);
      this.notify();
    });

    socket.on('invite:received', (invite) => {
      this.incoming = invite;
      this.notify();
    });

    socket.on('invite:sent', (invite) => {
      this.outgoing = invite;
      if (this.inviteTimer) clearTimeout(this.inviteTimer);
      const ttl = Math.max(1000, invite.expiresAt - Date.now());
      this.inviteTimer = setTimeout(() => {
        if (this.outgoing?.id === invite.id) {
          this.outgoing = null;
          this.notify();
        }
      }, ttl);
      this.notify();
    });

    socket.on('invite:declined', (inviteId) => {
      if (this.incoming?.id === inviteId) this.incoming = null;
      if (this.outgoing?.id === inviteId) this.outgoing = null;
      this.notify();
    });

    socket.on('match:start', (payload) => {
      this.match = payload;
      this.result = null;
      this.opponentProgress = { score: 0, lines: 0, combo: 0 };
      this.incoming = null;
      this.outgoing = null;
      this.notify();
      for (const listener of this.matchListeners) listener(payload);
    });

    socket.on('match:progress', (payload: MatchProgress) => {
      this.opponentProgress = {
        score: payload.score,
        lines: payload.lines,
        combo: payload.combo,
      };
      this.notify();
    });

    socket.on('match:attack', (payload: MatchAttack) => {
      for (const listener of this.attackListeners) listener(payload);
    });

    socket.on('match:end', (payload) => {
      this.result = payload;
      this.match = null;
      this.notify();
    });

    socket.on('notice', (code) => {
      this.notice = { code, at: Date.now() };
      this.notify();
    });

    socket.on('server:error', (message) => {
      this.notice = { code: message, at: Date.now() };
      this.notify();
    });
  }

  sendInvite(userId: string): void {
    this.socket?.emit('invite:send', { toUserId: userId });
  }

  acceptInvite(): void {
    const invite = this.incoming;
    if (!invite) return;
    this.incoming = null;
    this.notify();
    this.socket?.emit('invite:accept', { inviteId: invite.id });
  }

  declineInvite(): void {
    const invite = this.incoming;
    if (!invite) return;
    this.incoming = null;
    this.notify();
    this.socket?.emit('invite:decline', { inviteId: invite.id });
  }

  cancelOutgoing(): void {
    this.outgoing = null;
    this.notify();
  }

  requestFriend(code: string): void {
    this.socket?.emit('friend:request', { code });
  }

  acceptFriend(userId: string): void {
    this.socket?.emit('friend:accept', { userId });
  }

  removeFriend(userId: string): void {
    this.socket?.emit('friend:remove', { userId });
    this.friends = this.friends.filter((entry) => entry.id !== userId);
    this.notify();
  }

  sendProgress(payload: { matchId: string; score: number; lines: number; combo: number }): void {
    this.socket?.emit('match:progress', payload);
  }

  sendAttack(matchId: string, tier: AttackTier): void {
    this.socket?.emit('match:attack', { matchId, tier });
  }

  sendResult(payload: {
    matchId: string;
    score: number;
    lines: number;
    moves: MatchMove[];
  }): void {
    this.socket?.emit('match:end', payload);
  }

  setStatus(status: 'idle' | 'in_game', visible = true): void {
    this.socket?.emit('presence:set', { status, visible });
  }

  clearResult(): void {
    this.result = null;
    this.notify();
  }

  clearNotice(): void {
    this.notice = null;
  }

  disconnect(): void {
    this.socket?.disconnect();
    this.socket = null;
    this.setConnection('offline');
  }
}

export const net = new NetStore();
