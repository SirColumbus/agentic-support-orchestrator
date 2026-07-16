# syntax=docker/dockerfile:1.7

ARG NODE_IMAGE=node:24.18.0-alpine3.23@sha256:595398b0081eacda8e1c4c5b97b76cd1020e4d58a8ebcb4843b9bca1e79e7436
ARG NPM_VERSION=11.8.0

FROM ${NODE_IMAGE} AS dependencies
ARG NPM_VERSION
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm install --global "npm@${NPM_VERSION}"
RUN npm --version

COPY package.json package-lock.json .npmrc ./
COPY apps/web/package.json apps/web/package.json
COPY apps/worker/package.json apps/worker/package.json
COPY packages/config/package.json packages/config/package.json
COPY packages/logging/package.json packages/logging/package.json
RUN npm ci

FROM dependencies AS builder
ARG APP_ORIGIN=http://127.0.0.1:3000
ARG APP_REVISION=container-build
ARG APP_VERSION=0.1.0
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY=container-public-placeholder-at-least-twenty-characters
ARG NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
ENV APP_ENV=production \
    APP_ORIGIN=${APP_ORIGIN} \
    APP_REVISION=${APP_REVISION} \
    APP_VERSION=${APP_VERSION} \
    HOSTNAME=0.0.0.0 \
    LOG_LEVEL=info \
    NEXT_PUBLIC_APP_ENV=production \
    NEXT_PUBLIC_SUPABASE_ANON_KEY=${NEXT_PUBLIC_SUPABASE_ANON_KEY} \
    NEXT_PUBLIC_SUPABASE_URL=${NEXT_PUBLIC_SUPABASE_URL} \
    PORT=3000

COPY tsconfig.base.json ./
COPY scripts/prepare-web-runtime.mjs scripts/prepare-web-runtime.mjs
COPY packages/config packages/config
COPY packages/logging packages/logging
COPY apps/web apps/web
RUN npm run build --workspace=@aso/config \
    && npm run build --workspace=@aso/logging \
    && npm run build --workspace=@aso/web

FROM ${NODE_IMAGE} AS runtime
ARG APP_REVISION=container-build
ARG APP_VERSION=0.1.0
WORKDIR /app
ENV APP_ENV=production \
    APP_ORIGIN=http://127.0.0.1:3000 \
    APP_REVISION=${APP_REVISION} \
    APP_VERSION=${APP_VERSION} \
    HOSTNAME=0.0.0.0 \
    LOG_LEVEL=info \
    NEXT_PUBLIC_APP_ENV=production \
    NEXT_PUBLIC_SUPABASE_ANON_KEY=container-public-placeholder-at-least-twenty-characters \
    NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 \
    NODE_ENV=production \
    PORT=3000

COPY --from=builder --chown=node:node /app/apps/web/.next/standalone ./

USER node
EXPOSE 3000
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT || 3000}/api/health/ready`).then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"]
CMD ["node", "start-web.mjs"]
