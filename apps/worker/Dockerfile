# syntax=docker/dockerfile:1.7

ARG NODE_IMAGE=node:24.18.0-alpine3.23@sha256:595398b0081eacda8e1c4c5b97b76cd1020e4d58a8ebcb4843b9bca1e79e7436
ARG NPM_VERSION=11.8.0

FROM ${NODE_IMAGE} AS dependencies
ARG NPM_VERSION
WORKDIR /app
RUN npm install --global "npm@${NPM_VERSION}"
RUN npm --version

COPY package.json package-lock.json .npmrc ./
COPY apps/web/package.json apps/web/package.json
COPY apps/worker/package.json apps/worker/package.json
COPY packages/config/package.json packages/config/package.json
COPY packages/logging/package.json packages/logging/package.json
RUN npm ci

FROM dependencies AS builder
COPY tsconfig.base.json ./
COPY packages/config packages/config
COPY packages/logging packages/logging
COPY apps/worker apps/worker
RUN npm run build --workspace=@aso/config \
    && npm run build --workspace=@aso/logging \
    && npm run build --workspace=@aso/worker

FROM ${NODE_IMAGE} AS production-dependencies
ARG NPM_VERSION
WORKDIR /app
RUN npm install --global "npm@${NPM_VERSION}"
RUN npm --version
COPY package.json package-lock.json .npmrc ./
COPY apps/web/package.json apps/web/package.json
COPY apps/worker/package.json apps/worker/package.json
COPY packages/config/package.json packages/config/package.json
COPY packages/logging/package.json packages/logging/package.json
RUN npm ci --omit=dev --workspace=@aso/worker --include-workspace-root=false

FROM ${NODE_IMAGE} AS runtime
ARG APP_REVISION=container-build
ARG APP_VERSION=0.1.0
WORKDIR /app
ENV APP_ENV=production \
    APP_REVISION=${APP_REVISION} \
    APP_VERSION=${APP_VERSION} \
    LOG_LEVEL=info \
    NODE_ENV=production \
    WORKER_HEALTH_HOST=0.0.0.0 \
    WORKER_HEALTH_PORT=8081 \
    WORKER_SHUTDOWN_TIMEOUT_MS=10000

COPY --from=production-dependencies --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/packages/config/package.json ./packages/config/package.json
COPY --from=builder --chown=node:node /app/packages/config/dist ./packages/config/dist
COPY --from=builder --chown=node:node /app/packages/logging/package.json ./packages/logging/package.json
COPY --from=builder --chown=node:node /app/packages/logging/dist ./packages/logging/dist
COPY --from=builder --chown=node:node /app/apps/worker/package.json ./apps/worker/package.json
COPY --from=builder --chown=node:node /app/apps/worker/dist ./apps/worker/dist

USER node
EXPOSE 8081
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.WORKER_HEALTH_PORT || 8081}/health/ready`).then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"]
CMD ["node", "apps/worker/dist/index.js"]
