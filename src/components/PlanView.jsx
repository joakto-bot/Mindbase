// The plan (PROJECT.md): a roadmap of the goals in their order of work, a board of every task, the goal map and the
// log. Status uses the reserved status colours, always with a symbol and, where it matters, a label.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { Markdown } from './ui.jsx';
import { useWB } from '../workbench/wb.jsx';
import { I } from '../workbench/parts.jsx';
import { GoalMap } from './viz/Charts.jsx';
import { STATUS_LABEL as LABEL, stripLinks } from './viz/model.js';
import '../styles/plan.css';

const NEXT = { todo: 'doing', doing: 'done', done: 'todo', blocked: 'todo' };
const COLS = ['todo', 'doing', 'done', 'blocked'];

function Status({ status, onClick, onBlock, label, size }) {
  return (
    <button
      className={`pl-st ${status} ${size || ''}`}
      onClick={onClick}
      onContextMenu={(e) => {
        e.preventDefault();
        onBlock?.();
      }}
      title={`${LABEL[status]}. Click to change; right-click: blocked.`}
      aria-label={`${label}: ${LABEL[status]}`}
    >
      {status === 'done' ? <I name="check" /> : status === 'blocked' ? '!' : null}
    </button>
  );
}

function Segments({ tasks }) {
  if (!tasks.length) return null;
  return (
    <span className="pl-seg" aria-hidden="true">
      {tasks.map((t) => (
        <i key={t.line} className={t.status} />
      ))}
    </span>
  );
}

