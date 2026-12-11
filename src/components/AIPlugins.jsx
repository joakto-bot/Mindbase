// Settings → AI Plugins & Skills: every Claude Code plugin, skill and Mindbase extension in one place.
// Plugins are installed once for Claude Code; Mindbase turns them on per chat workspace (each project,
// Quick Chat) and keeps a default set for new projects.
import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { useWB } from '../workbench/wb.jsx';
import { I } from '../workbench/parts.jsx';
import { Hint, Switch } from './ui.jsx';
import { useExtensions } from './Extensions.jsx';

function Badges({ d }) {
  if (!d) return null;
  const b = [];
  if (d.skills?.length) b.push(`${d.skills.length} skills`);
  if (d.agents?.length) b.push(`${d.agents.length} agents`);
  if (d.commands?.length) b.push(`${d.commands.length} commands`);
  if (d.hooks?.length) b.push('hooks');
  if (d.mcp?.length) b.push('MCP');
  if (d.lsp?.length) b.push('LSP');
  return b.map((x) => (
    <span key={x} className="chip">
      {x}
    </span>
  ));
}

function UsedIn({ names }) {
  if (!names.length) return <span className="muted small-text">no project</span>;
  const shown = names.slice(0, 3);
  return (
    <span className="small-text" title={names.join(', ')}>
      {shown.join(', ')}
      {names.length > shown.length && ` +${names.length - shown.length}`}
    </span>
  );
}

