// The search behind the demo on the landing page. It asks six of the project's ten
// engines through their public APIs, so each engine sees this server, not the visitor.
// The search arrives in the request body, and nothing is logged or stored.
import { merge } from "../rank.js";

const PER_ENGINE = 5;
const TIMEOUT_MS = 6000;
const PER_MINUTE = 40; // for each running copy of this function
const HEADERS = {
  "User-Agent": "private-search-engine-demo (https://github.com/Ashray666/private-search-engine)",
  Accept: "application/json",
};

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const plain = (html = "") =>
  String(html ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (whole, code) => {
      if (code[0] !== "#") return ENTITIES[code.toLowerCase()] ?? whole;
      const point = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : "";
    })
    .replace(/\s+/g, " ")
    .trim();

const enc = encodeURIComponent;
const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const tag = (xml, name) => xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`))?.[1] ?? "";

export const ENGINES = {
  wikipedia: {
    url: (q) => `https://en.wikipedia.org/w/rest.php/v1/search/page?limit=${PER_ENGINE}&q=${enc(q)}`,
    read: (d) => d.pages.map((p) => ({ title: p.title, url: `https://en.wikipedia.org/wiki/${enc(p.key)}`, text: p.excerpt || p.description })),
  },
  github: {
    url: (q) => `https://api.github.com/search/repositories?per_page=${PER_ENGINE}&q=${enc(q)}`,
    read: (d) => d.items.map((r) => ({ title: r.full_name, url: r.html_url, text: r.description })),
  },
  stackoverflow: {
    url: (q) => `https://api.stackexchange.com/2.3/search/advanced?site=stackoverflow&sort=relevance&order=desc&pagesize=${PER_ENGINE}&q=${enc(q)}`,
    read: (d) => d.items.map((i) => ({ title: i.title, url: i.link, text: `${count(i.answer_count, "answer")}, tagged ${i.tags.join(", ")}` })),
  },
  mdn: {
    url: (q) => `https://developer.mozilla.org/api/v1/search?locale=en-US&q=${enc(q)}`,
    read: (d) => d.documents.map((p) => ({ title: p.title, url: `https://developer.mozilla.org${p.mdn_url}`, text: p.summary })),
  },
  hackernews: {
    url: (q) => `https://hn.algolia.com/api/v1/search?tags=story&hitsPerPage=${PER_ENGINE}&query=${enc(q)}`,
    read: (d) => d.hits.map((h) => ({ title: h.title, url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`, text: `${count(h.points, "point")}, ${count(h.num_comments, "comment")}` })),
  },
  arxiv: {
    url: (q) => `https://export.arxiv.org/api/query?max_results=${PER_ENGINE}&search_query=${enc(q.split(/\s+/).map((w) => `all:${w.replace(/[^\p{L}\p{N}-]/gu, "")}`).filter((w) => w !== "all:").join(" AND "))}`,
    xml: true,
    read: (x) => x.split("<entry>").slice(1).map((e) => ({ title: tag(e, "title"), url: plain(tag(e, "id")).replace(/^http:/, "https:").replace(/v\d+$/, ""), text: tag(e, "summary") })),
  },
};

async function ask(name, q) {
  const engine = ENGINES[name];
  const started = Date.now();
  try {
    const response = await fetch(engine.url(q), { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw new Error([403, 429].includes(response.status) ? "too many requests" : `error ${response.status}`);
    const results = engine
      .read(engine.xml ? await response.text() : await response.json())
      .slice(0, PER_ENGINE)
      .map((r) => ({ title: plain(r.title), url: r.url, text: plain(r.text).slice(0, 220) }))
      .filter((r) => r.title && /^https?:\/\//.test(r.url));
    return { name, ms: Date.now() - started, results };
  } catch (error) {
    const reason = error.name === "TimeoutError" ? "no answer in time" : /^(too many|error \d)/.test(error.message) ? error.message : "couldn't be read";
    return { name, ms: Date.now() - started, results: [], error: reason };
  }
}

let recent = [];

export async function POST(request) {
  const reply = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

  const body = await request.json().catch(() => null);
  const q = typeof body?.q === "string" ? body.q.trim().replace(/\s+/g, " ") : "";
  if (!q) return reply({ error: "Type something to search for." }, 400);
  if (q.length > 120) return reply({ error: "Keep the search under 120 characters." }, 400);

  const now = Date.now();
  recent = recent.filter((t) => now - t < 60_000);
  if (recent.length >= PER_MINUTE) return reply({ error: "The demo is busy. Try again in a minute." }, 429);
  recent.push(now);

  const answers = await Promise.all(Object.keys(ENGINES).map((name) => ask(name, q)));
  return reply({
    results: merge(Object.fromEntries(answers.map((a) => [a.name, a.results]))).slice(0, 12),
    engines: answers.map(({ name, ms, results, error }) => ({ name, ms, count: results.length, ...(error && { error }) })),
  });
}
