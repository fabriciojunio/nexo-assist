FROM node:22.22.0-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 MASTRA_TELEMETRY_DISABLED=true

FROM base AS dependencies
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY packages/agent/package.json packages/agent/
COPY packages/core/package.json packages/core/
COPY packages/database/package.json packages/database/
COPY packages/telemetry/package.json packages/telemetry/
COPY services/tickets/package.json services/tickets/
RUN npm ci --ignore-scripts

FROM dependencies AS build
COPY . .
RUN npm run build && npm prune --omit=dev --ignore-scripts && rm -rf apps/web/.next/cache

FROM base AS runtime
ENV NODE_ENV=production
RUN mkdir /data && chown node:node /data
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/package.json ./
COPY --from=build /app/packages packages
USER node
VOLUME /data

FROM runtime AS tickets
COPY --from=build /app/services services
ENV TICKETS_HOST=0.0.0.0 TICKETS_DB=/data/tickets.db
WORKDIR /app/services/tickets
EXPOSE 4000
CMD ["node", "src/main.ts"]

FROM runtime AS web
COPY --from=build /app/services services
COPY --from=build --chown=node:node /app/apps/web apps/web
COPY --from=build /app/scripts/contas.ts scripts/
ENV WEB_DB=/data/nexo.db
WORKDIR /app/apps/web
EXPOSE 3000
CMD ["node", "/app/node_modules/next/dist/bin/next", "start", "--port", "3000"]
