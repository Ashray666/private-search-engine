// The page: search, words and where the scroll is. The room itself is in world.js.
import { merge } from "./rank.js";
import RECORDED from "./recorded.js";
import { BANDS } from "./world.js";

const $ = (id) => document.getElementById(id), root = document.documentElement;
const make = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text != null) el.textContent = text; return el; };
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), list = (names) => new Intl.ListFormat("en").format(names);
const nth = (n) => n + (["th", "st", "nd", "rd"][n > 3 && n < 21 ? 0 : n % 10] || "th"), secs = (ms) => `${(ms / 1000).toFixed(1)} s`;
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const ENGINES = { duckduckgo: "DuckDuckGo", google: "Google", brave: "Brave", bing: "Bing", wikipedia: "Wikipedia", github: "GitHub", stackoverflow: "Stack Overflow", mdn: "MDN", hackernews: "Hacker News", arxiv: "arXiv" };
const LIVE = ["wikipedia", "github", "stackoverflow", "mdn", "hackernews", "arxiv"];
// Every engine SearXNG has on by default, from its settings.yml at commit 9d6818d
const DEFAULTS = ["500px", "ahmia", "arch linux wiki", "arxiv", "bandcamp", "wikipedia", "bing images", "bing news", "bing videos", "chefkoch", "currency", "docker hub", "europepmc", "wikidata", "duckduckgo", "duckduckgo images", "duckduckgo videos", "duckduckgo news", "etymonline", "1x", "genius", "gentoo", "github", "google news", "google videos", "google cse", "google cse images", "google scholar", "hoogle", "kickass", "lemmy communities", "lemmy users", "lemmy posts", "lemmy comments", "lingva", "mastodon users", "mastodon hashtags", "mdn", "mixcloud", "mankier", "openairedatasets", "openairepublications", "openstreetmap", "pdbe", "pexels", "photon", "picjumbo", "pinterest", "piratebay", "pubmed", "pypi", "radio browser", "reuters", "sepiasearch", "shopify stock", "soundcloud", "stackoverflow", "stocksnap", "askubuntu", "superuser", "semantic scholar", "solidtorrents", "torch", "unsplash", "youtube", "dailymotion", "vimeo", "wikinews", "wiktionary", "wikicommons.images", "wikicommons.videos", "wikicommons.audio", "wikicommons.files", "dictzone", "mymemory translated", "wordnik", "tootfinder", "wttr.in", "brave.images", "brave.videos", "brave.news", "bt4g"];

