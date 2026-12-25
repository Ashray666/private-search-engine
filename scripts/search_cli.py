#!/usr/bin/env python3
"""Search your private instance from the terminal, and check that it's set up safely."""
from __future__ import annotations

import argparse
import ipaddress
import json
from pathlib import Path
import sys
import urllib.error
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
TIMEOUT = 20


def read_env() -> dict[str, str]:
    path = ROOT / ".env"
    if not path.exists():
        return {}
    lines = (line.strip() for line in path.read_text(encoding="utf-8").splitlines())
    return dict(line.split("=", 1) for line in lines if "=" in line and not line.startswith("#"))


def default_url(env: dict[str, str]) -> str:
    return f"http://127.0.0.1:{env.get('SEARXNG_PORT') or 8080}"


# ---------------------------------------------------------------- configuration


def load_config() -> dict:
    try:
        import yaml
    except ImportError:
        raise SystemExit("--validate and --check need PyYAML: pip install pyyaml") from None
    import tomllib

    return {
        "compose": yaml.safe_load((ROOT / "docker-compose.yml").read_text(encoding="utf-8")),
        "settings": yaml.safe_load((ROOT / "searxng/settings.yml").read_text(encoding="utf-8")),
        "limiter": tomllib.loads((ROOT / "searxng/limiter.toml").read_text(encoding="utf-8")),
    }


def declared_engines(settings: dict) -> list[str]:
    defaults = settings.get("use_default_settings")
    return defaults.get("engines", {}).get("keep_only", []) if isinstance(defaults, dict) else []


def config_checks(config: dict) -> list[tuple[str, bool]]:
    compose, settings = config["compose"], config["settings"]
    services, networks = compose["services"], compose["networks"]
    searxng, valkey = services["searxng"], services["valkey"]
    server, search, general = settings["server"], settings["search"], settings["general"]

    engines = declared_engines(settings)
    overrides = {e["name"] for e in settings.get("engines", [])}
    gateway = networks["search_net"]["ipam"]["config"][0]["gateway"]
    passed = [ipaddress.ip_network(n) for n in config["limiter"]["botdetection"]["ip_lists"]["pass_ip"]]

    return [
        # What engines and logs can learn
        (f"Only the {len(engines)} listed engines run", bool(engines) and overrides <= set(engines)),
        ("Wikipedia has the contact address it requires", "wikipedia" not in engines or bool(general.get("contact_url"))),
        ("Typing sends nothing until you search", not search.get("autocomplete")),
        ("Searches are sent with POST, so they stay out of URLs", server.get("method") == "POST"),
        ("Images load through the server", server.get("image_proxy") is True),
        ("Usage statistics are off", general.get("enable_metrics") is False),
        ("SearXNG's log, which can hold failed searches, isn't kept",
         searxng.get("logging", {}).get("driver") == "${SEARXNG_LOG_DRIVER:-none}"),
        # Who can reach it
        ("Only this computer can open it", all(str(p).startswith("127.0.0.1:") for p in searxng["ports"])),
        ("Valkey has no open port and no internet access",
         "ports" not in valkey and valkey["networks"] == ["cache_net"] and networks["cache_net"].get("internal") is True),
        ("The rate limiter skips this computer only",
         server.get("limiter") is True and all(n.is_loopback or str(n) == f"{gateway}/32" for n in passed)),
        # What a break-in could do
        ("Containers have no Linux capabilities",
         all(s.get("cap_drop") == ["ALL"] and not s.get("cap_add") for s in services.values())),
        ("Containers can't gain privileges",
         all("no-new-privileges:true" in s.get("security_opt", []) for s in services.values())),
        ("Containers run as ordinary users", all(str(s.get("user", "0")).split(":")[0] != "0" for s in services.values())),
        ("Container files are read-only",
         all(s.get("read_only") is True for s in services.values()) and all(v.endswith(":ro") for v in searxng["volumes"])),
        ("The secret key isn't in the settings file", "secret_key" not in server),
    ]


