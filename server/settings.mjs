// App-wide settings in ~/.mindbase/settings.json (theme, editor, terminal, disabled extensions).
import { join } from 'node:path';
import { DATA_DIR, readJson, writeJson } from './util.mjs';

const FILE = join(DATA_DIR, 'settings.json');

export const DEFAULTS = {
  theme: 'dark',
  'editor.fontSize': 14,
  'editor.wordWrap': 'off',
  'editor.minimap': true,
  'editor.tabSize': 2,
  'files.autoSave': 'off',
  'terminal.shell': 'powershell.exe',
  'terminal.fontSize': 13,
  'chat.location': 'secondary',
  'chat.showThinking': true,
  'chat.expandToolOutput': false,
  disabledExtensions: [],
  'ai.newProjectSet': { plugins: {}, skills: [] },
  recentProjects: [],
  // When a usage limit runs out (server/failover.mjs): switch to the next entry of the fallback order, carry the
  // conversation over ('full' transcript or a 'summary'), and wait for the reset when nothing is left.
  'failover.enabled': true,
  'failover.queue': [], // [{ provider, model }]
  'failover.context': 'full',
  'failover.switchAt': 0.95,
  'failover.wait': true,
  // Model that routes Auto chats and splits Multi tasks (server/router.mjs). null = the strongest available one.
  'models.orchestrator': null, // { provider, model }
  // Multi: a lead agent starts sub-agents through the agents MCP server (server/agents-mcp.mjs).
  // depth 1 = only the lead starts them; 2 = sub-agents can start their own; 3 = one level more.
  'multi.depth': 1,
  'multi.maxAgents': 6, // sub-agents of one chat running at the same time
};

export function getSettings() {
  return { ...DEFAULTS, ...readJson(FILE, {}) };
}

export function saveSettings(patch = {}) {
  const next = { ...getSettings() };
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in DEFAULTS)) continue;
    next[k] = v;
  }
  const out = {};
  for (const [k, v] of Object.entries(next)) if (JSON.stringify(v) !== JSON.stringify(DEFAULTS[k])) out[k] = v;
  writeJson(FILE, out);
  return getSettings();
}
