// Small workbench building blocks: codicons, file icons, context menus, resizable sashes, collapsible sections.
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// name="mindbase" is the Mindbase logo, sized and aligned like a codicon.
export function I({ name, className = '', style, title }) {
  if (name === 'mindbase') return <span className={`codicon codicon-mindbase mb-logo ${className}`} style={style} title={title} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : 'true'} />;
  return <span className={`codicon codicon-${name} ${className}`} style={style} title={title} aria-hidden={title ? undefined : 'true'} />;
}

const EXT_ICON = {
  js: ['file-code', 'js'],
  mjs: ['file-code', 'js'],
  cjs: ['file-code', 'js'],
  jsx: ['file-code', 'js'],
  ts: ['file-code', 'ts'],
  tsx: ['file-code', 'ts'],
  json: ['json', 'json'],
  md: ['markdown', 'md'],
  mdx: ['markdown', 'md'],
  css: ['symbol-color', 'css'],
  scss: ['symbol-color', 'css'],
  html: ['code', 'html'],
  htm: ['code', 'html'],
  py: ['file-code', 'py'],
  png: ['file-media', 'img'],
  jpg: ['file-media', 'img'],
  jpeg: ['file-media', 'img'],
  gif: ['file-media', 'img'],
  webp: ['file-media', 'img'],
  svg: ['file-media', 'img'],
  ico: ['file-media', 'img'],
  pdf: ['file-pdf', ''],
  zip: ['file-zip', ''],
  sh: ['terminal', ''],
  ps1: ['terminal-powershell', ''],
  yml: ['settings', ''],
  yaml: ['settings', ''],
  toml: ['settings', ''],
  lock: ['lock', ''],
  txt: ['file-text', ''],
};
export function fileIcon(name, isDir, open) {
  if (isDir) return ['folder' + (open ? '-opened' : ''), 'folder'];
  const n = String(name).toLowerCase();
  if (n.endsWith('.design.json')) return ['paintcan', 'design'];
  if (n === 'project.md') return ['checklist', 'md'];
  if (n === 'package.json') return ['package', 'json'];
  if (n === '.gitignore') return ['source-control', ''];
  const ext = n.includes('.') ? n.split('.').pop() : '';
  return EXT_ICON[ext] || ['file', ''];
}
export function FileIcon({ name, dir, open }) {
  const [icon, cls] = fileIcon(name, dir, open);
  return <I name={icon} className={`fi ${cls}`} />;
}

export const LANGS = {
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript', json: 'json', md: 'markdown', mdx: 'markdown',
  css: 'css', scss: 'scss', less: 'less', html: 'html', htm: 'html', xml: 'xml', svg: 'xml', py: 'python', sh: 'shell', ps1: 'powershell', yml: 'yaml', yaml: 'yaml',
  sql: 'sql', java: 'java', cs: 'csharp', go: 'go', rs: 'rust', php: 'php', rb: 'ruby', c: 'c', cpp: 'cpp', h: 'cpp', kt: 'kotlin', swift: 'swift', ini: 'ini', toml: 'ini', bat: 'bat', dockerfile: 'dockerfile',
};
export const langOf = (path) => {
  const n = String(path).toLowerCase().split('/').pop();
  if (n === 'dockerfile') return 'dockerfile';
  return LANGS[n.split('.').pop()] || 'plaintext';
};
export const LANG_LABEL = { javascript: 'JavaScript', typescript: 'TypeScript', json: 'JSON', markdown: 'Markdown', css: 'CSS', scss: 'SCSS', html: 'HTML', python: 'Python', plaintext: 'Plain Text', shell: 'Shell Script', powershell: 'PowerShell', yaml: 'YAML', xml: 'XML' };

// Context menu: call open(event, items) where items = [{ label, icon, kb, run, disabled } | '-'].
export function useContextMenu() {
  const [menu, setMenu] = useState(null);
  const open = useCallback((e, items) => {
    e.preventDefault();
    e.stopPropagation();
    setMenu({ x: e.clientX, y: e.clientY, items });
  }, []);
  const el = menu ? <Menu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} /> : null;
  return [open, el];
}

