#!/bin/bash
# One-time move of the existing local database (accounts, scores, progress) into the
# cloud backup storage that the Render server restores from. See DEPLOY.md, step 4.
#
# Needs: the litestream binary on PATH, and .env.deploy.local (git-ignored) containing
#   LITESTREAM_BUCKET, LITESTREAM_ENDPOINT, LITESTREAM_REGION,
#   LITESTREAM_ACCESS_KEY_ID, LITESTREAM_SECRET_ACCESS_KEY
# Run it while the Render service is NOT yet deployed (or is suspended), and stop the
# local demo first so no new games are played on the Mac after the copy is taken.
set -euo pipefail
cd "$(dirname "$0")/.."

ENV_FILE=.env.deploy.local
[ -f "$ENV_FILE" ] || { echo "Missing $ENV_FILE (see DEPLOY.md)"; exit 1; }
set -a; . "./$ENV_FILE"; set +a
command -v litestream >/dev/null || { echo "litestream not found on PATH"; exit 1; }

SRC="${1:-data/guessmoji.db}"
STAMP="$(date +%Y-%m-%d-%H%M%S)"
SNAP="data/backups/guessmoji-$STAMP-cloud-seed.db"
mkdir -p data/backups

# Consistent copy of the live database (includes anything still in the WAL file).
node -e '
  const { DatabaseSync } = require("node:sqlite");
  const [src, dest] = process.argv.slice(1);
  const db = new DatabaseSync(src);
  db.prepare("VACUUM INTO ?").run(dest);
  db.close();
  const copy = new DatabaseSync(dest);
  copy.exec("PRAGMA journal_mode = WAL");
  const n = (t) => copy.prepare(`SELECT count(*) AS n FROM ${t}`).get().n;
  console.log(`Snapshot: ${n("users")} users, ${n("puzzle_completions")} completions`);
  copy.close();
' "$SRC" "$SNAP"

echo "Uploading snapshot to s3://$LITESTREAM_BUCKET/guessmoji ..."
DATABASE_PATH="$PWD/$SNAP" litestream replicate -config litestream.yml -exec "sleep 20"
echo "Done. Local copy kept at $SNAP"
