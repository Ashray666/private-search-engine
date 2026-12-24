# Private Search Engine (Self-Hosted SearXNG)

A privacy-focused, self-hosted metasearch engine aggregating results across search providers without user tracking, containerized with **Docker Compose** and **Valkey** for Linux environments.

## Architecture & Privacy Hardening
- **Metasearch Engine (`searxng/searxng`)**: Aggregates results from upstream engines with `POST` requests (keeping queries out of proxy/browser URL logs), `image_proxy: true` (masking client IPs), and telemetry metrics disabled.
- **Rate Limiter & Cache (`valkey/valkey:8-alpine`)**: Dedicated internal Valkey instance on an isolated bridge network (`search_net`) backing SearXNG's bot-protection limiter (`searxng/limiter.toml`).
- **Container Hardening (`docker-compose.yml`)**: Drops all Linux capabilities (`cap_drop: ALL`), binds only to loopback (`127.0.0.1:8080`), injects `SEARXNG_SECRET` strictly via `.env`, and configures automated `/healthz` probes.
- **Bootstrap & CLI (`scripts/setup.sh`, `scripts/search_cli.py`)**: One-command Linux setup script that generates a 256-bit secret via OpenSSL, plus a Python utility for offline config verification and live JSON API querying.

## Quick Start (Linux / Docker)
```bash
# 1. Verify configuration & privacy settings
python3 scripts/search_cli.py --validate

# 2. Generate .env secret and start containers
chmod +x scripts/setup.sh
./scripts/setup.sh

# 3. Open in browser or query via JSON API
python3 scripts/search_cli.py --query "B+ tree indexing" --limit 5
```

## Tech Stack
- Docker, Docker Compose, Linux, SearXNG, Valkey, Bash, Python 3

## Configuration & Verification Summary
Reproduce with:
```bash
python3 scripts/search_cli.py --validate
```
- **10 upstream search providers** explicitly enabled in `searxng/settings.yml` (DuckDuckGo, Google, Brave, Bing, Wikipedia, GitHub, Stack Overflow, arXiv, MDN, Reddit).
- **8/8 automated container-hardening and privacy checks passed** (`cap_drop: ALL`, loopback-only binding, `POST`-only queries, image proxy, isolated secrets).
