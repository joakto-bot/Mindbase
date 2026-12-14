import { XTerm } from '../workbench/BottomPanel.jsx';
// Model providers: subscription accounts (Claude, ChatGPT/Codex, Gemini, GitHub Copilot, Qwen) and API providers
// (OpenRouter with login or key, Ollama, an Anthropic API key, a custom endpoint).
// ModelPicker is the provider + model pair used in the chat, new-project form and project settings.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, onServerEvent } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { I } from '../workbench/parts.jsx';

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
  const { data } = useProviders();
  const [state, setState] = useState(() => modelsCache.get(providerId || 'subscription') || { list: null, error: null });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = providerId || 'subscription';
    const hit = modelsCache.get(id);
    if (hit) return setState(hit);
    setState({ list: null, error: null });
    let active = true;
    api
      .get(`/api/providers/${id}/models`)
      .then((list) => {
        if (!active) return;
        const v = { list, error: null };
        modelsCache.set(id, v);
        setState(v);
      })
      .catch((e) => active && setState({ list: [], error: e.message }));
    return () => { active = false; };
  }, [providerId, tick, data]);
  // Rescan: the server forgets its cached list too, then the list is fetched again
  const rescan = async () => {
    const id = providerId || 'subscription';
    await api.post(`/api/providers/${id}/rescan`, {});
    modelsCache.delete(id);
    setTick((t) => t + 1);
  };
  return { ...state, rescan };
}

// Model roles of an API provider. The keys are the slots Claude Code maps through ANTHROPIC_DEFAULT_*_MODEL; the
// user sees only the role, because the provider's models are not Claude models.
const ALIASES = [
  ['sonnet', 'Main model'],
  ['opus', 'Strong model'],
  ['haiku', 'Fast model'],
];

