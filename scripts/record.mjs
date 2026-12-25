// Asks the six demo engines for real and prints what they said, as site/recorded.js.
//   node scripts/record.mjs "webassembly" > site/recorded.js
// The landing page shows this recording until someone searches.
import { POST } from "../site/api/search.js";

const q = process.argv[2] ?? "webassembly";
const response = await POST(new Request("http://localhost/api/search", { method: "POST", body: JSON.stringify({ q }) }));
const answer = await response.json();
if (!answer.results?.length) { console.error("No engine answered:", JSON.stringify(answer)); process.exit(1); }

const date = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
console.log(`export default ${JSON.stringify({ q, date, ...answer }, null, 1)};`);
for (const e of answer.engines) console.error(`${e.name}: ${e.error ?? `${e.count} results in ${e.ms} ms`}`);
