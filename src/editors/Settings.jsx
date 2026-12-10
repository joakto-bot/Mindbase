// Settings editor: app settings (VS Code style list), models and providers, and the open project's settings.
import { THEMES } from '../lib/themes.js';
import { useMemo, useState } from 'react';
import { useStore } from '../lib/store.jsx';
import { useWB } from '../workbench/wb.jsx';
import ModelsPage from '../components/Models.jsx';
import ProjectSettings from '../components/ProjectSettings.jsx';
import AIPlugins from '../components/AIPlugins.jsx';
import TokenUsage from '../components/TokenUsage.jsx';

const SETTINGS = [
  { key: 'theme', cat: 'Workbench', name: 'Color Theme', desc: 'The look of the whole app: colours, type, corners and texture. Also Ctrl+K Ctrl+T.', type: 'select', options: THEMES.map((t) => [t.id, `${t.label} (${t.desc})`]) },
  { key: 'editor.fontSize', cat: 'Editor', name: 'Font Size', desc: 'Font size in pixels in the code editor.', type: 'number', min: 8, max: 32 },
  { key: 'editor.tabSize', cat: 'Editor', name: 'Tab Size', desc: 'The number of spaces a tab is equal to.', type: 'number', min: 1, max: 8 },
  { key: 'editor.wordWrap', cat: 'Editor', name: 'Word Wrap', desc: 'How long lines wrap.', type: 'select', options: [['off', 'off'], ['on', 'on'], ['bounded', 'bounded']] },
  { key: 'editor.minimap', cat: 'Editor', name: 'Minimap', desc: 'Show the minimap next to the code.', type: 'bool' },
  { key: 'files.autoSave', cat: 'Files', name: 'Auto Save', desc: 'Save dirty editors automatically.', type: 'select', options: [['off', 'off'], ['afterDelay', 'after a delay'], ['onFocusChange', 'when the editor loses focus']] },
  { key: 'terminal.shell', cat: 'Terminal', name: 'Shell', desc: 'The program new terminals run, e.g. powershell.exe, pwsh.exe, cmd.exe or the path to Git Bash.', type: 'text' },
  { key: 'terminal.fontSize', cat: 'Terminal', name: 'Font Size', desc: 'Font size in pixels in the terminal.', type: 'number', min: 8, max: 32 },
  { key: 'chat.showThinking', cat: 'Claude Chat', name: 'Show Thinking', desc: 'Show Claude’s thinking blocks in the chat (collapsed).', type: 'bool' },
  { key: 'chat.expandToolOutput', cat: 'Claude Chat', name: 'Expand Tool Output', desc: 'Show the full output of tool calls instead of the first lines.', type: 'bool' },
];

const SECTIONS = [
  ['general', 'Settings'],
  ['ai', 'AI Plugins & Skills'],
  ['models', 'Models & Providers'],
  ['usage', 'Token Usage'],
  ['project', 'Project'],
];

export default function SettingsEditor({ tab }) {
  const wb = useWB();
  const section = tab.input.section || 'general';
  const setSection = (s) => wb.updateTab(tab.id, { input: { ...tab.input, section: s } });
  return (
    <div className="settings-layout">
      <nav className="settings-nav" aria-label="Settings sections">
        {SECTIONS.map(([id, l]) => (
          <button key={id} aria-current={section === id} onClick={() => setSection(id)}>
            {l}
          </button>
        ))}
      </nav>
      <div className="settings-main">
        {section === 'general' && <General />}
        {section === 'ai' && <AIPlugins />}
        {section === 'usage' && <TokenUsage />}
        {section === 'models' && (
          <>
            <h2>Models & Providers</h2>
            <ModelsPage />
          </>
        )}
        {section === 'project' &&
          (wb.project ? (
            <>
              <h2>Project: {wb.project.name}</h2>
              <ProjectSettings key={wb.project.id} project={wb.project} />
            </>
          ) : (
            <p className="muted">Open a project to change its settings.</p>
          ))}
      </div>
    </div>
  );
}

function General() {
  const { state, saveSettings, toast } = useStore();
  const [q, setQ] = useState('');
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return SETTINGS.filter((x) => !s || `${x.cat} ${x.name} ${x.desc} ${x.key}`.toLowerCase().includes(s));
  }, [q]);
  const set = (k, v) => saveSettings({ [k]: v }).catch((e) => toast(e.message, 'error'));
  let lastCat = null;
  return (
    <>
      <input className="input" style={{ maxWidth: 760, marginTop: 6 }} placeholder="Search settings" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search settings" />
      {shown.map((x) => {
        const v = state.settings[x.key];
        const head = x.cat !== lastCat ? <h3 key={`h${x.cat}`}>{x.cat}</h3> : null;
        lastCat = x.cat;
        return [
          head,
          <div key={x.key} className={`setting ${x.type === 'bool' ? 'checkbox' : ''}`}>
            <div className="name">
              <span className="cat">{x.cat}: </span>
              {x.name}
            </div>
            {x.type === 'bool' ? (
              <label className="ctl">
                <input type="checkbox" checked={!!v} onChange={(e) => set(x.key, e.target.checked)} />
                <span className="desc">{x.desc}</span>
              </label>
            ) : (
              <>
                <div className="desc">{x.desc}</div>
                <div className="ctl">
                  {x.type === 'select' ? (
                    <select className="select" value={v ?? ''} onChange={(e) => set(x.key, e.target.value)}>
                      {x.options.map(([id, l]) => (
                        <option key={id} value={id}>
                          {l}
                        </option>
                      ))}
                    </select>
                  ) : x.type === 'number' ? (
                    <input className="input" type="number" min={x.min} max={x.max} value={v ?? ''} onChange={(e) => e.target.value && set(x.key, Number(e.target.value))} style={{ width: 90 }} />
                  ) : (
                    <input className="input" defaultValue={v ?? ''} onBlur={(e) => e.target.value !== v && set(x.key, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
                  )}
                </div>
              </>
            )}
          </div>,
        ];
      })}
      {shown.length === 0 && <p className="muted">No settings found.</p>}
      <h3>Files</h3>
      <p className="muted small-text">
        Settings are stored in <code>~/.mindbase/settings.json</code>. Extensions live in <code>~/.mindbase/extensions</code>.
      </p>
    </>
  );
}