// Memory: auto-capture, the local meaning-search model and the shared user profile (USER.md).
function MemorySettings() {
  const { state, saveSettings, toast } = useStore();
  const [profile, setProfile] = useState(null);
  const [model, setModel] = useState(null);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    api.get('/api/profile').then((r) => setProfile(r.text || ''));
    api.get('/api/memory/model').then(setModel).catch(() => {});
  }, []);
  const save = async () => {
    try {
      await api.put('/api/profile', { text: profile });
      setDirty(false);
      toast('USER.md saved. New chats read it.', 'good');
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  return (
    <>
      <h3 className="section-title" style={{ marginTop: 22 }}>
        Memory
      </h3>
      <div className="panel ai-table">
        <div className="ai-row two">
          <div className="ai-name">
            <div className="nm">Save memory automatically after each turn</div>
            <div className="ds">
              When a turn ends and Claude saved nothing itself, a fast model (Haiku) reads the exchange and keeps what matters later: decisions with reasons, solved problems, project knowledge, and facts about you for USER.md. It checks related notes first and replaces outdated ones instead of duplicating. Auto notes are marked <code>source: auto</code>.
            </div>
          </div>
          <Switch checked={state.settings['memory.autoCapture'] !== false} onChange={(on) => saveSettings({ 'memory.autoCapture': on })} label="Auto-capture memory" />
        </div>
        <div className="ai-row two">
          <div className="ai-name">
            <div className="nm">Learn skills from long tasks</div>
            <div className="ds">
              After a task that took {10}+ steps, a model checks whether a reusable procedure emerged and saves it as a <code>learned-…</code> skill in your library (security-scanned like any import). When a learned skill is used again, it is refined. Skills unused for 30 days are marked stale and archived after 90 (restorable).
            </div>
          </div>
          <Switch checked={state.settings['skills.autoLearn'] !== false} onChange={(on) => saveSettings({ 'skills.autoLearn': on })} label="Learn skills" />
        </div>
        <div className="ai-row two">
          <div className="ai-name">
            <div className="nm">Checkpoint project files before each turn</div>
            <div className="ds">
              A snapshot in a hidden Git repository (<code>.mindbase/checkpoints.git</code>, separate from your own Git). Use <b>Restore files to here</b> in the chat to roll back Claude's changes; a restore can be undone.
            </div>
          </div>
          <Switch checked={state.settings['checkpoints.enabled'] !== false} onChange={(on) => saveSettings({ 'checkpoints.enabled': on })} label="Checkpoints" />
        </div>
        <div className="ai-row two">
          <div className="ai-name">
            <div className="nm">Search by meaning (local model)</div>
            <div className="ds">
              Memory search combines keywords with meaning, so "how does login work" finds a note about "Supabase magic links", across languages. The model ({model?.model || 'multilingual-e5-small'}, about 130 MB) runs on this computer: nothing is sent anywhere.
            </div>
          </div>
          <span className="chip" style={{ color: model?.ready || model?.cached ? 'var(--s-good)' : 'var(--s-warn)' }}>
            {model?.cached ? 'downloaded' : model?.error ? 'unavailable' : 'downloading…'}
          </span>
        </div>
      </div>
      <div className="panel" style={{ padding: 12, marginTop: 10, display: 'grid', gap: 8 }}>
        <div className="row">
          <div className="grow">
            <div className="nm" style={{ fontWeight: 600, color: 'var(--wb-fg-strong)' }}>Your profile (USER.md)</div>
            <div className="ds muted small-text">What Claude knows about you in every project and Quick Chat. Claude adds facts it learns; edit or delete anything.</div>
          </div>
          <button className="btn primary small" disabled={!dirty} onClick={save}>
            Save
          </button>
        </div>
        <textarea
          className="textarea"
          style={{ minHeight: 180, fontFamily: 'var(--mono)', fontSize: 12 }}
          value={profile ?? 'Loading…'}
          disabled={profile === null}
          onChange={(e) => (setProfile(e.target.value), setDirty(true))}
          aria-label="USER.md"
        />
      </div>
    </>
  );
}

export default function AIPlugins() {
  const { state, saveSettings, toast } = useStore();
  const wb = useWB();
  const { plugins, skills, reload } = useExtensions();
  const [usage, setUsage] = useState(null);
  const [busy, setBusy] = useState(null);
  const [q, setQ] = useState('');

  const loadUsage = () => api.get('/api/ai/usage').then(setUsage).catch((e) => toast(e.message, 'error'));
  useEffect(() => {
    loadUsage();
  }, [state.projectVersion.quick]); // eslint-disable-line react-hooks/exhaustive-deps

  const quickCfg = wb.quickChat?.config || { plugins: {}, skills: [], mcp: {} };
  const newSet = { plugins: {}, skills: [], ...(state.settings['ai.newProjectSet'] || {}) };

  const saveQuick = async (patch) => {
    try {
      await api.put('/api/projects/quick/config', patch);
      wb.reloadQuickChat();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const saveNew = (next) => saveSettings({ 'ai.newProjectSet': next }).catch((e) => toast(e.message, 'error'));

  const usedBy = useMemo(() => {
    const m = { plugin: {}, skill: {}, ext: {} };
    for (const p of usage?.projects || []) {
      for (const id of p.plugins) (m.plugin[id] ||= []).push(p.name);
      for (const id of p.skills) (m.skill[id] ||= []).push(p.name);
      for (const id of p.extensions) (m.ext[id] ||= []).push(p.name);
    }
    return m;
  }, [usage]);

  const match = (...xs) => !q.trim() || xs.join(' ').toLowerCase().includes(q.trim().toLowerCase());

  const run = async (label, fn, done) => {
    setBusy(label);
    try {
      await fn();
      if (done) toast(done, 'good');
      reload();
      loadUsage();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(null);
    }
  };
  const uninstall = async (p) => {
    const used = usedBy.plugin[p.id] || [];
    const ok = window.confirm(`Uninstall the plugin ${p.name} from Claude Code?${used.length ? `\n\nIt is turned on in: ${used.join(', ')}.` : ''}\n\nThis also removes it from Claude Code in the terminal.`);
    if (ok) run(`uninstall ${p.id}`, () => api.post('/api/plugins/uninstall', { id: p.id }), `${p.name} uninstalled.`);
  };
  const addMarketplace = async () => {
    const src = await wb.prompt({ prompt: 'Add a plugin marketplace: a GitHub repository (owner/repo), a git URL or a local folder', placeholder: 'owner/repo' });
    if (src) run('marketplace', () => api.post('/api/marketplaces', { source: src }), 'Marketplace added. Its plugins are in the catalog.');
  };
  const deleteSkill = async (s) => {
    const used = usedBy.skill[s.folder] || [];
    if (window.confirm(`Delete the skill ${s.name} from the library?${used.length ? `\n\nIt is turned on in: ${used.join(', ')}.` : ''}`)) {
      run(`skill ${s.folder}`, () => api.del(`/api/skills/${encodeURIComponent(s.folder)}`), `${s.name} deleted.`);
    }
  };
  const moveSkill = (s) => run(`move ${s.name}`, () => api.post('/api/skills/move', { folder: s.dir.split(/[\\/]/).pop(), to: 'library' }), `${s.name} is now in the library. Turn it on where it is needed.`);
  const setExtEnabled = (x, on) => run(`ext ${x.id}`, () => api.put(`/api/extensions/${x.id}/enabled`, { enabled: on }).then(() => wb.reloadExtensions?.()));

  const quickTokens = useMemo(() => {
    let t = 0;
    for (const p of plugins || []) if (quickCfg.plugins?.[p.id]) t += p.details?.tokens || 0;
    for (const s of skills?.library || []) if ((quickCfg.skills || []).includes(s.folder)) t += s.tokens;
    for (const s of skills?.global || []) t += s.tokens;
    return t;
  }, [plugins, skills, quickCfg]);

  return (
    <div className="ai-page">
      <h2>AI Plugins & Skills</h2>
      <p className="muted" style={{ maxWidth: 820 }}>
        Everything Claude can load, in one place. Plugins and skills are installed once; each chat workspace turns on only what it needs, so sessions stay lean. Hover a plugin or skill to see what it does.
      </p>

      <div className="ai-where">
        <div>
          <b>Here</b>
          <span>install and remove plugins and skills, choose the set for Quick Chat and the default set for new projects</span>
        </div>
        <div>
          <b>
            <button className="link-btn" onClick={() => (wb.project ? wb.openEditor('projectExtensions') : toast('Open a project first.', 'info'))}>
              Project → Choose Plugins and Skills
            </button>
          </b>
          <span>the set of the open project{wb.project ? ` (${wb.project.name})` : ''}</span>
        </div>
        <div>
          <b>
            <button className="link-btn" onClick={() => wb.revealView('extensions')}>
              Extensions view
            </button>
          </b>
          <span>Mindbase extensions: views, editors, chat modes</span>
        </div>
        <div>
          <b>
            <button className="link-btn" onClick={() => wb.openEditor('settings', { section: 'models' })}>
              Models & Providers
            </button>
          </b>
          <span>which AI answers: Claude, ChatGPT, Gemini, Copilot, Qwen, OpenRouter, Ollama, API key</span>
        </div>
      </div>

      <div className="row" style={{ gap: 8, margin: '18px 0 8px', flexWrap: 'wrap' }}>
        <input className="input" style={{ maxWidth: 320 }} placeholder="Filter plugins, skills and extensions" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter" />
        <div className="grow" />
        <button className="btn" onClick={() => wb.openEditor('catalog')}>
          <I name="search" /> Browse Catalog
        </button>
        <button className="btn" disabled={!!busy} onClick={() => run('update', () => api.post('/api/marketplaces/update', {}), 'Marketplaces updated.')}>
          <I name="refresh" /> Update Marketplaces
        </button>
        <button className="btn" disabled={!!busy} onClick={addMarketplace}>
          <I name="add" /> Add Marketplace…
        </button>
      </div>

      <h3 className="section-title">Claude Code plugins</h3>
      <p className="muted small-text ai-legend">
        <b>Quick</b>: on in Quick Chat · <b>New</b>: on by default when you create a project · <b>Used in</b>: projects that turned it on
      </p>
      {!plugins ? (
        <p className="muted">Loading…</p>
      ) : plugins.length === 0 ? (
        <p className="muted">No plugins installed. Browse the catalog to add some.</p>
      ) : (
        <div className="panel ai-table" role="table" aria-label="Plugins">
          <div className="ai-row head" role="row">
            <span>Plugin</span>
            <span title="On in Quick Chat">Quick</span>
            <span title="On by default when you create a project">New</span>
            <span>Used in</span>
            <span />
          </div>
          {plugins
            .filter((p) => match(p.name, p.description, p.marketplace))
            .map((p) => (
              <div key={p.id} className="ai-row" role="row">
                <Hint item={{ key: p.id, kind: 'plugin', name: p.name, description: p.description, details: p.details }}>
                  <div className="ai-name">
                    <div className="nm">
                      {p.name} <span className="muted small-text">{p.marketplace} · ≈{p.details?.tokens ?? 0} tok</span> <Badges d={p.details} />
                    </div>
                    <div className="ds">{p.description}</div>
                  </div>
                </Hint>
                <Switch checked={!!quickCfg.plugins?.[p.id]} onChange={(on) => saveQuick({ plugins: { ...quickCfg.plugins, [p.id]: on } })} label={`${p.name} in Quick Chat`} />
                <Switch checked={!!newSet.plugins[p.id]} onChange={(on) => saveNew({ ...newSet, plugins: { ...newSet.plugins, [p.id]: on } })} label={`${p.name} in new projects`} />
                <UsedIn names={usedBy.plugin[p.id] || []} />
                <button className="icon-btn" disabled={!!busy} onClick={() => uninstall(p)} title={`Uninstall ${p.name} from Claude Code`} aria-label={`Uninstall ${p.name}`}>
                  <I name="trash" />
                </button>
              </div>
            ))}
        </div>
      )}

      <h3 className="section-title" style={{ marginTop: 22 }}>
        Skills
      </h3>
      {!skills ? (
        <p className="muted">Loading…</p>
      ) : (
        <div className="panel ai-table" role="table" aria-label="Skills">
          <div className="ai-row head" role="row">
            <span>Skill</span>
            <span title="On in Quick Chat">Quick</span>
            <span title="On by default when you create a project">New</span>
            <span>Used in</span>
            <span />
          </div>
          {skills.library.length === 0 && <p className="muted" style={{ padding: 12 }}>The library is empty. Import skills from the catalog.</p>}
          {skills.library
            .filter((s) => match(s.name, s.description))
            .map((s) => (
              <div key={s.folder} className="ai-row" role="row">
                <Hint item={{ key: `skill:${s.name}`, kind: 'skill', name: s.name, description: s.description, tokens: s.tokens }}>
                  <div className="ai-name">
                    <div className="nm">
                      {s.name} <span className="muted small-text">≈{s.tokens} tok</span>
                    </div>
                    <div className="ds">{s.description}</div>
                  </div>
                </Hint>
                <Switch
                  checked={(quickCfg.skills || []).includes(s.folder)}
                  onChange={(on) => saveQuick({ skills: on ? [...new Set([...(quickCfg.skills || []), s.folder])] : (quickCfg.skills || []).filter((x) => x !== s.folder) })}
                  label={`${s.name} in Quick Chat`}
                />
                <Switch
                  checked={newSet.skills.includes(s.folder)}
                  onChange={(on) => saveNew({ ...newSet, skills: on ? [...new Set([...newSet.skills, s.folder])] : newSet.skills.filter((x) => x !== s.folder) })}
                  label={`${s.name} in new projects`}
                />
                <UsedIn names={usedBy.skill[s.folder] || []} />
                <button className="icon-btn" disabled={!!busy} onClick={() => deleteSkill(s)} title={`Delete ${s.name} from the library`} aria-label={`Delete ${s.name}`}>
                  <I name="trash" />
                </button>
              </div>
            ))}
          {skills.global
            .filter((s) => match(s.name, s.description))
            .map((s) => (
              <div key={`g:${s.name}`} className="ai-row" role="row">
                <Hint item={{ key: `skill:${s.name}`, kind: 'skill', name: s.name, description: s.description, tokens: s.tokens }}>
                  <div className="ai-name">
                    <div className="nm">
                      {s.name} <span className="chip">global</span> <span className="muted small-text">≈{s.tokens} tok</span>
                    </div>
                    <div className="ds">{s.description}</div>
                  </div>
                </Hint>
                <span className="muted small-text ai-span">Always on, in every Claude session</span>
                <button className="icon-btn" disabled={!!busy} onClick={() => moveSkill(s)} title="Move to the library, so it loads only where you turn it on" aria-label={`Move ${s.name} to the library`}>
                  <I name="archive" />
                </button>
              </div>
            ))}
        </div>
      )}

      <MemorySettings />

      <h3 className="section-title" style={{ marginTop: 22 }}>
        Auto-pick
      </h3>
      <div className="panel ai-table">
        <div className="ai-row two">
          <div className="ai-name">
            <div className="nm">Let Claude choose skills and plugins for each task</div>
            <div className="ds">
              Before the first message of a chat, a fast model (Haiku) reads the task and picks up to 8 library skills and 4 installed plugins from everything above. The chat then loads only those. This is the default for new chats; the <b>Auto</b> button under the message box turns it on or off per chat, and right-click on it picks again.
            </div>
          </div>
          <Switch checked={!!state.settings['ai.autoPick']} onChange={(on) => saveSettings({ 'ai.autoPick': on })} label="Auto-pick by default" />
        </div>
      </div>

      <h3 className="section-title" style={{ marginTop: 22 }}>
        Quick Chat
      </h3>
      <div className="panel ai-table">
        <div className="ai-row two">
          <div className="ai-name">
            <div className="nm">Personal memory</div>
            <div className="ds">Claude keeps notes across quick chats (decisions, preferences, facts) with the Mindbase memory engine. Off keeps quick chats lighter.</div>
          </div>
          <Switch checked={quickCfg.mcp?.memory === true} onChange={(on) => saveQuick({ mcp: { ...quickCfg.mcp, memory: on } })} label="Personal memory in Quick Chat" />
        </div>
        <div className="ai-row two">
          <div className="ai-name">
            <div className="nm">Fixed cost per Quick Chat session</div>
            <div className="ds">Plugins and skills turned on above, plus global skills. Model, effort and permissions are chosen under the message box.</div>
          </div>
          <span className="num">≈{quickTokens} tok</span>
        </div>
      </div>

      <h3 className="section-title" style={{ marginTop: 22 }}>
        Mindbase extensions
      </h3>
      <div className="panel ai-table">
        {(wb.extensions || [])
          .filter((x) => match(x.name, x.description))
          .map((x) => (
            <div key={x.id} className="ai-row two">
              <div className="ai-name">
                <div className="nm">
                  {x.name} <span className="muted small-text">{x.version}</span>
                  {x.modes?.length > 0 && <span className="chip">{x.modes.length} chat modes</span>}
                  {x.skills?.length > 0 && <span className="chip">{x.skills.length} skills</span>}
                </div>
                <div className="ds">{x.description}</div>
                <div className="ds">
                  Chat modes and skills used in: <UsedIn names={usedBy.ext[x.id] || []} />
                </div>
              </div>
              <div className="row" style={{ gap: 8 }}>
                <button className="btn small" onClick={() => wb.openEditor('extension', { id: x.id, name: x.name })}>
                  Details
                </button>
                <Switch checked={x.enabled !== false} onChange={(on) => setExtEnabled(x, on)} label={`Extension ${x.name}`} />
              </div>
            </div>
          ))}
      </div>
      <p className="muted small-text">Chat modes and skills of an extension are turned on per project, in Project → Choose Plugins and Skills.</p>
    </div>
  );
}
