// The models a project works with: picked when the project is created (and later in its settings) from every
// connected provider. The chat's model pill then offers exactly these. A new API provider can be added in place.
import { useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { I } from '../workbench/parts.jsx';
import { useProviders, useModels, ProviderForm, EMPTY_PROVIDER, clearModelsCache } from './Models.jsx';

export const DEFAULT_PROJECT_MODELS = ['opus', 'sonnet', 'haiku'].map((model) => ({ provider: 'subscription', model }));
const same = (a, b) => (a.provider || 'subscription') === (b.provider || 'subscription') && a.model === b.model;

// Display name of a model entry, e.g. "Sonnet" or "qwen/qwen3-coder:free · OpenRouter".
export function modelLabel(entry, providers) {
  const p = providers?.find((x) => x.id === (entry.provider || 'subscription'));
  const nice = /^(opus|sonnet|haiku|fable|default)$/.test(entry.model) ? entry.model[0].toUpperCase() + entry.model.slice(1) : entry.model;
  return !p || p.kind === 'subscription' ? nice : `${nice} · ${p.name}`;
}

// value: [{ provider, model }]; def: { provider, model } (the default chat model)
export default function ProjectModels({ value, onChange, def, onDefault }) {
  const { data, reload } = useProviders();
  const { toast } = useStore();
  const [form, setForm] = useState(null);

  const toggle = (entry, on) => {
    const next = on ? [...value.filter((x) => !same(x, entry)), entry] : value.filter((x) => !same(x, entry));
    onChange(next);
    if (!on && def && same(def, entry) && next[0]) onDefault(next[0]);
    if (on && !next.some((x) => def && same(x, def))) onDefault(entry);
  };
  const login = async () => {
    try {
      const { url } = await api.post('/api/providers/openrouter/login', {});
      window.open(url, '_blank');
      toast('Sign in on the OpenRouter page that just opened. It appears here as soon as the key is saved.');
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const save = async () => {
    try {
      const p = await api.post('/api/providers', form);
      clearModelsCache();
      await reload();
      setForm(null);
      // the provider's mapped models are a sensible start for this project
      const picks = [...new Set(Object.values(p.models || {}).filter(Boolean))].map((model) => ({ provider: p.id, model }));
      if (picks.length) onChange([...value, ...picks.filter((x) => !value.some((v) => same(v, x)))]);
      toast(`${p.name} connected. Pick its models below.`, 'good');
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  if (!data) return <p className="muted">Loading providers…</p>;
  return (
    <div className="pm">
      {data.providers.map((p) => (
        <ProviderModels key={p.id} provider={p} value={value} def={def} onToggle={toggle} onDefault={onDefault} />
      ))}
      {form ? (
        <ProviderForm form={form} setForm={setForm} kinds={data.kinds} onSave={save} onCancel={() => setForm(null)} onLogin={login} />
      ) : (
        <div className="row">
          <button type="button" className="btn small" onClick={() => setForm({ ...EMPTY_PROVIDER })}>
            <I name="add" /> Add an API provider
          </button>
          {!data.providers.some((p) => p.kind === 'openrouter') && (
            <button type="button" className="btn ghost small" onClick={login}>
              Sign in with OpenRouter (free models)
            </button>
          )}
          <span className="muted small-text">OpenRouter, Ollama, an Anthropic API key or any Anthropic-compatible endpoint. Keys are encrypted with Windows DPAPI.</span>
        </div>
      )}
    </div>
  );
}

function ProviderModels({ provider, value, def, onToggle, onDefault }) {
  const { list, error, rescan } = useModels(provider.id);
  const { toast } = useStore();
  const [scanning, setScanning] = useState(false);
  const [q, setQ] = useState('');
  const [freeOnly, setFreeOnly] = useState(false);
  const big = (list?.length || 0) > 12;
  const chosen = value.filter((x) => (x.provider || 'subscription') === provider.id);
  const shown = useMemo(() => {
    if (!list) return [];
    if (!big) return list;
    const s = q.trim().toLowerCase();
    const hits = list.filter((m) => (!freeOnly || m.free) && (!s || `${m.id} ${m.name}`.toLowerCase().includes(s)));
    const picked = hits.filter((m) => chosen.some((c) => c.model === m.id));
    return [...picked, ...hits.filter((m) => !picked.includes(m))];
  }, [list, big, q, freeOnly, chosen]);
  // aliases mapped by a non-subscription provider (Opus → some model) are also selectable
  const aliases = provider.kind !== 'subscription' && provider.kind !== 'anthropic' ? Object.entries(provider.models || {}).filter(([, v]) => v) : [];

  return (
    <section className="pm-prov">
      <div className="row">
        <b>{provider.name}</b>
        <span className="chip outline">{provider.kindLabel}</span>
        <span className="muted small-text">{chosen.length ? `${chosen.length} chosen` : 'none chosen'}</span>
        <div className="grow" />
        {big && (
          <>
            <input className="input" style={{ width: 200 }} placeholder="Search models" value={q} onChange={(e) => setQ(e.target.value)} aria-label={`Search ${provider.name} models`} />
            <label className="row small-text" style={{ gap: 4 }}>
              <input type="checkbox" checked={freeOnly} onChange={(e) => setFreeOnly(e.target.checked)} /> free only
            </label>
          </>
        )}
        <button
          type="button"
          className="btn small ghost"
          disabled={scanning}
          title="Fetch this provider's model list again (newest models first)"
          onClick={async () => {
            setScanning(true);
            try {
              await rescan();
            } catch (e) {
              toast(e.message, 'error');
            } finally {
              setScanning(false);
            }
          }}
        >
          <I name="refresh" /> {scanning ? 'Scanning…' : 'Rescan'}
        </button>
      </div>
      {error && <span className="small-text error-text">{error}</span>}
      {list === null && <span className="muted small-text">Loading models…</span>}
      {big && <span className="muted small-text">{shown.length} of {list.length} models</span>}
      <div className="pm-grid">
        {aliases.map(([alias, id]) => (
          <ModelChip key={`a-${alias}`} entry={{ provider: provider.id, model: alias }} name={alias[0].toUpperCase() + alias.slice(1)} sub={`→ ${id}`} value={value} def={def} onToggle={onToggle} onDefault={onDefault} />
        ))}
        {shown.map((m) => (
          <ModelChip key={m.id} entry={{ provider: provider.id, model: m.id }} name={m.name || m.id} sub={[m.free && provider.kind !== 'subscription' ? 'free' : '', m.context ? `${Math.round(m.context / 1000)}k` : '', m.created ? new Date(m.created).toISOString().slice(0, 7) : ''].filter(Boolean).join(' · ')} value={value} def={def} onToggle={onToggle} onDefault={onDefault} />
        ))}
      </div>
    </section>
  );
}

function ModelChip({ entry, name, sub, value, def, onToggle, onDefault }) {
  const on = value.some((x) => same(x, entry));
  const isDef = on && def && same(def, entry);
  return (
    <div className={`pm-chip ${on ? 'on' : ''}`}>
      <button type="button" className="pm-main" aria-pressed={on} onClick={() => onToggle(entry, !on)} title={on ? 'Remove from this project' : 'Use in this project'}>
        <I name={on ? 'pass-filled' : 'circle-large-outline'} />
        <span className="pm-txt">
          <span className="pm-name">{name}</span>
          {sub && <span className="pm-sub">{sub}</span>}
        </span>
      </button>
      {on && (
        <button type="button" className={`pm-star ${isDef ? 'def' : ''}`} onClick={() => onDefault(entry)} title={isDef ? 'Default model for new chats' : 'Make it the default for new chats'} aria-label="Default model">
          <I name={isDef ? 'star-full' : 'star-empty'} />
        </button>
      )}
    </div>
  );
}
