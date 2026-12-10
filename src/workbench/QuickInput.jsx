// Quick input: command palette (">"), quick open of files, and pickers / prompts used by commands and extensions.
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { useWB } from './wb.jsx';
import { I, FileIcon } from './parts.jsx';
import { KEYS } from './Workbench.jsx';

// fuzzy match: all query chars in order; returns score and matched indices
function fuzzy(q, s) {
  if (!q) return { score: 0, idx: [] };
  const lq = q.toLowerCase();
  const ls = s.toLowerCase();
  const sub = ls.indexOf(lq);
  if (sub >= 0) return { score: 1000 - sub - s.length * 0.1, idx: [...Array(lq.length).keys()].map((i) => i + sub) };
  let j = 0;
  const idx = [];
  let score = 0;
  let last = -2;
  for (let i = 0; i < ls.length && j < lq.length; i++) {
    if (ls[i] === lq[j]) {
      idx.push(i);
      score += i === last + 1 ? 8 : /[\s/._-]/.test(ls[i - 1] || ' ') ? 6 : 1;
      last = i;
      j++;
    }
  }
  return j === lq.length ? { score: score - s.length * 0.05, idx } : null;
}
const Hi = ({ text, idx }) => {
  if (!idx?.length) return text;
  const set = new Set(idx);
  return [...text].map((ch, i) => (set.has(i) ? <b key={i}>{ch}</b> : ch));
};
const recentCmds = () => JSON.parse(localStorage.getItem('mb-recent-cmds') || '[]');

