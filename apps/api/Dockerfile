# syntax=docker/dockerfile:1
# Multi-stage build for the NestJS API. Debian slim (glibc) for best native-module
# compatibility (@node-rs/argon2, Prisma engines). Run from the repo root:
#   docker build -f apps/api/Dockerfile -t shl-api .

# ---- build ----
FROM node:20-slim AS build
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
RUN corepack enable
WORKDIR /app

# Workspace manifests first (better layer caching). All four are needed so the
# frozen install matches the lockfile.
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json tsconfig.base.json ./
COPY packages/database/package.json packages/database/
COPY packages/validation/package.json packages/validation/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile

# Sources
COPY packages ./packages
COPY apps/api ./apps/api

RUN pnpm --filter @shl/validation build \
 && pnpm --filter @shl/database generate \
 && pnpm --filter @shl/database build \
 && pnpm --filter @shl/api build

# ---- runtime ----
FROM node:20-slim AS runtime
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
RUN corepack enable
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app ./
EXPOSE 3001

# Apply migrations, then start the API.
CMD ["sh", "-lc", "pnpm --filter @shl/database migrate:deploy && node apps/api/dist/main.js"]