/* ---------- Search ---------- */
let world = null, turn = 0, shown = null, only = null, all = false;
function show(q, data) {
  shown = data; only = null; all = false;
  $("headline").textContent = data.results.length ? `${data.results.length} ${data.results.length === 1 ? "answer" : "answers"} for “${q}”` : `Nothing found for “${q}”`;
  $("state").textContent = `${data.date ? `Recorded on ${data.date}. ` : ""}This demo asks the six engines that offer a public API. They see our server, not you. Your own copy asks all ten.`;
  $("who").replaceChildren(...data.engines.map((e) => {
    const b = make("button"); b.type = "button"; b.append(make("b", "", ENGINES[e.name]), ` ${e.error ?? secs(e.ms)}`); b.disabled = !data.results.some((r) => r.found.some((f) => f.engine === e.name));
    b.onclick = () => { only = only === e.name ? null : e.name; all = false; answers(); }; return b;
  }));
  answers();
}
function answers() {
  const results = shown.results.filter((r) => !only || r.found.some((f) => f.engine === only)), few = 6;
  [...$("who").children].forEach((b, i) => b.setAttribute("aria-pressed", String(shown.engines[i].name === only)));
  $("list").replaceChildren(...results.slice(0, all ? undefined : few).map((r) => {
    const li = make("li"), a = make("a", "", r.title), by = make("div", "by");
    a.href = r.url; a.rel = "noopener noreferrer"; a.target = "_blank"; by.append(...r.found.map((f) => make("span", "", `${ENGINES[f.engine]}, ${nth(f.position)}`)));
    li.append(by, a, make("cite", "", r.url.replace(/^https?:\/\//, "")), make("p", "", r.text)); return li;
  }));
  $("more").hidden = all || results.length <= few; $("more").textContent = `Show ${results.length - few} more`; measure();
}
$("more").onclick = () => { all = true; answers(); $("list").children[6]?.querySelector("a").focus({ preventScroll: true }); };
async function search(q) {
  const mine = ++turn; $("q").value = q; $("q").blur(); $("headline").textContent = `Asking about “${q}”`; world?.wave();
  document.querySelectorAll("#rows .words").forEach((b) => { b.textContent = q; });
  const began = performance.now(), arrive = () => setTimeout(() => { if (mine === turn && $("found").getBoundingClientRect().top > innerHeight * 0.4) $("found").scrollIntoView({ behavior: calm.matches ? "auto" : "smooth" }); }, world && !calm.matches ? Math.max(0, 1100 - (performance.now() - began)) : 0);
  try {
    const response = await fetch("api/search", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ q }) }), data = await response.json();
    if (mine !== turn) return; if (!response.ok) throw new Error(data.error);
    show(q, data);
  } catch (error) {
    if (mine !== turn) return;
    show(q, { results: [], engines: LIVE.map((name) => ({ name, ms: 0, error: "no answer" })) }); $("headline").textContent = "That search didn’t go through";
    $("state").textContent = error instanceof SyntaxError || error instanceof TypeError ? "The live search isn’t available from this copy of the page." : error.message;
  }
  arrive();
}
$("ask").addEventListener("submit", (e) => { e.preventDefault(); const q = $("q").value.trim(); if (q) search(q); else $("q").focus(); });
$("q").addEventListener("input", () => world?.speak());
$("tries").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) search(b.textContent); });

/* ---------- What an engine gets to see. Read here, shown here, sent nowhere. ---------- */
const ua = navigator.userAgent, os = [["Windows", /Windows/], ["Android", /Android/], ["iOS", /iPhone|iPad/], ["macOS", /Mac/], ["Linux", /Linux/]].find(([, p]) => p.test(ua))?.[0] ?? "your system";
const browser = [["Edge", /Edg\/(\d+)/], ["Opera", /OPR\/(\d+)/], ["Firefox", /Firefox\/(\d+)/], ["Chrome", /Chrome\/(\d+)/], ["Safari", /Version\/(\d+).*Safari/]].map(([n, p]) => [n, ua.match(p)?.[1]]).find(([, v]) => v);
let zone = "your time zone"; try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch {}
const YOU = {
  cookies: ["Cookies and account", "All it ever stored", "Nothing"], page: ["The page you came from", document.referrer ? new URL(document.referrer).host : "Your last site", "Nothing"],
  screen: ["Screen and time zone", `${screen.width} × ${screen.height}, ${zone}`, "Nothing"], browser: ["Browser and system", `${browser ? browser.join(" ") : "Your browser"} on ${os}`, "Chrome 154 on macOS"],
  search: ["Your search", RECORDED.q, RECORDED.q], language: ["Languages", (navigator.languages?.length ? navigator.languages : [navigator.language]).slice(0, 3).join(", "), "English"], address: ["Internet address", "Yours", "Still yours at home"],
};
const rows = BANDS.map((b) => {
  const [name, mine, theirs] = YOU[b.id], li = make("li", b.fate === "same" ? "keep" : ""), you = make("div", "you"), got = make("div", "got"), words = b.id === "search" ? "words" : "";
  you.append(make("small", "", name), make("b", words, mine)); got.append(make("b", words, theirs)); li.append(you, make("i", "la"), make("i", "lb"), got); return li;
});
$("rows").append(...rows);

