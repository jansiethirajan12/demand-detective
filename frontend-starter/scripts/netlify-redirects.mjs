// After `next build` (static export): Next.js saves route prefetch data as out/<page>/__next.<a>/<b>/__PAGE__.txt,
// but the browser asks for /<page>/__next.<a>.<b>.__PAGE__.txt. This writes out/_redirects so Netlify serves the
// saved file under the requested name (otherwise only harmless 404s in the console, as pages still load).
import fs from "node:fs";
import path from "node:path";

const out = path.resolve("out");
const rules = [];
function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name === "__PAGE__.txt") {
      const rel = path.relative(out, p).split(path.sep); // e.g. strategies/view/__next.strategies/view/__PAGE__.txt
      const i = rel.findIndex((s) => s.startsWith("__next."));
      if (i < 1) continue;
      const base = rel.slice(0, i).join("/");
      const segs = rel.slice(i, -1).join(".");
      rules.push(`/${base}/${segs}.__PAGE__.txt  /${rel.join("/")}  200`);
    }
  }
}
walk(out);
fs.writeFileSync(path.join(out, "_redirects"), rules.join("\n") + "\n");
console.log(`_redirects: ${rules.length} rules`);