export function ModelPicker({ provider, model, onChange, freeOnly: freeOnlyInit = false }) {
  const { data } = useProviders();
  // a removed provider (e.g. Claude signed out of Mindbase) falls back to the first one, as on the server
  const prov = data?.providers.find((p) => p.id === (provider || 'subscription')) || data?.providers[0];
  const pid = prov?.id || provider || 'subscription';
  const { list, error } = useModels(pid);
  const [freeOnly, setFreeOnly] = useState(freeOnlyInit);
  const isSub = !prov || prov.kind === 'subscription' || prov.kind === 'anthropic' || prov.engine;
  const shown = (list || []).filter((m) => prov?.kind !== 'openrouter' || !freeOnly || m.free);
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
          onChange({ provider: e.target.value, model: np?.kind === 'subscription' || np?.kind === 'anthropic' ? 'opus' : np?.engine ? 'default' : np?.models?.sonnet || '' });
        }}
      >
        {data && !data.providers.length && <option value="">No AI connected</option>}
        {(data?.providers || [{ id: 'subscription', name: 'Claude' }]).map((p) => (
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
const ACCOUNT_ORDER = ['subscription', 'codex', 'gemini', 'copilot', 'qwen'];

// Status of the subscription apps (installed, signed in, as whom). Checking runs each app, so it takes a moment.
function useAccounts() {
  const [list, setList] = useState(null);
  const load = useCallback(() => api.get('/api/accounts').then(setList).catch(() => setList([])), []);
  useEffect(() => {
    load();
  }, [load]);
  return { list, load, setList };
}

export default function ModelsPage() {
  const { toast } = useStore();
  const { data, reload } = useProviders();
  const accounts = useAccounts();
  const [form, setForm] = useState(null);
  const [testing, setTesting] = useState(null);
  const [results, setResults] = useState({});
  const [waiting, setWaiting] = useState({});
  const polls = useRef({});
  useEffect(() => () => Object.values(polls.current).forEach(clearInterval), []);

  const watch = (kind, text, action) => {
    const before = JSON.stringify(accounts.list?.find((a) => a.kind === kind) || {});
    setWaiting((w) => ({ ...w, [kind]: text }));
    clearInterval(polls.current[kind]);
    const started = Date.now();
    polls.current[kind] = setInterval(async () => {
      const st = await api.get(`/api/accounts/${kind}`).catch(() => null);
      const changed = st && JSON.stringify(st) !== before;
      if (st) accounts.setList((l) => (l || []).map((a) => (a.kind === kind ? st : a)));
      if (changed || Date.now() - started > 5 * 60e3) {
        clearInterval(polls.current[kind]);
        setWaiting((w) => ({ ...w, [kind]: null }));
        if (changed && st.signedIn && kind === 'codex') {
          modelsCache.delete(kind);
          if (action === 'login' && st.plan === 'ChatGPT plan' && !data.providers.some((p) => p.id === kind)) {
            await act(kind, 'add');
            return;
          }
          reload().catch((e) => toast(e.message, 'error'));
        }
        if (changed && st.signedIn) toast(`${st.app}: signed in${st.who ? ` as ${st.who}` : ''}.`, 'good');
      }
    }, 4000);
  };

  const act = async (kind, action, extra) => {
    try {
      const r = await api.post(`/api/accounts/${kind}/${action}`, extra || {});
      modelsCache.clear();
      await reload();
      if (action === 'login' || action === 'switch' || action === 'install' || (action === 'logout' && r?.hint)) {
        watch(kind, r, action);
      } else accounts.load();
      if (action === 'add' && !extra?.another) toast(`${data?.kinds?.[kind]?.label || kind} is now available in the model picker.`, 'good');
      if (action === 'add' && extra?.another) toast(`Added ${r?.name || 'another account'}. Sign in to it below. Note: using several accounts of the same service to get around its usage limits may break that service's terms of use.`, 'info', { sticky: true });
      if (action === 'logout' && !r?.hint) toast(r?.ok === false ? r.error : 'Signed out.', r?.ok === false ? 'error' : 'info');
      return r;
    } catch (e) {
      toast(e.message, 'error');
    }
  };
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
  const remove = async (p) => {
    const last = data.providers.length === 1;
    if (!window.confirm(`Remove ${p.name} from Mindbase?\n\nChats and projects that use it switch to the next provider in the list.${last ? '\n\nIt is the last one: no AI will be connected until you add another.' : ''}${p.account ? '\n\nThe app stays signed in; use Sign out for that.' : ''}`)) return;
    try {
      await api.del(`/api/providers/${p.id}`);
      modelsCache.clear();
      await reload();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const installOllama = async () => {
    const r = await api.post('/api/providers/ollama/install', {});
    toast(r.ok ? 'The Ollama installer is running in the background. After it finishes, pull a model, e.g. "ollama pull qwen3-coder".' : r.error, r.ok ? 'info' : 'error');
  };

  if (!data) return <div className="pad muted">Loading…</div>;
  const kinds = data.kinds;
  const apiProviders = data.providers.filter((p) => !p.account);
  const hasOR = data.providers.some((p) => p.kind === 'openrouter');
  const hasOllama = data.providers.some((p) => p.kind === 'ollama');

  return (
    <div className="pad models-page" style={{ maxWidth: 980 }}>
      <h1 className="section-title" style={{ fontSize: 22 }}>
        Models and Providers
      </h1>
      <p className="muted" style={{ maxWidth: '75ch' }}>
        Connect the AI you already pay for. Sign in to a subscription app (Claude, ChatGPT, Gemini, GitHub Copilot, Qwen) or add an API provider. Every chat can use any of them: pick the provider and model under the message box. Plugins, skills and permission prompts are Claude Code features, so they work with Claude and the API providers; the other apps run with their own tools.
      </p>

      <OrchestratorSection providers={data.providers} />

      <h2 className="section-title" style={{ marginTop: 20 }}>
        Subscription accounts
      </h2>
      <p className="muted small-text" style={{ margin: '0 0 10px', maxWidth: '75ch' }}>
        Sign-in happens in the background and in your browser; Mindbase never sees your password. Switch account signs out and in again, Remove only hides the app from Mindbase.
      </p>
      <div className="account-grid">
        {ACCOUNT_ORDER.map((kind) => (
          <AccountCard
            key={kind}
            kind={kind}
            label={kinds[kind]?.label}
            help={kinds[kind]?.help}
            status={accounts.list?.find((a) => a.kind === kind)}
            loading={!accounts.list}
            provider={data.providers.find((p) => p.id === kind)}
            waiting={waiting[kind]}
            testing={testing}
            result={results[kind]}
            onAct={(action, extra) => act(kind, action, extra)}
            onTest={test}
            onRemove={remove}
          />
        ))}
      </div>
      {data.providers.some((p) => p.account && p.id !== p.kind) && (
        <div className="account-grid" style={{ marginTop: 10 }}>
          {data.providers
            .filter((p) => p.account && p.id !== p.kind)
            .map((p) => (
              <ExtraAccountCard key={p.id} provider={p} label={kinds[p.kind]?.label} testing={testing} result={results[p.id]} onTest={test} onRemove={remove} onChanged={reload} />
            ))}
        </div>
      )}
      <button className="btn ghost small" style={{ marginTop: 8 }} onClick={() => (accounts.setList(null), accounts.load())}>
        <I name="refresh" /> Check again
      </button>

      <FailoverSection providers={data.providers} />

      <h2 className="section-title" style={{ marginTop: 24 }}>
        API providers and local models
      </h2>
      <p className="muted small-text" style={{ margin: 0, maxWidth: '75ch' }}>
        They run through Claude Code with another model behind it, so modes, plugins, skills and memory keep working. Non-Claude models can be weaker at using tools.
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
        {apiProviders.map((p) =>
          form?.id === p.id ? (
            <ProviderForm key={p.id} form={form} setForm={setForm} kinds={kinds} onSave={save} onCancel={() => setForm(null)} onLogin={login} inline />
          ) : (
          <section key={p.id} className="panel pad-panel provider-row">
            <div className="row">
              <b>{p.name}</b>
              <span className="chip">{p.kindLabel}</span>
              {p.hasKey && <span className="chip">key saved</span>}
              <div className="grow" />
              <button className="btn ghost small" onClick={() => setForm({ ...EMPTY, ...p, key: '' })}>
                Edit
              </button>
              <button className="btn small" disabled={testing === p.id} onClick={() => test(p.id)}>
                {testing === p.id ? 'Testing…' : 'Test'}
              </button>
              <button className="btn ghost small" onClick={() => remove(p)}>
                Remove
              </button>
            </div>
            <span className="muted small-text">{p.help}</span>
            {p.models && <span className="small-text">{ALIASES.map(([a, l]) => `${l}: ${p.models[a] || '(not set)'}`).join(' · ')}</span>}
            <TestResult r={results[p.id]} />
          </section>
          ),
        )}
      </div>

      {form && !form.id && <ProviderForm form={form} setForm={setForm} kinds={kinds} onSave={save} onCancel={() => setForm(null)} onLogin={login} />}
    </div>
  );
}

function TestResult({ r }) {
  if (!r) return null;
  return <span className={`small-text ${r.ok ? '' : 'error-text'}`}>{r.ok ? `Works (${r.model}): "${r.text}"${r.cost ? `, cost $${r.cost.toFixed(4)}` : ''}` : `Error: ${r.text}`}</span>;
}

// One subscription app: install, sign in / switch / sign out, and add to or remove from Mindbase.
function JobStatus({ job }) {
  const [visible, setVisible] = useState(false);
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      {job.hint}
      {job.jobId && <button className="btn ghost small" onClick={() => setVisible(!visible)}>{visible ? 'Hide details' : 'Show CLI / enter input'}</button>}
      {visible && job.jobId && <div style={{ display: 'flex', height: 280 }}><XTerm key={job.jobId} id={job.jobId} visible /></div>}
    </div>
  );
}

function AccountCard({ kind, label, help, status, loading, provider, waiting, testing, result, onAct, onTest, onRemove }) {
  const [extra, setExtra] = useState((provider?.extraModels || []).join(', '));
  useEffect(() => setExtra((provider?.extraModels || []).join(', ')), [provider?.extraModels]);
  const st = status || {};
  const added = !!provider;
  const chatGPT = kind === 'codex';
  let chip;
  if (loading) chip = <span className="chip outline">checking…</span>;
  else if (!st.installed) chip = <span className="chip outline">not installed</span>;
  else if (st.signedIn === true) chip = <span className="chip good">signed in</span>;
  else if (st.signedIn === false) chip = <span className="chip warn">signed out</span>;
  else chip = <span className="chip outline">status unknown</span>;

  return (
    <section className={`panel pad-panel provider-row account-card ${added ? 'on' : ''}`} aria-label={label}>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <b>{label || kind}</b>
        {chip}
        {added && <span className="chip">in Mindbase</span>}
      </div>
      <span className="muted small-text">{help}</span>
      {st.installed && (
        <span className="small-text">
          {st.app} {st.version}
          {st.signedIn === true && (st.who || st.plan) ? ` · ${[st.who, st.plan].filter(Boolean).join(' · ')}` : ''}
        </span>
      )}
      {!loading && !st.installed && <span className="small-text muted">Needs {st.app || 'the app'} ({st.npm}), installed with npm. Requires Node.js.</span>}
      {waiting && (
        <div className="small-text">
          <I name="loading" className="codicon-modifier-spin" /> <JobStatus job={waiting} />
        </div>
      )}
      <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
        {!loading && !st.installed && (
          <button className="btn small primary" onClick={() => onAct('install')}>
            Install
          </button>
        )}
        {st.installed && st.signedIn !== true && (
          <button className="btn small primary" disabled={!!waiting} onClick={() => onAct('login')}>
            {chatGPT ? (added ? 'Sign in with ChatGPT' : 'Sign in and add ChatGPT') : 'Sign in'}
          </button>
        )}
        {st.installed && st.signedIn === true && (
          <>
            <button className="btn small" onClick={() => onAct('switch')} title="Sign out and sign in with another account">
              Switch account
            </button>
            <button className="btn ghost small" onClick={() => window.confirm(`Sign out of ${st.app}? This also signs it out outside Mindbase.`) && onAct('logout')}>
              Sign out
            </button>
          </>
        )}
        <div className="grow" />
        {added ? (
          <>
            <button className="btn small" disabled={testing === provider.id || !st.installed} onClick={() => onTest(provider.id)}>
              {testing === provider.id ? 'Testing…' : 'Test'}
            </button>
            {st.multiple && (
              <button className="btn ghost small" onClick={() => onAct('add', { another: true })} title="A second login of the same app, used when this one runs out of its limit">
                Add another account
              </button>
            )}
            <button className="btn ghost small" onClick={() => onRemove(provider)}>
              Remove
            </button>
          </>
        ) : (
          (!chatGPT || st.signedIn === true) && <button className={`btn small ${st.signedIn ? 'primary' : ''}`} onClick={() => onAct('add')}>
            {chatGPT && st.plan === 'ChatGPT plan' ? 'Add ChatGPT subscription' : 'Add to Mindbase'}
          </button>
        )}
      </div>
      {added && provider.engine && (
        <div className="row" style={{ gap: 6 }}>
          <input className="input grow" value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="More model ids, comma separated (optional)" aria-label={`Extra ${label} models`} />
          <button className="btn ghost small" onClick={() => onAct('models', { models: extra })}>
            Save
          </button>
        </div>
      )}
      <TestResult r={result} />
    </section>
  );
}

// A second (third…) login of Claude Code or Codex, kept in its own folder under ~/.mindbase/accounts.
function ExtraAccountCard({ provider, label, testing, result, onTest, onRemove, onChanged }) {
  const { toast } = useStore();
  const [st, setSt] = useState(null);
  const [name, setName] = useState(provider.name);
  const [extra, setExtra] = useState((provider.extraModels || []).join(', '));
  const [waiting, setWaiting] = useState(null);
  const poll = useRef(null);
  const load = useCallback(() => api.get(`/api/providers/${provider.id}/account`).then(setSt).catch(() => setSt({})), [provider.id]);
  useEffect(() => {
    load();
    return () => clearInterval(poll.current);
  }, [load]);
  useEffect(() => setName(provider.name), [provider.name]);
  const act = async (action) => {
    try {
      const r = await api.post(`/api/providers/${provider.id}/account/${action}`, {});
      if (!r?.hint) return load();
      setWaiting(r);
      const before = JSON.stringify(st);
      const started = Date.now();
      clearInterval(poll.current);
      poll.current = setInterval(async () => {
        const x = await api.get(`/api/providers/${provider.id}/account`).catch(() => null);
        if (x) setSt(x);
        if ((x && JSON.stringify(x) !== before) || Date.now() - started > 5 * 60e3) {
          clearInterval(poll.current);
          modelsCache.delete(provider.id);
          onChanged().catch((e) => toast(e.message, 'error'));
          setWaiting(null);
        }
      }, 4000);
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const post = async (path, body) => {
    try {
      await api.post(`/api/providers/${provider.id}/${path}`, body);
      onChanged();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  let chip;
  if (!st) chip = <span className="chip outline">checking…</span>;
  else if (st.signedIn === true) chip = <span className="chip good">signed in</span>;
  else if (st.signedIn === false) chip = <span className="chip warn">signed out</span>;
  else chip = <span className="chip outline">status unknown</span>;
  return (
    <section className="panel pad-panel provider-row account-card on" aria-label={provider.name}>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <b>{provider.name}</b>
        {chip}
        <span className="chip outline">{label}</span>
      </div>
      <div className="row" style={{ gap: 6 }}>
        <input className="input grow" value={name} onChange={(e) => setName(e.target.value)} aria-label="Account name" placeholder="Name, e.g. Claude (work)" />
        <button className="btn ghost small" disabled={!name.trim() || name === provider.name} onClick={() => post('name', { name })}>
          Rename
        </button>
      </div>
      {st?.signedIn === true && (st.who || st.plan) && <span className="small-text">{[st.who, st.plan].filter(Boolean).join(' · ')}</span>}
      <span className="muted small-text">Its own sign-in, kept apart from the first account. Using several accounts of one service to get around its limits may break that service's terms.</span>
      {waiting && (
        <div className="small-text">
          <I name="loading" className="codicon-modifier-spin" /> <JobStatus job={waiting} />
        </div>
      )}
      <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
        {st?.signedIn !== true ? (
          <button className="btn small primary" onClick={() => act('login')}>
            Sign in
          </button>
        ) : (
          <>
            <button className="btn small" onClick={() => act('switch')}>
              Switch account
            </button>
            <button className="btn ghost small" onClick={() => window.confirm(`Sign out of ${provider.name}?`) && act('logout')}>
              Sign out
            </button>
          </>
        )}
        <div className="grow" />
        <button className="btn small" disabled={testing === provider.id} onClick={() => onTest(provider.id)}>
          {testing === provider.id ? 'Testing…' : 'Test'}
        </button>
        <button className="btn ghost small" onClick={() => onRemove(provider)}>
          Remove
        </button>
      </div>
      {provider.engine && (
        <div className="row" style={{ gap: 6 }}>
          <input className="input grow" value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="More model ids, comma separated (optional)" aria-label={`Extra ${provider.name} models`} />
          <button className="btn ghost small" onClick={() => post('models', { models: extra })}>
            Save
          </button>
        </div>
      )}
      <TestResult r={result} />
    </section>
  );
}

// "When a limit runs out": the fallback order and how a chat moves to the next account.
// The model behind Auto and Multi in the chat's model menu (server/router.mjs). null = the strongest available.
function OrchestratorSection({ providers }) {
  const { state, saveSettings, toast } = useStore();
  const saved = state.settings?.['models.orchestrator'] || null;
  const gone = saved && !providers.some((p) => p.id === saved.provider);
  const save = (v) => saveSettings({ 'models.orchestrator': v }).catch((e) => toast(e.message, 'error'));
  return (
    <section className="panel pad-panel" aria-label="Orchestrator" style={{ marginTop: 16, maxWidth: 760 }}>
      <h2 className="section-title" style={{ margin: 0 }}>
        Orchestrator and Multi lead
      </h2>
      <p className="muted small-text" style={{ margin: '4px 0 10px', maxWidth: '75ch' }}>
        Auto in the chat's model menu asks this model which of the project's models fits each message. Multi runs this model as the lead agent: it works on the task like a normal chat and starts sub-agents on the project's models for parts that can run in parallel. The lead can use ChatGPT through Codex or a model available in Claude Code.
      </p>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <select className="select" aria-label="Orchestrator" value={saved && !gone ? 'pick' : 'strongest'} onChange={(e) => save(e.target.value === 'strongest' ? null : { provider: providers[0]?.id || 'subscription', model: providers[0]?.kind === 'subscription' ? 'opus' : '' })}>
          <option value="strongest">Strongest available (default)</option>
          <option value="pick">A model I choose</option>
        </select>
        {saved && !gone && <ModelPicker provider={saved.provider} model={saved.model} onChange={(v) => save({ provider: v.provider, model: v.model })} />}
      </div>
      {gone && <p className="small-text" style={{ color: 'var(--s-warn)', margin: '6px 0 0' }}>The chosen provider was removed; the strongest available model is used.</p>}
      <div className="row" style={{ gap: 16, flexWrap: 'wrap', marginTop: 12 }}>
        <label className="row" style={{ gap: 8 }}>
          <span className="small-text">Sub-agents can start sub-agents</span>
          <select className="select" aria-label="Sub-agents can start sub-agents" value={String(state.settings?.['multi.depth'] || 1)} onChange={(e) => saveSettings({ 'multi.depth': Number(e.target.value) }).catch((er) => toast(er.message, 'error'))}>
            <option value="1">No (default)</option>
            <option value="2">Yes, one level</option>
            <option value="3">Yes, two levels</option>
          </select>
        </label>
        <label className="row" style={{ gap: 8 }}>
          <span className="small-text">Running at once, per chat</span>
          <select className="select" aria-label="Sub-agents running at once" value={String(state.settings?.['multi.maxAgents'] || 6)} onChange={(e) => saveSettings({ 'multi.maxAgents': Number(e.target.value) }).catch((er) => toast(er.message, 'error'))}>
            {[2, 3, 4, 6, 8, 12].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>
    </section>
  );
}

function FailoverSection({ providers }) {
  const { state, saveSettings, toast } = useStore();
  const set = state.settings || {};
  const queue = Array.isArray(set['failover.queue']) ? set['failover.queue'] : [];
  const [draft, setDraft] = useState({ provider: providers[0]?.id || 'subscription', model: '' });
  const name = (id) => providers.find((p) => p.id === id)?.name || `${id} (removed)`;
  const save = (patch) => saveSettings(patch).catch((e) => toast(e.message, 'error'));
  const setQueue = (q) => save({ 'failover.queue': q });
  const move = (i, d) => {
    const q = [...queue];
    const j = i + d;
    if (j < 0 || j >= q.length) return;
    [q[i], q[j]] = [q[j], q[i]];
    setQueue(q);
  };
  const add = () => {
    if (!draft.provider || queue.some((e) => e.provider === draft.provider && (e.model || '') === (draft.model || ''))) return;
    setQueue([...queue, { provider: draft.provider, model: draft.model || '' }]);
  };
  const lim = state.accountLimits || {};
  const limitNote = (id) => {
    const e = lim[id];
    if (e?.exhausted && e.until > Date.now()) return `out of its limit until ${new Date(e.until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    return '';
  };
  const on = set['failover.enabled'] !== false;
  return (
    <>
      <h2 className="section-title" style={{ marginTop: 24 }}>
        When a limit runs out
      </h2>
      <p className="muted small-text" style={{ margin: '0 0 10px', maxWidth: '75ch' }}>
        A chat first uses its own model. When that account reaches (or nearly reaches) its usage limit, Mindbase moves the chat to the first account in the order below that still has room, leaves a note in the chat, and goes back once the limit resets.
      </p>
      <label className="row small-text" style={{ gap: 6 }}>
        <input type="checkbox" checked={on} onChange={(e) => save({ 'failover.enabled': e.target.checked })} /> Switch accounts automatically
      </label>
      {on && (
        <div style={{ display: 'grid', gap: 12, marginTop: 10, maxWidth: 760 }}>
          <section className="panel pad-panel" aria-label="Fallback order">
            <b>Fallback order</b>
            {!queue.length && <span className="muted small-text">Empty: a chat that runs out of its limit waits for the reset. Add the accounts to try next.</span>}
            <ol className="failover-queue" style={{ margin: '6px 0', paddingLeft: 22, display: 'grid', gap: 4 }}>
              {queue.map((e, i) => (
                <li key={`${e.provider}:${e.model}`}>
                  <div className="row" style={{ gap: 6 }}>
                    <span>
                      {name(e.provider)} · {e.model || 'default'}
                    </span>
                    {limitNote(e.provider) && <span className="chip warn">{limitNote(e.provider)}</span>}
                    <div className="grow" />
                    <button className="btn ghost small" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>
                      <I name="arrow-up" />
                    </button>
                    <button className="btn ghost small" aria-label="Move down" disabled={i === queue.length - 1} onClick={() => move(i, 1)}>
                      <I name="arrow-down" />
                    </button>
                    <button className="btn ghost small" aria-label="Remove from the order" onClick={() => setQueue(queue.filter((_, k) => k !== i))}>
                      <I name="close" />
                    </button>
                  </div>
                </li>
              ))}
            </ol>
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              <ModelPicker provider={draft.provider} model={draft.model} onChange={(v) => setDraft(v)} />
              <button className="btn small" onClick={add}>
                Add to the order
              </button>
            </div>
          </section>
          <section className="panel pad-panel" aria-label="Conversation transfer">
            <b>What the next account gets</b>
            <label className="row small-text" style={{ gap: 6, alignItems: 'flex-start' }}>
              <input type="radio" name="failover-context" checked={set['failover.context'] !== 'summary'} onChange={() => save({ 'failover.context': 'full' })} />
              <span>
                <b>The whole conversation</b> (recommended). Another account of the same app continues the very same conversation; another app gets the full transcript as text. Nothing is lost, but the first answer on the new account reads the whole context again, without the cache, so it uses more of that account's limit.
              </span>
            </label>
            <label className="row small-text" style={{ gap: 6, alignItems: 'flex-start' }}>
              <input type="radio" name="failover-context" checked={set['failover.context'] === 'summary'} onChange={() => save({ 'failover.context': 'summary' })} />
              <span>
                <b>A summary.</b> The new account gets PROJECT.md, the memory and the last messages. Cheaper, but details of the conversation are lost.
              </span>
            </label>
          </section>
          <section className="panel pad-panel" aria-label="Switching and waiting">
            <label className="row small-text" style={{ gap: 6 }}>
              Switch when an account has used
              <input
                className="input"
                type="number"
                min={50}
                max={100}
                style={{ width: 70 }}
                value={Math.round((Number(set['failover.switchAt']) || 0.95) * 100)}
                onChange={(e) => save({ 'failover.switchAt': Math.min(100, Math.max(50, Number(e.target.value) || 95)) / 100 })}
                aria-label="Switch threshold in percent"
              />
              % of its limit (where the app reports it; otherwise when the limit is reached)
            </label>
            <label className="row small-text" style={{ gap: 6 }}>
              <input type="checkbox" checked={set['failover.wait'] !== false} onChange={(e) => save({ 'failover.wait': e.target.checked })} /> Wait for the limit and continue, when every account is out of it (also after a restart of Mindbase)
            </label>
          </section>
        </div>
      )}
    </>
  );
}

export const clearModelsCache = (id) => (id ? modelsCache.delete(id) : modelsCache.clear());
export const EMPTY_PROVIDER = EMPTY;

export function ProviderForm({ form, setForm, kinds, onSave, onCancel, onLogin, inline }) {
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const setModel = (slot) => (v) => setForm({ ...form, models: { ...form.models, [slot]: v } });
  const k = kinds[form.kind];
  const draft = useDraftModels(form);
  return (
    <section className="panel pad-panel" style={{ marginTop: inline ? 0 : 16, display: 'grid', gap: 12 }} aria-label="Provider">
      <h3 className="section-title" style={{ margin: 0 }}>
        {form.id ? 'Edit provider' : 'New provider'}
      </h3>
      <div className="grid-3">
        <label className="field">
          <span>Kind</span>
          <select className="select" value={form.kind} onChange={set('kind')} disabled={!!form.id}>
            {Object.entries(kinds)
              .filter(([, v]) => !v.account)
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
        {(form.kind === 'custom' || form.kind === 'openai') && (
          <label className="field">
            <span>{form.kind === 'openai' ? 'Base URL (as the provider gives it)' : 'Base URL'}</span>
            <input className="input" value={form.baseUrl} placeholder={form.kind === 'openai' ? 'https://integrate.api.nvidia.com/v1' : 'http://localhost:4000'} onChange={set('baseUrl')} />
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
            The main model answers in the chat. The strong one takes harder work when you pick it, the fast one handles background tasks (titles, summaries), so choose a quick, cheap model for it. Empty roles use the main model.
          </span>
          <div className="grid-3" style={{ marginTop: 6 }}>
            {ALIASES.map(([slot, l]) => (
              <SlotPicker key={slot} label={l} list={draft.list} value={form.models[slot]} onChange={setModel(slot)} />
            ))}
          </div>
          <div className="row small-text muted" style={{ marginTop: 6, gap: 8 }}>
            <span>{draft.loading ? 'Looking for available models…' : draft.error || (draft.list?.length ? `${draft.list.length} models available` : draftHint(form))}</span>
            {!draft.loading && (
              <button className="btn ghost small" onClick={draft.reload}>
                Refresh
              </button>
            )}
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

// Models the provider offers, read from it while the form is filled in (OpenRouter's list, the models pulled in
// Ollama, a custom endpoint's /v1/models). Waits a moment after typing so a key is not sent letter by letter.
function useDraftModels(form) {
  const [state, setState] = useState({ list: null, error: null, loading: false });
  const [tick, setTick] = useState(0);
  const { id, kind, baseUrl, key } = form;
  useEffect(() => {
    if (kind === 'anthropic') return undefined;
    let live = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    const t = setTimeout(() => {
      api
        .post('/api/providers/preview-models', { id, kind, baseUrl, key })
        .then((list) => live && setState({ list, error: null, loading: false }))
        .catch((e) => live && setState({ list: [], error: e.message, loading: false }));
    }, 400);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [id, kind, baseUrl, key, tick]);
  return { ...state, reload: () => setTick((n) => n + 1) };
}

const draftHint = (form) =>
  form.kind === 'custom' || form.kind === 'openai' ? (/^https?:\/\//.test(form.baseUrl || '') ? 'The endpoint did not list any models. Type the model ids by hand.' : 'Enter the base URL to see its models.') : 'No models found. Type the model ids by hand.';

// A model slot: a dropdown of the provider's models when they could be listed, otherwise a text field.
function SlotPicker({ label, list, value, onChange }) {
  const [manual, setManual] = useState(false);
  const usable = !manual && list && list.length > 0;
  const known = usable && (!value || list.some((m) => m.id === value));
  return (
    <label className="field">
      <span>{label}</span>
      {usable ? (
        <select className="select" value={value || ''} onChange={(e) => (e.target.value === '__manual__' ? setManual(true) : onChange(e.target.value))}>
          <option value="">(not set)</option>
          {!known && <option value={value}>{value}</option>}
          {list.map((m) => (
            <option key={m.id} value={m.id}>
              {m.free ? '★ ' : ''}
              {m.name || m.id}
            </option>
          ))}
          <option value="__manual__">Other (type the id)…</option>
        </select>
      ) : (
        <input className="input" value={value || ''} placeholder="model id, e.g. qwen3-coder" onChange={(e) => onChange(e.target.value)} />
      )}
    </label>
  );
}

export const useProviderName = () => {
  const { data } = useProviders();
  return useCallback((id) => (data?.providers.find((p) => p.id === (id || 'subscription')) || data?.providers[0])?.name || 'AI', [data]);
};
