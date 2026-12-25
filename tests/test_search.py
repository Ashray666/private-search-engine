"""The command line tool against a stand-in for SearXNG."""
import http.server
import json
import threading
import urllib.parse

import pytest
import search_cli as cli

ENGINES = cli.declared_engines(cli.load_config()["settings"])


class FakeSearxng(http.server.BaseHTTPRequestHandler):
    def answer(self, body, status=200):
        raw = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        self.server.seen.append(("GET", self.path, ""))
        if self.path == "/healthz":
            return self.answer(b"OK")
        if self.path == "/config":
            return self.answer({"engines": [{"name": n, "enabled": True} for n in self.server.engines]})
        return self.answer(b"", 404)

    def do_POST(self):
        body = self.rfile.read(int(self.headers["Content-Length"])).decode()
        self.server.seen.append(("POST", self.path, body))
        self.answer(self.server.reply, self.server.status)

    def log_message(self, *args):
        pass


@pytest.fixture
def server():
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), FakeSearxng)
    srv.seen, srv.engines, srv.status = [], list(ENGINES), 200
    srv.reply = {
        "results": [
            {"title": "B+ tree", "url": "https://en.wikipedia.org/wiki/B%2B_tree", "engines": ["brave", "bing"]},
            {"title": "Second", "url": "https://example.com/2", "engines": ["google"]},
        ],
        "unresponsive_engines": [["google", "CAPTCHA"]],
    }
    srv.url = f"http://127.0.0.1:{srv.server_port}"
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield srv
    srv.shutdown()


def test_default_address_is_a_real_url():
    parts = urllib.parse.urlsplit(cli.default_url({}))
    assert (parts.scheme, parts.hostname, parts.port) == ("http", "127.0.0.1", 8080)


def test_default_address_follows_the_configured_port():
    assert cli.default_url({"SEARXNG_PORT": "9000"}) == "http://127.0.0.1:9000"


def test_query_prints_results_and_failed_engines(server, capsys):
    assert cli.main(["--query", "b+ tree", "--url", server.url]) == 0
    out = capsys.readouterr().out
    assert "1. B+ tree" in out and "https://en.wikipedia.org/wiki/B%2B_tree" in out and "brave, bing" in out
    assert "google (CAPTCHA)" in out


def test_query_never_appears_in_a_url(server):
    cli.main(["--query", "my secret", "--url", server.url])
    assert [(method, path) for method, path, _ in server.seen] == [("POST", "/search")]
    assert urllib.parse.parse_qs(server.seen[0][2])["q"] == ["my secret"]


def test_limit_and_category(server, capsys):
    cli.main(["--query", "x", "--limit", "1", "--category", "it", "--url", server.url])
    assert "Second" not in capsys.readouterr().out
    assert urllib.parse.parse_qs(server.seen[0][2])["categories"] == ["it"]


def test_json_output(server, capsys):
    assert cli.main(["--query", "x", "--json", "--url", server.url]) == 0
    assert json.loads(capsys.readouterr().out)[0]["title"] == "B+ tree"


def test_no_results_says_why(server, capsys):
    server.reply = {"results": [], "unresponsive_engines": [["google", "CAPTCHA"]]}
    assert cli.main(["--query", "x", "--url", server.url]) == 1
    assert "google (CAPTCHA)" in capsys.readouterr().out


def test_infobox_is_shown(server, capsys):
    server.reply = {"results": [], "infoboxes": [{"infobox": "B+ tree", "id": "https://en.wikipedia.org/wiki/B%2B_tree",
                                                  "content": "A data structure", "engine": "wikipedia"}]}
    assert cli.main(["--query", "x", "--url", server.url]) == 0
    assert "A data structure" in capsys.readouterr().out


@pytest.mark.parametrize("status, words", [(429, "rate limiter"), (403, "JSON"), (500, "500")])
def test_refusals_are_explained(server, capsys, status, words):
    server.status = status
    assert cli.main(["--query", "x", "--url", server.url]) == 1
    assert words in capsys.readouterr().err


def test_unreachable_server(capsys):
    assert cli.main(["--query", "x", "--url", "http://127.0.0.1:1"]) == 1
    assert "setup.sh" in capsys.readouterr().err


def test_check_passes_when_engines_match(server, capsys):
    assert cli.main(["--check", "--url", server.url]) == 0
    assert "10 of 10" in capsys.readouterr().out


def test_check_catches_missing_and_extra_engines(server, capsys):
    server.engines = [e for e in ENGINES if e != "wikipedia"] + ["piratebay"]
    assert cli.main(["--check", "--url", server.url]) == 1
    out = capsys.readouterr().out
    assert "wikipedia" in out and "piratebay" in out