/* ---------- Engines and ranking ---------- */
const names = Object.values(ENGINES).map((n) => make("span", "", n)); $("names").append(...names);
const sets = [["Every search", 0, 4], ["When you pick IT", 5, 8], ["Science", 9, 9]].map(([t, from, to]) => { const el = make("span", "", t); $("sets").append(el); return { el, from, to }; });
$("off").textContent = `${list(DEFAULTS.filter((id) => !ENGINES[id]))}.`;
const page = (t) => ({ title: t, url: `https://example.com/${t.replaceAll(" ", "-")}`, text: "" });
const piles = merge({ duckduckgo: ["Encyclopedia entry", "University notes", "Video lesson", "Forum answer"].map(page), brave: ["Forum answer", "Encyclopedia entry", "Blog post", "University notes"].map(page), bing: ["Online shop", "Encyclopedia entry", "Forum answer", "Video lesson"].map(page) })
  .map((m) => { const li = make("li"); li.append(make("b", "", m.score.toFixed(2)), m.title); return li; });
$("piles").append(...piles);
$("copy").onclick = async () => { try { await navigator.clipboard.writeText($("cmds").textContent); $("copy").textContent = "Copied"; } catch { getSelection().selectAllChildren($("cmds")); $("copy").textContent = "Selected, press Ctrl+C"; } setTimeout(() => { $("copy").textContent = "Copy commands"; }, 2000); };

/* ---------- Where the scroll is in the story ---------- */
let stops = [];
function measure() {
  const vh = innerHeight, top = (id) => $(id).getBoundingClientRect().top + scrollY, end = (id) => top(id) + $(id).offsetHeight - vh;
  stops = [[0, 0], [vh * 0.12, 0], [top("found") - vh * 0.12, 1], [top("see") + vh * 0.12, 1.02], [top("strip"), 2], [top("strip") + vh * 0.8, 2], [top("strip") + vh * 2.3, 3], [end("strip"), 3],
    [top("ten"), 4], [top("ten") + vh * 0.45, 4], [top("ten") + vh * 1.65, 5], [end("ten"), 5], [top("rank"), 6], [end("rank"), 6], [top("locked") + vh * 0.1, 7], [Math.max(top("locked") + vh * 0.2, top("start") - vh * 0.9), 7], [top("start"), 8]];
}
function story() {
  const y = scrollY; let i = 0; while (i < stops.length - 2 && y > stops[i + 1][0]) i++;
  const [a, s] = stops[i], [b, t] = stops[i + 1]; return s + (t - s) * clamp((y - a) / Math.max(1, b - a));
}
const px = (el, name, v) => el.style.setProperty(name, `${v.toFixed(1)}px`), num = (el, name, v) => el.style.setProperty(name, v.toFixed(3));
function place(s) {
  document.querySelector(".bar a:last-child").classList.toggle("ink", !world.narrow);
  const wide = !world.narrow, W = innerWidth;
  if (s < 0.04 && wide && scrollY < innerHeight * 0.13) { const m = world.mouth(); px($("open"), "--mx", m.x); px($("open"), "--my", m.y + scrollY); px($("open"), "--px", world.panel()); }
  if (s > 1.3 && s < 3.8) {
    const bands = world.bands(), left = Math.max(120, world.panel()), right = Math.min(W - 160, world.panelRight()), come = clamp((s - 1.62) * 4) * clamp((3.75 - s) * 4);
    rows.forEach((li, i) => {
      const gone = clamp((s - 2.12 - i * 0.055) * 4), back = clamp((s - 2.42 - i * 0.055) * 4), b = bands[i];
      px(li, "--y", b.front.y); px(li, "--fx", b.front.x + (b.after.x - b.front.x) * gone); px(li, "--bx", BANDS[i].fate === "stop" ? right - 70 : b.back.x); px(li, "--pl", left - 20 - W * 0.39); px(li, "--px", left); px(li, "--qx", right);
      num(li, "--o", come); num(li, "--a", 1 - gone * (wide ? 0.42 : 1)); num(li, "--b", back);
    });
    const heads = document.querySelector(".heads"); num(heads, "--a", 1 - clamp((s - 2.3) * 4)); num(heads, "--b", clamp((s - 2.4) * 4)); heads.style.opacity = come;
  }
  else if (s <= 1.3 || s >= 3.8) { rows.forEach((li) => num(li, "--o", 0)); document.querySelector(".heads").style.opacity = 0; }
  $("before").style.opacity = clamp((s - 3.7) * 5) * clamp((4.35 - s) * 6);
  if (s > 3.6 && s < 4.6) { const u = world.number(); $("before").style.transform = `translate(${u.x.toFixed(1)}px,${u.y.toFixed(1)}px) translateX(-50%)`; }
  if (s > 4.4 && s < 5.9) {
    const unit = Math.min(W, innerHeight * 1.6), at = world.ten(), o = clamp((s - 4.72) * 6) * clamp((5.5 - s) * 5), col = wide ? Math.max(...at.map((p) => p.x)) + unit * 0.045 : W * 0.49;
    const under = world.number(); $("count").style.transform = `translate(${under.x.toFixed(1)}px,${under.y.toFixed(1)}px) translateX(-50%)`; num($("count"), "--o", o);
    names.forEach((el, i) => { el.style.transform = `translate(${col.toFixed(1)}px,${at[i].y.toFixed(1)}px) translateY(-50%)`; px(el, "--l", Math.max(0, col - at[i].x - 16)); num(el, "--o", o); });
    sets.forEach(({ el, from, to }) => { el.style.transform = `translate(${(col + (wide ? Math.max(118, unit * 0.112) : 100)).toFixed(1)}px,${(at[from].y - 13).toFixed(1)}px)`; el.style.maxWidth = `${Math.max(60, Math.min(W, root.clientWidth) - col - (wide ? Math.max(118, unit * 0.112) : 100) - 14).toFixed(0)}px`; el.style.height = `${(at[to].y - at[from].y + 26).toFixed(1)}px`; num(el, "--o", o); });
  } else if (s <= 4.4 || s >= 5.9) [...names, $("count"), ...sets.map((x) => x.el)].forEach((el) => num(el, "--o", 0));
  if (s > 5.4 && s < 6.9) {
    const at = world.stacks(), o = clamp((s - 5.8) * 6) * clamp((6.4 - s) * 6), w = at[1].x - at[0].x;
    piles.forEach((li, i) => { li.style.transform = `translate(${(at[i].x - w * 0.46).toFixed(1)}px,${(at[i].y + (wide ? 34 : 20)).toFixed(1)}px)`; px(li, "--w", w * 0.92); num(li, "--o", o); });
  }
}

