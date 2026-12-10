// Gives the embedded VSCodium the Mindbase name and logo, so the code tab looks like part of Mindbase: the product
// name (welcome page, about dialog, window and notification titles), the favicon and web app icons, the menu icon
// and the logo watermark in an empty editor. Only display strings and image files change; application and data
// folder names stay, so settings and extensions keep working. VSCodium is MIT licensed; its license files stay in
// place. Safe to run any number of times: a marker in product.json records the branding version.
import { copyFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const BRAND = { nameShort: 'Mindbase', nameLong: 'Mindbase Code', version: 3 };
const ASSETS = join(dirname(fileURLToPath(import.meta.url)), 'brand');

// The Mindbase mark (public/favicon.svg) as a one-colour watermark, like VS Code's letterpress.
function letterpress(fill, opacity) {
  const o = opacity == null ? '' : ` opacity="${opacity}"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 32 32"><g${o}><path d="M7 23 V9 L16 18 L25 9 V23" fill="none" stroke="${fill}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><g fill="${fill}"><circle cx="7" cy="23" r="2.6"/><circle cx="7" cy="9" r="2.6"/><circle cx="25" cy="9" r="2.6"/><circle cx="25" cy="23" r="2.6"/><circle cx="16" cy="18" r="3.4"/></g></g></svg>\n`;
}
const LETTERPRESS = {
  'letterpress-dark.svg': letterpress('#B2B2B2', 0.3),
  'letterpress-light.svg': letterpress('#B2B2B2', 0.1),
  'letterpress-hcDark.svg': letterpress('#3C3C3C'),
  'letterpress-hcLight.svg': letterpress('#B2B2B2'),
};

// The build also inlines the product configuration into its bundles (workbench, server, extension host), so the
// names are replaced there as well. Only the exact name pair is touched.
function* jsFiles(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* jsFiles(p);
    else if (e.name.endsWith('.js')) yield p;
  }
}
export function brandBundles(dir, from = 'VSCodium') {
  const needle = `nameShort:"${from}",nameLong:"${from}",`;
  const value = `nameShort:${JSON.stringify(BRAND.nameShort)},nameLong:${JSON.stringify(BRAND.nameLong)},`;
  const out = join(dir, 'out');
  let n = 0;
  if (!existsSync(out)) return n;
  for (const f of jsFiles(out)) {
    const text = readFileSync(f, 'utf8');
    if (!text.includes(needle)) continue;
    writeFileSync(f, text.split(needle).join(value));
    n++;
  }
  return n;
}

// Interface messages (welcome page, notifications, settings descriptions) name the product too. Only the plain word
// is replaced; links, ids and file names (VSCodium next to / . @ - or a letter) stay as they are.
export function brandMessages(dir, from = 'VSCodium') {
  const word = new RegExp(`(?<![\\/\\w.@-])${from}(?![\\w/@-]|\\.\\w)`, 'g');
  let n = 0;
  for (const name of ['nls.messages.js', 'nls.messages.json']) {
    const f = join(dir, 'out', name);
    if (!existsSync(f)) continue;
    const text = readFileSync(f, 'utf8');
    const next = text.replace(word, () => (n++, BRAND.nameLong));
    if (next !== text) writeFileSync(f, next);
  }
  return n;
}

const write = (file, text) => existsSync(dirname(file)) && writeFileSync(file, text);
const copy = (from, to) => existsSync(dirname(to)) && copyFileSync(join(ASSETS, from), to);

export function isBranded(dir) {
  try {
    return JSON.parse(readFileSync(join(dir, 'product.json'), 'utf8')).mindbaseBranding === BRAND.version;
  } catch {
    return false;
  }
}

// Returns true when it changed something.
export function brandVSCodium(dir) {
  const productFile = join(dir, 'product.json');
  if (!existsSync(productFile) || isBranded(dir)) return false;
  const product = JSON.parse(readFileSync(productFile, 'utf8'));
  // copies branded by version 1 already say Mindbase in product.json but not yet in the bundles
  const original = product.mindbaseOriginalName || (product.mindbaseBranding ? 'VSCodium' : product.nameShort);
  brandBundles(dir, original);
  brandMessages(dir, original === 'Mindbase' ? 'VSCodium' : original);
  product.mindbaseOriginalName = original;
  product.nameShort = BRAND.nameShort;
  product.nameLong = BRAND.nameLong;
  product.mindbaseBranding = BRAND.version;
  // icons first, product.json last: an interrupted run is simply repeated next time
  const server = join(dir, 'resources', 'server');
  copy('mindbase.ico', join(server, 'favicon.ico'));
  copy('mindbase-192.png', join(server, 'code-192.png'));
  copy('mindbase-512.png', join(server, 'code-512.png'));
  const manifestFile = join(server, 'manifest.json');
  if (existsSync(manifestFile)) {
    const m = JSON.parse(readFileSync(manifestFile, 'utf8'));
    writeFileSync(manifestFile, `${JSON.stringify({ ...m, name: BRAND.nameLong, short_name: BRAND.nameShort }, null, 2)}\n`);
  }
  for (const media of [join(dir, 'out', 'media'), join(dir, 'out', 'vs', 'workbench', 'browser', 'parts', 'editor', 'media')]) {
    for (const [name, svg] of Object.entries(LETTERPRESS)) write(join(media, name), svg);
  }
  for (const f of [join(dir, 'out', 'media', 'code-icon.svg'), join(dir, 'out', 'vs', 'workbench', 'browser', 'media', 'code-icon.svg')]) copy('mindbase.svg', f);
  writeFileSync(productFile, `${JSON.stringify(product, null, '\t')}\n`);
  return true;
}
