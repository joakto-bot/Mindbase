// Designer editor: edits a *.design.json file visually. Left: layers and the section library. Centre: the live
// page at desktop, tablet or phone width (double-click text to edit it in place). Right: inspector for the
// selected section, or page style when nothing is selected. Saves with Ctrl+S, exports a standalone HTML page,
// and can hand the design to AI.
(function () {
  'use strict';
  const R = window.DesignerRender;
  const P = window.DesignerPicker;
  const D = window.DesignerDirection;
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
    comment: '<path d="M2.5 3h11v7.5H7.5l-3 2.5v-2.5h-2z"/>',
    check: '<path d="M3.5 8.5 6.5 11.5 12.5 4.5"/>',
    close: '<path d="M4 4l8 8M12 4l-8 8"/>',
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
    cmode: false, // comment mode: clicks on the page pin a comment, the right panel lists comments and the design check
    ignored: new Set(), // design check findings the user dismissed in this session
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
    if (path) {
      await open(path);
      runAction(ctx.input.action);
    } else startScreen();
  });

  mindbase.on('save', () => save());
  // the side bar can reopen the start screen with another layout or style preselected
  mindbase.on('input', (d) => {
    if (!S.path && !(d && d.path)) startScreen();
    // the side bar's "Make it ideal" list opens this design with an action
    else if (d && d.path && S.path === d.path.replace(/\\/g, '/')) runAction(d.action);
  });
  function runAction(action) {
    if (!S.doc || !action) return;
    if (action === 'directions') openDirections();
    if (action === 'check') setCommentMode(true);
  }
  mindbase.on('files', async (d) => {
    if (!S.path || !(d.paths || []).some((p) => p.replace(/\\/g, '/') === S.path)) return;
    let text;
    try {
      text = await mindbase.fs.read(S.path);
    } catch {
      return;
    }
    if (text === S.written) return;
    if (S.dirty && !(await mindbase.ui.confirm(`${S.path} was changed on disk (maybe by AI). Discard your unsaved changes and reload it?`))) return;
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
    if (!keepSel) S.pageId = null;
    if (d.pages) d.pages = Array.isArray(d.pages) ? d.pages.filter(p => p && typeof p === 'object') : [];
    for (const page of [d, ...(d.pages || [])]) {
      if (page !== d && !page.id) page.id = R.uid();
      page.sections = Array.isArray(page.sections) ? page.sections : [];
      for (const s of page.sections) {
        if (!s.id) s.id = R.uid();
        if (!s.props) s.props = {};
      };
    }
    d.overrides = d.overrides || {};
    S.doc = d;
    S.written = text;
    S.past = [];
    S.future = [];
    if (!keepSel || !activePage().sections.some((s) => s.id === S.sel)) S.sel = null;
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
  const palettes = [
    ['Paper', '#faf8f2', '#25241e', '#a3321c'],
    ['Ocean', '#f4f9ff', '#112847', '#005db6'],
    ['Forest', '#edf5ee', '#142f28', '#166347'],
    ['Plum', '#fff6fb', '#351a35', '#90245f'],
    ['Graphite', '#161719', '#f8fafc', '#ffc857'],
    ['Midnight', '#10162a', '#f0f3ff', '#8ebaff'],
    ['Pine', '#102621', '#f6fffa', '#76e5b7'],
    ['Mono', '#ffffff', '#111111', '#333333'],
  ];
  function mountPalette(host, overrides, pick) {
    host.className = 'site-palette';
    host.innerHTML = '<button class="mini" type="button">Style default</button>';
    host.firstChild.setAttribute('aria-pressed', !overrides.bg && !overrides.ink && !overrides.accent);
    host.firstChild.onclick = () => pick({ bg: '', ink: '', accent: '' });
    for (const [label, bg, ink, accent] of palettes) {
      const b = document.createElement('button');
      b.className = 'mini';
      b.type = 'button';
      b.setAttribute('aria-pressed', overrides.bg === bg && overrides.ink === ink && overrides.accent === accent);
      b.innerHTML = '<i></i><i></i><i></i> ' + label;
      [bg, ink, accent].forEach((c,i) => b.children[i].style.background = c);
      b.onclick = () => pick({ bg, ink, accent });
      host.append(b);
    }
  }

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
        <p class="mb-muted">Choose from ${nL} layouts and ${nS} site styles. Set colors separately for the whole site.</p>
        ${S.project ? '' : '<p class="mb-muted"><b>Open a project first.</b></p>'}
        <div class="start-names">
          <label class="fld"><span>Brand or app name · shown in the logo, menu, footer and page title</span><input id="br" class="mb-input" value="${esc(input.brand || (S.project && S.project.name) || '')}" placeholder="e.g. Acme"></label>
          <label class="fld"><span>Design name · the file in designs/</span><input id="nm" class="mb-input" value="${esc(input.name || 'Landing page')}"></label>
        </div>
        <label class="fld"><span>Additional pages · separate names with commas</span><input id="site-pages" class="mb-input" placeholder="About, Pricing, Contact"></label>
        <section class="step"><h2>1 · What are you making? <small>fastest</small></h2>
          <input id="ask" class="pk-q big" placeholder="e.g. “kawiarnia w Krakowie”, “dark AI startup”, “portfolio fotografa”, “bardzo prosta strona”" value="${esc(input.query || '')}">
          <div id="pairs" class="pk-pairs"></div>
          <p class="hint" id="pairs-hint">Describe the page in a few words, in English or Polish, and pick one of three ready combinations. Or choose below.</p>
        </section>
        <section class="step"><h2>2 · Layout <small id="lay-name"></small></h2><div id="lay"></div></section>
        <section class="step"><h2>3 · Site style <small id="sty-name"></small></h2><div id="sty"></div></section>
        <section class="step"><h2>4 · Color palette</h2><div id="start-palette"></div></section>
        ${files.length ? `<section class="step"><h2>Designs in this project</h2><div class="layers">${files.map((f) => `<div class="layer" data-open="${esc(f)}">${icon('page')}<span class="t">${esc(f)}</span></div>`).join('')}</div></section>` : ''}
      </div>
      <aside class="start-r">
        <div class="pv-cap" id="pvcap"></div>
        <div class="pv" id="pv"></div>
        <div class="mb-row" style="margin-top:10px"><button class="mb-btn" id="go" ${S.project ? '' : 'disabled'}>Create design</button><button class="mb-btn primary" id="create-ai" ${S.project ? '' : 'disabled'}>Create with AI</button></div>
      </aside>
    </div>`;
    const brand = () => ($('#br') ? $('#br').value.trim() : '');
    let colors = {};
    function chooseColors(next) {
      colors = next;
      renderPairs();
      mountPalette($('#start-palette'), colors, chooseColors);
      showPreview();
    }
    mountPalette($('#start-palette'), colors, chooseColors);
    const showPreview = () => {
      const l = hover?.layout || layout;
      const p = hover?.preset || preset;
      P.preview($('#pv'), { ...R.newDocument($('#nm').value || 'Landing page', p, l, brand()), overrides: colors }, { scroll: true });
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
        P.preview(b.querySelector('.pv'), { ...R.newDocument('Preview', pr.preset, pr.layout, brand()), overrides: colors });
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
    // the preview is scaled to its box once per render: redo it when the box changes width (window resize, one/two columns)
    const pvBox = $('#pv');
    let pvW = pvBox.clientWidth;
    let pvRaf = 0;
    const pvObs = new ResizeObserver(() => {
      if (!pvBox.isConnected) return pvObs.disconnect();
      const w = pvBox.clientWidth;
      if (!w || w === pvW) return;
      pvW = w;
      cancelAnimationFrame(pvRaf);
      pvRaf = requestAnimationFrame(() => pvBox.isConnected && showPreview());
    });
    pvObs.observe(pvBox);
    $('#ask').focus();
    document.querySelectorAll('[data-open]').forEach((el) => (el.onclick = () => mindbase.editor.open(el.dataset.open)));
    $('#go').onclick = () => create(false);
    $('#create-ai').onclick = () => create(true);
    async function create(withAI) {
      const brief = $('#ask').value.trim();
      const name = $('#nm').value.trim() || 'Untitled design';
      let path = `designs/${slug(name)}.design.json`;
      if (files.includes(path)) path = `designs/${slug(name)}-${Date.now().toString(36).slice(-4)}.design.json`;
      const d = R.newDocument(name, preset, layout, brand());
      d.overrides = colors;
      seedSite(d, $('#site-pages').value);
      await mindbase.fs.write(path, JSON.stringify(d, null, 2) + '\n');
      await mindbase.editor.open(path);
      if (withAI) {
        const scope = d.pages?.length ? 'Fill the first page and all listed pages in one save.' : 'Infer destinations for a site or flow. Keep a single-page brief on one page.';
        await toAI(`Use the designer skill to complete ${path}. Brief: ${brief || name}. ${scope}
Root sections are the first page. Additional pages go in pages:[{id,name,layout,sections,comments}]. Preserve selected colors and brand. ${touched ? 'Respect the selected direction.' : 'Choose the best site style and page layouts.'}
Replace starter content and restructure the sections for each task. Check every page before finishing.`, 'Sent the site brief to AI.');
      }
      startScreen();
    }
  }

  // ---------- layout / style drawer (over the left side of the editor) ----------
  // Hover a card to preview it on the canvas, click to apply (undoable), Done or Escape to close.
  function openDrawer(kind) {
    closeDrawer();
    const d = document.createElement('div');
    d.className = 'drawer';
    d.innerHTML = `<div class="dr-head"><b>${kind === 'layout' ? 'Choose a layout' : 'Choose a site style'}</b><span class="grow"></span><button class="mini" id="dr-done">Done</button></div>
      ${kind === 'layout' ? '<label class="dr-opt"><input type="checkbox" id="dr-replace"> Also replace the sections with this layout’s starter sections</label>' : ''}
      <div class="dr-hint">Hover to preview on the page, click to apply. Ctrl+Z undoes.</div><div class="dr-body"></div>`;
    $('.main').appendChild(d);
    const picker = P.mount(d.querySelector('.dr-body'), {
      kind,
      value: kind === 'layout' ? activePage().layout || R.DEFAULT_LAYOUT : S.doc.preset,
      boost: activePage().layout || R.DEFAULT_LAYOUT,
      onHover: (id) => {
        S.preview = id ? { [kind]: id } : null;
        renderCanvas();
      },
      onPick: (id) => {
        S.preview = null;
        change(() => {
          if (kind === 'layout') {
            const replace = $('#dr-replace')?.checked;
            R.applyLayout(activePage(), id, replace);
            if (replace) S.sel = null;
          } else S.doc.preset = id;
        });
      },
    });
    $('#dr-done').onclick = closeDrawer;
    d.addEventListener('keydown', (e) => e.key === 'Escape' && (e.stopPropagation(), closeDrawer()));
    picker.focus();
  }
  // ---------- compare directions: the same page in three contrasting styles, side by side ----------
  // Generating several directions and choosing by eye beats one "safe" pick. Shuffle shows three more; picking one is
  // undoable like any other style change.
  function openDirections(shown = []) {
    closeDrawer();
    closeDirections();
    let ids = D.directions(pageView(), { exclude: shown });
    if (ids.length < 3 && shown.length) (shown = []), (ids = D.directions(pageView()));
    const all = [...shown, ...ids];
    const d = document.createElement('div');
    d.className = 'dirs';
    const card = (id, current) => {
      const p = R.PRESETS[id];
      return `<button class="dir${current ? ' cur' : ''}" data-id="${esc(id)}" title="${current ? 'Keep the current style' : 'Use this style'}"><div class="pv"></div><span class="dir-info"><b>${esc(p.label)}${current ? ' <i>current</i>' : ''}</b><small>${esc(p.note)}</small></span></button>`;
    };
    d.innerHTML = `<div class="dr-head"><b>Compare directions</b><span class="dr-hint">Same content in contrasting styles. Click one to use it (Ctrl+Z undoes).</span><span class="grow"></span><button class="mini" id="dirs-more">Shuffle</button><button class="mini" id="dirs-close">Close</button></div><div class="dirs-grid">${card(S.doc.preset, true)}${ids.map((id) => card(id)).join('')}</div>`;
    $('.main').appendChild(d);
    d.querySelectorAll('.dir').forEach((b) => {
      P.preview(b.querySelector('.pv'), { ...pageView(), preset: b.dataset.id, comments: [] }, { scroll: true });
      b.onclick = () => {
        const id = b.dataset.id;
        closeDirections();
        if (id !== S.doc.preset) change(() => (S.doc.preset = id));
      };
    });
    $('#dirs-more').onclick = () => openDirections(all);
    $('#dirs-close').onclick = closeDirections;
    d.addEventListener('keydown', (e) => e.key === 'Escape' && (e.stopPropagation(), closeDirections()));
    $('#dirs-close').focus();
  }
  function closeDirections() {
    document.querySelector('.dirs')?.remove();
  }

  // ---------- DESIGN.md: the style as tokens and rules for every later UI build in the project ----------
  async function exportDesignMd() {
    const path = await mindbase.ui.prompt({ prompt: 'Write DESIGN.md to (a path inside the project)', value: 'DESIGN.md' });
    if (!path) return;
    const clean = path.replace(/\\/g, '/').replace(/^\/+/, '');
    let old = null;
    try {
      old = await mindbase.fs.read(clean);
    } catch {
      old = null; // no file yet
    }
    if (old != null && !old.includes(D.MARK) && !(await mindbase.ui.confirm(`${clean} already exists and was not written by the Designer. Replace it?`))) return;
    try {
      await mindbase.fs.write(clean, D.markdown(S.doc, { source: S.path }));
      mindbase.ui.notify(`Wrote ${clean}. Link it in your project instructions so every UI build follows this direction.`, 'good');
    } catch (e) {
      mindbase.ui.notify(`Could not write ${clean}: ${e.message}`, 'error');
    }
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
        <button class="ib" id="cmt" title="Comments and design check (C): click anything on the page to pin a note for AI">${icon('comment')}<span class="lbl-txt"> Comments</span><span class="badge" id="cmt-n" hidden></span></button>
        <button class="ib claude" id="ask" title="Ask AI to change this design">${icon('sparkle')}<span class="lbl-txt"> Ask AI</span></button>
        <button class="ib" id="preview" title="Open the exported page in your browser">${icon('browser')}<span class="lbl-txt"> Preview</span></button>
        <button class="ib" id="save" title="Save (Ctrl+S)">${icon('save')}</button>
        <button class="ib primary" id="export" title="Export a standalone HTML page into the project">${icon('export')}<span class="lbl-txt"> Export HTML</span></button>
      </div>
      <nav id="site-tabs" aria-label="Site pages"></nav>
      <div class="main">
        <aside class="side" aria-label="Layers">
          <h4>Page sections</h4>
          <ul class="layers" id="layers"></ul>
          <h4>Add section</h4>
          <div class="lib" id="lib"></div>
        </aside>
        <div class="stage" id="stage"><div class="frame-label" id="flabel"></div><div class="frame" id="frame"></div><div class="pins" id="pins"></div></div>
        <aside class="side right" aria-label="Inspector"><div id="insp"></div></aside>
      </div>
    </div>`;
    const name = $('#name');
    $('#site-tabs').addEventListener('click', e => {
      const draft = document.querySelector('.cm-pop[data-dirty] textarea');
      if (draft) {
        e.stopPropagation();
        draft.focus();
      }
    }, true);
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
    $('#ask').onclick = askAI;
    $('#cmt').onclick = () => setCommentMode(!S.cmode);
    $('#pins').onclick = (e) => {
      const pin = e.target.closest('.pin');
      const c = pin && (activePage().comments || []).find((x) => x.id === pin.dataset.c);
      if (c) openNote(c);
    };
    $('#lib').innerHTML = Object.entries(R.SECTIONS)
      .map(([type, def]) => `<button data-add="${type}" title="Add ${esc(def.label)}">${icon('plus')}<span>${esc(def.label)}</span></button>`)
      .join('');
    $('#lib').onclick = (e) => {
      const b = e.target.closest('[data-add]');
      if (!b) return;
      const sec = R.newSection(b.dataset.add);
      change(() => {
        const i = activePage().sections.findIndex((s) => s.id === S.sel);
        activePage().sections.splice(i >= 0 ? i + 1 : activePage().sections.length, 0, sec);
      });
      select(sec.id, true);
    };
    const frame = $('#frame');
    S.root = frame.attachShadow({ mode: 'open' });
    S.root.addEventListener('click', onCanvasClick);
    S.root.addEventListener('dblclick', onCanvasDblClick);
    S.root.addEventListener('pointermove', (e) => S.cmode && setHover(targetAt(e.target)?.el || null));
    frame.addEventListener('pointerleave', () => setHover(null));
    // pins follow their elements: re-place them when the page reflows (images, fonts, device width)
    S.root.addEventListener('load', schedulePins, true);
    frame.addEventListener('transitionend', schedulePins);
    new ResizeObserver(schedulePins).observe(frame);
    if (document.fonts) document.fonts.addEventListener('loadingdone', schedulePins);
    new ResizeObserver(() => layoutFrame()).observe($('#stage'));
    frame.classList.toggle('cmode', S.cmode);
    $('.main').classList.toggle('commenting', S.cmode);
    $('#cmt').setAttribute('aria-pressed', String(S.cmode));
    renderAll();
  }

  const sitePages = () => [S.doc, ...(S.doc.pages || [])];
  const activePage = () => S.doc.pages?.find(p => p.id === S.pageId) || S.doc;
  const pageLabel = p => p === S.doc ? p.homeLabel || 'Home' : p.name || 'Untitled';
  function pageView(p = activePage()) {
    return { ...S.doc, layout: p.layout || S.doc.layout, sections: p.sections, comments: p.comments };
  }
  function seedSite(doc, input) {
    for (const name of input.split(',').map(s => s.trim()).filter(Boolean)) {
      const match = [
        [/contact|kontakt/i, 'contact'], [/price|pricing|cennik/i, 'pricing'],
        [/shop|sklep|product/i, 'products'], [/about|o nas/i, 'team'],
        [/blog|news/i, 'posts'], [/gallery|portfolio|galeria/i, 'gallery'],
        [/faq/i, 'faq'], [/service|oferta|usług/i, 'features'], [/menu/i, 'menu'],
      ].find(([re]) => re.test(name));
      const body = R.newSection(match?.[1] || 'text');
      body.props.title = name;
      (doc.pages ||= []).push({ id: R.uid(), name, layout: doc.layout, sections: [body, R.newSection('footer')] });
    }
  }
  function switchPage(p) {
    closeNote();
    closeDrawer();
    S.sel = null;
    S.pageId = p === S.doc ? null : p.id;
    S.ignored.clear();
    $('#stage').scrollTop = 0;
    renderAll();
  }
  function renderTabs() {
    const tabs = $('#site-tabs');
    const pages = sitePages();
    const current = activePage();
    tabs.innerHTML = '<button class="mini" id="overview">All pages</button><div class="page-list"></div><button class="mini" id="add-page">+ Page</button><button class="mini" id="rename-page">Rename</button>' +
      (current === S.doc ? '' : '<button class="mini" id="remove-page">Remove</button>');
    for (const page of pages) {
      const b = document.createElement('button');
      b.className = 'mini';
      b.title = b.textContent = pageLabel(page);
      b.setAttribute('aria-pressed', page === current);
      b.onclick = () => switchPage(page);
      tabs.querySelector('.page-list').append(b);
      if (page === current) b.scrollIntoView({block:'nearest',inline:'nearest'});
    }
    $('#add-page').onclick = async () => {
      const names = await mindbase.ui.prompt({ prompt: 'Add pages separated by commas', placeholder: 'About, Pricing, Contact' });
      if (!names?.split(',').some(n => n.trim())) return;
      change(() => seedSite(S.doc, names));
      switchPage(S.doc.pages[pages.length - 1]);
    };
    $('#rename-page').onclick = async () => {
      const name = await mindbase.ui.prompt({ prompt: 'Page name', value: pageLabel(current) });
      if (name?.trim()) change(() => current[current === S.doc ? 'homeLabel' : 'name'] = name.trim());
    };
    if ($('#remove-page')) $('#remove-page').onclick = async () => {
      if (!await mindbase.ui.confirm('Remove ' + pageLabel(current) + ' and its comments?')) return;
      change(() => S.doc.pages = S.doc.pages.filter(p => p !== current));
      switchPage(S.doc);
    };
    $('#overview').onclick = () => {
      closeDrawer();
      closeNote();
      const board = document.createElement('div');
      board.className = 'dirs site-board';
      board.innerHTML = '<div class="dr-head"><b>All pages</b><span class="grow"></span><button class="mini">Close</button></div><div class="dirs-grid"></div>';
      $('.dz').append(board);
      board.querySelector('button').focus();
      board.querySelector('button').onclick = () => board.remove();
      for (const page of pages) {
        const card = document.createElement('button');
        card.className = 'dir';
        card.innerHTML = '<span class="dir-info"></span><div class="pv"></div>';
        card.firstChild.textContent = pageLabel(page);
        card.onclick = () => { board.remove(); switchPage(page); };
        board.lastChild.append(card);
      }
      Array.from(board.lastChild.children).forEach((card, i) => P.preview(card.lastChild, pageView(pages[i]), { scroll: true }));
    };
  }
  function renderAll() {
    renderTabs();
    renderLayers();
    renderCanvas();
    renderInspector();
    $('#undo').disabled = !S.past.length;
    $('#redo').disabled = !S.future.length;
    commentBadge();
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
    const doc = S.preview ? { ...pageView(), ...(S.preview.layout ? { layout: S.preview.layout } : {}), ...(S.preview.style ? { preset: S.preview.style } : {}) } : pageView();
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
      :host(.cmode) *{cursor:crosshair!important}
      :host(.cmode) [data-sid]:hover{outline-color:rgba(217,119,87,.5)}
      .dz-cmt-hover{outline:2px dashed #d97757!important;outline-offset:2px}
      .dz-flash{animation:dzflash 1.4s ease-out}
      @keyframes dzflash{0%,45%{outline:3px solid #d97757;outline-offset:3px}100%{outline:3px solid rgba(217,119,87,0);outline-offset:3px}}
    </style>${R.html(doc, { editable: true, img })}`;
    hoverEl = null;
    for (const el of S.root.querySelectorAll('[data-sid]')) {
      const s = activePage().sections.find((x) => x.id === el.dataset.sid);
      el.dataset.label = R.SECTIONS[s?.type]?.label || s?.type || '';
      if (el.dataset.sid === S.sel) el.classList.add('dz-sel');
    }
    if (!activePage().sections.length) S.root.innerHTML += '<div style="padding:120px 20px;text-align:center;font:14px Segoe UI,sans-serif;color:#888">Empty page. Add a section from the left.</div>';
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
    schedulePins();
    // the frame animates its width (0.2s): place the pins again once it has settled
    clearTimeout(S.pinTimer);
    S.pinTimer = setTimeout(schedulePins, 260);
  }
  function onCanvasClick(e) {
    if (S.cmode) {
      e.preventDefault();
      return openNote(null, targetAt(e.target) || { section: '', path: '', el: null });
    }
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
    const s = activePage().sections.find((x) => x.id === sid);
    return s ? s.props : null;
  }
  function onCanvasDblClick(e) {
    if (S.cmode) return;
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
    ul.innerHTML = activePage().sections
      .map((s, i) => {
        const def = R.SECTIONS[s.type] || { label: s.type };
        const d = s.props.title || s.props.brand || s.props.label || s.props.text || '';
        return `<li class="layer ${s.id === S.sel ? 'sel' : ''}" data-id="${s.id}" draggable="true"><span class="t">${esc(def.label)}</span><span class="d">${esc(String(d).slice(0, 40))}</span><span class="acts">
          <button data-act="up" title="Move up" ${i === 0 ? 'disabled' : ''}>${icon('up')}</button><button data-act="down" title="Move down" ${i === activePage().sections.length - 1 ? 'disabled' : ''}>${icon('down')}</button><button data-act="dup" title="Duplicate">${icon('copy')}</button><button data-act="del" title="Delete">${icon('trash')}</button></span></li>`;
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
        const list = activePage().sections;
        const from = list.findIndex((s) => s.id === dragId);
        const [x] = list.splice(from, 1);
        list.splice(list.findIndex((s) => s.id === to), 0, x);
      });
    };
  }
  function sectionAction(id, act) {
    const list = activePage().sections;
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
    if (S.cmode) return commentsPanel(box);
    const s = activePage().sections.find((x) => x.id === S.sel);
    if (!s) return pageInspector(box);
    const def = R.SECTIONS[s.type];
    if (!def) {
      box.innerHTML = `<h4>${esc(s.type)}</h4><div class="insp hint">Unknown section type. Edit it as text.</div>`;
      return;
    }
    box.innerHTML = `<h4><span class="grow">${esc(def.label)}</span><button class="ib" id="desel" title="Page style">${icon('page')}</button></h4>
      <div class="insp">${def.fields.map((f) => fieldHtml(f, s.props[f.key], f.key)).join('')}
      <div class="toolrow"><button class="mini" data-sact="up">Move up</button><button class="mini" data-sact="down">Move down</button><button class="mini" data-sact="dup">Duplicate</button><button class="mini" data-sact="cmt">Comment…</button><button class="mini danger" data-sact="del">Delete</button></div>
      <div class="hint">Tip: double-click text on the page to edit it in place. Click an image of the selected section to choose another. Press C to comment on any element for AI.</div></div>`;
    $('#desel').onclick = () => select(null);
    box.querySelectorAll('[data-sact]').forEach((b) => (b.onclick = () => (b.dataset.sact === 'cmt' ? openNote(null, { section: s.id, path: '', el: S.root.querySelector(`[data-sid="${CSS.escape(s.id)}"]`) }) : sectionAction(s.id, b.dataset.sact))));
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
    const L = R.layoutOf(pageView());
    const cur = (kind, id, x) => `<button class="pk-card cur" data-browse="${kind}" title="Browse ${kind}s">${kind === 'layout' ? `<span class="pk-wire">${P.wire(id)}</span>` : `<span class="pk-sw">${P.specimen(id)}</span>`}<span class="pk-info"><span class="pk-name"><b>${esc(x.label)}</b></span><small>${esc(x.note)}</small></span></button>`;
    const B = R.brandOf(S.doc);
    const mark = B.logo ? `<img src="${esc(img(B.logo))}" alt="">` : `<span class="mono" style="background:${esc(t.colors.accent)};color:${esc(t.colors.accentInk)};font-family:${esc(t.fonts.display)}">${esc(B.initials)}</span>`;
    box.innerHTML = `<h4>Page</h4><div class="insp">
      <div class="fld"><span>Brand · used in the logo, menu, footer, page title and anywhere text says {brand}</span>
        <div class="brandrow"><button class="brandmark" id="logo" title="Choose a logo image">${mark}</button><input class="mb-input" data-b="name" value="${esc(B.name)}" placeholder="Brand or app name"></div>
        <div class="toolrow"><button class="mini" id="logo2">${B.logo ? 'Change logo…' : 'Choose logo image…'}</button>${B.logo ? '<button class="mini" id="logo-x">Use monogram</button>' : ''}</div><div class="toolrow"><select data-b="show" class="mb-input" aria-label="Show">${[['both', 'Logo + name'], ['logo', 'Logo only'], ['name', 'Name only']].map(([v, l]) => `<option value="${v}" ${B.show === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      </div>
      <div class="fld"><span>Layout · how the page is built</span>${cur('layout', L.id, L)}<button class="mini" data-browse="layout">Browse ${Object.keys(R.LAYOUTS).length} layouts…</button></div>
      <div class="fld"><span>Site style · typography, shapes and effects</span>${cur('style', t.id, t)}<button class="mini" data-browse="style">Browse ${Object.keys(R.PRESETS).length} styles…</button>${t.ai ? `<div class="ai-note"><b>AI look.</b> ${esc(t.ai)}</div>` : ''}<button class="mini" id="dirs" title="See this page in three contrasting styles side by side and pick one">Compare 3 directions…</button></div>
      <div class="fld"><span>Color palette · all pages</span><div id="site-palette"></div></div>
      <label class="fld"><span>Accent color</span><input type="color" data-o="accent" value="${esc(t.colors.accent)}"></label>
      <label class="fld"><span>Background</span><input type="color" data-o="bg" value="${esc(t.colors.bg)}"></label>
      <label class="fld"><span>Text</span><input type="color" data-o="ink" value="${esc(t.colors.ink)}"></label>
      <label class="fld"><span>Corner radius (px)</span><input type="number" min="0" max="40" data-o="radius" value="${esc(o.radius ?? '')}" placeholder="${t.radius}"></label>
      <label class="fld"><span>Spacing</span><select data-o="density">${[['compact', 'Compact'], ['regular', 'Regular'], ['airy', 'Airy']].map(([v, l]) => `<option value="${v}" ${t.density === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <div class="toolrow"><button class="mini" id="reset">Reset style overrides</button></div>
      <div class="fld"><span>Direction for the whole project</span><button class="mini" id="dmd" title="Write this style as DESIGN.md: colours, type scale, spacing, radii, motion and do/don't rules that every later UI build follows">Export DESIGN.md…</button></div>
      <div class="hint">Select a section on the page or in the list to edit its content. Fonts load from Google Fonts in the exported page, with system fallbacks offline.</div>
    </div>`;
    box.querySelectorAll('[data-browse]').forEach((b) => (b.onclick = () => openDrawer(b.dataset.browse)));
    const setColors = next => change(() => Object.assign(S.doc.overrides, next));
    mountPalette($('#site-palette'), o, setColors);
    $('#dirs').onclick = () => openDirections();
    $('#dmd').onclick = exportDesignMd;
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
            if (el.type === "color") mountPalette($("#site-palette"), S.doc.overrides, setColors);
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
    const board = document.querySelector('.site-board');
    if (board) {
      if (e.key === 'Escape') board.remove();
      return;
    }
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
    else if (e.key === 'Escape' && !inField && S.cmode) setCommentMode(false);
    else if (e.key === 'Escape' && !inField && S.sel) select(null);
    else if (e.key.toLowerCase() === 'c' && !mod && !e.altKey && !inField && !document.querySelector('.cm-pop')) setCommentMode(!S.cmode);
    else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && !inField && S.sel) {
      e.preventDefault();
      sectionAction(S.sel, e.key === 'ArrowUp' ? 'up' : 'down');
    }
  });

  // ---------- comments ----------
  // A comment is a note pinned to one element of the page, kept in the design file so AI reads it there:
  //   { id, section, path, quote, text, status: 'open' | 'resolved', reply, by: 'check' (from the design check), rule, at }
  // section is a section id, '__brand' for the page brand or '' for the whole page; path is the prop path inside the
  // section ('title', 'items.2.text', 'image'), '' for the whole section. quote is the element's text when the comment
  // was written, so AI can still find it if the path moved. AI resolves a comment and writes a one-line reply.
  const comments = () => activePage().comments || [];
  const openComments = () => comments().filter((c) => c.status !== 'resolved');
  let hoverEl = null;
  function setHover(el) {
    if (hoverEl === el) return;
    hoverEl?.classList.remove('dz-cmt-hover');
    hoverEl = el;
    el?.classList.add('dz-cmt-hover');
  }
  // the element under the pointer: a text or image field, else its section
  function targetAt(node) {
    if (!node || !node.closest) return null;
    const el = node.closest('[data-edit],[data-img]');
    if (el) {
      const [section, path] = (el.dataset.edit || el.dataset.img).split(/:(.*)/s);
      return { el, section, path };
    }
    const sec = node.closest('[data-sid]');
    return sec ? { el: sec, section: sec.dataset.sid, path: '' } : null;
  }
  function elementFor(c) {
    if (!S.root) return null;
    if (!c.section) return null;
    const ref = CSS.escape(`${c.section}:${c.path}`);
    let el = c.path ? S.root.querySelector(`[data-edit="${ref}"],[data-img="${ref}"]`) : null;
    if (!el && c.section !== '__brand') el = S.root.querySelector(`[data-sid="${CSS.escape(c.section)}"]`);
    // hidden elements (a closed FAQ answer) take their section's place
    if (el && !el.getClientRects().length) el = el.closest('[data-sid]') || null;
    return el;
  }
  function fieldLabel(def, path) {
    const [key, idx, sub] = path.split('.');
    const f = def?.fields.find((x) => x.key === key);
    if (!f) return path;
    if (idx == null) return f.label;
    const n = Number(idx) + 1;
    const sf = sub && f.sub?.find((x) => x.key === sub);
    return `${f.label.replace(/ \(.*\)$/, '')} ${n}${sf ? ` › ${sf.label.replace(/ \(.*\)$/, '')}` : ''}`;
  }
  // "Hero › Headline", "Features › Items 2 › Text", "Brand › Logo", "Whole page"
  function where(c) {
    if (!c.section) return 'Whole page';
    if (c.section === '__brand') return c.path === 'logo' ? 'Brand › Logo' : 'Brand › Name';
    const s = activePage().sections.find((x) => x.id === c.section);
    if (!s) return 'Removed section';
    const def = R.SECTIONS[s.type];
    return c.path ? `${def?.label || s.type} › ${fieldLabel(def, c.path)}` : def?.label || s.type;
  }
  function quoteOf(section, path) {
    const brand = R.brandOf(S.doc);
    if (section === '__brand') return path === 'logo' ? brand.logo || '(monogram)' : brand.name;
    const s = activePage().sections.find((x) => x.id === section);
    if (!s) return '';
    let v = path ? R.getPath(s.props, path) : s.props.title || s.props.text || s.props.name || '';
    if (Array.isArray(v)) v = v.filter((x) => typeof x === 'string').join(', ');
    if (/(^|\.)(image|src)$/.test(path)) return v ? String(v) : '(empty image)';
    return typeof v === 'string' ? R.fillBrand(v, brand.name).replace(/\s+/g, ' ').trim().slice(0, 160) : '';
  }

  function setCommentMode(on) {
    closeNote();
    S.cmode = !!on;
    if (!on) setHover(null);
    $('#frame')?.classList.toggle('cmode', S.cmode);
    $('#cmt')?.setAttribute('aria-pressed', String(S.cmode));
    $('.main')?.classList.toggle('commenting', S.cmode);
    renderInspector();
    if (S.cmode && !S.cmodeTold) {
      S.cmodeTold = true;
      mindbase.ui.notify('Comment mode: click any text, image or section to pin a note. Esc leaves it.', 'info');
    }
  }
  function commentBadge() {
    const n = openComments().length;
    const b = $('#cmt-n');
    if (!b) return;
    b.hidden = !n;
    b.textContent = String(n);
  }

  let pinRaf = 0;
  function schedulePins() {
    cancelAnimationFrame(pinRaf);
    pinRaf = requestAnimationFrame(placePins);
  }
  // Pins live in the stage, outside the zoomed frame, at the element's on-screen corner (bounding rects already include
  // the zoom). Stacked comments on one element sit side by side.
  function placePins() {
    const box = $('#pins');
    const stage = $('#stage');
    const frame = $('#frame');
    if (!box || !stage || !frame || !S.doc) return;
    const sr = stage.getBoundingClientRect();
    const fr = frame.getBoundingClientRect();
    const stack = new Map();
    const out = [];
    comments().forEach((c, i) => {
      const el = elementFor(c);
      if (c.section && !el) return; // its element and section are gone; the list still shows it
      const n = stack.get(el || frame) || 0;
      stack.set(el || frame, n + 1);
      let x;
      let y;
      if (!el) {
        x = fr.left - 13 + n * 22;
        y = fr.top - 13;
      } else {
        const whole = !c.path && el.hasAttribute('data-sid');
        // headings wrap their words in .ht: pin the end of the text, not the edge of a wide block
        const r = (whole ? el : el.querySelector(':scope > .ht') || el).getBoundingClientRect();
        x = Math.min(whole ? r.right - 30 : r.right - 4, fr.right - 14) - n * 22;
        y = whole ? r.top + 8 : r.top - 12;
      }
      const tip = `${i + 1}. ${where(c)}: ${c.text}${c.reply ? `\nAI: ${c.reply}` : ''}`;
      out.push(`<button class="pin${c.status === 'resolved' ? ' done' : ''}${c.by === 'check' ? ' auto' : ''}" data-c="${esc(c.id)}" style="left:${Math.round(x - sr.left + stage.scrollLeft)}px;top:${Math.round(y - sr.top + stage.scrollTop)}px" title="${esc(tip)}">${i + 1}</button>`);
    });
    box.innerHTML = out.join('');
  }
  function flash(c) {
    const el = elementFor(c);
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.remove('dz-flash');
    void el.offsetWidth;
    el.classList.add('dz-flash');
    setTimeout(() => el.classList.remove('dz-flash'), 1500);
  }

  // The note popover: write a new comment on an element, or edit, resolve, reopen or delete one.
  function closeNote() {
    document.querySelector('.cm-pop')?.remove();
  }
  function openNote(c, target) {
    const pop = document.querySelector('.cm-pop');
    if (pop && pop.dataset.dirty) return pop.querySelector('textarea').focus(); // don't drop a half-written note
    closeNote();
    const t = c ? { section: c.section, path: c.path } : target || { section: '', path: '' };
    const el = c ? elementFor(c) : target?.el;
    const draft = { section: t.section || '', path: t.path || '' };
    const quote = c ? c.quote : quoteOf(draft.section, draft.path);
    const d = document.createElement('div');
    d.className = 'cm-pop';
    d.setAttribute('role', 'dialog');
    d.innerHTML = `<div class="cm-head"><b>${esc(where(c || draft))}</b>${c ? `<span class="cm-st ${c.status === 'resolved' ? 'done' : ''}">${c.status === 'resolved' ? 'resolved' : 'open'}</span>` : ''}<span class="grow"></span><button class="ib" data-x title="Close (Esc)">${icon('close')}</button></div>
      ${quote ? `<div class="cm-quote">${esc(quote)}</div>` : ''}
      ${c?.reply ? `<div class="cm-reply"><b>AI</b> ${esc(c.reply)}</div>` : ''}
      <textarea rows="3" placeholder="What should change here? e.g. “too generic: say we roast in Kraków”, “make this shorter”, “use a photo of the team”">${esc(c ? c.text : '')}</textarea>
      <div class="cm-acts">${c ? `<button class="mini danger" data-del>Delete</button><button class="mini" data-res>${c.status === 'resolved' ? 'Reopen' : 'Resolve'}</button>` : ''}<span class="grow"></span><button class="mini" data-x>Cancel</button><button class="mini primary" data-ok>${c ? 'Save' : 'Comment'}</button></div>
      <div class="hint">Ctrl+Enter saves · Esc closes${c ? '' : ' · AI gets every open comment at once'}</div>`;
    document.body.appendChild(d);
    // under the element, or above it when there is no room, kept inside the window
    const r = el ? el.getBoundingClientRect() : $('#stage').getBoundingClientRect();
    const w = d.offsetWidth;
    const h = d.offsetHeight;
    let top = el ? r.bottom + 8 : r.top + 40;
    if (top + h > innerHeight - 8) top = Math.max(8, (el ? r.top : innerHeight) - h - 8);
    d.style.left = `${Math.max(8, Math.min((el ? r.left : r.left + 40), innerWidth - w - 8))}px`;
    d.style.top = `${Math.max(8, top)}px`;
    const ta = d.querySelector('textarea');
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
    ta.addEventListener('input', () => (ta.value.trim() && ta.value !== (c?.text || '') ? (d.dataset.dirty = '1') : delete d.dataset.dirty));
    const ok = () => {
      const text = ta.value.trim();
      if (!text || (c && c.text === text)) return closeNote();
      closeNote();
      change(() => {
        if (c) {
          const x = comments().find((y) => y.id === c.id);
          if (x && x.text !== text) Object.assign(x, { text, status: 'open' });
        } else activePage().comments = [...comments(), { id: R.uid(), ...draft, quote, text, status: 'open', at: new Date().toISOString() }];
      });
    };
    d.querySelectorAll('[data-x]').forEach((b) => (b.onclick = closeNote));
    d.querySelector('[data-ok]').onclick = ok;
    if (c) {
      d.querySelector('[data-del]').onclick = () => (closeNote(), change(() => (activePage().comments = comments().filter((y) => y.id !== c.id))));
      d.querySelector('[data-res]').onclick = () => {
        closeNote();
        change(() => {
          const x = comments().find((y) => y.id === c.id);
          if (x) x.status = x.status === 'resolved' ? 'open' : 'resolved';
        });
      };
    }
    d.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') closeNote();
      else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) (e.preventDefault(), ok());
    });
  }

  // The right panel in comment mode: the comments, then the design check's findings that are not pinned yet.
  function commentsPanel(box) {
    const list = comments();
    const open = openComments();
    const pinned = new Set(open.filter((c) => c.rule).map((c) => `${c.rule}|${c.section}|${c.path}`));
    const findings = window.DesignerReview ? window.DesignerReview.check(pageView()).filter((f) => !pinned.has(f.key) && !S.ignored.has(f.key)) : [];
    const SEV = window.DesignerReview?.SEVERITY || {};
    const item = (c, i) => `<div class="cm-item ${c.status === 'resolved' ? 'done' : ''}" data-c="${esc(c.id)}">
        <div class="cm-ih"><span class="pin static${c.status === 'resolved' ? ' done' : ''}${c.by === 'check' ? ' auto' : ''}">${i + 1}</span><b>${esc(where(c))}</b><span class="grow"></span>${c.status === 'resolved' ? `<span class="cm-st done">${icon('check')} resolved</span>` : ''}</div>
        ${c.quote ? `<div class="cm-quote">${esc(c.quote)}</div>` : ''}
        <div class="cm-text">${esc(c.text)}</div>
        ${c.reply ? `<div class="cm-reply"><b>AI</b> ${esc(c.reply)}</div>` : ''}
        ${c.section && !elementFor(c) ? '<div class="hint">No longer on the page.</div>' : ''}
        <div class="toolrow"><button class="mini" data-cact="edit">Edit</button><button class="mini" data-cact="res">${c.status === 'resolved' ? 'Reopen' : 'Resolve'}</button><button class="mini danger" data-cact="del">Delete</button></div>
      </div>`;
    const done = list.length - open.length;
    box.innerHTML = `<h4><span class="grow">Comments</span><button class="ib" id="cm-close" title="Back to the inspector (Esc)">${icon('close')}</button></h4>
      <div class="insp">
        <div class="hint">Click any text, image or section on the page to pin a note to it. AI gets all open notes at once, fixes each one and answers on its pin.</div>
        ${list.length ? `<div class="cm-list">${list.map(item).join('')}</div>` : '<div class="cm-empty">No comments yet.</div>'}
        <div class="toolrow"><button class="mini primary" id="cm-send" ${open.length ? '' : 'disabled'}>${icon('sparkle')} Send ${open.length || ''} ${open.length === 1 ? 'comment' : 'comments'} to AI</button>${done ? `<button class="mini" id="cm-clear">Clear ${done} resolved</button>` : ''}</div>
      </div>
      <h4><span class="grow">Design check</span><small class="ck-n">${findings.length || ''}</small></h4>
      <div class="insp">
        <div class="hint">Things that make pages look AI-made or unfinished: sample copy, stock phrases, invented numbers, emoji, template chrome, stock layouts and palettes. Pin the ones you agree with; AI fixes them with your comments.</div>
        ${findings.length ? `<div class="ck-list">${findings.map((f, i) => `<div class="ck sev-${f.severity}" data-f="${i}"><div class="cm-ih"><span class="sev">${esc(SEV[f.severity] || f.severity)}</span><b>${esc(where(f))}</b></div><div class="cm-text">${esc(f.message)}</div><div class="toolrow"><button class="mini" data-fact="pin">Pin as comment</button><button class="mini" data-fact="ign">Ignore</button></div></div>`).join('')}</div>
        <div class="toolrow"><button class="mini" id="ck-all">Pin all ${findings.length}</button></div>` : '<div class="cm-empty">Nothing to flag.</div>'}
      </div>`;
    $('#cm-close').onclick = () => setCommentMode(false);
    box.querySelectorAll('.cm-item').forEach((it) => {
      const c = list.find((x) => x.id === it.dataset.c);
      it.onclick = (e) => {
        const act = e.target.closest('[data-cact]')?.dataset.cact;
        if (act === 'edit') return openNote(c);
        if (act === 'del') return change(() => (activePage().comments = comments().filter((y) => y.id !== c.id)));
        if (act === 'res') return change(() => (c.status = c.status === 'resolved' ? 'open' : 'resolved'));
        flash(c);
      };
    });
    const pin = (fs) =>
      change(() => {
        const at = new Date().toISOString();
        activePage().comments = [...comments(), ...fs.map((f) => ({ id: R.uid(), section: f.section, path: f.path, quote: quoteOf(f.section, f.path), text: f.message, status: 'open', by: 'check', rule: f.rule, at }))];
      });
    box.querySelectorAll('.ck').forEach((it) => {
      const f = findings[Number(it.dataset.f)];
      it.onclick = (e) => {
        const act = e.target.closest('[data-fact]')?.dataset.fact;
        if (act === 'pin') return pin([f]);
        if (act === 'ign') return S.ignored.add(f.key), renderInspector();
        flash(f);
      };
    });
    if ($('#ck-all')) $('#ck-all').onclick = () => pin(findings);
    $('#cm-send').onclick = sendComments;
    if ($('#cm-clear')) $('#cm-clear').onclick = () => change(() => (activePage().comments = openComments()));
  }

  // ---------- save, export, AI ----------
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
  const exportPath = () => D.exportPathOf(S.doc, S.path);
  async function writeExport(path) {
    await mindbase.fs.write(path, D.exportHtml(S.doc, path, S.path));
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
  async function askAI() {
    const sel = activePage().sections.find((s) => s.id === S.sel);
    const what = await mindbase.ui.prompt({ prompt: sel ? `What should AI change in the ${R.SECTIONS[sel.type]?.label || sel.type} section?` : 'What should AI change in this design?', placeholder: 'e.g. write real copy for our product, make it feel more premium, add a pricing section' });
    if (!what) return;
    if (S.dirty) await save();
    const text = `Edit the Mindbase Designer file ${S.path}${sel ? ` (focus on the section with id "${sel.id}", type ${sel.type})` : ''}.
Request: ${what}

Rules: ${formatRules()}
${COPY_RULES}
The Designer reloads the file automatically when you save it.`;
    await toAI(text, 'Sent to AI. The design reloads when AI saves the file.');
  }

  // What every request to AI repeats: the file format, and how to write a page that does not look AI-made.
  function formatRules() {
    const types = Object.entries(R.SECTIONS)
      .map(([k, d]) => `${k} (${d.fields.map((f) => f.key + (f.type === 'items' ? `[${f.sub.map((x) => x.key).join(',')}]` : f.type === 'list' ? '[]' : '')).join(', ')})`)
      .join('; ');
    return `keep it valid JSON in the same format: { name, brand { name, logo, show }, layout, preset, overrides { accent, bg, ink, radius, density: compact|regular|airy }, sections: [{ id, type, props }], comments: [{ id, section, path, quote, text, status, reply }] }. Root sections are the first page (homeLabel). Optional pages:[{id,name,layout,sections,comments}] are additional pages sharing root brand, preset and overrides. Active page: ${activePage() === S.doc ? "root" : activePage().id}. For a site request build all requested pages in one save. Current layout: ${R.layoutOf(pageView()).id}; current style: ${S.doc.preset}. Layouts: ${Object.keys(R.LAYOUTS).join('|')}. Styles: ${Object.keys(R.PRESETS).join('|')}. The designer skill's CATALOG.md describes every layout and style. For a broad redesign, actively rethink hierarchy, layout, section mix, typography and palette. Make substantive structural changes where useful. Respect explicit constraints and keep targeted edits local. Section types and their props: ${types}. Preserve ids for retained sections and all comment targets, give new sections a short random id. Images are project-relative paths or https URLs (empty = placeholder). Keep the "comments" array; change a comment only to resolve it.`;
  }
  const COPY_RULES = `Write specific, credible copy for this project (read PROJECT.md and search the memory first): real nouns, places, numbers and outcomes. Avoid what makes pages look AI-made: stock phrases (unlock, seamless, elevate, revolutionize, next-level, cutting-edge…), emoji as icons, invented round numbers (10,000+, 99.9%), a small label above every heading, "A · B · C" strings, generic buttons (Get started, Learn more), the same sentence twice, and the stock skeleton hero → logo strip → three cards → call to action. If the designer skill is available, follow it, including its "Avoid the AI look" checklist.`;
  async function toAI(text, note) {
    try {
      await mindbase.chat.send(text, { newChat: false });
      mindbase.ui.notify(note, 'info');
    } catch (e) {
      mindbase.ui.notify(e.message, 'error');
    }
  }
  // All open comments in one request. AI edits the file, marks each comment resolved with a one-line reply (or
  // leaves it open and says why), and the Designer reloads and shows the replies on the pins.
  async function sendComments() {
    const open = openComments();
    if (!open.length) return;
    if (S.dirty) await save();
    const list = open
      .map((c) => {
        const loc = !c.section ? 'the whole page' : c.section === '__brand' ? `the page brand (brand.${c.path || 'name'})` : `section id "${c.section}"${c.path ? `, prop "${c.path}"` : ' (the whole section)'}`;
        return `- [${c.id}] ${where(c)}: ${loc}${c.quote ? `; it now says: "${c.quote}"` : ''}\n  ${c.by === 'check' ? 'Design check' : 'Comment'}: ${c.text}`;
      })
      .join('\n');
    const text = `Apply the review comments in the Mindbase Designer file ${S.path}. Each one is pinned to an element of the page and is also in the file's "comments" array.

${list}

How to work:
1. Read the file. A comment points to a section by id and to a prop path inside its props ("items.1.title" is the second item's title).
2. Make the change each comment asks for. Touch nearby content only when the comment needs it (a shorter headline may need a shorter lead); leave the rest as it is.
3. In "comments", give every comment you handled "status": "resolved" and a "reply" of one short sentence saying what you changed. If you can't or shouldn't do it, keep "status": "open" and say why in "reply". Don't delete comments or change their ids.
4. Rules: ${formatRules()}
5. ${COPY_RULES}
Save the file once at the end. The Designer reloads it and shows your replies on the pins.`;
    await toAI(text, `Sent ${open.length} comment${open.length > 1 ? 's' : ''} to AI. Replies appear on the pins when AI saves the file.`);
  }
})();
