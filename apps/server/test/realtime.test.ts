import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as ioClient, type Socket } from 'socket.io-client';
import { createGame, findHint, place } from '@blockparty/game-core';
import type { Invite, MatchResult, MatchStart, PublicUser } from '@blockparty/protocol';

const directory = mkdtempSync(join(tmpdir(), 'blockparty-test-'));
process.env.DATABASE_PATH = join(directory, 'test.db');
process.env.JWT_SECRET = 'integration-test-secret-key';
process.env.NODE_ENV = 'test';

type Modules = {
  ensureUser: typeof import('../src/db')['ensureUser'];
  closeDb: typeof import('../src/db')['closeDb'];
  issueToken: typeof import('../src/auth')['issueToken'];
  createRealtime: typeof import('../src/realtime')['createRealtime'];
};

let modules: Modules;
let server: ReturnType<typeof createServer>;
let realtime: ReturnType<Modules['createRealtime']>;
let baseUrl: string;
const sockets: Socket[] = [];

function connect(token: string): Socket {
  const socket = ioClient(baseUrl, {
    auth: { token },
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
  });
  sockets.push(socket);
  return socket;
}

function once<T>(socket: Socket, event: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting for ${event}`)), 5000);
    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

function waitConnected(socket: Socket): Promise<void> {
  return new Promise((resolve, reject) => {
    if (socket.connected) return resolve();
    socket.once('connect', () => resolve());
    socket.once('connect_error', (error: Error) => reject(error));
  });
}

function presenceOf(socket: Socket): Promise<PublicUser[]> {
  return new Promise((resolve) => {
    socket.emit('presence:hello');
    socket.once('presence:list', (users: PublicUser[]) => resolve(users));
  });
}

/** Plays the first hinted move repeatedly, producing a replayable move log. */
function play(seed: number, moves: number) {
  let state = createGame(seed);
  const log: Array<{ slot: number; x: number; y: number }> = [];

  for (let index = 0; index < moves; index++) {
    const hint = findHint(state);
    if (!hint) break;
    const result = place(state, hint.slot, hint.x, hint.y);
    if (!result.ok) break;
    log.push({ slot: hint.slot, x: hint.x, y: hint.y });
    state = result.state;
    if (state.gameOver) break;
  }

  return { log, score: state.score, lines: state.lines };
}

beforeAll(async () => {
  modules = {
    ensureUser: (await import('../src/db')).ensureUser,
    closeDb: (await import('../src/db')).closeDb,
    issueToken: (await import('../src/auth')).issueToken,
    createRealtime: (await import('../src/realtime')).createRealtime,
  };

  server = createServer();
  realtime = modules.createRealtime(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  for (const socket of sockets) socket.disconnect();
  await realtime.close();
  modules.closeDb();
  rmSync(directory, { recursive: true, force: true });
});

describe('realtime lobby', () => {
  it('lists presence and runs a full duel with replay validation', async () => {
    const alice = modules.ensureUser({ deviceId: 'device-alice-0001', pseudo: 'Alice', lang: 'fr' });
    const bob = modules.ensureUser({ deviceId: 'device-bob-000001', pseudo: 'Bob', lang: 'en' });

    const aliceSocket = connect(await modules.issueToken(alice.id));
    const bobSocket = connect(await modules.issueToken(bob.id));

    await Promise.all([waitConnected(aliceSocket), waitConnected(bobSocket)]);

    const alicePresence = await presenceOf(aliceSocket);
    expect(alicePresence.map((user) => user.pseudo)).toContain('Bob');

    const bobPresence = await presenceOf(bobSocket);
    expect(bobPresence.map((user) => user.pseudo)).toContain('Alice');

    // --- invite
    const inviteReceived = once<Invite>(bobSocket, 'invite:received');
    const inviteSent = once<Invite>(aliceSocket, 'invite:sent');
    aliceSocket.emit('invite:send', { toUserId: bob.id });

    const [invite] = await Promise.all([inviteReceived, inviteSent]);
    expect(invite.from.pseudo).toBe('Alice');

    // --- match start
    const aliceStart = once<MatchStart>(aliceSocket, 'match:start');
    const bobStart = once<MatchStart>(bobSocket, 'match:start');
    bobSocket.emit('invite:accept', { inviteId: invite.id });

    const [startA, startB] = await Promise.all([aliceStart, bobStart]);
    expect(startA.seed).toBe(startB.seed);
    expect(startA.matchId).toBe(startB.matchId);
    expect(startA.opponent.pseudo).toBe('Bob');
    expect(startB.opponent.pseudo).toBe('Alice');

    // --- progress relay
    const progressPromise = once<{ matchId: string; score: number }>(bobSocket, 'match:progress');
    aliceSocket.emit('match:progress', { matchId: startA.matchId, score: 120, lines: 2, combo: 1 });
    const progress = await progressPromise;
    expect(progress.score).toBe(120);

    // --- results, with Alice trying to cheat
    const alicePlay = play(startA.seed, 6);
    const bobPlay = play(startB.seed, 3);

    const resultForAlice = once<MatchResult>(aliceSocket, 'match:end');
    const resultForBob = once<MatchResult>(bobSocket, 'match:end');

    aliceSocket.emit('match:end', {
      matchId: startA.matchId,
      score: 999_999,
      lines: 99,
      moves: alicePlay.log,
    });
    bobSocket.emit('match:end', {
      matchId: startB.matchId,
      score: bobPlay.score,
      lines: bobPlay.lines,
      moves: bobPlay.log,
    });

    const [resultA, resultB] = await Promise.all([resultForAlice, resultForBob]);
    expect(resultA.matchId).toBe(startA.matchId);
    expect(resultB.matchId).toBe(startA.matchId);

    const aliceResult = resultA.p1.user.id === alice.id ? resultA.p1 : resultA.p2;
    const bobResult = resultA.p1.user.id === bob.id ? resultA.p1 : resultA.p2;

    // The server trusts the replay, not the claimed score.
    expect(aliceResult.score).toBe(alicePlay.score);
    expect(aliceResult.score).toBeLessThan(999_999);
    expect(bobResult.score).toBe(bobPlay.score);

    const expectedWinner =
      aliceResult.score === bobResult.score
        ? null
        : aliceResult.score > bobResult.score
          ? alice.id
          : bob.id;
    expect(resultA.winnerId).toBe(expectedWinner);
    expect(resultB.winnerId).toBe(expectedWinner);
  });
});

describe('friends', () => {
  it('requests, accepts and lists a friend', async () => {
    const carol = modules.ensureUser({ deviceId: 'device-carol-0001', pseudo: 'Carol', lang: 'fr' });
    const dave = modules.ensureUser({ deviceId: 'device-dave-00001', pseudo: 'Dave', lang: 'fr' });

    const carolSocket = connect(await modules.issueToken(carol.id));
    const daveSocket = connect(await modules.issueToken(dave.id));
    await Promise.all([waitConnected(carolSocket), waitConnected(daveSocket)]);

    const request = once<PublicUser>(daveSocket, 'friend:request');
    carolSocket.emit('friend:request', { code: dave.code });
    const incoming = await request;
    expect(incoming.pseudo).toBe('Carol');

    const acceptedForCarol = once<PublicUser>(carolSocket, 'friend:accepted');
    daveSocket.emit('friend:accept', { userId: carol.id });
    const accepted = await acceptedForCarol;
    expect(accepted.pseudo).toBe('Dave');

    const carolFriends = await new Promise<PublicUser[]>((resolve) => {
      carolSocket.emit('friend:list');
      carolSocket.once('friend:list', (users: PublicUser[]) => resolve(users));
    });
    expect(carolFriends.map((user) => user.pseudo)).toContain('Dave');
  });
});
