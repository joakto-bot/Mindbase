#!/usr/bin/env node
// UI check: deterministic rules for what makes a web UI look AI-made or careless, run over the source files
// (HTML, CSS, JSX/TSX, Vue, Svelte, Astro). Self-contained on purpose: copy this one file into a project and run it
// in CI as a gate.
//
//   node ui-check.mjs [folder] [--json] [--fail-on fix|check|idea|never]
//
// Exit code 1 when a finding at or above --fail-on exists (default: fix).
//
// A finding: { rule, severity, file, line, message }
//   severity  fix (clearly wrong) · check (verify, usually accessibility or content) · idea (a common AI look; fine
//             when it is a deliberate choice for this brand)
//
// The rules follow the research on generated UIs: first wave (stock copy, invented numbers, emoji icons, purple
// gradients, gradient text, glass, Inter only, the same fade-up everywhere, big rounded cards with one soft shadow)
// and second wave (cream paper + serif + terracotta, near-black + one acid accent, spaced small caps above every
// heading, "A · B · C" chrome), plus the accessibility basics a review catches first.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SEVERITIES = ['fix', 'check', 'idea'];
const MARKUP = new Set(['.html', '.htm', '.jsx', '.tsx', '.vue', '.svelte', '.astro']);
const STYLE = new Set(['.css', '.scss', '.sass', '.less']);
const SCRIPT = new Set(['.js', '.mjs', '.ts', '.mts']);
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'out', '.next', '.nuxt', '.svelte-kit', '.astro', 'coverage', 'vendor', '.mindbase', 'release', '.cache', '.turbo', '.vercel', 'public', 'static', '__pycache__', '.venv', 'venv', 'target']);
const MAX_FILES = 3000;
const MAX_BYTES = 400 * 1024;
const PER_RULE = 25; // findings shown per rule; the rest are counted

