// Auto-capture (after Mem0's extraction step): when a turn ends and Claude did not save anything itself, a fast
// model reads the exchange and proposes durable memory: project notes (decisions, solved problems, knowledge) and
// facts about the user for USER.md. It sees the most related existing notes, so it can supersede instead of
// duplicating. Everything it writes is marked source: auto and stays editable in the Memory view.
import { MemoryStore } from '../memory-engine/store.mjs';
import { updateProfile, profileForPrompt, SECTIONS } from '../memory-engine/profile.mjs';
import { runClaude } from './util.mjs';
import { askOrchestrator } from './router.mjs';
import { trackJson } from './usage.mjs';
import { getSettings } from './settings.mjs';

const MEMORY_TOOLS = /^mcp__memory__(memory_write|memory_update|memory_supersede|user_profile_update)$/;
const clip = (s, n) => String(s || '').slice(0, n);

export function shouldCapture({ userText, assistantText, tools = [] }) {
  if (getSettings()['memory.autoCapture'] === false) return false;
  if (tools.some((t) => MEMORY_TOOLS.test(t))) return false;
  return String(userText || '').length + String(assistantText || '').length >= 400;
}

function prompt({ userText, assistantText, related, profile, projectName }) {
  return `You maintain long-term memory for a coding assistant${projectName ? ` working on the project "${projectName}"` : ''}.
Read one exchange and decide what is worth remembering for FUTURE sessions. Most exchanges contain nothing worth saving: then return empty lists.

Save only:
- decisions with their reason, solved problems (cause and fix), non-obvious knowledge about the project, conventions, important facts from research;
- facts about the user that hold across projects (stated preferences, role, expertise, tools, goals).
Never save: what is obvious from the code, temporary task state, secrets or credentials, small talk, guesses.

Existing related notes (title: excerpt):
${related.map((r) => `- ${r.title}: ${clip(r.excerpt, 160)}`).join('\n') || '(none)'}

Current user profile:
${profile || '(empty)'}

The exchange:
<user>
${clip(userText, 4000)}
</user>
<assistant>
${clip(assistantText, 6000)}
</assistant>

Reply with only one JSON object, no prose:
{"notes":[{"title":"short specific title","type":"decision|knowledge|problem|idea|resource","body":"2-5 sentences, self-contained","tags":["..."],"importance":1-5,"supersedes":"exact title of an existing note this replaces, or empty"}],
 "user":[{"section":"${SECTIONS.join('|')}","fact":"one short fact"}]}
At most 3 notes and 3 user facts. If an existing note already says it, do not repeat it.`;
}

function parse(out) {
  let text = out;
  try {
    const j = JSON.parse(out);
    text = j.result ?? out;
  } catch {
    // plain text
  }
  const m = /\{[\s\S]*\}/.exec(String(text));
  return m ? JSON.parse(m[0]) : { notes: [], user: [] };
}

// Returns { notes: [titles], user: n } or null when nothing was saved.
export async function captureTurn(p, { userText, assistantText, session, codex }) {
  const st = new MemoryStore({ projectDir: p.dir });
  try {
    st.sync();
    const related = st.search(`${clip(userText, 400)} ${clip(assistantText, 300)}`, { limit: 6 });
    const input = prompt({ userText, assistantText, related, profile: profileForPrompt(1500), projectName: p.kind === 'quick' ? '' : p.name });
    const meta = { source: 'capture', projectId: p.id };
    let a;
    if (codex) {
      a = await askOrchestrator(input, { ...meta, entry: codex });
    } else {
      const out = await runClaude(['-p', '--model', 'haiku', '--output-format', 'json', '--no-session-persistence', '--safe-mode', '--tools', ''], { input, timeoutMs: 120000 });
      trackJson(out, meta);
      a = parse(out);
    }
    const saved = [];
    for (const n of (a.notes || []).slice(0, 3)) {
      if (!n?.title || !n?.body) continue;
      const input = { title: String(n.title).slice(0, 120), type: n.type, body: String(n.body), tags: Array.isArray(n.tags) ? n.tags.slice(0, 6) : [], importance: Math.max(1, Math.min(5, Number(n.importance) || 2)), source: 'auto', confidence: 'medium', session };
      try {
        if (n.supersedes && st.find(n.supersedes)) {
          st.supersede(n.supersedes, input, 'updated automatically from a later chat');
          saved.push(`${input.title} (replaces ${n.supersedes})`);
        } else {
          const r = st.write(input);
          if (r.created) saved.push(input.title);
        }
      } catch {
        // one bad suggestion must not stop the others
      }
    }
    let userAdded = 0;
    for (const u of (a.user || []).slice(0, 3)) {
      if (!u?.fact) continue;
      userAdded += updateProfile({ section: u.section, facts: [u.fact] }).added;
    }
    if (saved.length) st.regenerateIndex();
    if (!saved.length && !userAdded) return null;
    return { notes: saved, user: userAdded };
  } finally {
    st.close();
  }
}
