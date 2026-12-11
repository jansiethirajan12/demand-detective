// After `next build` (static export), make out/ work on any static host:
// - Next.js saves route prefetch data as out/<page>/__next.<a>/<b>/__PAGE__.txt, but the browser asks for
//   <page>/__next.<a>.<b>.__PAGE__.txt. Copy each file to the requested name (otherwise only console 404s).
// - .nojekyll stops GitHub Pages from hiding the _next/ folder.
import fs from "node:fs";
import path from "node:path";

const out = path.resolve("out");
let copied = 0;
function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name === "__PAGE__.txt") {
      const rel = path.relative(out, p).split(path.sep); // e.g. strategies/view/__next.strategies/view/__PAGE__.txt
      const i = rel.findIndex((s) => s.startsWith("__next."));
      if (i < 0) continue;
      const flat = path.join(out, ...rel.slice(0, i), `${rel.slice(i, -1).join(".")}.__PAGE__.txt`);
      fs.copyFileSync(p, flat);
      copied++;
    }
  }
}
walk(out);
fs.writeFileSync(path.join(out, ".nojekyll"), "");
console.log(`postbuild: ${copied} prefetch files copied, .nojekyll written`);
