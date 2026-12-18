# syntax=docker/dockerfile:1
# Multi-stage build: one image per target (app, worker) from the same codebase (constitution V).

FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:24-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
RUN addgroup -S pantry && adduser -S pantry -G pantry
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY --from=build /app/public ./public
COPY package.json next.config.ts tsconfig.json drizzle.config.ts ./
COPY messages ./messages
COPY drizzle ./drizzle
COPY scripts ./scripts
COPY src ./src
USER pantry

FROM runtime AS app
EXPOSE 3000
ENV PORT=3000 HOSTNAME=0.0.0.0
CMD ["sh", "-c", "npm run db:migrate && npm start"]

FROM runtime AS worker
CMD ["npm", "run", "worker"]
