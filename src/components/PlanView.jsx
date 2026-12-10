import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { Markdown } from './ui.jsx';
import { useWB } from '../workbench/wb.jsx';

const NEXT = { todo: 'doing', doing: 'done', done: 'todo', blocked: 'todo' };
const ICON = { todo: '', doing: '◐', done: '✓', blocked: '!' };
const LABEL = { todo: 'To do', doing: 'In progress', done: 'Done', blocked: 'Blocked' };

export default function PlanView({ project, onAsk }) {
  const { state, toast } = useStore();
  const wb = useWB();
  const [data, setData] = useState(null);
  const [raw, setRaw] = useState(null);
  const [view, setView] = useState('goals');
  const [newGoal, setNewGoal] = useState('');
  const [newTask, setNewTask] = useState('');
  const [over, setOver] = useState(null);

  const load = useCallback(() => api.get(`/api/projects/${project.id}/plan`).then(setData).catch((e) => toast(e.message, 'error')), [project.id, toast]);
  useEffect(() => {
    load();
  }, [load, state.memoryVersion[project.id]]);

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

  if (!data) return <div className="pad muted">Loading the plan…</div>;
  const { plan } = data;
  const allTasks = [...plan.goals.flatMap((g) => g.tasks), ...plan.tasks];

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

  const Task = ({ t }) => (
    <div className={`task ${t.status}`}>
      <button className={`status-btn ${t.status}`} onClick={() => setStatus(t, NEXT[t.status])} onContextMenu={(e) => (e.preventDefault(), setStatus(t, 'blocked'))} title={`${LABEL[t.status]}. Click to change; right-click: blocked.`} aria-label={`${t.text}: ${LABEL[t.status]}`}>
        {ICON[t.status]}
      </button>
      <span className="ttext">{t.text}</span>
      {t.status !== 'todo' && t.status !== 'done' && <span className="chip">{LABEL[t.status]}</span>}
    </div>
  );

  return (
    <div className="pad" style={{ display: 'grid', gap: 20 }}>
      <div className="row">
        <div className="seg" role="group" aria-label="Plan view">
          <button aria-pressed={view === 'goals'} onClick={() => setView('goals')}>
            Goals
          </button>
          <button aria-pressed={view === 'board'} onClick={() => setView('board')}>
            Board
          </button>
        </div>
        <div className="grow" />
        <button className="btn" onClick={refine}>
          Refine Plan with Claude
        </button>
        <button className="btn ghost" onClick={() => setRaw(data.text)}>
          Edit PROJECT.md
        </button>
      </div>

      {view === 'goals' ? (
        <div className="plan-grid">
          <div style={{ display: 'grid', gap: 12 }}>
            <div className="panel" style={{ padding: '14px 16px' }}>
              <h3 className="section-title">Main goal</h3>
              <Markdown text={plan.mainGoal || '_None yet. Fill it in PROJECT.md._'} />
              {plan.context && (
                <>
                  <h3 className="section-title" style={{ marginTop: 14 }}>
                    Context
                  </h3>
                  <Markdown text={plan.context} className="small-text" />
                </>
              )}
            </div>
            {plan.goals.map((g) => {
              const done = g.tasks.filter((t) => t.status === 'done').length;
              return (
                <div className="panel goal" key={g.line}>
                  <div className="goal-head">
                    <button className={`status-btn ${g.status}`} onClick={() => setStatus(g, NEXT[g.status])} aria-label={`Goal ${g.text}: ${LABEL[g.status]}`}>
                      {ICON[g.status]}
                    </button>
                    <h3>{g.text}</h3>
                    <span className="muted small-text num">
                      {done} of {g.tasks.length}
                    </span>
                  </div>
                  {g.tasks.length > 0 && (
                    <div className="bar" aria-hidden="true">
                      <span style={{ width: `${(done / g.tasks.length) * 100}%` }} />
                    </div>
                  )}
                  <div>
                    {g.tasks.map((t) => (
                      <Task key={t.line} t={t} />
                    ))}
                  </div>
                  <AddInline placeholder="Add a subtask" onAdd={(text, reset) => add({ kind: 'subtask', text, goalLine: g.line }, reset)} />
                </div>
              );
            })}
            <AddInline placeholder="Add a goal" value={newGoal} setValue={setNewGoal} onAdd={(text, reset) => add({ kind: 'goal', text }, reset)} />
            <div className="panel goal">
              <div className="goal-head">
                <h3>Tasks without a goal</h3>
              </div>
              {plan.tasks.map((t) => (
                <Task key={t.line} t={t} />
              ))}
              <AddInline placeholder="Add a task" value={newTask} setValue={setNewTask} onAdd={(text, reset) => add({ kind: 'task', text }, reset)} />
            </div>
          </div>
          <aside className="panel" style={{ padding: '14px 16px' }}>
            <h3 className="section-title">Log</h3>
            {plan.journal.length === 0 && <p className="muted small-text">Claude adds what it did here after larger milestones.</p>}
            <ul className="journal">
              {[...plan.journal].reverse().map((j) => (
                <li key={j.line}>
                  <time>{j.date}</time>
                  <span>{j.text}</span>
                </li>
              ))}
            </ul>
          </aside>
        </div>
      ) : (
        <div className="board">
          {['todo', 'doing', 'done', 'blocked'].map((col) => (
            <div
              key={col}
              className={`col ${over === col ? 'over' : ''}`}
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
                <span className={`status-btn ${col}`} aria-hidden="true" style={{ width: 18, height: 18 }}>
                  {ICON[col]}
                </span>
                {LABEL[col]}
                <span className="muted">{allTasks.filter((t) => t.status === col).length}</span>
              </h4>
              {allTasks
                .filter((t) => t.status === col)
                .map((t) => (
                  <div key={t.line} className="card" draggable onDragStart={(e) => e.dataTransfer.setData('application/json', JSON.stringify(t))}>
                    {t.text}
                    {t.goal && <span className="from">{t.goal}</span>}
                  </div>
                ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AddInline({ placeholder, onAdd }) {
  const [v, setV] = useState('');
  return (
    <form
      className="row"
      style={{ flexWrap: 'nowrap' }}
      onSubmit={(e) => {
        e.preventDefault();
        if (v.trim()) onAdd(v.trim(), setV);
      }}
    >
      <input className="input" value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} />
      <button className="btn" disabled={!v.trim()}>
        Add
      </button>
    </form>
  );
}