// ---------- copy ----------
const CLICHES = [
  'unlock', 'unleash', 'seamless', 'seamlessly', 'revolutionize', 'revolutionise', 'revolutionary', 'game-changer', 'game changer', 'game-changing',
  'supercharge', 'elevate your', 'empower', 'empowering', 'cutting-edge', 'cutting edge', 'next-level', 'next level', 'world-class', 'best-in-class',
  'effortless', 'effortlessly', 'streamline', 'leverage', 'synergy', 'harness the power', 'transform your', 'all-in-one', 'one-stop',
  'state-of-the-art', 'innovative solutions', 'reimagine', 'reimagined', 'look no further', 'tailored solutions', 'unparalleled', 'delve',
  "in today's fast-paced", 'in today’s fast-paced', 'boost your productivity', 'take your business to the next level', 'like never before',
  'odblokuj', 'rewolucyjn', 'zrewolucjonizuj', 'bezproblemow', 'innowacyjne rozwiązania', 'kompleksowe rozwiązania', 'na wyższy poziom',
  'najwyższej jakości', 'nowoczesne rozwiązania', 'wyjątkowe doświadczenie', 'w dzisiejszym dynamicznym', 'w dzisiejszym cyfrowym', 'szyte na miarę rozwiązania',
];
const PREFIX = new Set(['rewolucyjn', 'bezproblemow']);
const CLICHE_RE = new RegExp(
  `(?<![\\p{L}])(${CLICHES.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[-\s]/g, '[-\\s]')).map((w, i) => (PREFIX.has(CLICHES[i]) ? `${w}\\p{L}*` : w)).join('|')})(?![\\p{L}])`,
  'giu',
);
const GENERIC_CTA = /^(get started|learn more|read more|click here|submit|sign up now|start now|start today|discover more|find out more|explore|dowiedz się więcej|zacznij teraz|kliknij tutaj|sprawdź|więcej)\.?$/i;
const LOREM = /\blorem ipsum\b|\bdolor sit amet\b/i;
const ROUND_NUMBER = /(?<![\p{L}\d#.-])(\d{1,3}(?:[ ,.\u00a0]\d{3})+\+|\d+(?:[.,]\d+)?\s?[kKmM]\+|\d{2,}\+|\d+(?:[.,]\d+)?[x×](?![\p{L}\d])|99(?:[.,]9+)?\s?%)(?![\p{L}\d])/u;
const NOT_EMOJI = new Set(['©', '®', '™', '✔', '✓', '✗', '↗', '↘', '↖', '↙', '↔', '↕', '▶', '◀', '←', '→', '↑', '↓']);
const hasEmoji = (s) => Array.from(s).some((ch) => !NOT_EMOJI.has(ch) && /\p{Extended_Pictographic}/u.test(ch));

// ---------- colour ----------
function hexToHsl(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return null;
  const h6 = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1];
  const n = parseInt(h6, 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return { h: 0, s: 0, l, r, g, b };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  return { h, s, l, r, g, b };
}
const isViolet = (c) => c && c.h >= 235 && c.h <= 295 && c.s > 0.35 && c.l > 0.2 && c.l < 0.85;
const isCream = (c) => c && c.l > 0.88 && c.r >= c.g && c.g >= c.b && c.r - c.b > 0.03 && c.r - c.b < 0.16;
const isTerracotta = (c) => c && c.h >= 5 && c.h <= 35 && c.s > 0.45 && c.l > 0.3 && c.l < 0.65;
const isNearBlack = (c) => c && c.l < 0.08;
const isAcid = (c) => c && c.s > 0.7 && c.l > 0.4 && c.l < 0.7 && ((c.h >= 65 && c.h <= 160) || c.h <= 18 || c.h >= 350);
const HEX_RE = /#(?:[0-9a-f]{6}|[0-9a-f]{3})(?![0-9a-f])/gi;

// ---------- text extraction ----------
// Visible text on a line of markup: text between tags, and string attributes people read.
function textSegments(line, ext) {
  const out = [];
  if (MARKUP.has(ext)) {
    for (const m of line.matchAll(/>([^<>{}]*[\p{L}\p{Extended_Pictographic}][^<>{}]*)</gu)) out.push(m[1]);
    // text at the start or end of a line inside an element spanning several lines
    const lead = /^\s*([^<>{}=;()]*\p{L}[^<>{}=;()]*)</u.exec(line);
    if (lead && !/^\s*(import|export|const|let|var|return|if|else|function|class)\b/.test(lead[1])) out.push(lead[1]);
    for (const m of line.matchAll(/\b(?:alt|title|aria-label|placeholder|label|content)=["']([^"']{3,})["']/g)) out.push(m[1]);
  }
  if (MARKUP.has(ext) || SCRIPT.has(ext)) {
    // content kept in string literals (arrays of features, props): only sentences, not class names or paths
    for (const m of line.matchAll(/(["'`])((?:(?!\1)[^\\]|\\.){8,}?)\1/g)) {
      const s = m[2];
      const sentence = /\s/.test(s) && /\p{L}{3,}/u.test(s);
      const code = /=>|\$\{|[{};]|^\s*(https?:|\.{0,2}\/)|\w\.\w+\(/.test(s) || /:\s*[\w#-]+;/.test(s);
      if (sentence && !code && !looksLikeClasses(s)) out.push(s);
    }
  }
  return [...new Set(out.map((s) => s.trim()).filter(Boolean))];
}
// Tailwind/utility class lists and CSS are not copy.
function looksLikeClasses(s) {
  const words = s.trim().split(/\s+/);
  const utilish = words.filter((w) => /[-:/[\]]/.test(w) || /^(flex|grid|block|hidden|relative|absolute|fixed|container|uppercase|italic|truncate)$/.test(w));
  return words.length > 1 && utilish.length / words.length > 0.5;
}

// ---------- scanning ----------
export function listFiles(root) {
  const out = [];
  const walk = (dir) => {
    if (out.length >= MAX_FILES) return;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.name.startsWith('.') && e.name !== '.storybook') continue;
      const p = join(dir, e.name);
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) walk(p);
      } else {
        const ext = extname(e.name).toLowerCase();
        if ((MARKUP.has(ext) || STYLE.has(ext) || SCRIPT.has(ext) || /^tailwind\.config\./.test(e.name)) && !/\.(min|test|spec|stories|d)\.[a-z]+$/.test(e.name)) {
          try {
            if (statSync(p).size <= MAX_BYTES) out.push(p);
          } catch {
            // unreadable file
          }
        }
      }
      if (out.length >= MAX_FILES) return;
    }
  };
  walk(root);
  return out;
}

// Check files given as { path, text } (path relative, for the report). Returns findings sorted by severity.
export function checkSources(files) {
  const found = [];
  const add = (rule, severity, file, line, message) => found.push({ rule, severity, file, line, message });
  // project-wide tallies: [rule, first file, first line, count]
  const tally = new Map();
  const count = (rule, file, line) => {
    const t = tally.get(rule);
    if (t) t.n++;
    else tally.set(rule, { file, line, n: 1 });
  };
  const fonts = new Set();
  const palette = { warm: null, dark: null }; // first file that holds both colours of a look
  const seenText = new Map();

  for (const { path: file, text } of files) {
    const ext = extname(file).toLowerCase();
    const lines = text.split(/\r?\n/);
    const isStyle = STYLE.has(ext);
    const isMarkup = MARKUP.has(ext);
    // the two colours of a look must meet in one file: an app with several themes holds many palettes
    const colours = { cream: null, terracotta: null, nearBlack: null, acid: null };
    // in a stylesheet a :focus-visible rule anywhere in the file can restore what a line removes
    const focusStyled = isStyle && /:focus-visible|:focus\b/.test(text);
    // <img> tags may span lines: check them on the whole file
    if (isMarkup)
      for (const m of text.matchAll(/<img\b[^>]*>/g)) {
        if (!/\balt\s*=/.test(m[0])) add('img-alt', 'check', file, text.slice(0, m.index).split('\n').length, 'Image without alt text. Describe what it shows, or alt="" when it is decoration.');
        if (/(via\.placeholder\.com|placehold\.co|placehold\.it|picsum\.photos|dummyimage\.com|source\.unsplash\.com)/.test(m[0])) add('placeholder-image', 'fix', file, text.slice(0, m.index).split('\n').length, 'Placeholder image service. Use a real photo, screenshot or illustration of the product before shipping.');
      }
    lines.forEach((line, i) => {
      const n = i + 1;
      if (line.length > 3000) return; // minified or generated
      // ----- copy -----
      if (!isStyle)
        for (const seg of textSegments(line, ext)) {
          if (LOREM.test(seg)) add('lorem', 'fix', file, n, 'Placeholder Latin. Write the real text.');
          const cl = [...new Set((seg.match(CLICHE_RE) || []).map((x) => x.toLowerCase()))];
          if (cl.length) add('cliche', 'fix', file, n, `“${cl.join('”, “')}” is stock marketing copy that reads as AI-written. Say concretely what it does, for whom, with a real detail.`);
          if (hasEmoji(seg)) add('emoji', 'fix', file, n, 'Emoji used as icons or decoration look generated. Use a real icon set or remove them.');
          const num = seg.match(ROUND_NUMBER);
          if (num) add('round-number', 'check', file, n, `“${num[0]}” looks like an invented round number. Use a real, checkable figure, or cut it.`);
          if (GENERIC_CTA.test(seg) && /<(button|a)\b|<Button\b|<Link\b|\bhref=/.test(line)) add('generic-button', 'idea', file, n, `“${seg}” is a generic button label. Name the action and what the visitor gets.`);
          if ((seg.match(/ [·•|] /g) || []).length >= 2 && seg.length < 80) add('dot-chrome', 'idea', file, n, '“A · B · C” strings in small labels are template chrome. Write one plain phrase, or drop the label.');
          if (/^(trusted by|used by|loved by|as seen (in|on)|zaufali nam)\b/i.test(seg)) add('logo-strip', 'check', file, n, 'A logo strip: keep it only with real customers or press the project can name.');
          if (seg.split(/\s+/).length >= 9) {
            const k = seg.toLowerCase();
            if (seenText.has(k) && seenText.get(k) !== `${file}:${n}`) count('duplicate-text', file, n);
            else seenText.set(k, `${file}:${n}`);
          }
        }
      // ----- style -----
      const cls = line;
      if (/\bbg-(gradient|linear)-to-\w+/.test(cls) && /\b(from|via|to)-(purple|violet|indigo|fuchsia)-\d{2,3}\b/.test(cls)) add('violet-gradient', 'idea', file, n, 'Purple or indigo gradients are the first-wave AI look. Take colours from the brand, or use a flat colour.');
      else if (/(linear|radial|conic)-gradient\(/.test(cls)) {
        const hexes = (cls.match(HEX_RE) || []).map(hexToHsl);
        if (hexes.filter(isViolet).length >= 1 && hexes.length >= 2) add('violet-gradient', 'idea', file, n, 'Purple or indigo gradients are the first-wave AI look. Take colours from the brand, or use a flat colour.');
      }
      if ((/\bbg-clip-text\b/.test(cls) && /\btext-transparent\b/.test(cls)) || /background-clip\s*:\s*text/.test(cls)) add('gradient-text', 'idea', file, n, 'Gradient text on headings is a component-library effect seen on most generated pages. Let the words and the typeface carry the headline.');
      if (/\bbackdrop-blur(-\w+)?\b|backdrop-filter\s*:\s*blur/.test(cls)) count('glass', file, n);
      if (/\brounded-(2xl|3xl|\[(1[6-9]|[2-9]\d)px\])\b/.test(cls) && /\bshadow-(md|lg|xl|2xl)\b/.test(cls)) count('card-kit', file, n);
      if (/\buppercase\b/.test(cls) && /\btracking-(wider|widest|\[0?\.(1|2|3)\d*em\])\b/.test(cls) && /\btext-(xs|sm|\[1[0-3]px\])\b/.test(cls)) count('eyebrow', file, n);
      if (/initial=\{\{\s*opacity:\s*0,\s*y:\s*\d+|\bfade-?in-?up\b|\bfadeInUp\b|data-aos=["']fade-up|\banimate-fade-up\b|\bslide-?up\b/.test(cls)) count('same-reveal', file, n);
      if (/\bborder-l-(4|8)\b/.test(cls) && /\brounded/.test(cls)) count('left-stripe', file, n);
      if (/\b(w|size)-(8|10|12|14)\b/.test(cls) && /\brounded-(lg|xl|2xl|full)\b/.test(cls) && /\bbg-\w+-(50|100)\b|\bbg-\w+-\d{3}\/(5|10|15|20)\b/.test(cls) && /\b(items-center|grid place-items-center|justify-center)\b/.test(cls)) count('icon-tile', file, n);
      if (/\boutline-none\b|outline\s*:\s*(none|0)\b/.test(cls) && !focusStyled && !/focus(-visible)?:|:focus-visible|focus:ring|ring-/.test(cls)) add('focus-hidden', 'check', file, n, 'The focus outline is removed without a visible replacement. Keyboard users lose their place: add a :focus-visible style.');
      if (/<(div|span)\b[^>]*\bonClick=/.test(cls) && !/\brole=/.test(cls)) add('div-button', 'check', file, n, 'A clickable div or span is not reachable by keyboard. Use a <button> (or a link for navigation).');
      // fonts
      for (const m of cls.matchAll(/font-family\s*:\s*([^;}{]+)/gi)) fonts.add(m[1].split(',')[0].replace(/["']/g, '').trim().toLowerCase());
      for (const m of cls.matchAll(/fonts\.googleapis\.com\/css2?\?([^"')\s]+)/g)) for (const f of m[1].split('&')) if (f.startsWith('family=')) fonts.add(decodeURIComponent(f.slice(7).split(':')[0]).replace(/\+/g, ' ').toLowerCase());
      const nf = /import\s*\{([^}]+)\}\s*from\s*['"]next\/font\/google['"]/.exec(cls);
      if (nf) for (const f of nf[1].split(',')) fonts.add(f.trim().replace(/_/g, ' ').toLowerCase());
      for (const m of cls.matchAll(/@fontsource(?:-variable)?\/([\w-]+)/g)) fonts.add(m[1].replace(/-/g, ' ').toLowerCase());
      // palette
      for (const hx of cls.match(HEX_RE) || []) {
        const c = hexToHsl(hx);
        for (const [k, test] of [['cream', isCream], ['terracotta', isTerracotta], ['nearBlack', isNearBlack], ['acid', isAcid]]) if (!colours[k] && test(c)) colours[k] = { file, line: n, hex: hx };
      }
      if (!colours.acid && /\b(bg|text|border)-lime-(300|400)\b/.test(cls)) colours.acid = { file, line: n, hex: 'lime' };
    });
    if (!palette.warm && colours.cream && colours.terracotta) palette.warm = colours;
    if (!palette.dark && colours.nearBlack && colours.acid) palette.dark = colours;
  }

  const T = (rule) => tally.get(rule);
  const at = (rule, min, severity, message) => {
    const t = T(rule);
    if (t && t.n >= min) add(rule, severity, t.file, t.line, message(t.n));
  };
  at('glass', 1, 'idea', (n) => `Frosted glass (backdrop blur) in ${n} place${n > 1 ? 's' : ''}. Without a photo or video behind it, glass is decoration, a first-wave AI look; use solid surfaces.`);
  at('card-kit', 4, 'idea', (n) => `${n} elements use big rounded corners with a soft shadow: the “SaaS card kit” look. Use fewer cards (rows, lists, plain text), or smaller radii and a border.`);
  at('eyebrow', 3, 'idea', (n) => `${n} small uppercase, widely spaced labels: a label above every heading is template chrome. Keep one or two where they add information.`);
  at('same-reveal', 4, 'idea', (n) => `The same fade-up entrance is used ${n} times. One identical reveal on every section reads as generated: vary it, or animate only what matters.`);
  at('left-stripe', 3, 'idea', (n) => `${n} rounded cards with a thick coloured left border, a stock AI card pattern. Use the border only where it means something (a warning, a quote).`);
  at('icon-tile', 3, 'idea', (n) => `${n} icons in pale rounded tiles above headings: the generic feature-grid look. Use real illustrations or screenshots, or drop the icons.`);
  at('duplicate-text', 1, 'check', (n) => `${n} sentence${n > 1 ? 's repeat' : ' repeats'} word for word on different screens. Say something new or cut the repeat.`);
  const custom = [...fonts].filter((f) => f && !/^(var\(|inherit|initial|system-ui|-apple-system|ui-sans-serif|ui-serif|ui-monospace|sans-serif|serif|monospace|blinkmacsystemfont)/.test(f));
  if (custom.length && custom.every((f) => /^(inter|roboto|open sans|arial|helvetica)/.test(f)) && custom.some((f) => /^(inter|roboto)/.test(f))) {
    const where = files.find((f) => /inter|roboto/i.test(f.text));
    add('inter-only', 'idea', where ? where.path : '', where ? where.text.split(/\r?\n/).findIndex((l) => /inter|roboto/i.test(l)) + 1 : 0, `The only typeface is ${custom.join(', ')}: the default AI typography. Pair it with a display face with character, or choose type that fits the brand.`);
  }
  const w = palette.warm;
  const d = palette.dark;
  if (w) add('warm-editorial', 'idea', w.cream.file, w.cream.line, `Cream (${w.cream.hex}) with a terracotta/orange accent (${w.terracotta.hex}) is the “warm editorial” look AI tools default to when asked not to look like AI. Keep it only if it is the brand's own palette.`);
  if (d) add('dark-signal', 'idea', d.nearBlack.file, d.nearBlack.line, `Near-black (${d.nearBlack.hex}) with an acid accent (${d.acid.hex}) is the “dark signal” look AI tools default to. Give the dark palette a second colour or a texture with a reason, unless this is the brand.`);

  // cap each rule, sort by severity then file and line
  const order = { fix: 0, check: 1, idea: 2 };
  found.sort((a, b) => order[a.severity] - order[b.severity] || a.file.localeCompare(b.file) || a.line - b.line);
  const per = new Map();
  const kept = [];
  const dropped = {};
  for (const f of found) {
    const k = per.get(f.rule) || 0;
    if (k < PER_RULE) kept.push(f);
    else dropped[f.rule] = (dropped[f.rule] || 0) + 1;
    per.set(f.rule, k + 1);
  }
  return { findings: kept, dropped, files: files.length };
}

export function checkFolder(root, only = null) {
  const base = resolve(root);
  const paths = only ? (statSync(only).isDirectory() ? listFiles(only) : [only]) : listFiles(base);
  const files = paths.map((p) => ({ path: relative(base, p).replace(/\\/g, '/'), text: readFileSync(p, 'utf8') }));
  return checkSources(files);
}

export function formatReport(r, { limit = 80 } = {}) {
  const { findings, dropped, files } = r;
  if (!findings.length) return `UI check: ${files} files, nothing found.`;
  const by = (s) => findings.filter((f) => f.severity === s).length;
  const out = [`UI check: ${files} files. ${by('fix')} to fix, ${by('check')} to check, ${by('idea')} ideas (common AI looks; fine when deliberate).`];
  for (const f of findings.slice(0, limit)) out.push(`- [${f.severity}] ${f.file}${f.line ? `:${f.line}` : ''} ${f.rule}: ${f.message}`);
  if (findings.length > limit) out.push(`… and ${findings.length - limit} more.`);
  const more = Object.entries(dropped);
  if (more.length) out.push(`Not listed: ${more.map(([k, n]) => `${n} more ${k}`).join(', ')}.`);
  return out.join('\n');
}

// ---------- CLI ----------
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const json = args.includes('--json');
  const fi = args.indexOf('--fail-on');
  const failOn = fi >= 0 ? args[fi + 1] : 'fix';
  const dir = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--fail-on') || '.';
  if (!existsSync(dir)) {
    console.error(`No such folder: ${dir}`);
    process.exit(2);
  }
  const r = checkFolder(dir);
  console.log(json ? JSON.stringify(r, null, 2) : formatReport(r, { limit: 500 }));
  const lim = SEVERITIES.indexOf(failOn);
  process.exit(lim >= 0 && r.findings.some((f) => SEVERITIES.indexOf(f.severity) <= lim) ? 1 : 0);
}
