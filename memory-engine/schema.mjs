// The memory schema: note types, spaces, tag groups, relation types, statuses. Each project can extend it in
// .mindbase/memory-schema.json; unknown values are still accepted (the schema guides, it never rejects).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const DEFAULT_SCHEMA = {
  version: 2,
  types: [
    { id: 'decision', label: 'Decision', description: 'What was decided and why. Always with the reasoning and the rejected options.', shape: 'square' },
    { id: 'knowledge', label: 'Knowledge', description: 'A fact about the project, the code, the domain or a tool.', shape: 'circle' },
    { id: 'problem', label: 'Problem', description: 'A bug, blocker or risk; once solved: root cause and fix.', shape: 'triangle-down' },
    { id: 'idea', label: 'Idea', description: 'A proposal worth considering, not yet a decision.', shape: 'circle' },
    { id: 'resource', label: 'Resource', description: 'A link, file, account or document the project relies on.', shape: 'circle' },
    { id: 'person', label: 'Person', description: 'Someone who matters to the project and what they expect.', shape: 'circle' },
    { id: 'preference', label: 'Preference', description: 'How the user likes to work: style, rules, taste.', shape: 'circle' },
    { id: 'research', label: 'Research', description: 'A research result with sources.', shape: 'triangle' },
    { id: 'session', label: 'Session', description: 'A conversation summary: what was done, what was learned, what is next.', shape: 'circle' },
    { id: 'hub', label: 'Hub', description: 'An overview page for a big topic that links the detailed notes.', shape: 'ring' },
  ],
  spaces: [
    { id: 'general', label: 'General', description: 'Default space.' },
    { id: 'product', label: 'Product', description: 'Goals, users, features, content.' },
    { id: 'tech', label: 'Tech', description: 'Architecture, code, tools, deployment.' },
    { id: 'design', label: 'Design', description: 'Visual style, design system, mockups.' },
    { id: 'business', label: 'Business', description: 'Clients, costs, legal, marketing.' },
  ],
  tagGroups: [
    { id: 'area', label: 'Area', values: ['frontend', 'backend', 'data', 'design', 'content', 'infrastructure', 'tests'] },
    { id: 'priority', label: 'Priority', values: ['high', 'medium', 'low'] },
  ],
  relations: [
    { id: 'relates_to', label: 'relates to', description: 'This note is about that thing.' },
    { id: 'depends_on', label: 'depends on', description: 'Does not work without that.' },
    { id: 'derived_from', label: 'derived from', description: 'Was created based on that note.' },
    { id: 'part_of', label: 'part of', description: 'A detail of a bigger topic (hub, goal).' },
    { id: 'supersedes', label: 'supersedes', description: 'Newer version of the knowledge; the other note is outdated.' },
    { id: 'contradicts', label: 'contradicts', description: 'Needs clarification: the two notes disagree.' },
    { id: 'source', label: 'source', description: 'Where the information comes from.' },
    { id: 'mentions', label: 'mentions', description: 'A plain link in the text.' },
  ],
  statuses: [
    { id: 'active', label: 'Active', description: 'Current knowledge; appears in search and in the brief.' },
    { id: 'draft', label: 'Draft', description: 'Uncertain or unfinished; lower weight.' },
    { id: 'outdated', label: 'Outdated', description: 'Superseded by a newer note; excluded from default search.' },
    { id: 'archived', label: 'Archived', description: 'Put aside; kept for history.' },
  ],
  confidence: ['certain', 'likely', 'hypothesis'],
};

// Values written by the earlier Polish version (Pracownia), mapped on read so old notes keep working.
export const LEGACY = {
  status: { aktywna: 'active', szkic: 'draft', 'przestarzała': 'outdated', archiwalna: 'archived' },
  type: { decyzja: 'decision', wiedza: 'knowledge', 'pomysł': 'idea', 'zasób': 'resource', osoba: 'person', preferencja: 'preference', badanie: 'research', sesja: 'session', notatka: 'note', indeks: 'index' },
  space: { 'ogólne': 'general', produkt: 'product', technika: 'tech', 'wygląd': 'design', biznes: 'business' },
  relation: { dotyczy: 'relates_to', 'zależy_od': 'depends_on', wynika_z: 'derived_from', 'część': 'part_of', 'zastępuje': 'supersedes', sprzeczne_z: 'contradicts', 'źródło': 'source', wspomina: 'mentions' },
  confidence: { pewne: 'certain', prawdopodobne: 'likely', hipoteza: 'hypothesis' },
};
export const norm = (kind, v) => (v == null ? v : LEGACY[kind]?.[String(v).toLowerCase()] || v);

export function loadSchema(projectDir) {
  let custom = {};
  try {
    custom = JSON.parse(readFileSync(join(projectDir, '.mindbase', 'memory-schema.json'), 'utf8'));
  } catch {
    // no project schema: defaults only
  }
  const mergeList = (a, b) => {
    const map = new Map(a.map((x) => [x.id, x]));
    for (const x of b || []) map.set(x.id, { ...map.get(x.id), ...x });
    return [...map.values()];
  };
  return {
    ...DEFAULT_SCHEMA,
    types: mergeList(DEFAULT_SCHEMA.types, custom.types),
    spaces: mergeList(DEFAULT_SCHEMA.spaces, custom.spaces),
    tagGroups: mergeList(DEFAULT_SCHEMA.tagGroups, custom.tagGroups),
    relations: mergeList(DEFAULT_SCHEMA.relations, custom.relations),
    statuses: DEFAULT_SCHEMA.statuses,
    confidence: DEFAULT_SCHEMA.confidence,
  };
}
