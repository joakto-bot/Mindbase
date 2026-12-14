// Mindbase webview API. Load it in an extension page with <script src="/ext-api/mindbase.js"></script>.
// Pages run in a sandboxed frame; every call is a message to the Mindbase window, which checks it and answers.
(function () {
  'use strict';
  let seq = 0;
  const pending = new Map();
  const listeners = new Map();
  let ctx = null;
  let readyResolve;
  const ready = new Promise((r) => (readyResolve = r));

  function call(method, params) {
    const id = ++seq;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      window.parent.postMessage({ mb: 1, type: 'request', id, method, params: params || {} }, '*');
    });
  }

  function applyTheme(theme) {
    if (!theme) return;
    const root = document.documentElement;
    root.dataset.theme = theme.name;
    root.style.colorScheme = theme.name === 'light' ? 'light' : 'dark';
    for (const [k, v] of Object.entries(theme.vars || {})) root.style.setProperty(k, v);
  }

  function emit(name, data) {
    for (const fn of listeners.get(name) || []) {
      try {
        fn(data);
      } catch (e) {
        console.error(e);
      }
    }
  }

  window.addEventListener('message', (e) => {
    const m = e.data;
    if (!m || m.mb !== 1 || e.source !== window.parent) return;
    if (m.type === 'response') {
      const p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      if (m.error) p.reject(new Error(m.error));
      else p.resolve(m.result);
    } else if (m.type === 'init') {
      ctx = m.ctx;
      applyTheme(ctx.theme);
      readyResolve(ctx);
      emit('init', ctx);
    } else if (m.type === 'event') {
      if (m.name === 'theme') applyTheme(m.data);
      if (m.name === 'input' && ctx) ctx.input = m.data;
      if (m.name === 'project' && ctx) ctx.project = m.data;
      emit(m.name, m.data);
    }
  });

  // Keyboard shortcuts such as Ctrl+P and Ctrl+Shift+P keep working while a webview has focus.
  window.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (!mod) return;
    const k = e.key.toLowerCase();
    if ((k === 's' && !e.shiftKey) || k === 'p' || k === 'b' || k === 'j' || k === '`' || k === ',' || k === 'w') {
      if (k === 's') emit('save', {});
      e.preventDefault();
      window.parent.postMessage({ mb: 1, type: 'key', key: e.key, ctrl: true, shift: e.shiftKey, alt: e.altKey }, '*');
    }
  });

  window.mindbase = {
    ready,
    get context() {
      return ctx;
    },
    on(name, fn) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(fn);
      return () => listeners.get(name).delete(fn);
    },
    project: {
      get: () => call('project.get'),
      useExtension: (id) => call('project.useExtension', { id }),
    },
    fs: {
      read: (path) => call('fs.read', { path }),
      write: (path, text) => call('fs.write', { path, text }),
      list: (dir) => call('fs.list', { dir: dir || '' }),
      files: () => call('fs.files'),
      mkdir: (path) => call('fs.mkdir', { path }),
      remove: (path) => call('fs.delete', { path }),
      rename: (path, to) => call('fs.rename', { path, to }),
      url: (path) => call('fs.url', { path }),
    },
    memory: {
      search: (q) => call('memory.search', { q }),
      brief: (q) => call('memory.brief', { q: q || '' }),
      write: (note) => call('memory.write', note),
      graph: () => call('memory.graph'),
    },
    plan: {
      get: () => call('plan.get'),
    },
    chat: {
      send: (text, opts) => call('chat.send', Object.assign({ text }, opts || {})),
      open: () => call('chat.open'),
    },
    editor: {
      open: (path, opts) => call('editor.open', Object.assign({ path }, opts || {})),
      openEditor: (editor, input, title) => call('editor.openEditor', { editor, input, title }),
      setTitle: (title) => call('editor.setTitle', { title }),
      setDirty: (dirty) => call('editor.setDirty', { dirty: !!dirty }),
      input: () => (ctx ? ctx.input : null),
    },
    ui: {
      notify: (text, tone) => call('ui.notify', { text, tone: tone || 'info' }),
      pick: (items, opts) => call('ui.pick', Object.assign({ items }, opts || {})),
      prompt: (opts) => call('ui.prompt', opts || {}),
      confirm: (text) => call('ui.confirm', { text }),
    },
    commands: {
      execute: (id, ...args) => call('commands.execute', { id, args }),
    },
    state: {
      get: () => call('state.get'),
      set: (value) => call('state.set', { value }),
    },
  };

  window.parent.postMessage({ mb: 1, type: 'hello' }, '*');
})();
