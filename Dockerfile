FROM node:24-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/client/package.json apps/client/package.json
COPY apps/server/package.json apps/server/package.json
COPY packages/game-core/package.json packages/game-core/package.json
COPY packages/protocol/package.json packages/protocol/package.json

RUN npm ci

COPY tsconfig.base.json ./
COPY packages ./packages
COPY apps/client ./apps/client

RUN npm run build

FROM node:24-alpine AS runner
WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/client/package.json apps/client/package.json
COPY apps/server/package.json apps/server/package.json
COPY packages/game-core/package.json packages/game-core/package.json
COPY packages/protocol/package.json packages/protocol/package.json

RUN npm ci --include=dev --workspace=@blockparty/server --include-workspace-root && npm cache clean --force

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    DATABASE_PATH=/data/blockparty.db \
    PUBLIC_DIR=/app/apps/client/dist

COPY tsconfig.base.json ./
COPY packages/game-core/src ./packages/game-core/src
COPY packages/game-core/tsconfig.json ./packages/game-core/tsconfig.json
COPY packages/protocol/src ./packages/protocol/src
COPY packages/protocol/tsconfig.json ./packages/protocol/tsconfig.json
COPY apps/server/src ./apps/server/src
COPY apps/server/tsconfig.json ./apps/server/tsconfig.json
COPY --from=builder /app/apps/client/dist ./apps/client/dist

RUN mkdir -p /data && chown -R node:node /data /app

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "--import", "tsx", "apps/server/src/index.ts"]
