# GuessMoji container for Render (free web service). See DEPLOY.md.
# Render's disk is wiped on every restart, so Litestream restores the SQLite database
# from cloud storage at start-up and streams every change back to it while running.

# ---- Build ---------------------------------------------------------------
FROM node:24-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

# ---- Run -----------------------------------------------------------------
FROM node:24-bookworm-slim
ARG LITESTREAM_VERSION=0.5.19
# From the release's published checksums.txt; the build fails if the download doesn't match.
ARG LITESTREAM_SHA256=35d6df14ea5462e442a56f819318a6fd305ae7d9f8a5d9b71b27662124c2ec87

RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl \
 && curl -fsSL -o /tmp/litestream.tar.gz \
      "https://github.com/benbjohnson/litestream/releases/download/v${LITESTREAM_VERSION}/litestream-${LITESTREAM_VERSION}-linux-x86_64.tar.gz" \
 && echo "${LITESTREAM_SHA256}  /tmp/litestream.tar.gz" | sha256sum -c - \
 && tar -xzf /tmp/litestream.tar.gz -C /usr/local/bin litestream \
 && rm /tmp/litestream.tar.gz \
 && apt-get purge -y curl && apt-get autoremove -y && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    DATABASE_PATH=/var/data/guessmoji.db

COPY --from=build /app/package.json /app/next.config.ts ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY litestream.yml /etc/litestream.yml
COPY scripts/render-start.sh ./scripts/render-start.sh

RUN mkdir -p /var/data && chown -R node:node /var/data /app/.next
USER node

CMD ["sh", "scripts/render-start.sh"]
