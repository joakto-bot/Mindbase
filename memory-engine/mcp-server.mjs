#!/usr/bin/env node
// Mindbase memory as an MCP server over stdio (newline-delimited JSON-RPC 2.0). No dependencies.
// Usage: node mcp-server.mjs --project <projectDir>
import { createInterface } from 'node:readline';
import { MemoryStore } from './store.mjs';
import { warm, status as modelStatus } from './embed.mjs';
import { readProfile, updateProfile, SECTIONS } from './profile.mjs';

const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const projectDir = arg('--project') || process.env.MINDBASE_PROJECT || process.cwd();
const session = process.env.MINDBASE_SESSION || undefined;

let store;
function getStore() {
  if (!store) {
    store = new MemoryStore({ projectDir });
    store.sync();
    // load the local embedding model in the background, then embed new or changed notes
    Promise.resolve(warm()).then(() => store?.embedPending().catch(() => {}));
  }
  return store;
}

const relationTypes = () => getStore().schema.relations.map((r) => r.id);
const s = (description, extra = {}) => ({ type: 'string', description, ...extra });
const arr = (description, items = { type: 'string' }) => ({ type: 'array', description, items });
const obsSchema = arr('Observations: short categorized facts, e.g. {category:"decision", text:"We use Stripe"}.', {
  type: 'object',
  properties: { category: { type: 'string' }, text: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } } },
  required: ['text'],
});
const relSchema = () =>
  arr('Relations to other notes (by title).', {
    type: 'object',
    properties: { type: { type: 'string', description: `One of: ${relationTypes().join(', ')}` }, target: { type: 'string' }, context: { type: 'string' } },
    required: ['target'],
  });