export default function PlanView({ project, onAsk }) {
  const { state, toast } = useStore();
  const wb = useWB();
  const [data, setData] = useState(null);
  const [raw, setRaw] = useState(null);
  const [view, setView] = useState(() => localStorage.getItem('plan-view') || 'roadmap');
  const [over, setOver] = useState(null);
  const foldKey = `plan-fold:${project.id}`;
  const [folds, setFolds] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(foldKey) || '{}');
    } catch {
      return {};
    }
  });

  const load = useCallback(() => api.get(`/api/projects/${project.id}/plan`).then(setData).catch((e) => toast(e.message, 'error')), [project.id, toast]);
  useEffect(() => {
    load();
  }, [load, state.memoryVersion[project.id]]);
  useEffect(() => {
    localStorage.setItem(foldKey, JSON.stringify(folds));
  }, [foldKey, folds]);
  const choose = (v) => {
    setView(v);
    localStorage.setItem('plan-view', v);
  };

  const setStatus = async (t, status) => {
    try {
      setData(await api.post(`/api/projects/${project.id}/plan/status`, { line: t.line, text: t.text, status }));
    } catch (e) {
      toast(e.message, 'error');
      load();
    }
  };
  const add = async (body, reset) => {
    try {
      setData(await api.post(`/api/projects/${project.id}/plan/item`, body));
      reset('');
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const saveRaw = async () => {
    try {
      setData(await api.put(`/api/projects/${project.id}/plan`, { text: raw }));
      setRaw(null);
      toast('Saved PROJECT.md', 'good');
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const refine = async () => {
    try {
      await wb.sendToChat('Review PROJECT.md and the project memory. Propose a refined plan: missing goals, large tasks split into smaller ones, order, risks and done criteria. After approval, save the changes to PROJECT.md in its current format.', { mode: 'plan', newChat: true });
      onAsk();
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  const summary = useMemo(() => {
    if (!data) return null;
    const { plan } = data;
    const sub = plan.goals.flatMap((g) => g.tasks);
    const now = plan.goals.find((g) => g.status === 'doing') || plan.goals.find((g) => g.status !== 'done');
    return { sub, done: sub.filter((t) => t.status === 'done').length, goalsDone: plan.goals.filter((g) => g.status === 'done').length, now };
  }, [data]);

  if (!data) return <div className="pad muted">Loading the plan…</div>;
  const { plan } = data;
  const allTasks = [...plan.goals.flatMap((g, gi) => g.tasks.map((t) => ({ ...t, gi }))), ...plan.tasks];

  if (raw !== null) {
    return (
      <div className="pad" style={{ display: 'grid', gap: 12 }}>
        <div className="row">
          <h3 className="section-title grow" style={{ margin: 0 }}>
            PROJECT.md
          </h3>
          <button className="btn ghost" onClick={() => setRaw(null)}>
            Cancel
          </button>
          <button className="btn primary" onClick={saveRaw}>
            Save
          </button>
        </div>
        <textarea className="textarea" style={{ minHeight: '65vh', fontFamily: 'var(--mono)', fontSize: 13 }} value={raw} onChange={(e) => setRaw(e.target.value)} />
      </div>
    );
  }

  const isOpen = (g) => (folds[g.line] !== undefined ? !folds[g.line] : g.status !== 'done');
  const toggle = (g) => setFolds((f) => ({ ...f, [g.line]: isOpen(g) }));
  const Task = ({ t }) => (
    <li className={`pl-task ${t.status}`}>
      <Status status={t.status} onClick={() => setStatus(t, NEXT[t.status])} onBlock={() => setStatus(t, 'blocked')} label={t.text} size="sm" />
      <span className="tt">{stripLinks(t.text)}</span>
      {(t.status === 'doing' || t.status === 'blocked') && <span className={`pl-tag ${t.status}`}>{LABEL[t.status]}</span>}
    </li>
  );

  return (
    <div className="pl">
      <header className="pl-head">
        <div className="pl-title">
          <h1>{plan.title || project.name}</h1>
          <div className="pl-main">
            <Markdown text={plan.mainGoal || '_No main goal yet. Add one in PROJECT.md under “Main goal”._'} />
          </div>
          {plan.context && (
            <details className="pl-context">
              <summary>Context</summary>
              <Markdown text={plan.context} className="small-text" />
            </details>
          )}
        </div>
        <div className="pl-side">
          <div className="pl-actions">
            <div className="seg" role="group" aria-label="Plan view">
              {[
                ['roadmap', 'Roadmap'],
                ['board', 'Board'],
                ['map', 'Map'],
              ].map(([id, l]) => (
                <button key={id} aria-pressed={view === id} onClick={() => choose(id)}>
                  {l}
                </button>
              ))}
            </div>
            <button className="btn" onClick={refine}>
              Refine Plan with Claude
            </button>
            <button className="btn ghost pl-edit" onClick={() => setRaw(data.text)} title="Edit PROJECT.md" aria-label="Edit PROJECT.md">
              <I name="edit" />
            </button>
          </div>
          {summary.sub.length > 0 && (
            <div className="pl-progress">
              <div className="pl-progress-n">
                <b>
                  {summary.done} of {summary.sub.length}
                </b>{' '}
                subtasks done, {summary.goalsDone} of {plan.goals.length} goals
              </div>
              <div className="pl-bar" aria-hidden="true">
                {summary.sub.map((t) => (
                  <i key={t.line} className={t.status} />
                ))}
              </div>
              {summary.now && (
                <div className="pl-now">
                  Now: <b>{stripLinks(summary.now.text)}</b>
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      {view === 'map' ? (
        <div className="pl-map">
          <GoalMap plan={plan} title={plan.title || project.name} />
        </div>
      ) : view === 'board' ? (
        <div className="pl-board">
          {COLS.map((col) => {
            const list = allTasks.filter((t) => t.status === col);
            return (
              <div
                key={col}
                className={`pl-col ${over === col ? 'over' : ''}`}
                onDragOver={(e) => (e.preventDefault(), setOver(col))}
                onDragLeave={() => setOver(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setOver(null);
                  const t = JSON.parse(e.dataTransfer.getData('application/json'));
                  if (t.status !== col) setStatus(t, col);
                }}
              >
                <h4>
                  <span className={`pl-st ${col} sm`} aria-hidden="true">
                    {col === 'done' ? <I name="check" /> : col === 'blocked' ? '!' : null}
                  </span>
                  {LABEL[col]}
                  <span className="n">{list.length}</span>
                </h4>
                {list.map((t) => (
                  <div key={t.line} className="pl-card" draggable onDragStart={(e) => e.dataTransfer.setData('application/json', JSON.stringify(t))}>
                    {stripLinks(t.text)}
                    {t.goal && (
                      <span className="from">
                        {t.gi + 1}. {stripLinks(t.goal)}
                      </span>
                    )}
                  </div>
                ))}
                {list.length === 0 && <div className="pl-empty">Drop a task here.</div>}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="pl-body">
          <div className="pl-road">
            <ol className="pl-goals">
              {plan.goals.map((g, i) => {
                const done = g.tasks.filter((t) => t.status === 'done').length;
                const openG = isOpen(g);
                const now = summary.now === g;
                return (
                  <li key={g.line} className={`pl-goal ${g.status} ${now ? 'now' : ''} ${openG ? 'open' : ''}`}>
                    <button
                      className={`pl-station ${g.status}`}
                      onClick={() => setStatus(g, NEXT[g.status])}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setStatus(g, 'blocked');
                      }}
                      title={`${LABEL[g.status]}. Click to change; right-click: blocked.`}
                      aria-label={`Goal ${i + 1}, ${g.text}: ${LABEL[g.status]}`}
                    >
                      {g.status === 'done' ? <I name="check" /> : i + 1}
                    </button>
                    <div className="pl-goal-main">
                      <button className="pl-goal-head" onClick={() => toggle(g)} aria-expanded={openG}>
                        <span className="gt">{stripLinks(g.text)}</span>
                        {now && <span className="pl-tag now">Now</span>}
                        {g.status === 'blocked' && <span className="pl-tag blocked">Blocked</span>}
                        <span className="grow" />
                        <Segments tasks={g.tasks} />
                        {g.tasks.length > 0 && (
                          <span className="pl-count">
                            {done} of {g.tasks.length}
                          </span>
                        )}
                        <I name={openG ? 'chevron-up' : 'chevron-down'} className="pl-chev" />
                      </button>
                      {openG && (
                        <div className="pl-goal-body">
                          {g.tasks.length > 0 && (
                            <ul className="pl-tasks">
                              {g.tasks.map((t) => (
                                <Task key={t.line} t={t} />
                              ))}
                            </ul>
                          )}
                          <AddInline placeholder="Add a subtask" onAdd={(text, reset) => add({ kind: 'subtask', text, goalLine: g.line }, reset)} />
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
              <li className="pl-goal add">
                <span className="pl-station ghost" aria-hidden="true">
                  <I name="add" />
                </span>
                <div className="pl-goal-main">
                  <AddInline placeholder="Add a goal" onAdd={(text, reset) => add({ kind: 'goal', text }, reset)} />
                </div>
              </li>
            </ol>
            <section className="pl-loose">
              <h3>Tasks</h3>
              {plan.tasks.length > 0 ? (
                <ul className="pl-tasks">
                  {plan.tasks.map((t) => (
                    <Task key={t.line} t={t} />
                  ))}
                </ul>
              ) : (
                <p className="muted small-text">Tasks that do not belong to a goal go here.</p>
              )}
              <AddInline placeholder="Add a task" onAdd={(text, reset) => add({ kind: 'task', text }, reset)} />
            </section>
          </div>
          <aside className="pl-log" aria-label="Log">
            <h3>Log</h3>
            {plan.journal.length === 0 && <p className="muted small-text">Claude adds what it did here after larger milestones.</p>}
            <LogList journal={plan.journal} />
          </aside>
        </div>
      )}
    </div>
  );
}

function LogList({ journal }) {
  const days = [];
  for (const j of [...journal].reverse()) {
    if (!days.length || days[days.length - 1].date !== j.date) days.push({ date: j.date, items: [] });
    days[days.length - 1].items.push(j);
  }
  const fmt = (d) => {
    const x = new Date(`${d}T12:00:00`);
    return Number.isNaN(x.getTime()) ? d : x.toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' });
  };
  return (
    <ol className="pl-days">
      {days.map((d) => (
        <li key={d.date}>
          <time dateTime={d.date}>{fmt(d.date)}</time>
          <ul>
            {d.items.map((j) => (
              <li key={j.line}>{stripLinks(j.text)}</li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

function AddInline({ placeholder, onAdd }) {
  const [v, setV] = useState('');
  return (
    <form
      className="pl-add"
      onSubmit={(e) => {
        e.preventDefault();
        if (v.trim()) onAdd(v.trim(), setV);
      }}
    >
      <input className="input" value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
      {v.trim() && <button className="btn small">Add</button>}
    </form>
  );
}
