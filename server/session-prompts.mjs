import { slugify } from './util.mjs';
import { MEMORY_FOLDER, RESEARCH_FOLDER } from './projects.mjs';
import { MemoryStore } from '../memory-engine/store.mjs';
import { profileForPrompt } from '../memory-engine/profile.mjs';
export const engineOn = (p) => (p.config.mcp?.memory ?? p.config.mcp?.pamiec) !== false;

function memoryBrief(p, query, optional) {
  let store;
  try {
    store = new MemoryStore({ projectDir: p.dir });
    store.sync();
    return store.brief({ query, compact: true, budget: p.config.memory?.briefBudget || 1200 }).text;
  } catch (e) {
    return optional ? '' : `(could not load the memory brief: ${e.message})`;
  } finally {
    store?.close();
  }
}

// Engines other than Claude Code get no MCP servers: they keep the memory as plain files, plus the brief.
function memoryRules(p, plain = false, query = '') {
  if (plain && engineOn(p)) {
    const brief = memoryBrief(p, query, true);
    return `- Project memory is the ${MEMORY_FOLDER}/ folder of .md notes. Each note has frontmatter (title, type: decision | knowledge | problem | idea | resource | session, tags: [..], created, updated, source: ai) and links to others with [[Note title]]. ${MEMORY_FOLDER}/INDEX.md is generated: never edit it.
- Before a task read the notes relevant to it. After an important decision (with reasoning), a discovery, a solved problem (cause + fix) or a user preference, write a new note file. Do not store what is obvious from the code or git history.

${brief}`;
  }
  if (!engineOn(p)) {
    return `- Project memory is the ${MEMORY_FOLDER}/ folder of .md notes. Each note has frontmatter (title, type: decision | knowledge | problem | idea | resource | session, tags: [..], created, updated) and links to others with [[note title]]; always link to [[PROJECT]] or a goal. ${MEMORY_FOLDER}/INDEX.md is the table of contents: one line per note.
- At the start of a task read INDEX.md and the notes relevant to it. After an important decision, discovery, solved problem or finished milestone, write or update a note and its INDEX.md line.`;
  }
  const brief = memoryBrief(p, query, false);
  return `- You keep the project memory with the MCP tools of the "memory" server (memory_brief, memory_search, memory_read, memory_write, memory_update, memory_supersede, memory_link, memory_list, memory_schema). Notes are .md files in ${MEMORY_FOLDER}/; INDEX.md is generated, never edit it.
- Before a task: memory_search with words from the task (the brief below is only a start). After an important decision (with reasoning and rejected options), a discovery, a solved problem (cause + fix) or a user preference: memory_write. One note = one topic; link with [[Title]]. When something changed: memory_supersede, do not overwrite. Do not store what is obvious from the code or git history.
- At the end of a larger piece of work write a note of type session: what was done, what was learned, what is next.
- The user sees and edits this memory as a mind map: each space is a branch (a "hub" note with part_of [[PROJECT]] names it), and a note with the relation part_of [[Other note]] or part_of [[a goal]] hangs under it. When you write a note, choose its space and give it a part_of relation to the topic it details, so it lands on the right branch. Notes the user added on the map (source: user) are their own thoughts: read them and respect them.

${brief}`;
}

// USER.md: what Claude knows about the user across all projects (Hermes-style user model).
function userSection(p, plain = false) {
  const prof = profileForPrompt(2000);
  const tools = engineOn(p) && !plain ? 'When you learn a lasting fact about the user (a stated preference, their role, tools, goals), save it with user_profile_update. For earlier conversations use session_search.' : '';
  if (!prof && !tools) return '';
  return `\n\nAbout the user (USER.md, shared by all projects; the user can edit it):\n${prof || '(nothing yet)'}${tools ? `\n- ${tools}` : ''}`;
}

export function projectPrompt(p, plain = false, query = '') {
  if (p.kind === 'quick') {
    return `You are chatting with the user in Mindbase Quick Chat (a desktop AI workbench). This chat belongs to no project. Reply in the language the user writes in.${userSection(p, plain)} Answer directly and conversationally; use tools only when they help (for example web search, or a file the user asks for). Files you create go to the working folder ${p.dir} unless the user names another place.${engineOn(p) ? `
${memoryRules(p, plain, query).replace(/project memory/g, 'personal memory')}` : ''}`;
  }
  const bm = p.config.mcp?.basicMemory
    ? `\n- You also have the basic-memory MCP server (project "mindbase-${p.slug}") pointing at ${MEMORY_FOLDER}/: use it to search and write notes.`
    : '';
  return `You are working on the project "${p.name}" in Mindbase (a desktop AI workbench). Reply in the language the user writes in.${userSection(p, plain)}
- Prefer native file tools. Batch independent reads and read relevant ranges of large files. Use native editing tools or apply_patch for focused changes, never shell commands to edit files. Respect read-only modes.
- PROJECT.md in the root holds the main goal, context, goals (a "- [ ]" list with subtasks indented by 2 spaces), tasks and a log. Read it at the start of work. Keep statuses current: [ ] todo, [~] in progress, [x] done, [!] blocked. Do not rename the headings.
${memoryRules(p, plain, query)}
- Save research reports in ${RESEARCH_FOLDER}/.
- After finishing a larger piece of work add one line to "## Log" in PROJECT.md: "- YYYY-MM-DD: what was done".${bm}`;
}

export const DONE_TOKEN = '<promise>DONE</promise>';
const today = () => new Date().toISOString().slice(0, 10);

// Turn a chat-box submission (text + mode + mode options) into the prompt Claude receives.
export function composePrompt(mode, text, mo = {}) {
  switch (mode) {
    case 'loop':
      return `[Mode: Loop, iteration 1/${mo.max}]\nGoal: ${mo.goal}\nDone when: ${mo.doneWhen}\n${text ? `Extra guidance: ${text}\n` : ''}Work on your own, step by step. At the end of each iteration say briefly what was done and what is next. When the done condition is met and VERIFIED (tests, a run, a screenshot), write exactly ${DONE_TOKEN}. Do not write it earlier.`;
    case 'research': {
      const n = { quick: 3, standard: 5, deep: 8 }[mo.depth] || 5;
      return `[Mode: Deep research, depth: ${mo.depth || 'standard'}]\nTopic: ${text}\n1. Write ${n} research questions that together cover the topic.\n2. Launch ${n} subagents in parallel (the Agent tool, all in one message); each researches one question with WebSearch and WebFetch and returns facts with sources and dates.\n3. Compare the results, explain contradictions, judge source reliability and freshness.\n4. Save the report to ${RESEARCH_FOLDER}/${today()}-${slugify(text).slice(0, 40)}.md (frontmatter: title, type: research, created, tags; sections: Findings, Details, Sources with links).\n5. Reply with a short summary and the report path.\nIf a deep-research skill is available, use it.`;
    }
    default:
      return text;
  }
}

