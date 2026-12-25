#!/usr/bin/env bash
# Creates .env with a random secret, then starts the containers and waits until they're healthy.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

if ! docker compose version >/dev/null 2>&1; then
    echo "Docker with the Compose plugin is needed: https://docs.docker.com/get-docker/" >&2
    exit 1
fi

if grep -qsE '^SEARXNG_SECRET=[0-9a-f]{64}$' .env; then
    echo "Using the secret already in .env"
elif [ -f .env ]; then
    echo ".env exists but SEARXNG_SECRET isn't a 64-character hex key." >&2
    echo "Set it to the output of: openssl rand -hex 32" >&2
    exit 1
else
    (umask 077; printf 'SEARXNG_SECRET=%s\nSEARXNG_PORT=%s\n' "$(openssl rand -hex 32)" "${SEARXNG_PORT:-8080}" > .env)
    echo "Created .env with a random 256-bit secret"
fi

if ! docker compose up -d --wait --wait-timeout 180; then
    echo "It didn't start. To see why, add SEARXNG_LOG_DRIVER=json-file to .env, run this again," >&2
    echo "then read: docker compose logs searxng" >&2
    exit 1
fi
port="$(sed -n 's/^SEARXNG_PORT=//p' .env)"
echo "Ready: http://127.0.0.1:${port:-8080}"
