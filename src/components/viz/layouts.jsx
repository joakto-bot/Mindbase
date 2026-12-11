// The memory layouts, grouped for the gallery, each with a small schematic thumbnail drawn in the space palette.
import { useEffect, useRef, useState } from 'react';
import { I } from '../../workbench/parts.jsx';

export const LAYOUTS = [
  { id: 'mindmap', group: 'Maps', label: 'Mind map', icon: 'type-hierarchy', desc: 'Branches around the project. Add, rename and move notes right here.' },
  { id: 'orbits', group: 'Maps', label: 'Orbits', icon: 'record', desc: 'The same branches on rings around the project.' },
  { id: 'bubbles', group: 'Maps', label: 'Bubbles', icon: 'circle-large-outline', desc: 'Each branch a bubble of its notes, sized by how much is written.' },
  { id: 'mosaic', group: 'Maps', label: 'Mosaic', icon: 'layout', desc: 'Notes as tiles, grouped by branch and type.' },
  { id: 'goals', group: 'Maps', label: 'Goal map', icon: 'target', desc: 'Goals and tasks from PROJECT.md on a radial tree.' },
  { id: 'graph', group: 'Networks', label: 'Constellation', icon: 'type-hierarchy-sub', desc: 'Notes pulled together by their links.' },
  { id: 'threads', group: 'Networks', label: 'Threads', icon: 'git-compare', desc: 'Notes on one line, every link an arc.' },
  { id: '3d', group: '3D', label: 'Space', icon: 'globe', desc: 'The link network in 3D. Drag to orbit.' },
  { id: 'cone', group: '3D', label: 'Cone tree', icon: 'triangle-up', desc: 'The branch tree in 3D, the project on top.' },
  { id: 'galaxy', group: '3D', label: 'Galaxy', icon: 'sparkle', desc: 'One spiral arm per branch; newer notes sit further out.' },
  { id: 'globe', group: '3D', label: 'Globe', icon: 'globe', desc: 'Each branch a region on a sphere, links through the middle.' },
  { id: 'timeline', group: 'Time', label: 'Timeline', icon: 'history', desc: 'When notes changed, one lane per branch, with the plan log and chats.' },
  { id: 'fresh', group: 'Time', label: 'Freshness', icon: 'watch', desc: 'How old each note is, and which old notes to review first.' },
  { id: 'cards', group: 'Lists', label: 'Cards', icon: 'preview', desc: 'Read the notes, one column per branch.' },
  { id: 'table', group: 'Lists', label: 'Table', icon: 'table', desc: 'Every note in a sortable table.' },
  { id: 'search', group: 'Tools', label: 'Search', icon: 'search', desc: 'Search the memory the way Claude does, with the ranking explained.' },
  { id: 'schema', group: 'Tools', label: 'Schema', icon: 'symbol-structure', desc: 'Spaces, types, tags, relations and the brief budget.' },
];
export const GROUP_ORDER = ['Maps', 'Networks', '3D', 'Time', 'Lists', 'Tools'];
export const layoutById = (id) => LAYOUTS.find((l) => l.id === id) || LAYOUTS[0];
// old ids kept working (saved tabs and localStorage)
export const normalizeLayout = (id) => (LAYOUTS.some((l) => l.id === id) ? id : 'mindmap');

