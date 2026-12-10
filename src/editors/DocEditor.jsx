// Read-only view of the bundled documentation (README.md and docs/*.md), with links between docs.
import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { useWB } from '../workbench/wb.jsx';
import { Markdown } from '../components/ui.jsx';

export default function DocEditor({ name }) {
  const wb = useWB();
  const [doc, setDoc] = useState(null);
  useEffect(() => {
    setDoc(null);
    api
      .get(`/api/docs/${encodeURIComponent(name)}`)
      .then(setDoc)
      .catch((e) => setDoc({ text: `_${e.message}_` }));
  }, [name]);
  // links like docs/EXTENSIONS.md or EXTENSIONS.md open in a doc tab
  const onClick = (e) => {
    const a = e.target.closest('a');
    const href = a?.getAttribute('href') || '';
    const m = /^(?:\.\/)?(?:docs\/)?([A-Za-z0-9_-]+)\.md(#.*)?$/.exec(href);
    if (m) {
      e.preventDefault();
      wb.openEditor('doc', { name: m[1] === 'README' ? 'README' : m[1] });
    }
  };
  return (
    <div className="page" onClick={onClick}>
      {doc ? <Markdown text={doc.text} /> : <p className="muted">Loading…</p>}
    </div>
  );
}
