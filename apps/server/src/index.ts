import { existsSync } from 'node:fs';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import Fastify from 'fastify';
import { z } from 'zod';
import { AuthDeviceSchema, LangSchema } from '@blockparty/protocol';
import { issueToken, userIdFromHeader } from './auth';
import { config } from './config';
import {
  closeDb,
  ensureUser,
  getDb,
  getUser,
  getUserByCode,
  listFriendRequests,
  listFriends,
  matchHistory,
  playerRank,
  recordBestScore,
  topPlayers,
  updateUser,
} from './db';
import { createRealtime, type RealtimeHandle } from './realtime';

// node:sqlite is still flagged experimental; hide just that one warning so the
// dev console stays readable without swallowing unrelated process warnings.
const originalEmit = process.emitWarning.bind(process);
process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
  const text = typeof warning === 'string' ? warning : warning?.message ?? '';
  if (text.includes('SQLite is an experimental feature')) return;
  return (originalEmit as (...args: unknown[]) => void)(warning, ...rest);
}) as typeof process.emitWarning;

const UpdateMeSchema = z.object({
  pseudo: z.string().trim().min(3).max(16).optional(),
  avatar: z.number().int().min(0).max(7).optional(),
  lang: LangSchema.optional(),
});

const ScoreSchema = z.object({
  score: z.number().int().min(0).max(10_000_000),
});

const app = Fastify({
  logger: {
    level: process.env.LOG_LEVEL ?? (config.isProd ? 'info' : 'debug'),
  },
  trustProxy: true,
  bodyLimit: 64 * 1024,
});

let realtime: RealtimeHandle | null = null;

await app.register(cors, {
  origin(origin, callback) {
    if (!origin || !config.isProd) return callback(null, true);
    if (config.corsOrigins.includes(origin)) return callback(null, true);
    return callback(null, false);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
});

app.get('/health', async () => {
  const row = getDb().prepare('SELECT 1 AS ok').get() as unknown as { ok: number };
  return {
    ok: row.ok === 1,
    uptime: Math.round(process.uptime()),
    version: '0.1.0',
    now: Date.now(),
  };
});

app.get('/api/stats', async () => realtime?.stats() ?? { online: 0, matches: 0, invites: 0 });

app.post('/api/auth/device', async (request, reply) => {
  const parsed = AuthDeviceSchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.code(400).send({ error: 'invalid-payload', details: parsed.error.issues });
  }

  const user = ensureUser(parsed.data);
  const token = await issueToken(user.id);
  return {
    token,
    user: {
      id: user.id,
      code: user.code,
      pseudo: user.pseudo,
      avatar: user.avatar,
      lang: user.lang,
      online: false,
      status: 'idle' as const,
    },
  };
});

async function requireUser(header: string | undefined): Promise<string | null> {
  return userIdFromHeader(header);
}

app.get('/api/me', async (request, reply) => {
  const userId = await requireUser(request.headers.authorization);
  if (!userId) return reply.code(401).send({ error: 'unauthorized' });
  const user = getUser(userId);
  if (!user) return reply.code(401).send({ error: 'unauthorized' });
  return {
    id: user.id,
    code: user.code,
    pseudo: user.pseudo,
    avatar: user.avatar,
    lang: user.lang,
    bestScore: user.bestScore,
    online: false,
    status: 'idle' as const,
  };
});

app.patch('/api/me', async (request, reply) => {
  const userId = await requireUser(request.headers.authorization);
  if (!userId) return reply.code(401).send({ error: 'unauthorized' });

  const parsed = UpdateMeSchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.code(400).send({ error: 'invalid-payload', details: parsed.error.issues });
  }

  const user = updateUser(userId, parsed.data);
  if (!user) return reply.code(401).send({ error: 'unauthorized' });
  return { user };
});

app.post('/api/score', async (request, reply) => {
  const userId = await requireUser(request.headers.authorization);
  if (!userId) return reply.code(401).send({ error: 'unauthorized' });

  const parsed = ScoreSchema.safeParse(request.body);
  if (!parsed.success) return reply.code(400).send({ error: 'invalid-payload' });

  const best = recordBestScore(userId, parsed.data.score);
  return { best };
});

