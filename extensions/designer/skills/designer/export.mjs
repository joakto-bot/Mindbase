#!/usr/bin/env node
// Export a Mindbase Designer page to standalone HTML without the Designer window, exactly as its Export HTML button
// does (same renderer, image paths relative to the HTML file). For the AI's screenshot loop: change the design file,
// export, screenshot, repeat.
//
//   node export.mjs <designs/name.design.json> [out.html]
//
// Run it from the project folder. Without out.html it uses the design's exportPath, or site/<name>.html.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const UI = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'ui');
const [designArg, outArg] = process.argv.slice(2);
if (!designArg) {
  console.error('Usage: node export.mjs <designs/name.design.json> [out.html]');
  process.exit(2);
}
const window = {};
const context = vm.createContext({ window, console });
for (const f of ['catalog-styles.js', 'catalog-layouts.js', 'render.js', 'review.js', 'direction.js']) vm.runInContext(readFileSync(join(UI, f), 'utf8'), context, { filename: f });
const D = window.DesignerDirection;
const designPath = designArg.replace(/\\/g, '/').replace(/^\.\//, '');
const doc = JSON.parse(readFileSync(resolve(designPath), 'utf8'));
const out = (outArg || D.exportPathOf(doc, designPath)).replace(/\\/g, '/').replace(/^\.\//, '');
mkdirSync(dirname(resolve(out)), { recursive: true });
writeFileSync(resolve(out), D.exportHtml(doc, out, designPath));
const findings = window.DesignerReview.checkSite(doc);
const n = (s) => findings.filter((f) => f.severity === s).length;
console.log(`Exported ${designPath} to ${out}. Design check: ${n('fix')} to fix, ${n('check')} to check, ${n('idea')} ideas.`);
