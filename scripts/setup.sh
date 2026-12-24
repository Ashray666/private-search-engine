#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [ ! -f .env ]; then
    SECRET="$(openssl rand -hex 32)"
    cat > .env <<EOF
SEARXNG_SECRET=${SECRET}
SEARXNG_PORT=8080
SEARXNG_BASE_URL=http://localhost:8080/
EOF
    chmod 600 .env
    echo "[OK] Generated .env with a 256-bit random SEARXNG_SECRET."
else
    echo "[INFO] .env already exists; keeping existing configuration."
fi

docker compose up -d
echo "[OK] Private Search Engine is starting at http://127.0.0.1:8080"
