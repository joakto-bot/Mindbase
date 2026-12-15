export function createDraftStore(storage) {
  const entries = new Map();
  return (project, chat, panel) => {
    const key = 'mb-draft:' + JSON.stringify([project, chat, panel]);
    if (entries.has(key)) return entries.get(key);
    const listeners = new Set();
    let value = { text: '', attach: [], busy: false, uploading: 0 };
    try {
      const saved = JSON.parse(storage().getItem(key));
      if (typeof saved?.text === 'string' && Array.isArray(saved.attach) && saved.attach.every(f => typeof f === 'string')) {
        value = { ...value, text: saved.text, attach: saved.attach, selection: saved.selection };
      }
    } catch { /* Storage can be disabled or corrupt. */ }
    function update(patch) {
      value = { ...value, ...patch };
      const { text, attach, selection } = value;
      try {
        if (text || selection || attach.length) storage().setItem(key, JSON.stringify({ text, attach, selection }));
        else storage().removeItem(key);
      } catch {
        try { storage().removeItem(key); } catch { /* Keep the in-memory draft. */ }
      }
      listeners.forEach(fn => fn());
    }
    const entry = {
      read: () => value,
      subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
      text: text => update({ text }),
      select: selection => update({ selection }),
      files: change => update({ attach: change(value.attach) }),
      async upload(save) {
        update({ uploading: value.uploading + 1 });
        try {
          const path = await save();
          if (!value.attach.includes(path)) update({ attach: [...value.attach, path] });
        } finally { update({ uploading: value.uploading - 1 }); }
      },
      async send(post) {
        if (value.busy || value.uploading) return;
        const { text, attach, selection } = value;
        update({ busy: true });
        try {
          const result = await post();
          update({
            text: value.text === text ? '' : value.text,
            selection: value.selection === selection ? undefined : value.selection,
            attach: value.attach.filter(f => !attach.includes(f)),
          });
          return result;
        } finally { update({ busy: false }); }
      },
    };
    entries.set(key, entry);
    return entry;
  };
}

export const composerDraft = createDraftStore(() => window.sessionStorage);

export function mergeTranscript(history, live) {
  const items = new Map(history.map(item => [item.id, item]));
  for (const item of live) items.set(item.id, item);
  return [...items.values()];
}