const TOOLS = () => [
  {
    name: 'memory_brief',
    description: 'A brief of the project memory within a token budget: pinned notes, decisions, open problems, recent changes and what matches the task. Call it when starting work on a task.',
    inputSchema: { type: 'object', properties: { task: s('What the current task is about (optional).'), budget: { type: 'number', description: 'Token budget, default 1500.' } } },
    run: (a) => getStore().brief({ query: a.task || '', budget: a.budget || 1500 }).text,
  },
  {
    name: 'memory_search',
    description: 'Search the project memory (handles inflected word forms and missing diacritics). Returns the best matching notes with an excerpt. Outdated and private notes are skipped unless asked for.',
    inputSchema: {
      type: 'object',
      properties: {
        query: s('Keywords.'),
        space: s('Only this space.'),
        type: s('Only this note type.'),
        tag: s('Only with this tag.'),
        include_outdated: { type: 'boolean' },
        limit: { type: 'number' },
      },
      required: ['query'],
    },
    run: async (a) => {
      const hits = await getStore().hybridSearch(a.query, { space: a.space, type: a.type, tag: a.tag, includeInactive: !!a.include_outdated, limit: Math.min(a.limit || 8, 25) });
      if (!hits.length) return 'No results. Try other words, session_search for past chats, or memory_list.';
      const note = modelStatus().ready ? '' : '\n(semantic search is still loading; these are keyword matches)';
      return hits.map((h) => `- [[${h.title}]] (${h.type}, ${h.space}${h.status !== 'active' ? `, ${h.status}` : ''}${h.via === 'meaning' ? ', related by meaning' : ''}) ${h.excerpt}`).join('\n') + note;
    },
  },
  {
    name: 'session_search',
    description: 'Search everything said in past chats of this project (or Quick Chat): user messages and Claude replies, with dates. Use it when the user refers to an earlier conversation ("like we discussed", "the fix from last week") or when the memory has no note about something.',
    inputSchema: { type: 'object', properties: { query: s('Keywords.'), limit: { type: 'number' } }, required: ['query'] },
    run: (a) => {
      const res = getStore().searchSessions(a.query, { limit: Math.min(a.limit || 6, 15) });
      if (!res.length) return 'Nothing in past chats matches.';
      return res.map((r) => `### ${r.title} (${r.date})\n${r.hits.map((h) => `- ${h.role === 'user' ? 'User' : 'Claude'}: ${h.snippet}`).join('\n')}`).join('\n\n');
    },
  },
  {
    name: 'user_profile_read',
    description: 'Read the user profile (USER.md): facts about the user shared across all projects (who they are, working style, preferences, tools, goals).',
    inputSchema: { type: 'object', properties: {} },
    run: () => readProfile() || 'The profile is empty.',
  },
  {
    name: 'user_profile_update',
    description: 'Save durable facts about the USER (not the project) to USER.md, shared by every project: stated preferences ("answer in Polish", "prefers tabs"), role and expertise, tools and OS, recurring goals, dislikes. One short fact per item. Use replaces to drop facts that are no longer true. Never store secrets.',
    inputSchema: {
      type: 'object',
      properties: { section: s(`One of: ${SECTIONS.join(', ')}.`), facts: arr('Short facts, one per item.'), replaces: arr('Words from existing facts that these facts replace.') },
      required: ['facts'],
    },
    run: (a) => {
      const r = updateProfile({ section: a.section, facts: a.facts || [], replaces: a.replaces || [] });
      return r.added ? `Saved ${r.added} fact(s) under "${r.section}".` : 'Nothing new to save (already known).';
    },
  },
  {
    name: 'memory_read',
    description: 'Read a whole note with its relations and backlinks. Accepts a title, alias or id.',
    inputSchema: { type: 'object', properties: { note: s('Note title, alias or id.') }, required: ['note'] },
    run: (a) => {
      const n = getStore().read(a.note);
      if (!n) return `No note "${a.note}". Use memory_search.`;
      const meta = [`type: ${n.type}`, `space: ${n.space}`, `status: ${n.status}`, n.tags.length && `tags: ${n.tags.join(', ')}`, n.superseded_by && `superseded by: [[${n.superseded_by}]]`, `updated: ${n.updated.slice(0, 10)}`].filter(Boolean);
      const back = n.backlinks.length ? `\n\nLinked from: ${n.backlinks.map((b) => `${b.title} (${b.rel})`).join(', ')}` : '';
      return `# ${n.title}\n${meta.join(' · ')}\n\n${n.body.trim()}${back}`;
    },
  },
  {
    name: 'memory_write',
    description: 'Save NEW lasting knowledge: a decision with its reasoning, a fact, a problem with its fix, a preference. One note = one topic. If a similar note exists you get a list back: then use memory_update or memory_supersede.',
    inputSchema: {
      type: 'object',
      properties: {
        title: s('Short, unambiguous noun-phrase title.'),
        type: s(`Type: ${getStore().schema.types.map((t) => t.id).join(', ')}.`),
        space: s(`Space: ${getStore().schema.spaces.map((x) => x.id).join(', ')} or a new one.`),
        body: s('Markdown content. Link other notes with [[Title]].'),
        tags: arr('Tags.'),
        importance: { type: 'number', description: '0-5; 5 = key to the project.' },
        confidence: s('certain, likely or hypothesis.'),
        observations: obsSchema,
        relations: relSchema(),
        pinned: { type: 'boolean', description: 'Always in the brief (only for truly permanent things).' },
      },
      required: ['title', 'body'],
    },
    run: (a) => {
      const r = getStore().write({ ...a, session, source: 'claude' });
      getStore().regenerateIndex();
      if (!r.created) return `${r.reason}\nSimilar: ${r.similar.map((x) => x.title).join(', ')}`;
      const sim = r.similar.filter((x) => x.id !== r.note.id);
      return `Saved [[${r.note.title}]] → memory/${r.note.path}${sim.length ? `\nNote, similar notes: ${sim.map((x) => x.title).join(', ')}. Consider linking or merging.` : ''}`;
    },
  },
  {
    name: 'memory_update',
    description: 'Extend or correct an existing note (the previous version goes to history). To change your mind use memory_supersede.',
    inputSchema: {
      type: 'object',
      properties: {
        note: s('Title or id.'),
        append: s('Text to append at the end.'),
        body: s('New full content (replaces the old one).'),
        observations: obsSchema,
        relations: relSchema(),
        add_tags: arr('Tags to add.'),
        importance: { type: 'number' },
        status: s('active, draft, outdated, archived.'),
        space: s('Move to this space.'),
        pinned: { type: 'boolean' },
      },
      required: ['note'],
    },
    run: (a) => {
      const n = getStore().update(a.note, { ...a, addTags: a.add_tags });
      getStore().regenerateIndex();
      return `Updated [[${n.title}]].`;
    },
  },
  {
    name: 'memory_supersede',
    description: 'When knowledge changed (a new decision replaces an old one): creates the new note and closes the old one as outdated, with a date and a link. Nothing is deleted.',
    inputSchema: {
      type: 'object',
      properties: { old: s('Title of the old note.'), title: s('Title of the new one.'), body: s('Content of the new one.'), reason: s('Why it changed.'), tags: arr('Tags.') },
      required: ['old', 'title', 'body'],
    },
    run: (a) => {
      const r = getStore().supersede(a.old, { title: a.title, body: a.body, tags: a.tags, session }, a.reason || '');
      getStore().regenerateIndex();
      return `[[${r.note.title}]] now supersedes "${a.old}" (marked outdated).`;
    },
  },
  {
    name: 'memory_link',
    description: 'Add a relation between notes.',
    inputSchema: { type: 'object', properties: { from: s('Source note.'), relation: s(`Type: ${relationTypes().join(', ')}.`), to: s('Target note title.'), context: s('Short description.') }, required: ['from', 'to'] },
    run: (a) => {
      const n = getStore().link(a.from, a.relation || 'relates_to', a.to, a.context);
      return `[[${n.title}]] ${a.relation || 'relates_to'} [[${a.to}]].`;
    },
  },
  {
    name: 'memory_list',
    description: 'List notes with filters (space, type, tag, status).',
    inputSchema: { type: 'object', properties: { space: s(''), type: s(''), tag: s(''), status: s(''), limit: { type: 'number' } } },
    run: (a) => {
      const rows = getStore().list({ ...a, includePrivate: false, limit: Math.min(a.limit || 50, 200) });
      return rows.length ? rows.map((n) => `- [[${n.title}]] (${n.type}, ${n.space}, ${n.updated.slice(0, 10)})`).join('\n') : 'No notes.';
    },
  },
  {
    name: 'memory_schema',
    description: 'Which types, spaces, tags and relations this project uses, with descriptions and note counts.',
    inputSchema: { type: 'object', properties: {} },
    run: () => {
      const st = getStore().stats();
      const cnt = (list, k) => list.find((x) => x.k === k)?.n || 0;
      const sc = getStore().schema;
      return [
        '## Types', ...sc.types.map((t) => `- ${t.id} (${cnt(st.byType, t.id)}): ${t.description}`),
        '## Spaces', ...sc.spaces.map((t) => `- ${t.id} (${cnt(st.bySpace, t.id)}): ${t.description}`),
        '## Relations', ...sc.relations.map((t) => `- ${t.id}: ${t.description}`),
        '## Tag groups', ...sc.tagGroups.map((g) => `- ${g.label}: ${g.values.join(', ')}`),
      ].join('\n');
    },
  },
];

