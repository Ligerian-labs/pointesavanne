FROM oven/bun:1.3.14-slim AS bun

FROM node:24-bookworm-slim AS builder
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun

WORKDIR /app

COPY package.json bun.lock tsconfig.base.json ./
COPY packages/domain/package.json packages/domain/package.json
COPY apps/api/package.json apps/api/package.json
COPY apps/client/package.json apps/client/package.json

RUN bun install --frozen-lockfile

COPY apps/client apps/client

WORKDIR /app/apps/client
RUN bun run build

FROM node:24-bookworm-slim AS runtime

WORKDIR /app/apps/client
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=4000

COPY --from=builder /app/apps/client/dist/client ./dist/client

EXPOSE 4000
CMD ["node", "dist/client/server/server.mjs"]
