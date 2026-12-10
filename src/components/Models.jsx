// Model providers: subscription, OpenRouter (login or key, free models), Ollama (local), Anthropic API key, custom.
// ModelPicker is the provider + model pair used in the chat, new-project form and project settings.
import { useCallback, useEffect, useState } from 'react';
import { api, onServerEvent } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';

let providersCache = null;
const modelsCache = new Map();
const listeners = new Set();

async function loadProviders() {
  providersCache = await api.get('/api/providers');
  listeners.forEach((f) => f(providersCache));
  return providersCache;
}
onServerEvent((m) => {
  if (m.t === 'providers') {
    modelsCache.clear();
    loadProviders().catch(() => {});
  }
});

export function useProviders() {
  const [data, setData] = useState(providersCache);
  useEffect(() => {
    listeners.add(setData);
    if (!providersCache) loadProviders().catch(() => {});
    return () => listeners.delete(setData);
  }, []);
  return { data, reload: loadProviders };
}

export function useModels(providerId) {
  const [state, setState] = useState(() => modelsCache.get(providerId || 'subscription') || { list: null, error: null });
  useEffect(() => {
    const id = providerId || 'subscription';
    const hit = modelsCache.get(id);
    if (hit) return setState(hit);
    setState({ list: null, error: null });
    api
      .get(`/api/providers/${id}/models`)
      .then((list) => {
        const v = { list, error: null };
        modelsCache.set(id, v);
        setState(v);
      })
      .catch((e) => setState({ list: [], error: e.message }));
  }, [providerId]);
  return state;
}

const ALIASES = [
  ['opus', 'Opus'],
  ['sonnet', 'Sonnet'],
  ['haiku', 'Haiku'],
];

export function ModelPicker({ provider, model, onChange, freeOnly: freeOnlyInit = false }) {
  const { data } = useProviders();
  const pid = provider || 'subscription';
  const prov = data?.providers.find((p) => p.id === pid);
  const { list, error } = useModels(pid);
  const [freeOnly, setFreeOnly] = useState(freeOnlyInit);
  const isSub = !prov || prov.kind === 'subscription' || prov.kind === 'anthropic';
  const shown = (list || []).filter((m) => !freeOnly || m.free);
  const free = shown.filter((m) => m.free);
  const paid = shown.filter((m) => !m.free);
  const label = (m) => `${m.free && !isSub ? '★ ' : ''}${m.name || m.id}${m.context ? ` · ${Math.round(m.context / 1000)}k` : ''}${m.pricePerM && !m.free ? ` · $${m.pricePerM.in.toFixed(2)}/M` : ''}`;

  return (
    <>
      <select
        className="select"
        value={pid}
        aria-label="Model provider"
        onChange={(e) => {
          const np = data?.providers.find((p) => p.id === e.target.value);
          onChange({ provider: e.target.value, model: np?.kind === 'subscription' || np?.kind === 'anthropic' ? 'opus' : np?.models?.sonnet || '' });
        }}
      >
        {(data?.providers || [{ id: 'subscription', name: 'Claude subscription' }]).map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <select className="select" value={model || ''} aria-label="Model" onChange={(e) => onChange({ provider: pid, model: e.target.value })} title={error || ''} style={{ maxWidth: 260 }}>
        {!isSub &&
          ALIASES.filter(([a]) => prov?.models?.[a]).map(([a, l]) => (
            <option key={a} value={a}>
              {l} → {prov.models[a]}
            </option>
          ))}
        {list === null && <option value={model || ''}>Loading models…</option>}
        {error && <option value={model || ''}>{error.slice(0, 60)}</option>}
        {isSub
          ? shown.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))
          : [
              free.length > 0 && (
                <optgroup key="f" label={`Free (${free.length})`}>
                  {free.map((m) => (
                    <option key={m.id} value={m.id}>
                      {label(m)}
                    </option>
                  ))}
                </optgroup>
              ),
              paid.length > 0 && (
                <optgroup key="p" label={`Paid (${paid.length})`}>
                  {paid.map((m) => (
                    <option key={m.id} value={m.id}>
                      {label(m)}
                    </option>
                  ))}
                </optgroup>
              ),
            ]}
        {model && list && !isSub && !ALIASES.some(([a]) => a === model) && !list.some((m) => m.id === model) && <option value={model}>{model}</option>}
      </select>
      {prov?.kind === 'openrouter' && (
        <label className="row small-text" style={{ gap: 4 }} title="Show only free models">
          <input type="checkbox" checked={freeOnly} onChange={(e) => setFreeOnly(e.target.checked)} /> free only
        </label>
      )}
    </>
  );
}

