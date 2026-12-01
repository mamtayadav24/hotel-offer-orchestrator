# Debian-based image on purpose: the Temporal TypeScript SDK ships glibc
# native binaries, which do not work on Alpine (musl).

FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
USER node
EXPOSE 3000
# The same image runs both processes:
#   API    (default): node dist/api/server.js
#   Worker           : node dist/temporal/worker.js
CMD ["node", "dist/api/server.js"]