app.get('/api/leaderboard', async (request) => {
  const raw = Number((request.query as { limit?: string }).limit ?? 20);
  const limit = Number.isFinite(raw) ? Math.max(1, Math.min(50, Math.trunc(raw))) : 20;
  const userId = await requireUser(request.headers.authorization);
  return {
    players: topPlayers(limit).map((user) => ({
      id: user.id,
      code: user.code,
      pseudo: user.pseudo,
      avatar: user.avatar,
      lang: user.lang,
      bestScore: user.bestScore,
    })),
    me: userId ? playerRank(userId) : null,
  };
});

app.get('/api/users/:code', async (request, reply) => {
  const { code } = request.params as { code: string };
  const user = getUserByCode(code);
  if (!user) return reply.code(404).send({ error: 'not-found' });
  return {
    id: user.id,
    code: user.code,
    pseudo: user.pseudo,
    avatar: user.avatar,
    lang: user.lang,
    bestScore: user.bestScore,
  };
});

app.get('/api/friends', async (request, reply) => {
  const userId = await requireUser(request.headers.authorization);
  if (!userId) return reply.code(401).send({ error: 'unauthorized' });
  return {
    friends: listFriends(userId).map((user) => ({
      id: user.id,
      code: user.code,
      pseudo: user.pseudo,
      avatar: user.avatar,
      lang: user.lang,
    })),
    pending: listFriendRequests(userId).map((user) => ({
      id: user.id,
      code: user.code,
      pseudo: user.pseudo,
      avatar: user.avatar,
      lang: user.lang,
    })),
  };
});

app.get('/api/matches', async (request, reply) => {
  const userId = await requireUser(request.headers.authorization);
  if (!userId) return reply.code(401).send({ error: 'unauthorized' });

  const matches = matchHistory(userId, 20).map((match) => {
    const isP1 = match.p1Id === userId;
    const opponentId = isP1 ? match.p2Id : match.p1Id;
    const opponent = getUser(opponentId);
    const myScore = (isP1 ? match.p1Score : match.p2Score) ?? 0;
    const opponentScore = (isP1 ? match.p2Score : match.p1Score) ?? 0;
    const outcome =
      match.winnerId === null ? 'draw' : match.winnerId === userId ? 'win' : 'loss';

    return {
      ...match,
      myScore,
      opponentScore,
      outcome,
      opponent: opponent
        ? {
            id: opponent.id,
            code: opponent.code,
            pseudo: opponent.pseudo,
            avatar: opponent.avatar,
          }
        : {
            id: opponentId,
            code: '------',
            pseudo: 'Player',
            avatar: 0,
          },
    };
  });

  return { matches };
});

if (config.publicDir && existsSync(config.publicDir)) {
  await app.register(fastifyStatic, {
    root: config.publicDir,
    prefix: '/',
    cacheControl: false,
    index: ['index.html'],
    setHeaders(res, filePath) {
      if (filePath.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-cache');
      } else if (config.isProd) {
        res.setHeader('Cache-Control', 'public, max-age=604800');
      } else {
        res.setHeader('Cache-Control', 'no-store');
      }
    },
  });

  app.setNotFoundHandler((request, reply) => {
    if (request.method === 'GET' && !request.url.startsWith('/api') && request.url !== '/health') {
      const accepts = request.headers.accept ?? '';
      if (accepts.includes('text/html')) {
        return reply.type('text/html').sendFile('index.html');
      }
    }
    return reply.code(404).send({ error: 'not-found' });
  });
} else {
  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith('/api')) return reply.code(404).send({ error: 'not-found' });
    return reply
      .code(404)
      .send({ error: 'not-found', hint: 'Build the client and set PUBLIC_DIR to serve it.' });
  });
}

app.setErrorHandler((error: import('fastify').FastifyError, request, reply) => {
  request.log.error({ err: error }, 'request failed');
  const status = typeof error.statusCode === 'number' ? error.statusCode : 500;
  return reply.code(status).send({
    error: status >= 500 ? 'internal-error' : error.code ?? 'request-failed',
    message: config.isProd ? undefined : error.message,
  });
});

await app.ready();

// Socket.IO rides on the same HTTP server as the REST API.
realtime = createRealtime(app.server);

await app.listen({ port: config.port, host: config.host }).catch((error: unknown) => {
  app.log.error(error);
  process.exit(1);
});

app.log.info(
  `Party Block Arena server ready on http://${config.host === '0.0.0.0' ? 'localhost' : config.host}:${config.port}`,
);

const shutdown = async (signal: string): Promise<void> => {
  app.log.info(`received ${signal}, shutting down`);
  try {
    await realtime?.close();
    await app.close();
    closeDb();
  } finally {
    process.exit(0);
  }
};

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
