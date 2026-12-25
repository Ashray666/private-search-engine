// Merges result lists the way SearXNG does. Shared by the page and by api/search.js.

/** SearXNG treats two results as the same page when everything after http(s):// matches. */
const sameAs = (url) => {
  const u = new URL(url);
  return u.host + u.pathname + u.search + u.hash;
};

/** Each engine that lists a page adds (number of listings / its position). See calculate_score in searx/results.py. */
export const score = (positions) => positions.reduce((sum, p) => sum + positions.length / p, 0);

/** lists: { engineName: [{ title, url, text }] } in the order each engine returned them. */
export function merge(lists) {
  const pages = new Map();
  for (const [engine, results] of Object.entries(lists)) {
    results.forEach((result, i) => {
      const key = sameAs(result.url);
      const page = pages.get(key);
      if (!page) return pages.set(key, { ...result, found: [{ engine, position: i + 1 }] });
      page.found.push({ engine, position: i + 1 });
      // Keep the longer title and text, and the https address
      if (result.title.length > page.title.length) page.title = result.title;
      if (result.text.length > page.text.length) page.text = result.text;
      if (result.url.startsWith("https:")) page.url = result.url;
    });
  }
  return [...pages.values()]
    .map((page) => ({ ...page, score: score(page.found.map((f) => f.position)) }))
    .sort((a, b) => b.score - a.score);
}
