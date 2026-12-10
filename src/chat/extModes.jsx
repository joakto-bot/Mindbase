// Chat modes contributed by Mindbase extensions that are enabled globally and turned on for the project.
// Mode ids look like "ext:<extension>:<mode>".
import { useWB } from '../workbench/wb.jsx';

export function useExtensionModes(project) {
  const { extensions } = useWB();
  const ids = new Set(project?.config?.extensions || []);
  return extensions
    .filter((x) => x.enabled && ids.has(x.id) && x.problems.length === 0)
    .flatMap((x) => x.modes.map((m) => ({ id: `ext:${x.id}:${m.id}`, label: m.label, icon: m.icon || x.icon || 'extensions', text: `${m.description}${m.description ? ' ' : ''}(from the ${x.name} extension)`, fields: m.fields, ext: x.name })));
}

export function defaultsFor(mode) {
  return Object.fromEntries((mode?.fields || []).map((f) => [f.id, f.default ?? (f.type === 'checkbox' ? false : '')]));
}

export function ModeFields({ mode, values, onChange }) {
  if (!mode?.fields?.length) return null;
  const set = (id, v) => onChange({ ...values, [id]: v });
  return (
    <>
      {mode.fields.map((f) => (
        <label className={`field ${f.type === 'textarea' ? 'wide' : ''}`} key={f.id}>
          <span>{f.label || f.id}</span>
          {f.type === 'select' ? (
            <select className="select" value={values[f.id] ?? ''} onChange={(e) => set(f.id, e.target.value)}>
              {(f.options || []).map((o) => (
                <option key={String(o.value ?? o)} value={String(o.value ?? o)}>
                  {String(o.label ?? o)}
                </option>
              ))}
            </select>
          ) : f.type === 'textarea' ? (
            <textarea className="textarea" value={values[f.id] ?? ''} placeholder={f.placeholder || ''} onChange={(e) => set(f.id, e.target.value)} />
          ) : f.type === 'checkbox' ? (
            <input type="checkbox" checked={!!values[f.id]} onChange={(e) => set(f.id, e.target.checked)} />
          ) : (
            <input className="input" type={f.type === 'number' ? 'number' : 'text'} value={values[f.id] ?? ''} placeholder={f.placeholder || ''} onChange={(e) => set(f.id, e.target.value)} />
          )}
          {f.help && <small className="muted">{f.help}</small>}
        </label>
      ))}
    </>
  );
}