// ---------- JSON-RPC over stdio ----------

const send = (msg) => process.stdout.write(`${JSON.stringify(msg)}\n`);
const reply = (id, result) => send({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } });

function handle(msg) {
  const { id, method, params = {} } = msg;
  if (method === 'initialize') {
    return reply(id, {
      protocolVersion: params.protocolVersion || '2025-06-18',
      capabilities: { tools: {} },
      serverInfo: { name: 'mindbase-memory', version: '2.0.0' },
      instructions: 'Mindbase memory. Start with memory_brief. memory_search finds notes by keywords and by meaning; session_search finds what was said in past chats. Search before writing to avoid duplicates. When knowledge changes, use memory_supersede instead of overwriting. Facts about the user (not the project) go to user_profile_update.',
    });
  }
  if (method === 'ping') return reply(id, {});
  if (method === 'tools/list') return reply(id, { tools: TOOLS().map(({ run, ...t }) => t) });
  if (method === 'tools/call') {
    const tool = TOOLS().find((t) => t.name === params.name);
    if (!tool) return fail(id, -32602, `Unknown tool: ${params.name}`);
    try {
      getStore().sync();
      return Promise.resolve(tool.run(params.arguments || {})).then(
        (text) => reply(id, { content: [{ type: 'text', text: String(text) }] }),
        (e) => reply(id, { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true }),
      );
    } catch (e) {
      return reply(id, { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true });
    }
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
rl.on('close', () => {
  store?.close();
  process.exit(0);
});
