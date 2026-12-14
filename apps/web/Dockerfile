# syntax=docker/dockerfile:1
# Build the React app and serve it with nginx (which also proxies /api and
# /socket.io to the api service). Run from the repo root:
#   docker build -f apps/web/Dockerfile -t shl-web .

# ---- build ----
FROM node:20-slim AS build
RUN corepack enable
WORKDIR /app

COPY pnpm-workspace.yaml pnpm-lock.yaml package.json tsconfig.base.json ./
COPY packages/database/package.json packages/database/
COPY packages/validation/package.json packages/validation/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile

COPY packages ./packages
COPY apps/web ./apps/web

RUN pnpm --filter @shl/validation build && pnpm --filter @shl/web build

# ---- runtime ----
FROM nginx:1.27-alpine AS runtime
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
