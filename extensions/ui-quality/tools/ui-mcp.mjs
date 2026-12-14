// UI quality MCP server (stdio, JSON-RPC, no dependencies). Mindbase starts it for chats in projects where the
// UI Quality extension is on:  node ui-mcp.mjs --project <dir>   with MINDBASE_URL set to the running Mindbase.
//
// Tools
//   ui_direction   the project's DESIGN.md, or the template and what to do when there is none
//   ui_check       deterministic scan of the source files (../skills/ui-quality/ui-check.mjs)
//   ui_screenshot  screenshots of a local URL or project HTML file at several widths, rendered by Mindbase's own
//                  Chromium, plus an in-page audit (overflow, contrast, fonts, tap targets, alt text, console errors)
import { createInterface } from 'node:readline';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve, relative, isAbsolute, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkFolder, formatReport } from '../skills/ui-quality/ui-check.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SKILL = join(HERE, '..', 'skills', 'ui-quality');
const argv = process.argv.slice(2);
const pi = argv.indexOf('--project');
const PROJECT = resolve(pi >= 0 ? argv[pi + 1] : process.cwd());
const BASE = (process.env.MINDBASE_URL || '').replace(/\/+$/, '');

const inside = (p) => {
  const r = relative(PROJECT, p);
  return r === '' || (!r.startsWith('..') && !isAbsolute(r));
};

function findDesignMd() {
  for (const rel of ['DESIGN.md', 'design.md', 'docs/DESIGN.md', 'design/DESIGN.md', '.design/DESIGN.md']) {
    const p = join(PROJECT, rel);
    if (existsSync(p) && statSync(p).isFile()) return rel;
  }
  try {
    const hit = readdirSync(PROJECT).find((f) => /^design\.md$/i.test(f));
    if (hit) return hit;
  } catch {
    // unreadable project folder
  }
  return null;
}

const TOOLS = [
  {
    name: 'ui_direction',
    description: 'Get the design direction for this project before writing UI code: returns DESIGN.md (colours, type, spacing, radius, motion, rules) if the project has one, otherwise the template and the steps to create it.',
    inputSchema: { type: 'object', properties: {} },
    run() {
      const rel = findDesignMd();
      if (rel) {
        const text = readFileSync(join(PROJECT, rel), 'utf8');
        return `${rel} (follow these tokens exactly; extend the file when something is missing):\n\n${text.slice(0, 24000)}`;
      }
      const tpl = readFileSync(join(SKILL, 'DESIGN.template.md'), 'utf8');
      return `This project has no DESIGN.md yet. Before writing UI code:
1. Collect the real content (PROJECT.md, memory): what it is, for whom, names, numbers, actions.
2. Propose three contrasting directions (named style, 4–6 hex colours, two typefaces, radius, density, motion, one signature element, why it fits this brand) and let the user choose; decide yourself only if the user asked you to.
3. Write DESIGN.md in the project root from this template with real numbers (the Mindbase Designer can also export one from a designed page):

${tpl}`;
    },
  },
  {
    name: 'ui_check',
    description: 'Scan the UI source files (HTML, CSS, JSX/TSX, Vue, Svelte, Astro) for what makes interfaces look AI-made or careless: stock copy, invented numbers, emoji icons, purple gradients, gradient text, glass, Inter only, the SaaS card kit, the same fade-up everywhere, warm-editorial and dark-signal palettes, missing focus styles, images without alt, clickable divs. Returns findings with file:line and severity (fix, check, idea).',
    inputSchema: {
      type: 'object',
      properties: { path: { type: 'string', description: 'Folder or file inside the project to scan (default: the whole project).' } },
    },
    run({ path }) {
      const target = path ? resolve(PROJECT, path) : PROJECT;
      if (!inside(target)) throw new Error('The path must be inside the project.');
      if (!existsSync(target)) throw new Error(`No such file or folder: ${path}`);
      const r = checkFolder(PROJECT, target === PROJECT ? null : target);
      const tail = r.findings.some((f) => f.severity === 'fix') ? `\nAs a CI gate: node ${join(SKILL, 'ui-check.mjs')} <src folder> (exit 1 on fix findings; copy the file into the project to run it in CI).` : '';
      return formatReport(r) + tail;
    },
  },
  {
    name: 'ui_screenshot',
    description: 'See the UI: render a local page (http://localhost:PORT/... or 127.0.0.1, e.g. the dev server) or an HTML file in the project, at several viewport widths, in Mindbase\'s built-in Chromium. Returns one screenshot per width plus an audit: horizontal overflow, low-contrast text, fonts in use, small tap targets, images without alt, console errors and failed requests. Use after building or changing a screen, and again after each fix.',
    inputSchema: {
      type: 'object',
      properties: {
        target: { type: 'string', description: 'http://localhost:PORT/path, http://127.0.0.1:PORT/path, or a project-relative .html file (e.g. dist/index.html).' },
        widths: { type: 'array', items: { type: 'number' }, description: 'Viewport widths in px (default [390, 1280]; 320–2560, at most 4).' },
        screen: { type: 'number', description: 'Which screenful to capture: 0 = top (default), 1 = the next one down, …' },
        full: { type: 'boolean', description: 'Capture the whole page height (up to 5000px), scaled down to an overview.' },
      },
      required: ['target'],
    },
    async run({ target, widths, screen, full }) {
      if (!BASE) throw new Error('Screenshots need the Mindbase desktop app (MINDBASE_URL is not set).');
      const r = await fetch(`${BASE}/api/ui/shot`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: BASE },
        body: JSON.stringify({ dir: PROJECT, target, widths, screen, full }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || `Mindbase answered ${r.status}`);
      const content = [{ type: 'text', text: auditText(data) }];
      for (const s of data.shots || []) {
        content.push({ type: 'text', text: `${s.width}px wide${s.full ? ', whole page (scaled)' : s.screen ? `, screen ${s.screen}` : ', first screen'}:` });
        content.push({ type: 'image', data: s.png, mimeType: 'image/png' });
      }
      return { content };
    },
  },
];

