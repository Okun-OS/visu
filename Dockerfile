# Visu – App (statischer Next.js-Export) und Online-Server in einem Container (z. B. Railway).
# Anleitung: docs/deploy-railway.md

FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# App mit Vorschlag „Server = diese Adresse“ bauen, danach den Server in eine Datei bündeln
RUN npm run build:railway

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production \
    HOST=:: \
    PORT=8080 \
    VISU_STATIC_DIR=/app/out \
    VISU_DB=/data/visu.sqlite \
    TRUST_PROXY=1 \
    VISU_CLIENT_IP_HEADER=x-real-ip
COPY --from=build /app/out ./out
COPY --from=build /app/dist ./dist
COPY --from=build /app/package.json ./package.json
# /data ist der Einhängepunkt des Railway-Volumes (Datenbank). Ohne Volume gehen Daten beim Neustart verloren.
RUN mkdir -p /data
EXPOSE 8080
CMD ["node", "--disable-warning=ExperimentalWarning", "dist/server.mjs"]
