#!/usr/bin/env bash
set -euo pipefail

# Sauvegarde à chaud de la base SQLite (compatible mode WAL) via node:sqlite VACUUM INTO.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
BACKUP_DIR="${BACKUP_DIR:-$REPO_DIR/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
TIMESTAMP="$(date +%Y%m%d-%H%M%S)"
TARGET_FILE="$BACKUP_DIR/blockparty-$TIMESTAMP.db"
TMP_IN_CONTAINER="/tmp/blockparty-backup.db"

mkdir -p "$BACKUP_DIR"

cd "$REPO_DIR"

docker compose exec -T app node -e "
const { DatabaseSync } = require('node:sqlite');
const { rmSync } = require('node:fs');
const dbPath = process.env.DATABASE_PATH || '/data/blockparty.db';
rmSync('${TMP_IN_CONTAINER}', { force: true });
const db = new DatabaseSync(dbPath);
db.exec('PRAGMA busy_timeout = 5000');
db.exec(\"VACUUM INTO '${TMP_IN_CONTAINER}'\");
db.close();
"

docker compose cp "app:${TMP_IN_CONTAINER}" "$TARGET_FILE"

docker compose exec -T app rm -f "${TMP_IN_CONTAINER}"

find "$BACKUP_DIR" -maxdepth 1 -type f -name 'blockparty-*.db' -mtime +"$RETENTION_DAYS" -delete

echo "Sauvegarde SQLite réussie : $TARGET_FILE"
