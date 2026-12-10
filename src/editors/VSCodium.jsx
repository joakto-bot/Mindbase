// The open project in the real VS Code workbench (VSCodium), embedded in a Mindbase tab. Here regular VS Code
// extensions work: language servers, debuggers, linters, formatters, themes, from the Open VSX registry.
import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { I } from '../workbench/parts.jsx';

const mb = (n) => `${(n / 1048576).toFixed(n > 10 * 1048576 ? 0 : 1)} MB`;

export default function VSCodium({ project, visible }) {
  const { toast } = useStore();
  const [st, setSt] = useState(null);
  const [url, setUrl] = useState(null);
  const [err, setErr] = useState(null);
  const [attempt, setAttempt] = useState(0); // bumped by Try Again to start the server once more

  useEffect(() => {
    api.get('/api/vscodium').then(setSt).catch((e) => setErr(e.message));
    const on = (e) => setSt(e.detail);
    window.addEventListener('mb-vscodium', on);
    return () => window.removeEventListener('mb-vscodium', on);
  }, []);

  useEffect(() => {
    if (!st?.installed || url || !visible) return;
    setErr(null);
    api
      .post('/api/vscodium/open', { projectId: project.id, scheme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark' })
      .then((r) => setUrl(r.url))
      .catch((e) => setErr(e.message));
  }, [st?.installed, visible, project.id, url, attempt]);

  useEffect(() => setUrl(null), [project.id]);

  if (url && st?.installed) {
    return (
      <div className="vsc-host">
        <iframe className="vsc-frame" src={url} title={`Mindbase Code: ${project.name}`} allow="clipboard-read; clipboard-write" />
      </div>
    );
  }

  // Shipped with the installer: nothing to download, just wait for the server (or show why it did not start).
  if (st?.bundled) {
    return (
      <div className="ai-page vsc-intro">
        <h2>
          <I name="mindbase" /> Mindbase Code
        </h2>
        {err ? (
          <>
            <p className="auto-error">{err}</p>
            <button className="btn primary" onClick={() => setAttempt((n) => n + 1)}>
              <I name="refresh" /> Try Again
            </button>
          </>
        ) : (
          <p className="muted">Starting Mindbase Code…</p>
        )}
      </div>
    );
  }

  const dl = st?.download;
  return (
    <div className="ai-page vsc-intro">
      <h2>
        <I name="mindbase" /> Mindbase Code
      </h2>
      <p className="muted" style={{ maxWidth: 760 }}>
        Opens <b>{project.name}</b> in the full VS Code workbench, so normal VS Code extensions work: language servers (Python, Go, Rust, Java…), debuggers, ESLint, Prettier, GitLens, themes and icon packs. It is built on VSCodium, the MIT-licensed open-source build of VS Code, and its extensions come from{' '}
        <a href="https://open-vsx.org" target="_blank" rel="noreferrer">
          Open VSX
        </a>
        , the open registry used by VSCodium, Gitpod and Cursor.
      </p>
      <ul className="vsc-points">
        <li>A one-time download of about 95 MB from the official VSCodium releases on GitHub, checked against its SHA-256.</li>
        <li>Runs only on this computer (127.0.0.1) behind a random access token. Settings and extensions live in <code>~/.mindbase/vscodium</code>.</li>
        <li>A few Microsoft-only extensions are not on Open VSX (Pylance, Live Share, Copilot, C# Dev Kit). Open-source alternatives exist: basedpyright, the C# extension from Open VSX, Continue.</li>
        <li>The Mindbase editor stays the light, fast default; use this tab when you need an extension.</li>
      </ul>
      {!st ? (
        <p className="muted">Checking…</p>
      ) : !st.supported ? (
        <p className="auto-error">Mindbase Code is available for Windows x64.</p>
      ) : dl && !dl.error ? (
        <div className="vsc-progress">
          <div className="row">
            <span>{dl.extracting ? 'Unpacking…' : `Downloading Mindbase Code (VSCodium ${dl.version || ''})`}</span>
            <span className="grow" />
            <span className="muted">{dl.total ? `${mb(dl.received)} of ${mb(dl.total)}` : ''}</span>
          </div>
          <div className="vsc-bar">
            <span style={{ width: `${dl.total ? Math.min(100, (dl.received / dl.total) * 100) : 4}%` }} />
          </div>
        </div>
      ) : (
        <>
          {(dl?.error || err) && <p className="auto-error">{dl?.error || err}</p>}
          <button
            className="btn primary"
            onClick={() =>
              api
                .post('/api/vscodium/install', {})
                .then(setSt)
                .catch((e) => toast(e.message, 'error'))
            }
          >
            <I name="cloud-download" /> {dl?.error ? 'Try Again' : 'Download Mindbase Code (≈95 MB)'}
          </button>
        </>
      )}
      {st?.installed && !url && !err && <p className="muted">Starting Mindbase Code…</p>}
    </div>
  );
}