export default function QuickInput() {
  const wb = useWB();
  const q = wb.quick;
  const [value, setValue] = useState('');
  const [sel, setSel] = useState(0);
  const [files, setFiles] = useState(null);
  const inp = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    if (!q) return;
    setValue(q.mode === 'commands' ? '>' : q.mode === 'input' ? q.value || '' : '');
    setSel(0);
    setTimeout(() => {
      inp.current?.focus();
      if (q.mode === 'input') inp.current?.select();
    }, 0);
    if (q.mode === 'files' && wb.projectId) api.get(`/api/projects/${wb.projectId}/filelist`).then((r) => setFiles(r.files || r)).catch(() => setFiles([]));
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  const mode = q?.mode === 'commands' || q?.mode === 'files' ? (value.startsWith('>') ? 'commands' : 'files') : q?.mode;
  const query = mode === 'commands' ? value.slice(1).trim() : value.trim();

  const items = useMemo(() => {
    if (!q) return [];
    if (mode === 'commands') {
      const all = wb.allCommands.map((c) => ({ ...c, label: c.category ? `${c.category}: ${c.title}` : c.title }));
      if (!query) {
        const rec = recentCmds();
        const r = rec.map((id) => all.find((c) => c.id === id)).filter(Boolean).map((c) => ({ ...c, group: 'recently used' }));
        const rest = all.filter((c) => !rec.includes(c.id)).sort((a, b) => a.label.localeCompare(b.label));
        return [...r, ...rest.map((c, i) => ({ ...c, group: i === 0 && r.length ? 'other commands' : undefined }))];
      }
      return all
        .map((c) => ({ c, m: fuzzy(query, c.label) }))
        .filter((x) => x.m)
        .sort((a, b) => b.m.score - a.m.score)
        .map((x) => ({ ...x.c, idx: x.m.idx }));
    }
    if (mode === 'files') {
      const list = files || [];
      const open = wb.tabs.filter((t) => t.type === 'file').map((t) => t.input.path);
      if (!query) return [...open, ...list.filter((f) => !open.includes(f))].slice(0, 60).map((f, i) => ({ id: f, path: f, group: i === 0 && open.length ? 'recently opened' : undefined }));
      return list
        .map((f) => {
          const name = f.split('/').pop();
          const m = fuzzy(query, name) || fuzzy(query, f);
          return m && { f, name, m, onName: !!fuzzy(query, name) };
        })
        .filter(Boolean)
        .sort((a, b) => (b.onName - a.onName) * 1000 + (b.m.score - a.m.score))
        .slice(0, 80)
        .map((x) => ({ id: x.f, path: x.f, idx: x.onName ? fuzzy(query, x.name).idx : null }));
    }
    if (mode === 'pick') {
      return (q.items || [])
        .map((it) => ({ it, m: query ? fuzzy(query, `${it.label} ${it.description || ''}`) : { score: 0 } }))
        .filter((x) => x.m)
        .sort((a, b) => (query ? b.m.score - a.m.score : 0))
        .map((x) => ({ ...x.it, idx: query && fuzzy(query, x.it.label)?.idx }));
    }
    return [];
  }, [q, mode, query, files, wb.allCommands, wb.tabs]);

  useEffect(() => setSel(0), [query, mode]);
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  if (!q) return null;
  const close = (result = null) => {
    q.resolve?.(result);
    wb.setQuick(null);
  };
  const accept = (it) => {
    if (mode === 'input') return close(value);
    if (!it) return;
    if (mode === 'commands') {
      localStorage.setItem('mb-recent-cmds', JSON.stringify([it.id, ...recentCmds().filter((x) => x !== it.id)].slice(0, 6)));
      wb.setQuick(null);
      setTimeout(() => wb.runCommand(it.id), 0);
      return;
    }
    if (mode === 'files') {
      wb.setQuick(null);
      // "path:line" opens at the line
      const m = /:(\d+)$/.exec(value.trim());
      wb.openFile(it.path, m ? { line: Number(m[1]) } : {});
      return;
    }
    close(it);
  };
  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close(null);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSel((s) => Math.min(items.length - 1, s + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSel((s) => Math.max(0, s - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      accept(items[sel]);
    }
  };
  const placeholder =
    mode === 'input' ? q.placeholder || '' : mode === 'pick' ? q.placeholder || 'Select an item' : mode === 'files' ? 'Search files by name (append :<line> to go to a line, or start with > for commands)' : 'Type the name of a command to run';

  return (
    <>
      <div style={{ position: 'fixed', inset: 0, zIndex: 89 }} onMouseDown={() => close(null)} />
      <div className="quick" role="dialog" aria-label={mode === 'commands' ? 'Command Palette' : 'Quick Open'}>
        <input
          ref={inp}
          className="input"
          value={value}
          placeholder={placeholder}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={onKey}
          aria-label={placeholder}
          spellCheck={false}
        />
        {mode === 'input' && q.prompt && <div className="muted small-text" style={{ padding: '0 4px' }}>{q.prompt} (press Enter to confirm or Escape to cancel)</div>}
        {mode !== 'input' && (
          <div className="list" ref={listRef} role="listbox">
            {items.map((it, i) => (
              <div key={`${it.id}:${i}`}>
                {it.group && i > 0 && <div className="qsep" />}
                <div className="qrow" role="option" aria-selected={i === sel} onMouseMove={() => setSel(i)} onMouseDown={(e) => (e.preventDefault(), accept(it))}>
                  {mode === 'files' ? (
                    <>
                      <FileIcon name={it.path.split('/').pop()} />
                      <span className="lbl">
                        <Hi text={it.path.split('/').pop()} idx={it.idx} />
                      </span>
                      <span className="dsc">{it.path.includes('/') ? it.path.slice(0, it.path.lastIndexOf('/')) : ''}</span>
                    </>
                  ) : mode === 'commands' ? (
                    <>
                      <span className="lbl">
                        <Hi text={it.label} idx={it.idx} />
                      </span>
                      <span className="kb">
                        {it.group && <span className="dsc" style={{ marginRight: 8 }}>{it.group}</span>}
                        {KEYS[it.id] &&
                          KEYS[it.id].split(' ').map((chord) =>
                            chord.split('+').map((k) => (
                              <kbd key={chord + k}>{k}</kbd>
                            )),
                          )}
                      </span>
                    </>
                  ) : (
                    <>
                      {it.icon && <I name={it.icon} />}
                      <span className="lbl">
                        <Hi text={it.label} idx={it.idx} />
                      </span>
                      {it.description && <span className="dsc">{it.description}</span>}
                    </>
                  )}
                </div>
              </div>
            ))}
            {items.length === 0 && <div className="qrow muted">{mode === 'files' && !files ? 'Loading files…' : mode === 'files' && !wb.projectId ? 'Open a project first' : 'No matching results'}</div>}
          </div>
        )}
      </div>
    </>
  );
}
