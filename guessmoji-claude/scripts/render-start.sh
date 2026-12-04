#!/bin/sh
# Container start command (see Dockerfile and DEPLOY.md).
# 1. Restore the database from cloud storage (Render's disk starts empty every time).
# 2. Run the app under Litestream, which streams every change back to cloud storage.
set -eu

: "${DATABASE_PATH:?DATABASE_PATH must be set}"
PORT="${PORT:-10000}"

# Refuse to start without backup storage: otherwise every account and score would be
# silently lost at the next restart or spin-down.
for v in LITESTREAM_BUCKET LITESTREAM_ENDPOINT LITESTREAM_REGION LITESTREAM_ACCESS_KEY_ID LITESTREAM_SECRET_ACCESS_KEY; do
  eval "val=\${$v:-}"
  if [ -z "$val" ]; then
    echo "render-start: $v is not set; refusing to start without database backup storage." >&2
    exit 1
  fi
done

mkdir -p "$(dirname "$DATABASE_PATH")"
echo "render-start: restoring database from s3://$LITESTREAM_BUCKET (if a backup exists)"
litestream restore -config /etc/litestream.yml -if-db-not-exists -if-replica-exists "$DATABASE_PATH"

echo "render-start: starting GuessMoji on port $PORT"
exec litestream replicate -config /etc/litestream.yml \
  -exec "node_modules/.bin/next start -H 0.0.0.0 -p $PORT"