export function Menu({ x, y, items, onClose, minWidth }) {
  const ref = useRef(null);
  const [pos, setPos] = useState({ left: x, top: y });
  useEffect(() => {
    const r = ref.current?.getBoundingClientRect();
    if (r) setPos({ left: Math.min(x, window.innerWidth - r.width - 6), top: Math.min(y, window.innerHeight - r.height - 6) });
    const close = (e) => {
      if (!ref.current?.contains(e.target)) onClose();
    };
    const key = (e) => e.key === 'Escape' && onClose();
    setTimeout(() => window.addEventListener('mousedown', close), 0);
    window.addEventListener('keydown', key);
    window.addEventListener('blur', onClose);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', key);
      window.removeEventListener('blur', onClose);
    };
  }, [x, y, onClose]);
  return createPortal(
    <div className="menu" ref={ref} style={{ ...pos, minWidth }} role="menu">
      {items.map((it, i) =>
        it === '-' ? (
          <hr key={i} />
        ) : it.header ? (
          <div key={i} className="menu-header" role="presentation">
            {it.label}
          </div>
        ) : (
          <button
            key={i}
            role="menuitem"
            disabled={it.disabled}
            onClick={() => {
              onClose();
              it.run?.();
            }}
          >
            <span className="grow" style={{ display: "flex", alignItems: "center", gap: 6, marginLeft: it.checked != null ? -6 : 0 }}>{it.checked != null && <span className={`codicon codicon-${it.checked ? "check" : "blank"}`} style={{ width: 16 }} />}{it.label}</span>
            {it.kb && <span className="kb">{it.kb}</span>}
          </button>
        ),
      )}
    </div>,
    document.body,
  );
}

// Drag handle that reports the pointer delta; dir 'x' or 'y'.
export function Sash({ dir = 'x', onDrag, onEnd }) {
  const [activeDrag, setActive] = useState(false);
  const start = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = e.currentTarget;
    const id = e.pointerId;
    // Capture the pointer and block webviews/iframes, so a release over a preview still ends the drag.
    try { el.setPointerCapture(id); } catch {}
    let last = dir === 'x' ? e.clientX : e.clientY;
    setActive(true);
    document.body.style.cursor = dir === 'x' ? 'ew-resize' : 'ns-resize';
    document.body.classList.add('sash-dragging');
    const move = (ev) => {
      if (ev.buttons === 0) return up(); // button released somewhere we did not hear about
      const cur = dir === 'x' ? ev.clientX : ev.clientY;
      onDrag(cur - last);
      last = cur;
    };
    let done = false;
    const up = () => {
      if (done) return;
      done = true;
      setActive(false);
      document.body.style.cursor = '';
      document.body.classList.remove('sash-dragging');
      try { el.releasePointerCapture(id); } catch {}
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('blur', up);
      el.removeEventListener('lostpointercapture', up);
      onEnd?.();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('blur', up);
    el.addEventListener('lostpointercapture', up);
  };
  return <div className={`sash ${dir === 'y' ? 'h' : ''} ${activeDrag ? 'active' : ''}`} onPointerDown={start} role="separator" aria-orientation={dir === 'x' ? 'vertical' : 'horizontal'} />;
}

export function Section({ title, actions, children, defaultOpen = true, id, grow }) {
  const key = id ? `mb-sec:${id}` : null;
  const [open, setOpen] = useState(() => (key && localStorage.getItem(key) !== null ? localStorage.getItem(key) === '1' : defaultOpen));
  const toggle = () => {
    setOpen((o) => {
      if (key) localStorage.setItem(key, o ? '0' : '1');
      return !o;
    });
  };
  return (
    <>
      <div className="section-head" onClick={toggle} role="button" aria-expanded={open} tabIndex={0} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), toggle())}>
        <I name={open ? 'chevron-down' : 'chevron-right'} />
        <span>{title}</span>
        {actions && (
          <span className="actions" onClick={(e) => e.stopPropagation()}>
            {actions}
          </span>
        )}
      </div>
      {open && <div style={grow ? { flex: 1, minHeight: 0, overflow: 'auto' } : undefined}>{children}</div>}
    </>
  );
}

export function IconBtn({ icon, title, onClick, disabled, pressed }) {
  return (
    <button className="icon-btn" title={title} aria-label={title} onClick={onClick} disabled={disabled} aria-pressed={pressed}>
      <I name={icon} />
    </button>
  );
}

export function timeAgo(iso) {
  if (!iso) return '';
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