def validate() -> int:
    checks = config_checks(load_config())
    for label, ok in checks:
        print(f"  {'PASS' if ok else 'FAIL'}  {label}")
    failed = sum(not ok for _, ok in checks)
    print(f"\n{len(checks) - failed} of {len(checks)} checks passed")
    return 1 if failed else 0


# -------------------------------------------------------------- running instance


def fetch(url: str, data: dict | None = None) -> bytes:
    body = urllib.parse.urlencode(data).encode() if data is not None else None
    request = urllib.request.Request(url, data=body, headers={"Accept": "application/json"})
    # Talk to the instance directly, whatever proxy the system uses
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(request, timeout=TIMEOUT) as response:
        return response.read()


def explain(exc: Exception, url: str) -> str:
    if isinstance(exc, urllib.error.HTTPError):
        if exc.code == 429:
            return "The rate limiter refused this request. Its allow list is searxng/limiter.toml."
        if exc.code == 403:
            return "This instance doesn't allow JSON output. Add json to search.formats in its settings."
        return f"{url} answered with error {exc.code}."
    return f"Can't reach {url}. Start it with scripts/setup.sh. ({getattr(exc, 'reason', exc)})"


def failures(payload: dict) -> str:
    return ", ".join(f"{name} ({reason})" for name, reason in payload.get("unresponsive_engines", []))


def query(url: str, text: str, limit: int, category: str | None, as_json: bool) -> int:
    data = {"q": text, "format": "json"}
    if category:
        data["categories"] = category
    payload = json.loads(fetch(f"{url}/search", data))
    results = payload.get("results", [])[:limit]

    if as_json:
        print(json.dumps(results, indent=2, ensure_ascii=False))
        return 0 if results else 1

    boxes = payload.get("infoboxes", [])
    for box in boxes:
        print(f"{box.get('infobox', '')}\n   {box.get('content', '')}\n   {box.get('id', '')}\n   from {box.get('engine', '')}\n")
    for number, item in enumerate(results, 1):
        print(f"{number}. {item.get('title') or '(untitled)'}\n   {item.get('url', '')}\n   from {', '.join(item.get('engines', []))}")
    if not results and not boxes:
        print("No results.")
    if failures(payload):
        print(f"\nDidn't answer: {failures(payload)}")
    return 0 if results or boxes else 1


def check(url: str) -> int:
    """Compare the engines that really started with the ones the settings list."""
    wanted = declared_engines(load_config()["settings"])
    fetch(f"{url}/healthz")
    running = [e["name"] for e in json.loads(fetch(f"{url}/config"))["engines"] if e["enabled"]]
    missing, extra = sorted(set(wanted) - set(running)), sorted(set(running) - set(wanted))

    print(f"{url} is up. {len(wanted) - len(missing)} of {len(wanted)} listed engines are running.")
    if missing:
        print(f"  Not running: {', '.join(missing)}")
    if extra:
        print(f"  Running but not listed: {', '.join(extra)}")
    return 1 if missing or extra else 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument("--query", metavar="TEXT", help="search and print the results")
    action.add_argument("--check", action="store_true", help="check that the running instance uses only the listed engines")
    action.add_argument("--validate", action="store_true", help="check the configuration files, without starting anything")
    parser.add_argument("--limit", type=int, default=5, metavar="N", help="how many results to print (default 5)")
    parser.add_argument("--category", metavar="NAME", help="general (default), it or science")
    parser.add_argument("--json", action="store_true", help="print the results as JSON")
    parser.add_argument("--url", default=default_url(read_env()), help="address of your instance (default %(default)s)")
    args = parser.parse_args(argv)

    if args.validate:
        return validate()
    url = args.url.rstrip("/")
    try:
        return check(url) if args.check else query(url, args.query, args.limit, args.category, args.json)
    except OSError as exc:
        print(explain(exc, url), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