const EMPTY = { kind: 'openrouter', name: '', baseUrl: '', key: '', models: { opus: '', sonnet: '', haiku: '' } };

export default function ModelsPage() {
  const { toast } = useStore();
  const { data, reload } = useProviders();
  const [form, setForm] = useState(null);
  const [testing, setTesting] = useState(null);
  const [results, setResults] = useState({});

  const login = async () => {
    try {
      const { url } = await api.post('/api/providers/openrouter/login', {});
      window.open(url, '_blank');
      toast('Sign in on the OpenRouter page that just opened. The key is saved automatically.');
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const save = async () => {
    try {
      await api.post('/api/providers', form);
      modelsCache.clear();
      await reload();
      setForm(null);
      toast('Provider saved. The key is encrypted with Windows DPAPI.', 'good');
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const test = async (id) => {
    setTesting(id);
    try {
      const r = await api.post(`/api/providers/${id}/test`, {});
      setResults((x) => ({ ...x, [id]: r }));
    } catch (e) {
      setResults((x) => ({ ...x, [id]: { ok: false, text: e.message } }));
    }
    setTesting(null);
  };
  const remove = async (id) => {
    await api.del(`/api/providers/${id}`).catch((e) => toast(e.message, 'error'));
    reload();
  };
  const installOllama = async () => {
    const r = await api.post('/api/providers/ollama/install', {});
    toast(r.ok ? 'The Ollama installer is running in its own window. After it finishes, pull a model, e.g. "ollama pull qwen3-coder".' : r.error, r.ok ? 'info' : 'error');
  };

  if (!data) return <div className="pad muted">Loading…</div>;
  const kinds = data.kinds;
  const hasOR = data.providers.some((p) => p.kind === 'openrouter');
  const hasOllama = data.providers.some((p) => p.kind === 'ollama');

  return (
    <div className="pad models-page" style={{ maxWidth: 980 }}>
      <h1 className="section-title" style={{ fontSize: 22 }}>
        Models and Providers
      </h1>
      <p className="muted" style={{ maxWidth: '75ch' }}>
        Every chat runs through Claude Code, so modes, plugins, skills and memory work with any model; only the model that answers changes. Your Claude subscription gives the best results. Other models suit cheaper or simpler tasks, and non-Claude models can be weaker at using tools.
      </p>

      <div className="provider-quick">
        {!hasOR && (
          <button className="preset" onClick={login}>
            <b>Sign in with OpenRouter</b>
            <span className="muted small-text">One account, 400+ models including free ones. No key to copy.</span>
          </button>
        )}
        {!hasOllama && (
          <button className="preset" onClick={() => (data.ollama ? setForm({ ...EMPTY, kind: 'ollama', name: 'Ollama' }) : installOllama())}>
            <b>{data.ollama ? 'Connect Ollama' : 'Install Ollama'}</b>
            <span className="muted small-text">{data.ollama ? `Found ${data.ollama}. Local, free and private models.` : 'Free models running on your own computer. Needs a strong graphics card.'}</span>
          </button>
        )}
        <button className="preset" onClick={() => setForm({ ...EMPTY })}>
          <b>Add manually</b>
          <span className="muted small-text">An OpenRouter key, an Anthropic API key or your own endpoint.</span>
        </button>
      </div>

      <div style={{ display: 'grid', gap: 10, marginTop: 16 }}>
        {data.providers.map((p) => (
          <section key={p.id} className="panel pad-panel provider-row">
            <div className="row">
              <b>{p.name}</b>
              <span className="chip">{p.kindLabel}</span>
              {p.hasKey && <span className="chip">key saved</span>}
              <div className="grow" />
              {p.kind !== 'subscription' && (
                <button className="btn ghost small" onClick={() => setForm({ ...EMPTY, ...p, key: '' })}>
                  Edit
                </button>
              )}
              <button className="btn small" disabled={testing === p.id} onClick={() => test(p.id)}>
                {testing === p.id ? 'Testing…' : 'Test'}
              </button>
              {p.kind !== 'subscription' && (
                <button className="btn ghost small" onClick={() => remove(p.id)}>
                  Remove
                </button>
              )}
            </div>
            <span className="muted small-text">{p.help}</span>
            {p.kind !== 'subscription' && p.models && (
              <span className="small-text">
                {ALIASES.map(([a, l]) => `${l}: ${p.models[a] || '(not set)'}`).join(' · ')}
              </span>
            )}
            {results[p.id] && (
              <span className={`small-text ${results[p.id].ok ? '' : 'error-text'}`}>
                {results[p.id].ok ? `Works (${results[p.id].model}): "${results[p.id].text}"${results[p.id].cost ? `, cost $${results[p.id].cost.toFixed(4)}` : ''}` : `Error: ${results[p.id].text}`}
              </span>
            )}
          </section>
        ))}
      </div>

      {form && <ProviderForm form={form} setForm={setForm} kinds={kinds} onSave={save} onCancel={() => setForm(null)} onLogin={login} />}
    </div>
  );
}

export const clearModelsCache = () => modelsCache.clear();
export const EMPTY_PROVIDER = EMPTY;

export function ProviderForm({ form, setForm, kinds, onSave, onCancel, onLogin }) {
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const setModel = (slot) => (v) => setForm({ ...form, models: { ...form.models, [slot]: v } });
  const k = kinds[form.kind];
  return (
    <section className="panel pad-panel" style={{ marginTop: 16, display: 'grid', gap: 12 }} aria-label="Provider">
      <h3 className="section-title" style={{ margin: 0 }}>
        {form.id ? 'Edit provider' : 'New provider'}
      </h3>
      <div className="grid-3">
        <label className="field">
          <span>Kind</span>
          <select className="select" value={form.kind} onChange={set('kind')} disabled={!!form.id}>
            {Object.entries(kinds)
              .filter(([id]) => id !== 'subscription')
              .map(([id, v]) => (
                <option key={id} value={id}>
                  {v.label}
                </option>
              ))}
          </select>
        </label>
        <label className="field">
          <span>Name</span>
          <input className="input" value={form.name} placeholder={k?.label} onChange={set('name')} />
        </label>
        {form.kind === 'custom' && (
          <label className="field">
            <span>Base URL (without /v1)</span>
            <input className="input" value={form.baseUrl} placeholder="http://localhost:4000" onChange={set('baseUrl')} />
          </label>
        )}
      </div>
      <p className="muted small-text" style={{ margin: 0 }}>
        {k?.help}
      </p>
      {form.kind !== 'ollama' && (
        <label className="field">
          <span>API key {form.id ? '(leave empty to keep the current one)' : ''}</span>
          <input className="input" type="password" autoComplete="off" value={form.key} onChange={set('key')} placeholder={form.kind === 'openrouter' ? 'sk-or-…' : form.kind === 'anthropic' ? 'sk-ant-…' : ''} />
        </label>
      )}
      {form.kind === 'openrouter' && !form.key && !form.id && (
        <button className="btn small" style={{ justifySelf: 'start' }} onClick={onLogin}>
          Or sign in with your OpenRouter account
        </button>
      )}
      {form.kind !== 'anthropic' && (
        <div>
          <span className="small-text muted">
            Which model answers when you pick Opus, Sonnet or Haiku in the chat. Haiku also handles background tasks, so choose a fast model for it.
          </span>
          <div className="grid-3" style={{ marginTop: 6 }}>
            {ALIASES.map(([slot, l]) => (
              <SlotPicker key={slot} label={l} providerId={form.id} kind={form.kind} value={form.models[slot]} onChange={setModel(slot)} />
            ))}
          </div>
        </div>
      )}
      <div className="row">
        <button className="btn primary" onClick={onSave}>
          Save
        </button>
        <button className="btn ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </section>
  );
}

// A model slot: a dropdown when the provider is saved (its models can be listed), otherwise a text field.
function SlotPicker({ label, providerId, value, onChange }) {
  const { list } = useModels(providerId || '__none__');
  const usable = providerId && list && list.length > 0;
  return (
    <label className="field">
      <span>{label}</span>
      {usable ? (
        <select className="select" value={value || ''} onChange={(e) => onChange(e.target.value)}>
          <option value="">(not set)</option>
          {list.map((m) => (
            <option key={m.id} value={m.id}>
              {m.free ? '★ ' : ''}
              {m.name || m.id}
            </option>
          ))}
        </select>
      ) : (
        <input className="input" value={value || ''} placeholder="model id, e.g. qwen3-coder" onChange={(e) => onChange(e.target.value)} />
      )}
    </label>
  );
}

export const useProviderName = () => {
  const { data } = useProviders();
  return useCallback((id) => data?.providers.find((p) => p.id === (id || 'subscription'))?.name || 'Claude subscription', [data]);
};
