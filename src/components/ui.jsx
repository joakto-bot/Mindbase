// Small shared UI pieces: markdown, switch, modal, hover hint, formatting helpers.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { marked } from 'marked';
import { projectImageUrl } from '../lib/projectImage.js';
import DOMPurify from 'dompurify';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';

marked.setOptions({ gfm: true, breaks: false });

export function Markdown({ text, className = '', project }) {
  const html = useMemo(() => {
    const src = String(text || '').replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, a, b) => `**${b || a}**`);
    const options = project && {
      walkTokens(token) {
        if (token.type === 'image') token.href = projectImageUrl(token.href, project);
      },
    };
    return DOMPurify.sanitize(marked.parse(src, options));
  }, [text, project?.id, project?.dir]);
  return <div className={`md ${className}`} dangerouslySetInnerHTML={{ __html: html }} />;
}

export function Switch({ checked, onChange, label, disabled }) {
  return (
    <button type="button" role="switch" aria-checked={!!checked} aria-label={label} className="switch" disabled={disabled} onClick={() => onChange(!checked)} />
  );
}

export function Modal({ title, onClose, children, footer, width }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return createPortal(
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} style={width ? { width: `min(${width}px, 100%)` } : undefined}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="btn ghost" onClick={onClose} aria-label="Close">
            <span className="codicon codicon-close" />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

// Hover card explaining a plugin or skill in plain English. Generates the explanation on first hover if missing.
export function Hint({ item, children }) {
  const { state, dispatch } = useStore();
  const [pos, setPos] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const timer = useRef(null);
  const text = state.explanations[item.key];

  const show = (e) => {
    // The wrapper uses display: contents and has no box of its own; measure its first child.
    const r = (e.currentTarget.firstElementChild || e.target).getBoundingClientRect();
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const left = Math.min(r.left, window.innerWidth - 400);
      const top = r.bottom + 8 + 260 > window.innerHeight ? Math.max(8, r.top - 268) : r.bottom + 8;
      setPos({ left, top });
      if (!text && !busy && !err) {
        setBusy(true);
        api
          .post('/api/explain', item)
          .then((d) => dispatch({ type: 'explanations', map: { [item.key]: d.text } }))
          .catch((e2) => setErr(e2.message))
          .finally(() => setBusy(false));
      }
    }, 350);
  };
  const hide = () => {
    clearTimeout(timer.current);
    setPos(null);
  };
  const d = item.details || {};
  return (
    <span onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide} style={{ display: 'contents' }}>
      {children}
      {pos &&
        createPortal(
          <div className="hint-card" style={pos} role="tooltip">
            <h4>{item.name}</h4>
            <p>{text || (busy ? 'Writing a plain-language explanation…' : err ? `Could not prepare an explanation: ${err}` : item.description)}</p>
            <div className="meta">
              {text && item.description && <span>Author's description: {item.description.slice(0, 220)}</span>}
              {d.skills?.length > 0 && <span>Skills: {d.skills.map((s) => s.name).join(', ')}</span>}
              {d.agents?.length > 0 && <span>Agents: {d.agents.map((s) => s.name).join(', ')}</span>}
              {d.commands?.length > 0 && <span>Commands: {d.commands.map((s) => `/${s.name}`).join(', ')}</span>}
              {d.hooks?.length > 0 && <span>Hooks: {d.hooks.join(', ')}</span>}
              {d.mcp?.length > 0 && <span>MCP servers: {d.mcp.join(', ')}</span>}
              {d.lsp?.length > 0 && <span>Language servers: {d.lsp.join(', ')}</span>}
              {typeof (d.tokens ?? item.tokens) === 'number' && <span>Fixed cost: about {d.tokens ?? item.tokens} tokens per session</span>}
            </div>
          </div>,
          document.body,
        )}
    </span>
  );
}

export const MODELS = [
  { id: 'opus', label: 'Opus' },
  { id: 'fable', label: 'Fable' },
  { id: 'sonnet', label: 'Sonnet' },
  { id: 'haiku', label: 'Haiku' },
];
export const EFFORTS = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
  { id: 'xhigh', label: 'Extra high' },
  { id: 'max', label: 'Max' },
];
export const PERMS = [
  { id: 'plan', label: 'Plan mode', short: 'Plan' },
  { id: 'default', label: 'Ask before edits', short: 'Ask' },
  { id: 'acceptEdits', label: 'Edit automatically', short: 'Auto-edit' },
  { id: 'auto', label: 'Auto mode', short: 'Auto' },
  { id: 'bypassPermissions', label: 'YOLO: accept everything', short: 'YOLO' },
];

export function timeAgo(iso) {
  if (!iso) return '';
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString();
}

export function fmtTokens(n) {
  if (!n) return '0';
  return n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n);
}

export function fmtDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}
