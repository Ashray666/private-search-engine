# Private search engine

A search engine you run on your own computer. It asks up to ten others for you, without your cookies, account or browser details, and merges their answers into one list.

[![tests](https://github.com/Ashray666/private-search-engine/actions/workflows/tests.yml/badge.svg)](https://github.com/Ashray666/private-search-engine/actions/workflows/tests.yml)

**[Try it live](https://private-search-engine-nine.vercel.app)**

[![A search for "rust async" is spoken by a head made of plates. The plates that hold your cookies, screen and last page slide away, then 82 engines become ten](docs/assets/demo.webp)](https://private-search-engine-nine.vercel.app)

It's [SearXNG](https://github.com/searxng/searxng) and [Valkey](https://valkey.io), set up so that only your computer can open it and nothing you search for is kept.

## Start it

You need Docker with the Compose plugin, and `openssl`.

```bash
git clone https://github.com/Ashray666/private-search-engine
cd private-search-engine
./scripts/setup.sh
```

The script makes a random secret key, starts both containers and waits until they're healthy. Then open <http://127.0.0.1:8080>.

To stop it, run `docker compose down`. To use another port, set `SEARXNG_PORT` in `.env`.

## Search from the terminal

This needs Python 3.11 or newer, and nothing else.

```console
$ python3 scripts/search_cli.py --query "b+ tree" --limit 1
1. Introduction of B+ Tree - GeeksforGeeks
   https://www.geeksforgeeks.org/dbms/introduction-of-b-tree/
   from bing, duckduckgo
```

Add `--category it` to ask the programming engines, `--category science` for papers, or `--json` for JSON.

## What an engine gets to see

This is a recorded request. A stand-in took the place of an engine, and the search was sent with an account cookie, Hindi as the language and a bank as the last page visited.

| | What the engine received |
|---|---|
| Your search | The words you typed |
| Cookies and account | None |
| The page you came from | None |
| Browser and system | Chrome on macOS, though the request came from Windows |
| Language | English, from the settings file |
| Internet address | The address of the computer running this |

### What it can't hide

- **Your internet address, if you run it at home.** Engines see the address of the computer that asks, and at home that's yours. A VPN, Tor or a rented server changes it.
- **The words themselves.** If you search for your own name, the engines still see your name.
- **That you use this project, from Wikipedia.** Wikipedia requires a contact address, so it gets this repository's. Put your own in `searxng/settings.yml`.
- **The sites you open.** Once you click a result, you're visiting that site yourself.

## The ten engines

SearXNG switches on 82 engines by default, and each one it asks sees your search. This setup runs only these ten:

| When you pick | It asks |
|---|---|
| General (the default) | DuckDuckGo, Google, Brave, Bing, Wikipedia |
| IT | GitHub, Stack Overflow, MDN, Hacker News |
| Science | arXiv |

To change them, edit `searxng/settings.yml`, then restart with `docker compose restart searxng`.

Any engine can refuse a search. In the test on GitHub's servers, Google and Brave refused, while DuckDuckGo, Bing, Stack Overflow, MDN, Hacker News and arXiv answered.

## How results are ranked

When two engines list the same page, it's shown once with a higher score. Each engine adds the number of listings divided by the position it gave the page, so agreement counts for more than one high position. This is SearXNG's own formula. The live demo uses the same one, in `site/rank.js`.

## How it's locked down

```mermaid
flowchart LR
    other["Other devices"] -.-x|can't connect| searxng
    subgraph computer["Your computer"]
        you["Your browser"] -->|127.0.0.1:8080| searxng
        searxng["SearXNG"] --> valkey["Valkey<br>request counts, in memory"]
    end
    searxng -->|HTTPS| engines["Ten engines"]
```

| Protection | How |
|---|---|
| Only your computer can open it | The port is bound to `127.0.0.1` |
| Searches stay out of web addresses | They're sent with POST |
| Searches aren't logged | SearXNG's log is switched off, because it writes the full search when an engine refuses |
| Typing sends nothing | Suggestions are off until you search |
| Result images don't reveal you | They load through SearXNG |
| A break-in gets very little | Both containers run as ordinary users, with no Linux capabilities and read-only files |
| Valkey can't reach the internet | It's on an internal network with no open port |
| Bots are turned away | The rate limiter trusts only this computer |

## Checks

```bash
python3 scripts/search_cli.py --validate   # the settings files, needs PyYAML
python3 scripts/search_cli.py --check      # the running engines, needs PyYAML
python3 -m pytest                          # the search command and the checks
node --test tests/site.test.mjs            # the live demo
```

On every push, [GitHub Actions](https://github.com/Ashray666/private-search-engine/actions/workflows/tests.yml) runs these and also starts the real containers. It then tries to reach them from another address, write to their files and find a search on disk. It runs again every Monday, because the engines change.

In that test, SearXNG used about 100 MB of memory and Valkey about 4 MB.

## If something goes wrong

**It didn't start.** Add `SEARXNG_LOG_DRIVER=json-file` to `.env`, run `./scripts/setup.sh` again, then read `docker compose logs searxng`. Take the line out afterwards, because this log can contain your searches.

**An engine gives no results.** The search command says which engines failed and why. "Too many requests" usually passes with time.

**You want to choose when to update.** Set `SEARXNG_VERSION` in `.env` to a fixed image tag.

## The live demo

The [live page](https://private-search-engine-nine.vercel.app) doesn't run SearXNG. A small function, `site/api/search.js`, asks the six engines that offer a public API: Wikipedia, GitHub, Stack Overflow, MDN, Hacker News and arXiv. They see the server's address, not yours. The function doesn't log or save your search, but Vercel hosts it, so use your own copy for anything private.

The head is drawn in real time and made entirely in code. `site/head.js` traces it from a side profile and cuts it into 86 plates, one for each of the 82 default engines and the four this project adds. `site/world.js` lights and moves the plates as you scroll. Without 3D support, the page shows the same content as plain lists.

## Files

| | |
|---|---|
| `docker-compose.yml` | The two containers and their limits |
| `searxng/settings.yml` | The engines and privacy settings |
| `searxng/limiter.toml` | The rate limiter |
| `scripts/setup.sh` | First-time setup |
| `scripts/search_cli.py` | Search and checks from the terminal |
| `site/` | The live page and its search function |
| `tests/` | Tests for the search command, the checks and the demo |

Built by [Ashray Kiran](https://github.com/Ashray666). The page uses [three.js](https://threejs.org), Radio Canada Big and IBM Plex Mono. Their licences are next to the files.