show(RECORDED.q, RECORDED);
addEventListener("resize", measure); new ResizeObserver(measure).observe(document.body); document.fonts?.ready.then(measure);

try {
  await document.fonts?.load('700 40px "Radio Canada Big"').catch(() => {});
  const canvas = $("room"), test = document.createElement("canvas").getContext("webgl2"); if (!test) throw new Error("no WebGL"); test.getExtension("WEBGL_lose_context")?.loseContext();
  const { createWorld } = await import("./world.js"); world = createWorld(canvas);
  let quality = 1, s = null, last = 0, slow = 0, count = 0, moved = 0;
  const fit = () => { world.resize(innerWidth, Math.max(innerHeight, canvas.clientHeight), quality); measure(); }; fit(); addEventListener("resize", fit);
  addEventListener("pointermove", (e) => { moved = 1; world.point((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2, e.pointerType === "mouse"); }, { passive: true });
  document.addEventListener("pointerleave", () => world.point(0, 0, false));
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now; const to = story(); s = s == null || calm.matches ? to : s + (to - s) * (1 - Math.exp(-dt * 6.5)); if (Math.abs(to - s) < 0.0005) s = to;
    world.update(calm.matches ? 0.0001 + (count === 0 ? 2 : 0) : dt, s); world.render(); place(s);
    // Slower computers get a smaller picture instead of a stutter
    if (++count > 20) slow = slow * 0.94 + dt * 0.06; if (count > 90 && slow > 0.027 && quality > 0.5) { quality -= 0.17; count = 30; slow = 0.016; fit(); }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
} catch { root.classList.add("flat"); }
