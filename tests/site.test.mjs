import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { ENGINES, POST } from "../site/api/search.js";
import { score } from "../site/rank.js";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const SAMPLE = {
  "en.wikipedia.org": { pages: [{ key: "B+_tree", title: "B+ tree", excerpt: 'A <span class="searchmatch">B+</span> tree is a balanced tree &amp; more' }] },
  "api.github.com": { items: [{ full_name: "a/b", html_url: "https://github.com/a/b", description: null }] },
  "api.stackexchange.com": { items: [{ title: "It&#39;s a tree", link: "https://stackoverflow.com/q/1", answer_count: 2, tags: ["sql"] }] },
  "developer.mozilla.org": { documents: [{ title: "Tree", mdn_url: "/en-US/docs/Tree", summary: "About" }] },
  "hn.algolia.com": { hits: [{ title: "B+ tree", url: "http://en.wikipedia.org/wiki/B%2B_tree", objectID: "9", points: 3, num_comments: 1 }] },
  "export.arxiv.org": "<feed><title>x</title><entry><id>http://arxiv.org/abs/1</id><title>Trees\n  again</title><summary>S</summary></entry></feed>",
};
let asked = [];
const fakeFetch = async (url, options) => {
  asked.push([String(url), options]);
  const body = SAMPLE[new URL(url).host];
  return new Response(typeof body === "string" ? body : JSON.stringify(body));
};
const search = (q, headers = {}) =>
  POST(new Request("https://demo/api/search", { method: "POST", body: JSON.stringify({ q }), headers }));

test("scores match SearXNG's calculate_score", () => {
  // Values from searx/results.py at commit 9d6818d
  for (const [positions, expected] of [[[1], 1], [[1, 1], 4], [[1, 3], 8 / 3], [[2, 5, 10], 2.4]]) {
    assert.ok(Math.abs(score(positions) - expected) < 1e-9, String(positions));
  }
});

test("a page found by two engines is merged, keeps https and ranks first", async () => {
  globalThis.fetch = fakeFetch;
  const { results, engines } = await (await search("b+ tree")).json();
  assert.equal(results[0].url, "https://en.wikipedia.org/wiki/B%2B_tree");
  assert.deepEqual(results[0].found.map((f) => f.engine), ["wikipedia", "hackernews"]);
  assert.equal(results[0].score, 4);
  assert.equal(results[0].text, "A B+ tree is a balanced tree & more");
  assert.equal(results.length, 5);
  assert.ok(engines.every((e) => e.count === 1 && !e.error));
  assert.ok(results.some((r) => r.title === "It's a tree") && results.some((r) => r.title === "Trees again"));
});

test("engines receive nothing about the visitor", async () => {
  globalThis.fetch = fakeFetch;
  asked = [];
  await search("secret", { cookie: "account=me", referer: "https://bank.example", "x-forwarded-for": "203.0.113.9", "user-agent": "MyBrowser" });
  assert.equal(asked.length, Object.keys(ENGINES).length);
  for (const [url, options] of asked) {
    assert.deepEqual(Object.keys(options.headers).sort(), ["Accept", "User-Agent"]);
    assert.doesNotMatch(url + JSON.stringify(options.headers), /account=me|bank\.example|203\.0\.113\.9|MyBrowser/);
  }
});

test("one failing engine doesn't stop the others", async () => {
  globalThis.fetch = async (url, options) =>
    String(url).includes("github") ? new Response("", { status: 403 }) : String(url).includes("mozilla") ? new Response("<html>") : fakeFetch(url, options);
  const { results, engines } = await (await search("tree")).json();
  assert.equal(engines.find((e) => e.name === "github").error, "too many requests");
  assert.equal(engines.find((e) => e.name === "mdn").error, "couldn't be read");
  assert.equal(results.length, 3);
});

test("empty, long and malformed searches are refused", async () => {
  assert.equal((await search("   ")).status, 400);
  assert.equal((await search("x".repeat(121))).status, 400);
  assert.equal((await POST(new Request("https://demo", { method: "POST", body: "nope" }))).status, 400);
});

test("addresses that aren't web links are dropped", async () => {
  globalThis.fetch = async (url, options) =>
    String(url).includes("algolia") ? Response.json({ hits: [{ title: "x", url: "javascript:alert(1)", objectID: "1" }] }) : fakeFetch(url, options);
  const { results } = await (await search("tree")).json();
  assert.ok(results.every((r) => /^https?:/.test(r.url)) && !JSON.stringify(results).includes("javascript"));
});

test("an arXiv paper merges with a link to it, whatever its version", async () => {
  globalThis.fetch = fakeFetch;
  const before = [SAMPLE["export.arxiv.org"], SAMPLE["hn.algolia.com"]];
  SAMPLE["export.arxiv.org"] = "<feed><entry><id>http://arxiv.org/abs/1706.03762v7</id><title>Attention</title><summary>S</summary></entry></feed>";
  SAMPLE["hn.algolia.com"] = { hits: [{ title: "Attention", url: "https://arxiv.org/abs/1706.03762", objectID: "9", points: 3, num_comments: 1 }] };
  const { results } = await (await search("attention")).json();
  [SAMPLE["export.arxiv.org"], SAMPLE["hn.algolia.com"]] = before;
  assert.deepEqual(results.find((r) => r.url.includes("arxiv"))?.found.map((f) => f.engine).sort(), ["arxiv", "hackernews"]);
});

test("counts read properly", async () => {
  globalThis.fetch = fakeFetch;
  const text = JSON.stringify((await (await search("tree")).json()).results);
  assert.ok(text.includes("2 answers, tagged sql") && !/\b1 (answers|points|comments)\b/.test(text));
});

test("a busy demo says so", async () => {
  globalThis.fetch = fakeFetch;
  let last;
  for (let i = 0; i < 45; i++) last = await search("tree");
  assert.equal(last.status, 429);
});