// 64x40 schematic drawings; classes c1..c8 fill and s1..s8 stroke with --mem-1..8 (memory.css)
const THUMBS = {
  mindmap: (
    <>
      <path className="t-s1" d="M32 20 C40 20 42 9 52 9" />
      <path className="t-s2" d="M32 20 C40 20 42 21 54 21" />
      <path className="t-s3" d="M32 20 C40 20 42 32 51 32" />
      <path className="t-s4" d="M32 20 C24 20 22 10 12 10" />
      <path className="t-s5" d="M32 20 C24 20 22 29 11 29" />
      <rect className="t-ink" x="24" y="16" width="16" height="8" rx="3" />
    </>
  ),
  orbits: (
    <>
      <circle className="t-ring" cx="32" cy="20" r="9" />
      <circle className="t-ring" cx="32" cy="20" r="17" />
      <circle className="t-c1" cx="41" cy="20" r="2.2" />
      <circle className="t-c2" cx="27" cy="12.5" r="2.2" />
      <circle className="t-c3" cx="27" cy="27.5" r="2.2" />
      <circle className="t-c1" cx="48" cy="14" r="1.6" />
      <circle className="t-c1" cx="48.5" cy="25" r="1.6" />
      <circle className="t-c2" cx="22" cy="5.5" r="1.6" />
      <circle className="t-c3" cx="19" cy="31" r="1.6" />
      <circle className="t-ink" cx="32" cy="20" r="3" />
    </>
  ),
  bubbles: (
    <>
      <circle className="t-c1 t-soft" cx="22" cy="18" r="13" />
      <circle className="t-c2 t-soft" cx="44" cy="22" r="11" />
      <circle className="t-c1" cx="18" cy="15" r="5" />
      <circle className="t-c1" cx="27" cy="22" r="4" />
      <circle className="t-c1" cx="19" cy="25" r="3" />
      <circle className="t-c2" cx="41" cy="19" r="4.5" />
      <circle className="t-c2" cx="48" cy="26" r="3.5" />
      <circle className="t-c3 t-soft" cx="54" cy="8" r="5" />
      <circle className="t-c3" cx="54" cy="8" r="2.5" />
    </>
  ),
  mosaic: (
    <>
      <rect className="t-c1" x="6" y="6" width="24" height="16" rx="2" />
      <rect className="t-c1" x="6" y="24" width="11" height="10" rx="2" />
      <rect className="t-c1" x="19" y="24" width="11" height="10" rx="2" />
      <rect className="t-c2" x="32" y="6" width="26" height="12" rx="2" />
      <rect className="t-c3" x="32" y="20" width="14" height="14" rx="2" />
      <rect className="t-c4" x="48" y="20" width="10" height="14" rx="2" />
    </>
  ),
  goals: (
    <>
      <path className="t-line" d="M32 20 L44 10 M32 20 L46 26 M32 20 L20 30 M32 20 L19 11 M44 10 L54 6 M44 10 L56 13 M46 26 L56 30" />
      <circle className="t-ink" cx="32" cy="20" r="3.2" />
      <circle className="t-good" cx="44" cy="10" r="2.4" />
      <circle className="t-warn" cx="46" cy="26" r="2.4" />
      <circle className="t-ring2" cx="20" cy="30" r="2.2" />
      <circle className="t-ring2" cx="19" cy="11" r="2.2" />
      <circle className="t-good" cx="54" cy="6" r="1.7" />
      <circle className="t-ring2" cx="56" cy="13" r="1.7" />
      <circle className="t-ring2" cx="56" cy="30" r="1.7" />
    </>
  ),
  graph: (
    <>
      <path className="t-line" d="M14 12 L27 20 L40 9 L52 18 L40 31 L27 20 M14 12 L12 28 L27 20 M52 18 L57 32" />
      <circle className="t-c1" cx="14" cy="12" r="2.6" />
      <circle className="t-c1" cx="12" cy="28" r="2" />
      <circle className="t-c2" cx="27" cy="20" r="3.4" />
      <circle className="t-c3" cx="40" cy="9" r="2.4" />
      <circle className="t-c3" cx="52" cy="18" r="2.8" />
      <circle className="t-c4" cx="40" cy="31" r="2.2" />
      <circle className="t-c4" cx="57" cy="32" r="1.8" />
    </>
  ),
  threads: (
    <>
      <path className="t-s1" d="M8 30 A10 10 0 0 1 28 30" />
      <path className="t-s2" d="M20 30 A16 14 0 0 1 52 30" />
      <path className="t-s3" d="M36 30 A8 8 0 0 1 52 30" />
      <path className="t-s1" d="M12 30 A21 18 0 0 1 56 30" />
      <path className="t-line" d="M5 30 H59" />
      {[8, 12, 16, 20, 28, 36, 44, 52, 56].map((x, i) => (
        <circle key={x} className={`t-c${(i % 3) + 1}`} cx={x} cy="30" r="1.7" />
      ))}
    </>
  ),
  '3d': (
    <>
      <path className="t-line" d="M16 26 L30 15 L46 22 L38 33 L16 26 M30 15 L36 6 L46 22" />
      <circle className="t-c1" cx="16" cy="26" r="3.6" />
      <circle className="t-c2" cx="30" cy="15" r="2.6" />
      <circle className="t-c3" cx="46" cy="22" r="3.2" />
      <circle className="t-c4" cx="38" cy="33" r="4" />
      <circle className="t-c1 t-faint" cx="36" cy="6" r="1.6" />
      <circle className="t-c5 t-faint" cx="54" cy="9" r="1.4" />
    </>
  ),
  cone: (
    <>
      <ellipse className="t-ring" cx="32" cy="20" rx="20" ry="5" />
      <path className="t-line" d="M32 6 L14 21 M32 6 L50 21 M32 6 L32 25" />
      <ellipse className="t-ring" cx="14" cy="32" rx="6" ry="2" />
      <ellipse className="t-ring" cx="50" cy="32" rx="6" ry="2" />
      <circle className="t-ink" cx="32" cy="6" r="3" />
      <circle className="t-c1" cx="14" cy="21" r="2.4" />
      <circle className="t-c2" cx="50" cy="21" r="2.4" />
      <circle className="t-c3" cx="32" cy="25" r="2.4" />
      <circle className="t-c1" cx="9" cy="32" r="1.5" />
      <circle className="t-c1" cx="19" cy="32" r="1.5" />
      <circle className="t-c2" cx="45" cy="32" r="1.5" />
      <circle className="t-c2" cx="55" cy="32" r="1.5" />
    </>
  ),
  galaxy: (
    <>
      <path className="t-s1" d="M32 20 C38 14 46 14 50 20 C53 25 51 31 46 33" />
      <path className="t-s2" d="M32 20 C26 26 18 26 14 20 C11 15 13 9 18 7" />
      {[
        [44, 15, 1],
        [50, 21, 1],
        [48, 30, 1],
        [20, 25, 2],
        [14, 18, 2],
        [17, 9, 2],
        [39, 26, 3],
        [26, 13, 3],
      ].map(([x, y, c]) => (
        <circle key={`${x}${y}`} className={`t-c${c}`} cx={x} cy={y} r="1.8" />
      ))}
      <circle className="t-ink" cx="32" cy="20" r="3.4" />
    </>
  ),
  globe: (
    <>
      <circle className="t-ring" cx="32" cy="20" r="15" />
      <ellipse className="t-ring" cx="32" cy="20" rx="6" ry="15" />
      <ellipse className="t-ring" cx="32" cy="20" rx="15" ry="5" />
      <circle className="t-c1" cx="26" cy="10" r="2" />
      <circle className="t-c1" cx="30" cy="8" r="1.6" />
      <circle className="t-c2" cx="43" cy="17" r="2" />
      <circle className="t-c2" cx="44" cy="23" r="1.6" />
      <circle className="t-c3" cx="27" cy="31" r="2" />
      <circle className="t-c3" cx="22" cy="27" r="1.6" />
    </>
  ),
  timeline: (
    <>
      {[10, 20, 30].map((y) => (
        <path key={y} className="t-line" d={`M6 ${y + 4} H58`} />
      ))}
      <circle className="t-c1" cx="14" cy="10" r="2" />
      <circle className="t-c1" cx="35" cy="10" r="2" />
      <path className="t-s2" d="M20 20 H40" />
      <circle className="t-c2" cx="40" cy="20" r="2" />
      <circle className="t-c3" cx="27" cy="30" r="2" />
      <circle className="t-c3" cx="52" cy="30" r="2" />
    </>
  ),
  fresh: (
    <>
      <rect className="t-shade" x="42" y="5" width="18" height="30" />
      <circle className="t-c1" cx="10" cy="11" r="2.4" />
      <circle className="t-c1" cx="16" cy="12" r="1.8" />
      <circle className="t-c2" cx="12" cy="20" r="2" />
      <circle className="t-c2" cx="28" cy="21" r="2.6" />
      <circle className="t-c3" cx="20" cy="29" r="1.8" />
      <circle className="t-c3" cx="50" cy="29" r="2.6" />
      <circle className="t-c1" cx="47" cy="11" r="1.8" />
    </>
  ),
  cards: (
    <>
      {[6, 26, 46].map((x, i) => (
        <g key={x}>
          <rect className={`t-c${i + 1}`} x={x} y="6" width="14" height="2" rx="1" />
          <rect className="t-box" x={x} y="11" width="14" height="10" rx="2" />
          <rect className="t-box" x={x} y="23" width="14" height={i === 1 ? 6 : 11} rx="2" />
        </g>
      ))}
    </>
  ),
  table: (
    <>
      {[8, 15, 22, 29].map((y, i) => (
        <g key={y}>
          <circle className={`t-c${i + 1}`} cx="10" cy={y + 1} r="1.6" />
          <rect className="t-box" x="14" y={y} width="26" height="3" rx="1" />
          <rect className="t-box" x="44" y={y} width="12" height="3" rx="1" />
        </g>
      ))}
    </>
  ),
  search: (
    <>
      <circle className="t-ring2" cx="22" cy="17" r="8" />
      <path className="t-line t-thick" d="M28 23 L35 30" />
      <rect className="t-box" x="40" y="10" width="18" height="3" rx="1" />
      <rect className="t-box" x="40" y="17" width="14" height="3" rx="1" />
      <rect className="t-box" x="40" y="24" width="16" height="3" rx="1" />
    </>
  ),
  schema: (
    <>
      <rect className="t-box" x="8" y="7" width="16" height="10" rx="2" />
      <rect className="t-box" x="40" y="7" width="16" height="10" rx="2" />
      <rect className="t-box" x="24" y="25" width="16" height="10" rx="2" />
      <path className="t-line" d="M24 12 H40 M16 17 L28 25 M48 17 L36 25" />
    </>
  ),
};

export function LayoutThumb({ id }) {
  return (
    <svg className="lthumb" viewBox="0 0 64 40" width="64" height="40" aria-hidden="true">
      {THUMBS[id] || THUMBS.graph}
    </svg>
  );
}

export function LayoutPicker({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const cur = layoutById(value);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (e.type === 'keydown' ? e.key === 'Escape' : !box.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  return (
    <div className="lpick" ref={box}>
      <button className="lpick-btn" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)} title="Choose a layout">
        <I name={cur.icon} />
        <span>{cur.label}</span>
        <I name="chevron-down" className="chev" />
      </button>
      {open && (
        <div className="lpick-panel" role="dialog" aria-label="Memory layouts">
          {GROUP_ORDER.map((g) => (
            <div key={g} className="lpick-group">
              <h4>{g}</h4>
              <div className="lpick-items">
                {LAYOUTS.filter((l) => l.group === g).map((l) => (
                  <button
                    key={l.id}
                    className="lpick-item"
                    aria-pressed={l.id === value}
                    onClick={() => {
                      onChange(l.id);
                      setOpen(false);
                    }}
                  >
                    <LayoutThumb id={l.id} />
                    <span className="n">{l.label}</span>
                    <span className="d">{l.desc}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