function auditText(data) {
  const out = [`Rendered ${data.url}.`];
  for (const a of data.audits || []) {
    const issues = [];
    if (a.overflowX) issues.push(`horizontal scroll: the page is ${a.scrollWidth}px wide in a ${a.width}px viewport${a.wide?.length ? ` (widest: ${a.wide.join(', ')})` : ''}`);
    if (a.lowContrast?.length) issues.push(`low contrast: ${a.lowContrast.map((x) => `“${x.text}” ${x.ratio}:1 (${x.fg} on ${x.bg}, needs ${x.need})`).join('; ')}`);
    if (a.smallTargets?.length) issues.push(`tap targets under 44px: ${a.smallTargets.join(', ')}`);
    if (a.imgNoAlt) issues.push(`${a.imgNoAlt} image(s) without alt`);
    if (a.sameReveal) issues.push(`the same animation “${a.sameReveal.name}” on ${a.sameReveal.count} elements`);
    out.push(`- ${a.width}px: ${issues.length ? issues.join(' · ') : 'no layout or contrast problems found'}. Fonts: ${(a.fonts || []).join(', ') || 'none detected'}. Page height ${a.scrollHeight}px.`);
  }
  if (data.errors?.length) out.push(`Console errors and failed requests:\n${data.errors.slice(0, 12).map((e) => `  ${e}`).join('\n')}`);
  out.push('Look at the images too: does it follow DESIGN.md, is the hierarchy clear at a glance, does anything match the AI-look list? Fix the single worst problem, then screenshot again.');
  return out.join('\n');
}

// ---------- JSON-RPC over stdio ----------
const send = (msg) => process.stdout.write(`${JSON.stringify(msg)}\n`);
const reply = (id, result) => send({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } });

function handle(msg) {
  const { id, method, params = {} } = msg;
  if (method === 'initialize')
    return reply(id, {
      protocolVersion: params.protocolVersion || '2025-06-18',
      capabilities: { tools: {} },
      serverInfo: { name: 'mindbase-ui-quality', version: '1.0.0' },
      instructions: 'UI quality. Before writing UI code call ui_direction. After building or changing a screen call ui_check and ui_screenshot, fix the worst problem, and look again. The ui-quality skill has the full procedure.',
    });
  if (method === 'ping') return reply(id, {});
  if (method === 'tools/list') return reply(id, { tools: TOOLS.map(({ run, ...t }) => t) });
  if (method === 'tools/call') {
    const tool = TOOLS.find((t) => t.name === params.name);
    if (!tool) return fail(id, -32602, `Unknown tool: ${params.name}`);
    return Promise.resolve()
      .then(() => tool.run(params.arguments || {}))
      .then(
        (res) => reply(id, typeof res === 'string' ? { content: [{ type: 'text', text: res }] } : res),
        (e) => reply(id, { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true }),
      );
  }
  if (id !== undefined && !method?.startsWith('notifications/')) return fail(id, -32601, `Unsupported method: ${method}`);
}

const rl = createInterface({ input: process.stdin });
rl.on('line', (line) => {
  if (!line.trim()) return;
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return fail(null, -32700, 'Parse error');
  }
  for (const m of Array.isArray(msg) ? msg : [msg]) handle(m);
});
