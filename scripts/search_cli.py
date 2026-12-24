from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys
import urllib.error
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parent.parent


def validate_stack() -> int:
    """Verify deployment manifests, privacy settings, and secret isolation offline."""
    required_files = [
        "docker-compose.yml",
        ".env.example",
        "searxng/settings.yml",
        "searxng/limiter.toml",
        "scripts/setup.sh",
    ]
    missing = [f for f in required_files if not (ROOT / f).exists()]
    if missing:
        print(f"[FAIL] Missing required file(s): {', '.join(missing)}")
        return 1

    compose_txt = (ROOT / "docker-compose.yml").read_text(encoding="utf-8")
    settings_txt = (ROOT / "searxng/settings.yml").read_text(encoding="utf-8")

    checks = [
        ("SearXNG container defined", "searxng/searxng" in compose_txt),
        ("Valkey rate-limit store defined", "valkey/valkey" in compose_txt),
        ("Least-privilege cap_drop ALL", "cap_drop:" in compose_txt and "- ALL" in compose_txt),
        ("Loopback-only port binding", "127.0.0.1:" in compose_txt),
        ("No hardcoded secret in settings.yml", "secret_key:" not in settings_txt),
        ("Privacy image_proxy enabled", "image_proxy: true" in settings_txt),
        ("POST method enabled to keep queries out of URL logs", 'method: "POST"' in settings_txt),
        ("JSON API output enabled", "- json" in settings_txt),
    ]

    failed = 0
    for label, passed in checks:
        tag = "PASS" if passed else "FAIL"
        print(f"  [{tag}] {label}")
        if not passed:
            failed += 1

    if failed:
        print(f"\n[FAILED] {failed} stack validation check(s) failed.")
        return 1

    print("\n[OK] All Docker & SearXNG privacy configuration checks passed.")
    return 0


def run_query(base_url: str, query: str, limit: int) -> int:
    """Query a running local SearXNG instance via its JSON endpoint."""
    endpoint = base_url.rstrip("/") + "/search"
    params = urllib.parse.urlencode({"q": query, "format": "json"})
    url = f"{endpoint}?{params}"

    req = urllib.request.Request(url, headers={"User-Agent": "PrivateSearchCLI/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
    except urllib.error.URLError as exc:
        print(f"[ERROR] Could not reach {endpoint}: {exc}")
        print("Start the stack first with: docker compose up -d")
        return 1

    results = payload.get("results", [])[:limit]
    if not results:
        print("No results returned.")
        return 0

    for idx, item in enumerate(results, 1):
        title = item.get("title", "(untitled)")
        link = item.get("url", "")
        engines = ", ".join(item.get("engines", []))
        print(f"{idx}. {title}\n   {link}\n   [engines: {engines}]")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate or query the self-hosted SearXNG engine.")
    parser.add_argument("--validate", action="store_true", help="Run offline config & security checks.")
    parser.add_argument("--query", type=str, help="Run a search query against a live local instance.")
    parser.add_argument("--url", default="[http://127.0.0.1:8080](http://127.0.0.1:8080)", help="Base URL of SearXNG instance.")
    parser.add_argument("--limit", type=int, default=5, help="Max results to display.")
    args = parser.parse_args()

    if args.validate or not args.query:
        return validate_stack()
    return run_query(args.url, args.query, args.limit)


if __name__ == "__main__":
    raise SystemExit(main())
