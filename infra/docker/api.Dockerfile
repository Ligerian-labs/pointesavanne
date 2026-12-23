FROM oven/bun:1.3.14-slim

WORKDIR /app

COPY package.json bun.lock tsconfig.base.json ./
COPY packages/domain/package.json packages/domain/package.json
COPY apps/api/package.json apps/api/package.json
COPY apps/client/package.json apps/client/package.json

RUN bun install --frozen-lockfile --ignore-scripts

COPY packages/domain packages/domain
COPY apps/api apps/api

RUN mkdir -p /var/lib/pointesavanne/files

ENV HTTP_PORT=3000
ENV FILES_DIR=/var/lib/pointesavanne/files
ENV LOG_LEVEL=info
ENV LOG_FORMAT=json

WORKDIR /app/apps/api
EXPOSE 3000

CMD ["bun", "src/main.ts"]
