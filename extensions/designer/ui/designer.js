// Designer editor: edits a *.design.json file visually. Left: layers and the section library. Centre: the live
// page at desktop, tablet or phone width (double-click text to edit it in place). Right: inspector for the
// selected section, or page style when nothing is selected. Saves with Ctrl+S, exports a standalone HTML page,
// and can hand the design to Claude.
(function () {
  'use strict';
  const R = window.DesignerRender;
  const P = window.DesignerPicker;
  const $ = (s, el = document) => el.querySelector(s);
  const esc = R.esc;

  const ICONS = {
    up: '<path d="M8 13V3M3.5 7.5 8 3l4.5 4.5"/>',
    down: '<path d="M8 3v10M3.5 8.5 8 13l4.5-4.5"/>',
    copy: '<rect x="5" y="5" width="8" height="8" rx="1"/><path d="M3 11V4a1 1 0 0 1 1-1h7"/>',
    trash: '<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5"/>',
    undo: '<path d="M5.5 6.5H10a3 3 0 0 1 0 6H6M5.5 6.5 8 4M5.5 6.5 8 9"/>',
    redo: '<path d="M10.5 6.5H6a3 3 0 0 0 0 6h4M10.5 6.5 8 4M10.5 6.5 8 9"/>',
    desktop: '<rect x="2" y="3" width="12" height="8" rx="1"/><path d="M6 14h4M8 11v3"/>',
    tablet: '<rect x="3.5" y="2" width="9" height="12" rx="1"/><path d="M7.5 12h1"/>',
    mobile: '<rect x="5" y="2" width="6" height="12" rx="1"/><path d="M7.5 12h1"/>',
    export: '<path d="M8 2v8M5 5l3-3 3 3M3 10v3h10v-3"/>',
    sparkle: '<path d="M8 2.5 9.3 6.7 13.5 8 9.3 9.3 8 13.5 6.7 9.3 2.5 8l4.2-1.3z"/>',
    save: '<path d="M3 3h8l2 2v8H3zM5.5 3v3h4V3M5 13V9h6v4"/>',
    browser: '<rect x="2" y="3" width="12" height="10" rx="1"/><path d="M2 6h12"/>',
    plus: '<path d="M8 3v10M3 8h10"/>',
    page: '<path d="M4 2h5l3 3v9H4zM9 2v3h3"/>',
  };
  const icon = (n) => `<svg viewBox="0 0 16 16" aria-hidden="true">${ICONS[n] || ''}</svg>`;
  const DEVICES = { desktop: 1280, tablet: 834, mobile: 390 };

  const S = {
    path: null,
    doc: null,
    sel: null,
    device: 'desktop',
    zoom: 'fit',
    past: [],
    future: [],
    lastSnap: 0,
    dirty: false,
    written: null,
    rawBase: '',
    project: null,
    preview: null, // { layout } or { style } shown while hovering a card in the drawer
  };

  // ---------- startup ----------
  mindbase.ready.then(async (ctx) => {
    S.project = ctx.project;
    try {
      const u = await mindbase.fs.url('__probe__');
      S.rawBase = u.replace(/__probe__$/, '');
    } catch {
      S.rawBase = '';
    }
    const path = ctx.input && ctx.input.path;
    if (path) await open(path);
    else startScreen();
  });

  mindbase.on('save', () => save());
  // the side bar can reopen the start screen with another layout or style preselected
  mindbase.on('input', (d) => {
    if (!S.path && !(d && d.path)) startScreen();
  });
  mindbase.on('files', async (d) => {
    if (!S.path || !(d.paths || []).some((p) => p.replace(/\\/g, '/') === S.path)) return;
    let text;
    try {
      text = await mindbase.fs.read(S.path);
    } catch {
      return;
    }
    if (text === S.written) return;
    if (S.dirty && !(await mindbase.ui.confirm(`${S.path} was changed on disk (maybe by Claude). Discard your unsaved changes and reload it?`))) return;
    load(text, true);
    mindbase.ui.notify('Design reloaded from disk.', 'info');
  });
  mindbase.on('theme', () => S.doc && renderAll());

  async function open(path) {
    S.path = path.replace(/\\/g, '/');
    let text;
    try {
      text = await mindbase.fs.read(S.path);
    } catch (e) {
      document.body.innerHTML = `<div class="empty">Could not open ${esc(S.path)}: ${esc(e.message)}</div>`;
      return;
    }
    if (!text.trim()) {
      const d = R.newDocument(baseTitle(S.path), R.DEFAULT_STYLE, R.DEFAULT_LAYOUT);
      text = JSON.stringify(d, null, 2);
    }
    load(text, false);
  }
  function load(text, keepSel) {
    let d;
    try {
      d = JSON.parse(text);
    } catch (e) {
      document.body.innerHTML = `<div class="empty">This design file is not valid JSON: ${esc(e.message)}<br><br><button class="mb-btn" id="raw">Open as text</button></div>`;
      $('#raw').onclick = () => mindbase.editor.open(S.path, { asText: true });
      return;
    }
    d.sections = Array.isArray(d.sections) ? d.sections : [];
    for (const s of d.sections) {
      if (!s.id) s.id = R.uid();
      if (!s.props) s.props = {};
    }
    d.overrides = d.overrides || {};
    S.doc = d;
    S.written = text;
    S.past = [];
    S.future = [];
    if (!keepSel || !d.sections.some((s) => s.id === S.sel)) S.sel = null;
    setDirty(false);
    build();
    mindbase.editor.setTitle(d.name || baseTitle(S.path));
  }
  const baseTitle = (p) => p.split('/').pop().replace(/\.design\.json$/i, '');
  const slug = (s) =>
    String(s || 'design')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^A-Za-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .toLowerCase() || 'design';

  // ---------- start screen (opened without a file) ----------
  // 1. describe the page -> three ready combinations, 2. layout, 3. style, with a live preview on the right.
  // The side bar view can open it with { layout, preset, query } preselected.
  async function startScreen() {
    let files = [];
    try {
      const r = await mindbase.fs.files();
      files = (r.files || r || []).filter((f) => /\.design\.json$/i.test(f));
    } catch {
      // no project
    }
    const input = (mindbase.editor.input && mindbase.editor.input()) || {};
    let layout = R.LAYOUTS[input.layout] ? input.layout : R.DEFAULT_LAYOUT;
    let preset = R.PRESETS[input.preset] ? input.preset : R.LAYOUTS[layout].styles[0] || R.DEFAULT_STYLE;
    let hover = null;
    let touched = !!(input.layout || input.preset); // until the user picks by hand, the best match follows the description
    const nL = Object.keys(R.LAYOUTS).length;
    const nS = Object.keys(R.PRESETS).length;
    document.body.innerHTML = `<div class="start">
      <div class="start-l">
        <h1>New design</h1>
        <p class="mb-muted">Pick a <b>layout</b> (how the page is put together) and a <b>style</b> (how it looks): ${nL} layouts and ${nS} styles, from bare browser defaults to glass, depth and motion. Everything can be changed later.</p>
        ${S.project ? '' : '<p class="mb-muted"><b>Open a project first.</b></p>'}
        <div class="start-names">
          <label class="fld"><span>Brand or app name · shown in the logo, menu, footer and page title</span><input id="br" class="mb-input" value="${esc(input.brand || (S.project && S.project.name) || '')}" placeholder="e.g. Acme"></label>
          <label class="fld"><span>Design name · the file in designs/</span><input id="nm" class="mb-input" value="${esc(input.name || 'Landing page')}"></label>
        </div>
        <section class="step"><h2>1 · What are you making? <small>fastest</small></h2>
          <input id="ask" class="pk-q big" placeholder="e.g. “kawiarnia w Krakowie”, “dark AI startup”, “portfolio fotografa”, “bardzo prosta strona”" value="${esc(input.query || '')}">
          <div id="pairs" class="pk-pairs"></div>
          <p class="hint" id="pairs-hint">Describe the page in a few words, in English or Polish, and pick one of three ready combinations. Or choose below.</p>
        </section>
        <section class="step"><h2>2 · Layout <small id="lay-name"></small></h2><div id="lay"></div></section>
        <section class="step"><h2>3 · Style <small id="sty-name"></small></h2><div id="sty"></div></section>
        ${files.length ? `<section class="step"><h2>Designs in this project</h2><div class="layers">${files.map((f) => `<div class="layer" data-open="${esc(f)}">${icon('page')}<span class="t">${esc(f)}</span></div>`).join('')}</div></section>` : ''}
      </div>
      <aside class="start-r">
        <div class="pv-cap" id="pvcap"></div>
        <div class="pv" id="pv"></div>
        <div class="mb-row" style="margin-top:10px"><button class="mb-btn primary" id="go" ${S.project ? '' : 'disabled'}>Create design</button><span class="mb-muted mb-small">Saved to designs/&lt;name&gt;.design.json</span></div>
      </aside>
    </div>`;
    const brand = () => ($('#br') ? $('#br').value.trim() : '');
    const showPreview = () => {
      const l = hover?.layout || layout;
      const p = hover?.preset || preset;
      P.preview($('#pv'), R.newDocument($('#nm').value || 'Landing page', p, l, brand()), { scroll: true });
      $('#pvcap').innerHTML = `<b>${esc(R.LAYOUTS[l].label)}</b> layout · <b>${esc(R.PRESETS[p].label)}</b> style${hover ? ' <span class="mb-muted">(preview)</span>' : ''}`;
      $('#lay-name').textContent = R.LAYOUTS[layout].label;
      $('#sty-name').textContent = R.PRESETS[preset].label;
    };
    const layPicker = P.mount($('#lay'), {
      kind: 'layout',
      value: layout,
      onPick: (id) => {
        layout = id;
        touched = true;
        stylePicker.setBoost(id);
        showPreview();
      },
      onHover: (id) => ((hover = id ? { layout: id } : null), showPreview()),
    });
    const stylePicker = P.mount($('#sty'), {
      kind: 'style',
      value: preset,
      boost: layout,
      onPick: (id) => ((preset = id), (touched = true), showPreview()),
      onHover: (id) => ((hover = id ? { preset: id } : null), showPreview()),
    });
    const renderPairs = () => {
      const q = $('#ask').value.trim();
      const pairs = P.recommend(q, 3);
      $('#pairs-hint').hidden = !!pairs.length;
      $('#pairs').innerHTML = pairs.map((pr, i) => `<button class="pk-pair" data-i="${i}" aria-pressed="${pr.layout === layout && pr.preset === preset}"><div class="pv"></div><b>${esc(R.LAYOUTS[pr.layout].label)} + ${esc(R.PRESETS[pr.preset].label)}</b><span>${esc(R.LAYOUTS[pr.layout].note)}</span></button>`).join('');
      const use = (pr) => {
        layout = pr.layout;
        preset = pr.preset;
        layPicker.setValue(layout);
        stylePicker.setBoost(layout);
        stylePicker.setValue(preset);
      };
      if (!touched && pairs.length) use(pairs[0]);
      $('#pairs').querySelectorAll('.pk-pair').forEach((b) => {
        const pr = pairs[Number(b.dataset.i)];
        if (!touched && b.dataset.i === '0') b.setAttribute('aria-pressed', 'true');
        P.preview(b.querySelector('.pv'), R.newDocument('Preview', pr.preset, pr.layout, brand()));
        b.onclick = () => {
          touched = true;
          use(pr);
          $('#pairs').querySelectorAll('.pk-pair').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
          showPreview();
        };
        b.onmouseenter = () => ((hover = { ...pr }), showPreview());
        b.onmouseleave = () => ((hover = null), showPreview());
      });
    };
    let at = null;
    $('#ask').addEventListener('input', () => {
      clearTimeout(at);
      at = setTimeout(() => (renderPairs(), showPreview()), 180);
    });
    $('#nm').addEventListener('change', showPreview);
    let bt = null;
    $('#br').addEventListener('input', () => {
      clearTimeout(bt);
      bt = setTimeout(() => (renderPairs(), showPreview()), 250);
    });
    renderPairs();
    showPreview();
    $('#ask').focus();
    document.querySelectorAll('[data-open]').forEach((el) => (el.onclick = () => mindbase.editor.open(el.dataset.open)));
    $('#go').onclick = async () => {
      const name = $('#nm').value.trim() || 'Untitled design';
      let path = `designs/${slug(name)}.design.json`;
      if (files.includes(path)) path = `designs/${slug(name)}-${Date.now().toString(36).slice(-4)}.design.json`;
      const d = R.newDocument(name, preset, layout, brand());
      await mindbase.fs.write(path, JSON.stringify(d, null, 2) + '\n');
      await mindbase.editor.open(path);
      startScreen();
    };
  }

  // ---------- layout / style drawer (over the left side of the editor) ----------
  // Hover a card to preview it on the canvas, click to apply (undoable), Done or Escape to close.
  function openDrawer(kind) {
    closeDrawer();
    const d = document.createElement('div');
    d.className = 'drawer';
    d.innerHTML = `<div class="dr-head"><b>${kind === 'layout' ? 'Choose a layout' : 'Choose a style'}</b><span class="grow"></span><button class="mini" id="dr-done">Done</button></div>
      ${kind === 'layout' ? '<label class="dr-opt"><input type="checkbox" id="dr-replace"> Also replace the sections with this layout’s starter sections</label>' : ''}
      <div class="dr-hint">Hover to preview on the page, click to apply. Ctrl+Z undoes.</div><div class="dr-body"></div>`;
    $('.main').appendChild(d);
    const picker = P.mount(d.querySelector('.dr-body'), {
      kind,
      value: kind === 'layout' ? S.doc.layout || R.DEFAULT_LAYOUT : S.doc.preset,
      boost: S.doc.layout || R.DEFAULT_LAYOUT,
      onHover: (id) => {
        S.preview = id ? { [kind]: id } : null;
        renderCanvas();
      },
      onPick: (id) => {
        S.preview = null;
        change(() => {
          if (kind === 'layout') {
            const replace = $('#dr-replace')?.checked;
            R.applyLayout(S.doc, id, replace);
            if (replace) S.sel = null;
          } else S.doc.preset = id;
        });
      },
    });
    $('#dr-done').onclick = closeDrawer;
    d.addEventListener('keydown', (e) => e.key === 'Escape' && (e.stopPropagation(), closeDrawer()));
    picker.focus();
  }
  function closeDrawer() {
    const d = document.querySelector('.drawer');
    if (!d) return;
    d.remove();
    if (S.preview) {
      S.preview = null;
      renderCanvas();
    }
  }

  // ---------- editor shell ----------
  function build() {
    document.body.innerHTML = `<div class="dz">
      <div class="bar">
        <button class="ib layers-toggle" id="layers-toggle" title="Show sections and library">${icon('page')}</button>
        <input class="name" id="name" aria-label="Design name">
        <span class="dirty-dot" title="Unsaved changes"></span>
        <span class="sep"></span>
        <button class="ib" id="undo" title="Undo (Ctrl+Z)">${icon('undo')}</button>
        <button class="ib" id="redo" title="Redo (Ctrl+Y)">${icon('redo')}</button>
        <span class="sep"></span>
        ${Object.keys(DEVICES).map((d) => `<button class="ib" data-device="${d}" title="${d[0].toUpperCase() + d.slice(1)} (${DEVICES[d]}px)">${icon(d)}</button>`).join('')}
        <select class="mb-select" id="zoom" aria-label="Zoom"><option value="fit">Fit</option><option value="1">100%</option><option value="0.75">75%</option><option value="0.5">50%</option></select>
        <span class="grow"></span>
        <button class="ib claude" id="ask" title="Ask Claude to change this design">${icon('sparkle')}<span class="lbl-txt"> Ask Claude</span></button>
        <button class="ib" id="preview" title="Open the exported page in your browser">${icon('browser')}<span class="lbl-txt"> Preview</span></button>
        <button class="ib" id="save" title="Save (Ctrl+S)">${icon('save')}</button>
        <button class="ib primary" id="export" title="Export a standalone HTML page into the project">${icon('export')}<span class="lbl-txt"> Export HTML</span></button>
      </div>
      <div class="main">
        <aside class="side" aria-label="Layers">
          <h4>Page sections</h4>
          <ul class="layers" id="layers"></ul>
          <h4>Add section</h4>
          <div class="lib" id="lib"></div>
        </aside>
        <div class="stage" id="stage"><div class="frame-label" id="flabel"></div><div class="frame" id="frame"></div></div>
        <aside class="side right" aria-label="Inspector"><div id="insp"></div></aside>
      </div>
    </div>`;
    const name = $('#name');
    name.value = S.doc.name || '';
    name.oninput = () => change(() => (S.doc.name = name.value), { soft: true });
    name.onchange = () => mindbase.editor.setTitle(S.doc.name || baseTitle(S.path));
    $('#layers-toggle').onclick = () => $('.main').classList.toggle('show-layers');
    $('#undo').onclick = undo;
    $('#redo').onclick = redo;
    document.querySelectorAll('[data-device]').forEach((b) => (b.onclick = () => ((S.device = b.dataset.device), layoutFrame())));
    $('#zoom').onchange = (e) => ((S.zoom = e.target.value), layoutFrame());
    $('#save').onclick = save;
    $('#export').onclick = exportHtml;
    $('#preview').onclick = preview;
    $('#ask').onclick = askClaude;
    $('#lib').innerHTML = Object.entries(R.SECTIONS)
      .map(([type, def]) => `<button data-add="${type}" title="Add ${esc(def.label)}">${icon('plus')}<span>${esc(def.label)}</span></button>`)
      .join('');
    $('#lib').onclick = (e) => {
      const b = e.target.closest('[data-add]');
      if (!b) return;
      const sec = R.newSection(b.dataset.add);
      change(() => {
        const i = S.doc.sections.findIndex((s) => s.id === S.sel);
        S.doc.sections.splice(i >= 0 ? i + 1 : S.doc.sections.length, 0, sec);
      });
      select(sec.id, true);
    };
    const frame = $('#frame');
    S.root = frame.attachShadow({ mode: 'open' });
    S.root.addEventListener('click', onCanvasClick);
    S.root.addEventListener('dblclick', onCanvasDblClick);
    new ResizeObserver(() => layoutFrame()).observe($('#stage'));
    renderAll();
  }

  function renderAll() {
    renderLayers();
    renderCanvas();
    renderInspector();
    $('#undo').disabled = !S.past.length;
    $('#redo').disabled = !S.future.length;
  }

  // ---------- canvas ----------
  const img = (src) => {
    if (!src) return '';
    if (/^(https?:|data:|blob:)/i.test(src)) return src;
    return S.rawBase ? S.rawBase + encodeURI(src.replace(/^\.?\//, '')) : src;
  };
  function ensureFonts(doc) {
    const href = R.fontLinks(doc || S.doc);
    let link = document.getElementById('dz-fonts');
    if (!href) return link && link.remove();
    if (!link) {
      link = document.createElement('link');
      link.id = 'dz-fonts';
      link.rel = 'stylesheet';
      document.head.appendChild(link);
    }
    if (link.getAttribute('href') !== href) link.setAttribute('href', href);
  }
  function renderCanvas() {
    if (!S.root) return;
    const doc = S.preview ? { ...S.doc, ...(S.preview.layout ? { layout: S.preview.layout } : {}), ...(S.preview.style ? { preset: S.preview.style } : {}) } : S.doc;
    ensureFonts(doc);
    const scroll = $('#stage').scrollTop;
    S.root.innerHTML = `<style>${R.css(doc)}
      :host{display:block}
      [data-sid]{position:relative;cursor:default}
      [data-sid]:hover{outline:1px dashed rgba(0,120,212,.7);outline-offset:-1px}
      [data-sid].dz-sel{outline:2px solid #0078d4;outline-offset:-2px}
      [data-sid].dz-sel::before{content:attr(data-label);position:absolute;left:0;top:0;z-index:5;background:#0078d4;color:#fff;font:600 11px/1 'Segoe UI',sans-serif;padding:4px 6px}
      [data-edit]:hover{box-shadow:inset 0 -1px 0 rgba(0,120,212,.6)}
      [data-edit][contenteditable]{outline:2px solid #d97757;outline-offset:2px;cursor:text}
      [data-img]{cursor:pointer}
      a{pointer-events:auto}
    </style>${R.html(doc, { editable: true, img })}`;
    for (const el of S.root.querySelectorAll('[data-sid]')) {
      const s = S.doc.sections.find((x) => x.id === el.dataset.sid);
      el.dataset.label = R.SECTIONS[s?.type]?.label || s?.type || '';
      if (el.dataset.sid === S.sel) el.classList.add('dz-sel');
    }
    if (!S.doc.sections.length) S.root.innerHTML += '<div style="padding:120px 20px;text-align:center;font:14px Segoe UI,sans-serif;color:#888">Empty page. Add a section from the left.</div>';
    layoutFrame();
    $('#stage').scrollTop = scroll;
  }
  function layoutFrame() {
    const frame = $('#frame');
    if (!frame) return;
    const w = DEVICES[S.device];
    const avail = $('#stage').clientWidth - 56;
    const z = S.zoom === 'fit' ? Math.min(1, avail / w) : Number(S.zoom);
    frame.style.width = `${w}px`;
    frame.style.zoom = String(z);
    $('#flabel').textContent = `${S.device[0].toUpperCase() + S.device.slice(1)} · ${w}px · ${Math.round(z * 100)}%`;
    document.querySelectorAll('[data-device]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.device === S.device)));
    const zs = $('#zoom');
    if (zs && zs.value !== S.zoom) zs.value = S.zoom;
  }
  function onCanvasClick(e) {
    if (e.target.closest('[contenteditable]')) return;
    const a = e.target.closest('a,summary');
    if (a) e.preventDefault();
    const ph = e.target.closest('[data-img]');
    const sec = e.target.closest('[data-sid]');
    if (ph && sec && sec.dataset.sid === S.sel) return chooseImage(ph.dataset.img);
    select(sec ? sec.dataset.sid : null);
  }
  // "__brand" stands for the page brand (doc.brand) in data-edit and data-img references.
  function propsOf(sid) {
    if (sid === '__brand') return (S.doc.brand = { name: R.brandOf(S.doc).name, logo: '', show: 'both', ...(S.doc.brand || {}) });
    const s = S.doc.sections.find((x) => x.id === sid);
    return s ? s.props : null;
  }
  function onCanvasDblClick(e) {
    const el = e.target.closest('[data-edit]');
    if (!el) return;
    e.preventDefault();
    const [sid, path] = el.dataset.edit.split(/:(.*)/s);
    const props = propsOf(sid);
    if (!props) return;
    const host = el.closest('[data-sid]');
    if (host && S.sel !== host.dataset.sid) select(host.dataset.sid);
    const target = S.root.querySelector(`[data-edit="${CSS.escape(el.dataset.edit)}"]`) || el;
    const before = R.getPath(props, path) ?? '';
    const brandName = R.brandOf(S.doc).name;
    const shown = sid === '__brand' ? before : R.fillBrand(String(before), brandName);
    target.setAttribute('contenteditable', 'plaintext-only');
    target.focus();
    const range = document.createRange();
    range.selectNodeContents(target);
    const sel = S.root.getSelection ? S.root.getSelection() : window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    const multi = /title|text|body|a$|note|code|desc|bio|details|values/.test(path);
    const finish = (commit) => {
      target.removeEventListener('blur', onBlur);
      target.removeEventListener('keydown', onKey);
      target.removeAttribute('contenteditable');
      const val = target.innerText.replace(/ /g, ' ').replace(/\n+$/, '');
      if (commit && val !== shown) {
        // keep the brand a token, so renaming the brand later updates this text too
        const keep = sid !== '__brand' && brandName.length >= 3 ? val.split(brandName).join('{brand}') : val;
        change(() => R.setPath(props, path, keep));
      } else renderCanvas();
    };
    const onBlur = () => finish(true);
    const onKey = (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Escape') {
        ev.preventDefault();
        target.innerText = shown;
        finish(false);
      } else if (ev.key === 'Enter' && (!multi || ev.ctrlKey)) {
        ev.preventDefault();
        target.blur();
      }
    };
    target.addEventListener('blur', onBlur);
    target.addEventListener('keydown', onKey);
  }

  async function chooseImage(ref) {
    const [sid, path] = ref.split(/:(.*)/s);
    const props = propsOf(sid);
    if (!props) return;
    let files = [];
    try {
      const r = await mindbase.fs.files();
      files = (r.files || r || []).filter((f) => /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(f));
    } catch {
      // ignore
    }
    const items = [{ id: '__url', label: 'Use an image URL…', icon: 'link' }, { id: '__none', label: sid === '__brand' ? 'No image: use a monogram of the brand name' : 'Placeholder (no image)', icon: 'circle-slash' }, ...files.map((f) => ({ id: f, label: f.split('/').pop(), description: f, icon: 'file-media' }))];
    const pick = await mindbase.ui.pick(items, { placeholder: files.length ? 'Choose an image from the project' : 'No images in the project yet: paste a URL, or add images to the project folder' });
    if (pick == null) return;
    let val = pick;
    if (pick === '__none') val = '';
    if (pick === '__url') {
      val = await mindbase.ui.prompt({ prompt: 'Image URL (https://…)', placeholder: 'https://' });
      if (!val) return;
    }
    change(() => R.setPath(props, path, val));
  }

  // ---------- layers ----------
  function renderLayers() {
    const ul = $('#layers');
    ul.innerHTML = S.doc.sections
      .map((s, i) => {
        const def = R.SECTIONS[s.type] || { label: s.type };
        const d = s.props.title || s.props.brand || s.props.label || s.props.text || '';
        return `<li class="layer ${s.id === S.sel ? 'sel' : ''}" data-id="${s.id}" draggable="true"><span class="t">${esc(def.label)}</span><span class="d">${esc(String(d).slice(0, 40))}</span><span class="acts">
          <button data-act="up" title="Move up" ${i === 0 ? 'disabled' : ''}>${icon('up')}</button><button data-act="down" title="Move down" ${i === S.doc.sections.length - 1 ? 'disabled' : ''}>${icon('down')}</button><button data-act="dup" title="Duplicate">${icon('copy')}</button><button data-act="del" title="Delete">${icon('trash')}</button></span></li>`;
      })
      .join('');
    ul.onclick = (e) => {
      const li = e.target.closest('.layer');
      if (!li) return;
      const act = e.target.closest('[data-act]');
      if (act) return sectionAction(li.dataset.id, act.dataset.act);
      select(li.dataset.id, true);
    };
    let dragId = null;
    ul.ondragstart = (e) => {
      dragId = e.target.closest('.layer')?.dataset.id;
      e.dataTransfer.effectAllowed = 'move';
    };
    ul.ondragover = (e) => {
      e.preventDefault();
      ul.querySelectorAll('.drop').forEach((x) => x.classList.remove('drop'));
      e.target.closest('.layer')?.classList.add('drop');
    };
    ul.ondrop = (e) => {
      e.preventDefault();
      const to = e.target.closest('.layer')?.dataset.id;
      if (!dragId || !to || dragId === to) return renderLayers();
      change(() => {
        const list = S.doc.sections;
        const from = list.findIndex((s) => s.id === dragId);
        const [x] = list.splice(from, 1);
        list.splice(list.findIndex((s) => s.id === to), 0, x);
      });
    };
  }
  function sectionAction(id, act) {
    const list = S.doc.sections;
    const i = list.findIndex((s) => s.id === id);
    if (i < 0) return;
    change(() => {
      if (act === 'up' && i > 0) [list[i - 1], list[i]] = [list[i], list[i - 1]];
      if (act === 'down' && i < list.length - 1) [list[i + 1], list[i]] = [list[i], list[i + 1]];
      if (act === 'dup') {
        const copy = JSON.parse(JSON.stringify(list[i]));
        copy.id = R.uid();
        list.splice(i + 1, 0, copy);
        S.sel = copy.id;
      }
      if (act === 'del') {
        list.splice(i, 1);
        if (S.sel === id) S.sel = null;
      }
    });
  }
  function select(id, scroll) {
    S.sel = id;
    renderLayers();
    renderInspector();
    S.root.querySelectorAll('.dz-sel').forEach((x) => x.classList.remove('dz-sel'));
    const el = id && S.root.querySelector(`[data-sid="${id}"]`);
    if (el) {
      el.classList.add('dz-sel');
      if (scroll) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  // ---------- inspector ----------
  function renderInspector() {
    const box = $('#insp');
    const s = S.doc.sections.find((x) => x.id === S.sel);
    if (!s) return pageInspector(box);
    const def = R.SECTIONS[s.type];
    if (!def) {
      box.innerHTML = `<h4>${esc(s.type)}</h4><div class="insp hint">Unknown section type. Edit it as text.</div>`;
      return;
    }
    box.innerHTML = `<h4><span class="grow">${esc(def.label)}</span><button class="ib" id="desel" title="Page style">${icon('page')}</button></h4>
      <div class="insp">${def.fields.map((f) => fieldHtml(f, s.props[f.key], f.key)).join('')}
      <div class="toolrow"><button class="mini" data-sact="up">Move up</button><button class="mini" data-sact="down">Move down</button><button class="mini" data-sact="dup">Duplicate</button><button class="mini danger" data-sact="del">Delete</button></div>
      <div class="hint">Tip: double-click text on the page to edit it in place. Click an image placeholder of the selected section to choose an image.</div></div>`;
    $('#desel').onclick = () => select(null);
    box.querySelectorAll('[data-sact]').forEach((b) => (b.onclick = () => sectionAction(s.id, b.dataset.sact)));
    bindFields(box, s.props, def);
  }

  function fieldHtml(f, value, path) {
    const id = `f-${path.replace(/\./g, '-')}`;
    const lab = `<span>${esc(f.label)}</span>`;
    if (f.type === 'select')
      return `<label class="fld">${lab}<select id="${id}" data-path="${path}">${f.options.map(([v, l]) => `<option value="${esc(v)}" ${String(value ?? '') === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
    if (f.type === 'textarea') return `<label class="fld">${lab}<textarea id="${id}" data-path="${path}">${esc(value ?? '')}</textarea></label>`;
    if (f.type === 'list') return `<label class="fld">${lab}<textarea id="${id}" data-path="${path}" data-list="1" placeholder="One per line">${esc((value || []).join('\n'))}</textarea></label>`;
    if (f.type === 'image')
      return `<div class="fld">${lab}<div class="mb-row" style="flex-wrap:nowrap"><input id="${id}" data-path="${path}" value="${esc(value ?? '')}" placeholder="Project path or URL; empty = placeholder"><button class="mini" data-img="${path}">Choose…</button></div></div>`;
    if (f.type === 'items') {
      const arr = Array.isArray(value) ? value : [];
      return `<div class="fld">${lab}<div class="items">${arr
        .map(
          (it, i) => `<div class="itm"><div class="itm-head"><span class="grow">${i + 1}</span><button class="ib" data-item="${path}:${i}:up" title="Move up" ${i === 0 ? 'disabled' : ''}>${icon('up')}</button><button class="ib" data-item="${path}:${i}:del" title="Remove">${icon('trash')}</button></div>${f.sub.map((sf) => fieldHtml(sf, it[sf.key], `${path}.${i}.${sf.key}`)).join('')}</div>`,
        )
        .join('')}<button class="mini" data-item="${path}:-1:add">Add item</button></div></div>`;
    }
    return `<label class="fld">${lab}<input id="${id}" data-path="${path}" value="${esc(value ?? '')}"></label>`;
  }

  function bindFields(box, props, def) {
    box.querySelectorAll('[data-path]').forEach((el) => {
      const ev = el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(ev, () => {
        const v = el.dataset.list ? el.value.split('\n').map((x) => x.trim()).filter(Boolean) : el.value;
        change(() => R.setPath(props, el.dataset.path, v), { soft: el.tagName !== 'SELECT', keepInspector: true });
      });
    });
    box.querySelectorAll('button[data-img]').forEach((b) => (b.onclick = () => chooseImage(`${S.sel}:${b.dataset.img}`)));
    box.querySelectorAll('[data-item]').forEach((b) =>
      b.addEventListener('click', () => {
        const [path, idx, act] = b.dataset.item.split(':');
        const arr = R.getPath(props, path) || [];
        const i = Number(idx);
        const f = def.fields.find((x) => x.key === path);
        change(() => {
          if (!Array.isArray(R.getPath(props, path))) R.setPath(props, path, arr);
          if (act === 'del') arr.splice(i, 1);
          if (act === 'up' && i > 0) [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]];
          if (act === 'add') arr.push(Object.fromEntries((f?.sub || []).map((sf) => [sf.key, arr.length ? '' : sf.label])));
        });
      }),
    );
  }

  function pageInspector(box) {
    const o = S.doc.overrides || {};
    const t = R.theme(S.doc);
    const L = R.layoutOf(S.doc);
    const cur = (kind, id, x) => `<button class="pk-card cur" data-browse="${kind}" title="Browse ${kind}s">${kind === 'layout' ? `<span class="pk-wire">${P.wire(id)}</span>` : `<span class="pk-sw">${P.specimen(id)}</span>`}<span class="pk-info"><span class="pk-name"><b>${esc(x.label)}</b></span><small>${esc(x.note)}</small></span></button>`;
    const B = R.brandOf(S.doc);
    const mark = B.logo ? `<img src="${esc(img(B.logo))}" alt="">` : `<span class="mono" style="background:${esc(t.colors.accent)};color:${esc(t.colors.accentInk)};font-family:${esc(t.fonts.display)}">${esc(B.initials)}</span>`;
    box.innerHTML = `<h4>Page</h4><div class="insp">
      <div class="fld"><span>Brand · used in the logo, menu, footer, page title and anywhere text says {brand}</span>
        <div class="brandrow"><button class="brandmark" id="logo" title="Choose a logo image">${mark}</button><input class="mb-input" data-b="name" value="${esc(B.name)}" placeholder="Brand or app name"></div>
        <div class="toolrow"><button class="mini" id="logo2">${B.logo ? 'Change logo…' : 'Choose logo image…'}</button>${B.logo ? '<button class="mini" id="logo-x">Use monogram</button>' : ''}</div><div class="toolrow"><select data-b="show" class="mb-input" aria-label="Show">${[['both', 'Logo + name'], ['logo', 'Logo only'], ['name', 'Name only']].map(([v, l]) => `<option value="${v}" ${B.show === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      </div>
      <div class="fld"><span>Layout · how the page is built</span>${cur('layout', L.id, L)}<button class="mini" data-browse="layout">Browse ${Object.keys(R.LAYOUTS).length} layouts…</button></div>
      <div class="fld"><span>Style · how it looks</span>${cur('style', t.id, t)}<button class="mini" data-browse="style">Browse ${Object.keys(R.PRESETS).length} styles…</button></div>
      <label class="fld"><span>Accent colour</span><input type="color" data-o="accent" value="${esc(t.colors.accent)}"></label>
      <label class="fld"><span>Background</span><input type="color" data-o="bg" value="${esc(t.colors.bg)}"></label>
      <label class="fld"><span>Text</span><input type="color" data-o="ink" value="${esc(t.colors.ink)}"></label>
      <label class="fld"><span>Corner radius (px)</span><input type="number" min="0" max="40" data-o="radius" value="${esc(o.radius ?? '')}" placeholder="${t.radius}"></label>
      <label class="fld"><span>Spacing</span><select data-o="density">${[['compact', 'Compact'], ['regular', 'Regular'], ['airy', 'Airy']].map(([v, l]) => `<option value="${v}" ${t.density === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <div class="toolrow"><button class="mini" id="reset">Reset colours to style</button></div>
      <div class="hint">Select a section on the page or in the list to edit its content. Fonts load from Google Fonts in the exported page, with system fallbacks offline.</div>
    </div>`;
    box.querySelectorAll('[data-browse]').forEach((b) => (b.onclick = () => openDrawer(b.dataset.browse)));
    $('#logo').onclick = $('#logo2').onclick = () => chooseImage('__brand:logo');
    if ($('#logo-x')) $('#logo-x').onclick = () => change(() => (propsOf('__brand').logo = ''));
    box.querySelectorAll('[data-b]').forEach((el) =>
      el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () =>
        change(() => (propsOf('__brand')[el.dataset.b] = el.value), { soft: el.tagName !== 'SELECT', keepInspector: el.tagName !== 'SELECT' }),
      ),
    );
    P.loadFonts(t.fonts.google);
    box.querySelectorAll('[data-o]').forEach((el) =>
      el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () =>
        change(
          () => {
            S.doc.overrides = { ...(S.doc.overrides || {}), [el.dataset.o]: el.type === 'number' ? (el.value === '' ? '' : Number(el.value)) : el.value };
          },
          { soft: true, keepInspector: true },
        ),
      ),
    );
    $('#reset').onclick = () => change(() => (S.doc.overrides = {}));
  }

  // ---------- changes, history ----------
  let renderTimer = null;
  function change(fn, { soft = false, keepInspector = false } = {}) {
    const now = Date.now();
    if (!soft || now - S.lastSnap > 800) {
      S.past.push(JSON.stringify(S.doc));
      if (S.past.length > 200) S.past.shift();
      S.future = [];
    }
    S.lastSnap = now;
    fn();
    setDirty(true);
    if (keepInspector) {
      clearTimeout(renderTimer);
      renderTimer = setTimeout(() => {
        renderCanvas();
        renderLayers();
        $('#undo').disabled = !S.past.length;
      }, 90);
    } else renderAll();
  }
  function undo() {
    if (!S.past.length) return;
    S.future.push(JSON.stringify(S.doc));
    S.doc = JSON.parse(S.past.pop());
    setDirty(true);
    renderAll();
  }
  function redo() {
    if (!S.future.length) return;
    S.past.push(JSON.stringify(S.doc));
    S.doc = JSON.parse(S.future.pop());
    setDirty(true);
    renderAll();
  }
  function setDirty(v) {
    S.dirty = v;
    document.querySelector('.bar')?.classList.toggle('dirty', v);
    mindbase.editor.setDirty(v);
  }
  document.addEventListener('keydown', (e) => {
    if (!S.doc) return;
    const inField = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z' && !inField) {
      e.preventDefault();
      e.shiftKey ? redo() : undo();
    } else if (mod && e.key.toLowerCase() === 'y' && !inField) {
      e.preventDefault();
      redo();
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && !inField && S.sel) {
      e.preventDefault();
      sectionAction(S.sel, 'del');
    } else if (e.key === 'Escape' && document.querySelector('.drawer')) closeDrawer();
    else if (e.key === 'Escape' && !inField && S.sel) select(null);
    else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && !inField && S.sel) {
      e.preventDefault();
      sectionAction(S.sel, e.key === 'ArrowUp' ? 'up' : 'down');
    }
  });

  // ---------- save, export, Claude ----------
  async function save() {
    if (!S.doc || !S.path) return;
    const text = JSON.stringify(S.doc, null, 2) + '\n';
    try {
      S.written = text;
      await mindbase.fs.write(S.path, text);
      setDirty(false);
    } catch (e) {
      mindbase.ui.notify(`Could not save: ${e.message}`, 'error');
    }
  }
  const relFrom = (fromDir, target) => {
    const a = fromDir.split('/').filter(Boolean);
    const b = target.split('/').filter(Boolean);
    while (a.length && b.length && a[0] === b[0]) a.shift(), b.shift();
    return [...a.map(() => '..'), ...b].join('/') || '.';
  };
  function exportPath() {
    return (S.doc.exportPath || `site/${slug(S.doc.name || baseTitle(S.path))}.html`).replace(/\\/g, '/');
  }
  async function writeExport(path) {
    const dir = path.split('/').slice(0, -1).join('/');
    const html = R.page(S.doc, { source: S.path, img: (src) => (/^(https?:|data:)/i.test(src) ? src : relFrom(dir, src.replace(/^\.?\//, ''))) });
    await mindbase.fs.write(path, html);
    return path;
  }
  async function exportHtml() {
    const path = await mindbase.ui.prompt({ prompt: 'Export to (a path inside the project)', value: exportPath() });
    if (!path) return;
    try {
      const clean = path.replace(/\\/g, '/').replace(/^\/+/, '');
      if (clean !== S.doc.exportPath) change(() => (S.doc.exportPath = clean));
      await writeExport(clean);
      await save();
      mindbase.ui.notify(`Exported ${clean}. Use Preview to open it in your browser.`, 'good');
    } catch (e) {
      mindbase.ui.notify(`Export failed: ${e.message}`, 'error');
    }
  }
  async function preview() {
    try {
      const path = await writeExport(exportPath());
      const url = await mindbase.fs.url(path);
      window.open(url, '_blank');
    } catch (e) {
      mindbase.ui.notify(`Preview failed: ${e.message}`, 'error');
    }
  }
  async function askClaude() {
    const sel = S.doc.sections.find((s) => s.id === S.sel);
    const what = await mindbase.ui.prompt({ prompt: sel ? `What should Claude change in the ${R.SECTIONS[sel.type]?.label || sel.type} section?` : 'What should Claude change in this design?', placeholder: 'e.g. write real copy for our product, make it feel more premium, add a pricing section' });
    if (!what) return;
    if (S.dirty) await save();
    const types = Object.entries(R.SECTIONS)
      .map(([k, d]) => `${k} (${d.fields.map((f) => f.key + (f.type === 'items' ? `[${f.sub.map((x) => x.key).join(',')}]` : f.type === 'list' ? '[]' : '')).join(', ')})`)
      .join('; ');
    const text = `Edit the Mindbase Designer file ${S.path}${sel ? ` (focus on the section with id "${sel.id}", type ${sel.type})` : ''}.
Request: ${what}

Rules: keep it valid JSON in the same format: { name, brand { name, logo, show }, layout, preset, overrides { accent, bg, ink, radius, density: compact|regular|airy }, sections: [{ id, type, props }] }. Current layout: ${R.layoutOf(S.doc).id}; current style: ${S.doc.preset}. Layouts: ${Object.keys(R.LAYOUTS).join('|')}. Styles: ${Object.keys(R.PRESETS).join('|')}. The designer skill's CATALOG.md describes every layout and style; only change them if asked. Section types and their props: ${types}. Keep existing ids, give new sections a short random id. Images are project-relative paths or https URLs (empty = placeholder). Write specific, credible copy for this project (use PROJECT.md and the memory), not generic marketing filler. If the designer skill is available, follow it. The Designer reloads the file automatically when you save it.`;
    try {
      await mindbase.chat.send(text, { newChat: false });
      mindbase.ui.notify('Sent to Claude. The design reloads when Claude saves the file.', 'info');
    } catch (e) {
      mindbase.ui.notify(e.message, 'error');
    }
  }
})();
