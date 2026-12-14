// Designer picker: find the right layout or style fast. Shared by the side bar view, the start screen and the
// editor's style drawer. Search understands English and Polish ("kawiarnia", "ciemny techniczny", "bardzo prosty"),
// filters by complexity, tone, mood and use, and recommends layout + style pairs for a description.
(function () {
  'use strict';
  const R = window.DesignerRender;
  const esc = R.esc;

  // ---------- search vocabulary ----------
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l');
  const STOP = new Set('bardzo strona strone stronka stronki witryna dla na do od za ze we moja moj moje mojej nasza nasz jak taki jakis cos the and for with of my our site page website web make want need some very'.split(' '));
  const tokens = (s) => norm(s).split(/[^a-z0-9+]+/).filter((w) => (w.length > 1 || /\d/.test(w)) && !STOP.has(w));
  const stem = (w) => (w.length > 5 ? w.slice(0, Math.max(4, w.length - 2)) : w);

  // query word -> terms used in the catalogues. Keys are normalised (no diacritics). L1..L5 boost a complexity level.
  const SYN = {
    // Polish: what you are making
    kawiarnia: 'cafe coffee warm cozy', kawa: 'coffee cafe', piekarnia: 'bakery cafe', cukiernia: 'bakery pastel',
    restauracja: 'restaurant food menu bistro', knajpa: 'restaurant bar', jedzenie: 'food restaurant', menu: 'menu restaurant',
    bar: 'bar nightlife cocktail', pub: 'bar brewery', hotel: 'hotel travel', pensjonat: 'hotel', nocleg: 'hotel travel',
    sklep: 'shop ecommerce store', zakupy: 'shop ecommerce', moda: 'fashion', odziez: 'fashion shop', ubrania: 'fashion shop',
    uroda: 'beauty', kosmetyki: 'beauty skincare', fryzjer: 'beauty salon local', salon: 'beauty local',
    prawnik: 'legal law lawyer', kancelaria: 'legal law lawyer', adwokat: 'legal', prawo: 'legal law',
    lekarz: 'medical clinic health', klinika: 'clinic medical', przychodnia: 'clinic medical', dentysta: 'dental medical', zdrowie: 'health medical wellness',
    firma: 'corporate business b2b', biznes: 'business corporate', korporacja: 'corporate enterprise', konsulting: 'consulting', doradztwo: 'consulting',
    startup: 'startup saas', aplikacja: 'app', apka: 'app', oprogramowanie: 'saas software', produkt: 'product saas',
    sztuczna: 'ai', inteligencja: 'ai', programista: 'developer devtool', deweloper: 'developer devtool', kod: 'code developer',
    dokumentacja: 'docs documentation', instrukcja: 'docs guide',
    interfejs: 'gui interface app', gui: 'gui interface app', program: 'gui app desktop software', okienko: 'gui window app', ustawienia: 'settings gui', opcje: 'settings options gui',
    telefon: 'mobile phone', mobilna: 'mobile app', mobilny: 'mobile', komorka: 'mobile phone', tablet: 'tablet mobile', ipad: 'tablet',
    trojwymiarowy: '3d', trojwymiar: '3d', model: '3d model', obrot: '3d rotate', obracanie: '3d rotate', karuzela: 'carousel coverflow', glebia: 'depth 3d', przewijanie: 'scroll', scroll: 'scroll',
    czat: 'chat', komunikator: 'chat messenger', poczta: 'mail inbox', skrzynka: 'inbox mail', zadania: 'kanban tasks', odtwarzacz: 'player music media', wykres: 'chart analytics', wykresy: 'charts analytics', logowanie: 'login sign-in', telewizor: 'tv', tv: 'tv streaming',
    fotograf: 'photography', fotografia: 'photography', zdjecia: 'photography gallery', galeria: 'gallery',
    architekt: 'architecture', architektura: 'architecture', wnetrza: 'interior', budowa: 'construction',
    artykul: 'article blog', wpis: 'blog', gazeta: 'newspaper news', wiadomosci: 'news', magazyn: 'magazine',
    zyciorys: 'resume cv', osobista: 'personal', osobisty: 'personal', prywatna: 'personal', mnie: 'personal about',
    wizytowka: 'bizcard card contact personal', kontakt: 'contact',
    wydarzenie: 'event', konferencja: 'conference event', festiwal: 'festival event', koncert: 'concert music event', impreza: 'party event',
    slub: 'wedding', wesele: 'wedding', kurs: 'course', szkolenie: 'course workshop', nauka: 'education learning', edukacja: 'education', szkola: 'school education',
    dzieci: 'kids', dziecko: 'kids', przedszkole: 'kids school', rodzina: 'family',
    fundacja: 'nonprofit charity', charytatywna: 'charity nonprofit', zbiorka: 'campaign charity', kampania: 'campaign', petycja: 'campaign petition',
    gra: 'gaming game', gry: 'gaming', muzyka: 'music', zespol: 'band music', muzyk: 'music', dj: 'music club',
    silownia: 'gym fitness sport', trener: 'fitness coaching', bieganie: 'running sport',
    podroze: 'travel', turystyka: 'travel tourism', gory: 'outdoors', nieruchomosci: 'realestate',
    finanse: 'finance fintech', bank: 'bank finance', krypto: 'crypto', ksiegowosc: 'accounting finance',
    ekologia: 'eco climate', eko: 'eco organic', natura: 'natural organic', ogrod: 'garden botanical', kwiaciarnia: 'florist',
    rekodzielo: 'craft handmade', recznie: 'handmade', ceramika: 'ceramics craft', ksiazka: 'book', autor: 'author book', pisarz: 'writer',
    muzeum: 'museum', sztuka: 'art', artysta: 'artist', kino: 'film', film: 'film',
    gabinet: 'clinic wellness', spa: 'spa wellness', joga: 'wellness yoga',
    // Polish: moods and look
    prosty: 'simple minimal L1 L2', prosta: 'simple minimal L1 L2', proste: 'simple minimal L1 L2', minimalistyczny: 'minimal', minimalizm: 'minimal',
    najprostszy: 'raw plain bare L1', surowy: 'raw brutalist', golym: 'raw unstyled', brzydki: 'ugly naive', glupi: 'naive L1',
    zaawansowany: 'L5 animated', zaawansowana: 'L5 animated', zlozony: 'L5', efektowny: 'L5 animated bold',
    elegancki: 'elegant', elegancka: 'elegant', luksusowy: 'luxury premium', luksus: 'luxury', ekskluzywny: 'luxury exclusive',
    nowoczesny: 'modern', nowoczesna: 'modern', ciemny: 'dark', ciemna: 'dark', ciemne: 'dark', noc: 'night dark',
    jasny: 'light', jasna: 'light', bialy: 'white light', kolorowy: 'colorful', kolorowa: 'colorful',
    zabawny: 'playful fun', zabawna: 'playful fun', wesoly: 'playful friendly', przyjazny: 'friendly',
    powazny: 'serious', powazna: 'serious', profesjonalny: 'professional', zaufanie: 'trustworthy',
    stary: 'vintage retro', klasyczny: 'classic', futurystyczny: 'futuristic', kosmiczny: 'scifi futuristic', techniczny: 'technical',
    cieply: 'warm', ciepla: 'warm', przytulny: 'cozy warm', spokojny: 'calm', delikatny: 'soft gentle', miekki: 'soft',
    odwazny: 'bold', krzykliwy: 'loud bold', glosny: 'loud', szklo: 'glass glassmorphism', szklany: 'glass',
    animacje: 'animated motion L5', animowany: 'animated', ruch: 'animated motion', odreczny: 'handdrawn sketch', reczny: 'handdrawn',
    pastelowy: 'pastel', neonowy: 'neon', zloty: 'gold', zloto: 'gold', zielony: 'green', niebieski: 'blue navy', czerwony: 'red',
    rozowy: 'pink', czarny: 'black dark', fioletowy: 'purple violet', zolty: 'yellow', szary: 'grey', papier: 'paper print',
    gazetowy: 'newspaper', drukowany: 'print', komiks: 'comic', pikselowy: 'pixel 8bit', dostepny: 'accessible', czytelny: 'legible accessible',
    // Polish: layout words
    boczny: 'sidebar', bocznym: 'sidebar', jednostronicowy: 'landing', slajdy: 'slides presentation', prezentacja: 'presentation slides deck',
    poziomy: 'horizontal', poziome: 'horizontal', kafelki: 'bento tiles grid', siatka: 'grid', okno: 'window', konsola: 'terminal cli hud game',
    historia: 'timeline history story', kolumny: 'columns', karta: 'card', karty: 'cards', paragon: 'receipt', rozdzialy: 'chapters book',
    linki: 'links linkbio', panel: 'dashboard admin', cennik: 'pricing', ceny: 'pricing', porownanie: 'comparison',
    wkrotce: 'coming-soon waitlist', zapisy: 'waitlist newsletter', lista: 'list index', tablica: 'pinboard kanban board', strona: '',
    // English shortcuts
    simple: 'simple minimal L1 L2', basic: 'plain simple L1', advanced: 'L5 animated', fancy: 'L5 premium', complex: 'L5',
    coffee: 'cafe coffee', food: 'restaurant food', store: 'shop ecommerce', ecommerce: 'shop', cv: 'resume', about: 'personal',
    deck: 'slides presentation', pitch: 'slides pitch', admin: 'dashboard', saas: 'saas product', ai: 'ai',
    retro: 'retro vintage nostalgic', vintage: 'vintage retro', '90s': '90s retro', '80s': '80s retro', y2k: 'y2k', glassmorphism: 'glass',
  };
  const SYN_KEYS = Object.keys(SYN);
  function expand(tok) {
    const out = new Set([tok]);
    const st = stem(tok);
    for (const k of SYN_KEYS) {
      if (k === tok || (tok.length >= 4 && (k.startsWith(st) || (k.length >= 5 && tok.startsWith(stem(k)))))) for (const w of SYN[k].split(' ')) if (w) out.add(w.toLowerCase());
    }
    return [...out];
  }

  // ---------- index ----------
  function entry(kind, id, x) {
    const label = tokens(`${id} ${x.label}`);
    return {
      kind,
      id,
      x,
      level: x.level,
      dark: !!x.dark,
      label,
      tags: x.tags.map(norm),
      fit: x.fit.map(norm),
      note: tokens(x.note),
      extra: kind === 'layout' ? [norm(x.frame)] : [],
    };
  }
  const INDEX = {
    style: Object.entries(R.PRESETS).map(([id, p]) => entry('style', id, p)),
    layout: Object.entries(R.LAYOUTS).map(([id, l]) => entry('layout', id, l)),
  };
  const hit = (words, term) => words.some((w) => w === term || w.startsWith(term) || (term.length >= 5 && w.startsWith(stem(term))));
  function termScore(e, term) {
    const lv = /^l([1-5])$/.exec(term);
    if (lv) return e.level === Number(lv[1]) ? 3 : 0;
    if (term === 'dark') return e.kind === 'style' ? (e.dark ? 4 : 0) : 0;
    if (term === 'light') return e.kind === 'style' ? (!e.dark ? 2 : 0) : 0;
    if (hit(e.label, term)) return 6;
    if (hit(e.tags, term)) return 4;
    if (hit(e.fit, term)) return 4;
    if (hit(e.extra, term)) return 3;
    if (hit(e.note, term)) return 1;
    return 0;
  }
  // Each query word counts once, by its best expansion; entries matching more words rank higher.
  function score(e, q) {
    let total = 0;
    let matched = 0;
    for (const tok of q) {
      let best = 0;
      for (const term of expand(tok)) best = Math.max(best, termScore(e, term) * (term === tok ? 1 : 0.85));
      if (best > 0) matched++;
      total += best;
    }
    return total + matched * 2;
  }

  function search(kind, query, f = {}) {
    const q = tokens(query);
    let list = INDEX[kind].map((e) => ({ e, s: q.length ? score(e, q) : 0 }));
    if (f.level) list = list.filter((r) => r.e.level === f.level);
    if (f.tone === 'dark') list = list.filter((r) => r.e.dark);
    if (f.tone === 'light') list = list.filter((r) => !r.e.dark);
    if (f.mood) list = list.filter((r) => score(r.e, [f.mood]) > 2);
    if (f.fit) list = list.filter((r) => r.e.fit.includes(f.fit));
    const matched = q.length ? list.filter((r) => r.s > q.length * 2) : list;
    const boost = f.boost && R.LAYOUTS[f.boost] ? R.LAYOUTS[f.boost].styles : [];
    for (const r of list) if (boost.includes(r.e.id)) r.s += q.length ? 4 : 100 - boost.indexOf(r.e.id);
    const out = (matched.length ? matched : list).sort((a, b) => b.s - a.s || a.e.level - b.e.level || a.e.x.label.localeCompare(b.e.x.label));
    return { items: out.map((r) => r.e), scores: out.map((r) => r.s), exact: !q.length || matched.length > 0 };
  }

  // Best layout + style pairs for a description. Layouts score by their own match plus how well their recommended
  // styles match (so "kancelaria" finds layouts that suit law-firm styles), styles by their match plus the layout's
  // recommendation. Pairs use different layouts and different styles; generic layouts fill up when little matches.
  function recommend(query, n = 3) {
    const q = tokens(query);
    if (!q.length) return [];
    const st = search('style', query);
    const sScore = new Map(st.exact ? st.items.map((e, i) => [e.id, st.scores[i]]) : []);
    const lt = search('layout', query);
    const lScore = new Map(lt.exact ? lt.items.map((e, i) => [e.id, lt.scores[i]]) : []);
    const ranked = Object.values(R.LAYOUTS)
      .map((l) => {
        const own = lScore.get(l.id) || 0;
        const compat = l.styles.reduce((a, id, i) => a + (sScore.get(id) || 0) * (i < 2 ? 0.45 : 0.3), 0);
        return { l, s: own + Math.min(compat, 8) };
      })
      .filter((r) => r.s > 0)
      .sort((a, b) => b.s - a.s || a.l.level - b.l.level);
    for (const id of ['classic', 'saas', 'centered', 'plain-page']) if (R.LAYOUTS[id] && !ranked.some((r) => r.l.id === id)) ranked.push({ l: R.LAYOUTS[id], s: 0 });
    const pairs = [];
    const usedS = new Set();
    for (const { l } of ranked) {
      const pick = Object.keys(R.PRESETS)
        .filter((id) => !usedS.has(id))
        // styles marked as a known AI look rank last unless the description asks for them by name or mood
        .map((id) => ({ id, s: (sScore.get(id) || 0) * 1.5 + (l.styles.includes(id) ? 5 - l.styles.indexOf(id) : 0) - (R.PRESETS[id].ai ? 6 : 0) }))
        .sort((a, b) => b.s - a.s)[0];
      if (!pick) break;
      usedS.add(pick.id);
      pairs.push({ layout: l.id, preset: pick.id });
      if (pairs.length >= n) break;
    }
    return pairs;
  }

  // ---------- fonts (loaded lazily for visible cards) ----------
  const loaded = new Set();
  let pending = [];
  let timer = null;
  function loadFonts(specs) {
    for (const s of specs || []) if (s && !loaded.has(s)) loaded.add(s), pending.push(s);
    clearTimeout(timer);
    timer = setTimeout(() => {
      while (pending.length) {
        const batch = pending.splice(0, 12);
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = R.googleHref(batch);
        document.head.appendChild(link);
      }
    }, 60);
  }

  // ---------- thumbnails ----------
  const BTN = {
    pill: 'border-radius:99px',
    outline: 'background:transparent;color:var(--ink);box-shadow:inset 0 0 0 1.5px var(--ink)',
    hard: 'border:2px solid var(--ink);box-shadow:2px 2px 0 var(--ink)',
    glow: 'box-shadow:0 0 14px var(--accent)',
    gradient: 'background:linear-gradient(120deg,var(--accent),var(--accent2))',
    glossy: 'border-radius:99px;background:linear-gradient(180deg,rgba(255,255,255,.7),rgba(255,255,255,0) 52%),linear-gradient(90deg,var(--accent),var(--accent2))',
    bevel: 'background:#c0c0c0;color:#000;border-radius:0;box-shadow:inset -1px -1px 0 #0a0a0a,inset 1px 1px 0 #fff,inset -2px -2px 0 #808080',
    native: 'background:#efefef;color:#000;border:1px solid #767676;border-radius:3px;font:11px Arial',
    underline: 'background:none;color:var(--ink);text-decoration:underline;text-decoration-color:var(--accent);padding:0',
    pixel: 'border-radius:0;box-shadow:0 -3px 0 var(--ink),0 3px 0 var(--ink),-3px 0 0 var(--ink),3px 0 0 var(--ink)',
    chrome: 'background:linear-gradient(180deg,#fafafa,#c9ced6 45%,#8d939d 52%,#e6e8ec);color:#111',
    clay: 'border-radius:99px;box-shadow:inset -2px -3px 6px rgba(0,0,0,.2),inset 2px 3px 6px rgba(255,255,255,.45)',
    neu: 'background:var(--bg);color:var(--accent);box-shadow:3px 3px 6px color-mix(in srgb,var(--bg) 75%,#000),-3px -3px 6px color-mix(in srgb,var(--bg) 60%,#fff)',
    chamfer: 'border-radius:0;clip-path:polygon(6px 0,100% 0,100% calc(100% - 6px),calc(100% - 6px) 100%,0 100%,0 6px)',
  };
  const HEAD = {
    gradient: 'background:linear-gradient(100deg,var(--ink),var(--accent) 55%,var(--accent2));-webkit-background-clip:text;background-clip:text;color:transparent',
    rainbow: 'background:linear-gradient(90deg,#ff3b3b,#ffe600,#2bd94a,#1ac6ff,#ff3bd4);-webkit-background-clip:text;background-clip:text;color:transparent',
    gold: 'background:linear-gradient(180deg,#f8e7a8,#d4af37 45%,#8a6a1f 62%,#f0d77c);-webkit-background-clip:text;background-clip:text;color:transparent',
    sunset: 'background:linear-gradient(180deg,#ffe66d,#ff2a6d 62%,#b026ff);-webkit-background-clip:text;background-clip:text;color:transparent',
    chrome: 'background:linear-gradient(180deg,#8b93a6,#fff 40%,#2f3646 52%,#aab1c0 78%);-webkit-background-clip:text;background-clip:text;color:transparent',
    outline: '-webkit-text-stroke:1px var(--ink);color:transparent',
    glow: 'text-shadow:0 0 10px var(--accent)',
    glitch: 'text-shadow:-2px 0 var(--accent),2px 0 var(--accent2)',
    shadow: 'text-shadow:2px 2px 0 var(--accent)',
    misreg: 'text-shadow:2px 1px 0 var(--accent)',
    highlight: 'background:linear-gradient(transparent 58%,var(--accent) 58% 90%,transparent 90%)',
    italic: 'font-style:italic',
  };
  function specimen(id) {
    const p = R.PRESETS[id];
    if (!p) return '';
    const c = p.colors;
    const fx = p.fx;
    const card = c.card || (fx.surface === 'glass' ? 'color-mix(in srgb,var(--surface) 55%,transparent)' : fx.surface === 'bg' ? 'var(--bg)' : fx.surface === 'outline' ? 'transparent' : 'var(--surface)');
    const bw = fx.border ?? (fx.surface === 'outline' || fx.surface === 'glass' ? 1 : 0);
    const bc = fx.bc === 'ink' ? 'var(--ink)' : fx.bc === 'accent' ? 'var(--accent)' : 'var(--line)';
    const sh = { hard: '3px 3px 0 var(--ink)', accent: '3px 3px 0 var(--accent2)', soft: '0 4px 12px rgba(0,0,0,.12)', lift: '0 8px 18px -6px rgba(0,0,0,.35)', glow: '0 0 14px -2px var(--accent)', clay: '5px 5px 10px rgba(0,0,0,.12),inset -3px -3px 6px rgba(0,0,0,.06),inset 3px 3px 6px rgba(255,255,255,.7)', neu: '4px 4px 8px color-mix(in srgb,var(--bg) 76%,#000),-4px -4px 8px color-mix(in srgb,var(--bg) 60%,#fff)', bevel: 'inset -1px -1px 0 #0a0a0a,inset 1px 1px 0 #fff,inset -2px -2px 0 #808080', pixel: '0 -3px 0 var(--ink),0 3px 0 var(--ink),-3px 0 0 var(--ink),3px 0 0 var(--ink)' }[fx.shadow] || 'none';
    const bg = (R.BACKGROUNDS && R.BACKGROUNDS[fx.bg]) || '';
    const r = Math.min(p.radius, 12);
    const vars = `--bg:${c.bg};--surface:${c.surface};--ink:${c.ink};--muted:${c.muted};--line:${c.line};--accent:${c.accent};--accent-ink:${c.accentInk};--accent2:${c.accent2};--r:${r}px`;
    const glow = fx.bg === 'aurora' || fx.bg === 'glow' ? `background-image:radial-gradient(60% 60% at 80% 0%,color-mix(in srgb,var(--accent) 45%,transparent),transparent 70%),radial-gradient(50% 50% at 0% 30%,color-mix(in srgb,var(--accent2) 35%,transparent),transparent 70%);` : '';
    return `<span class="sp" style="${vars};background-color:var(--bg);${bg ? `${bg};` : ''}${glow}color:var(--ink)">
      <span class="sp-h" style="font-family:${esc(p.fonts.display)};font-weight:${p.displayWeight};text-transform:${p.displayCase};letter-spacing:${p.tracking};${HEAD[fx.heading] || ''}">Aa</span>
      <span class="sp-c" style="background:${card};border:${bw}px solid ${bc};border-radius:${r}px;box-shadow:${sh}"><i style="background:var(--muted)"></i><i style="background:var(--muted);width:60%"></i></span>
      <span class="sp-b" style="border-radius:${r}px;background:var(--accent);color:var(--accent-ink);font-family:${esc(p.fonts.body)};${BTN[fx.btn] || ''}">Go</span>
    </span>`;
  }
  function wire(id) {
    const l = R.LAYOUTS[id];
    if (!l || !l.wire) return '<svg viewBox="0 0 60 40"></svg>';
    const rects = l.wire
      .split(';')
      .map((r) => r.trim().split(/\s+/))
      .filter((a) => a.length >= 4)
      .map(([x, y, w, h, k]) => {
        const st = k === 'a' ? 'fill:var(--pk-acc)' : k === 'i' ? 'fill:currentColor;opacity:.78' : k === 'm' ? 'fill:currentColor;opacity:.26' : 'fill:currentColor;opacity:.1;stroke:currentColor;stroke-opacity:.35;stroke-width:.3';
        return `<rect x="${+x}" y="${+y}" width="${+w}" height="${+h}" rx=".6" style="${st}"/>`;
      })
      .join('');
    return `<svg viewBox="0 0 60 40" aria-hidden="true">${rects}</svg>`;
  }
  const dots = (n) => `<span class="pk-lv" title="Complexity ${n}/5: ${R.LEVELS[n]}">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;

  // ---------- live page preview (scaled) ----------
  // Renders a real page into a shadow root, scaled to the host's width. Used for best-match cards and the start screen.
  function preview(host, doc, opts = {}) {
    const width = opts.width || 1280;
    if (!host.shadowRoot) host.attachShadow({ mode: 'open' });
    loadFonts(R.theme(doc).fonts.google);
    const z = Math.max(0.05, ((host.clientWidth || 300) - (opts.scroll ? 12 : 0)) / width);
    const top = opts.scroll && host.shadowRoot.firstElementChild ? host.scrollTop : 0;
    requestAnimationFrame(() => (host.scrollTop = top));
    host.shadowRoot.innerHTML = `<style>:host{display:block;overflow:${opts.scroll ? 'auto' : 'hidden'};position:relative}.z{width:${width}px;zoom:${z};pointer-events:none}${R.css(doc)}</style><div class="z">${R.html(doc, { static: true })}</div>`;
  }

  // ---------- the picker component ----------
  const MOODS = {
    style: [['minimal', 'Minimal'], ['elegant', 'Elegant'], ['bold', 'Bold'], ['playful', 'Playful'], ['retro', 'Retro'], ['technical', 'Technical'], ['warm', 'Warm'], ['organic', 'Natural'], ['futuristic', 'Futuristic'], ['corporate', 'Corporate'], ['editorial', 'Editorial'], ['animated', 'Animated']],
    layout: [['simple', 'Simple'], ['landing', 'Landing'], ['grid', 'Grid & tiles'], ['sidebar', 'Sidebar'], ['scroll', 'Scroll effects'], ['window', 'Mockup / window'], ['reading', 'Reading'], ['app', 'App / tool'], ['gui', 'GUI / interface'], ['3d', '3D & depth'], ['mobile', 'Mobile'], ['game', 'Game'], ['card', 'One screen']],
  };
  const LEVEL_NOTES = { 1: 'deliberately naive, almost no design', 2: 'simple and quiet', 3: 'professional, everyday', 4: 'bold and expressive', 5: 'depth, glass and motion' };
  function fitOptions(kind) {
    const count = new Map();
    for (const e of INDEX[kind]) for (const f of e.fit) count.set(f, (count.get(f) || 0) + 1);
    return [...count.entries()].filter(([, n]) => n >= 2).sort((a, b) => a[0].localeCompare(b[0])).map(([f]) => f);
  }

  function mount(el, opts) {
    const kind = opts.kind === 'layout' ? 'layout' : 'style';
    const st = { q: opts.query || '', level: 0, tone: '', mood: '', fit: '', value: opts.value || null, boost: opts.boost || null };
    const noun = kind === 'layout' ? 'layouts' : 'styles';
    el.innerHTML = `<div class="pk ${opts.compact ? 'compact' : ''} pk-${kind}">
      <div class="pk-search"><input type="search" class="pk-q" placeholder="${kind === 'layout' ? 'Search layouts: “sidebar”, “slides”, “menu”, “sklep”…' : 'Search styles: “dark techy”, “kawiarnia”, “retro 90s”, “bardzo prosty”…'}" aria-label="Search ${noun}" value="${esc(st.q)}"><button class="pk-mini" data-act="random" title="Pick a random ${kind}">Random</button></div>
      <div class="pk-filters">
        <div class="pk-row" data-f="level"><span class="pk-lbl">Complexity</span><button class="pk-chip" data-v="0">All</button>${[1, 2, 3, 4, 5].map((n) => `<button class="pk-chip" data-v="${n}" title="${esc(LEVEL_NOTES[n])}">${n} ${R.LEVELS[n]}</button>`).join('')}</div>
        ${kind === 'style' ? '<div class="pk-row" data-f="tone"><span class="pk-lbl">Tone</span><button class="pk-chip" data-v="">Any</button><button class="pk-chip" data-v="light">Light</button><button class="pk-chip" data-v="dark">Dark</button></div>' : ''}
        <div class="pk-row" data-f="mood"><span class="pk-lbl">Mood</span>${MOODS[kind].map(([v, l]) => `<button class="pk-chip" data-v="${v}">${l}</button>`).join('')}</div>
        <div class="pk-row"><span class="pk-lbl">For</span><select class="pk-fit" aria-label="Use"><option value="">anything</option>${fitOptions(kind).map((f) => `<option value="${esc(f)}">${esc(f.replace(/-/g, ' '))}</option>`).join('')}</select><button class="pk-mini pk-clear" data-act="clear">Clear</button></div>
      </div>
      <div class="pk-meta"><span class="pk-count"></span></div>
      <div class="pk-grid" role="listbox" aria-label="${noun}"></div>
    </div>`;
    const $ = (s) => el.querySelector(s);
    const grid = $('.pk-grid');
    const input = $('.pk-q');
    let io = null;
    if (kind === 'style' && 'IntersectionObserver' in window)
      io = new IntersectionObserver((ents) => {
        for (const en of ents) if (en.isIntersecting) loadFonts(R.PRESETS[en.target.dataset.id]?.fonts.google), io.unobserve(en.target);
      });

    function card(e, rec) {
      const x = e.x;
      const thumb = kind === 'layout' ? `<span class="pk-wire">${wire(e.id)}</span>` : `<span class="pk-sw">${specimen(e.id)}</span>`;
      return `<button class="pk-card" role="option" data-id="${esc(e.id)}" aria-selected="${e.id === st.value}" title="${esc(x.note)}">${thumb}<span class="pk-info"><span class="pk-name"><b>${esc(x.label)}</b>${rec ? '<span class="pk-rec">fits</span>' : ''}${x.ai ? `<span class="pk-ai" title="${esc(x.ai)}">AI look</span>` : ''}</span>${dots(x.level)}<small>${esc(x.note)}</small></span></button>`;
    }
    function render() {
      const res = search(kind, st.q, { level: st.level, tone: st.tone, mood: st.mood, fit: st.fit, boost: kind === 'style' ? st.boost : null });
      const recs = kind === 'style' && st.boost && R.LAYOUTS[st.boost] ? R.LAYOUTS[st.boost].styles : [];
      const total = INDEX[kind].length;
      $('.pk-count').textContent = res.items.length === total && !st.q ? `${total} ${noun}, simplest first` : res.exact ? `${res.items.length} of ${total} ${noun}${st.q ? ', best match first' : ''}` : `No direct match for “${st.q}”, showing all ${noun}`;
      let htmlOut = '';
      if (!tokens(st.q).length && !st.level) {
        if (recs.length && !st.mood && !st.fit && !st.tone) htmlOut += `<div class="pk-group">Suggested for ${esc(R.LAYOUTS[st.boost].label)}</div>${recs.map((id) => card(INDEX.style.find((e) => e.id === id), true)).join('')}`;
        for (const n of [1, 2, 3, 4, 5]) {
          const items = res.items.filter((e) => e.level === n).sort((a, b) => a.x.label.localeCompare(b.x.label));
          if (items.length) htmlOut += `<div class="pk-group">${n} · ${R.LEVELS[n]} <span>${esc(LEVEL_NOTES[n])}</span></div>${items.map((e) => card(e, recs.includes(e.id))).join('')}`;
        }
      } else htmlOut = res.items.map((e) => card(e, recs.includes(e.id))).join('');
      grid.innerHTML = htmlOut || '<div class="pk-empty">Nothing matches these filters.</div>';
      el.querySelectorAll('[data-f]').forEach((row) => {
        const v = String(st[row.dataset.f] || (row.dataset.f === 'level' ? 0 : ''));
        row.querySelectorAll('.pk-chip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.v === v)));
      });
      if (io) grid.querySelectorAll('.pk-card').forEach((c) => io.observe(c));
      const sel = grid.querySelector('[aria-selected="true"]');
      if (sel && opts.scrollToValue !== false && !st.q) sel.scrollIntoView({ block: 'nearest' });
    }
    let t = null;
    input.addEventListener('input', () => {
      clearTimeout(t);
      t = setTimeout(() => ((st.q = input.value), render(), opts.onQuery && opts.onQuery(st.q)), 90);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const first = grid.querySelector('.pk-card');
        if (first) pick(first.dataset.id);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        grid.querySelector('.pk-card')?.focus();
      }
    });
    grid.addEventListener('keydown', (e) => {
      const cards = [...grid.querySelectorAll('.pk-card')];
      const i = cards.indexOf(document.activeElement);
      if (i < 0) return;
      const cols = Math.max(1, Math.round(grid.clientWidth / (cards[0].offsetWidth || 1)));
      const step = { ArrowDown: cols, ArrowUp: -cols, ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (step) {
        e.preventDefault();
        (cards[i + step] || (i + step < 0 ? input : null))?.focus();
      }
    });
    el.querySelector('.pk-filters').addEventListener('click', (e) => {
      const chip = e.target.closest('.pk-chip');
      const act = e.target.closest('[data-act]');
      if (chip) {
        const f = chip.closest('[data-f]').dataset.f;
        const v = f === 'level' ? Number(chip.dataset.v) : chip.dataset.v;
        st[f] = st[f] === v && f !== 'level' ? '' : v;
        render();
      } else if (act && act.dataset.act === 'clear') {
        Object.assign(st, { q: '', level: 0, tone: '', mood: '', fit: '' });
        input.value = '';
        $('.pk-fit').value = '';
        render();
      }
    });
    $('.pk-fit').addEventListener('change', (e) => ((st.fit = e.target.value), render()));
    el.querySelector('[data-act="random"]').addEventListener('click', () => {
      const cards = [...grid.querySelectorAll('.pk-card')];
      if (!cards.length) return;
      const c = cards[Math.floor(Math.random() * cards.length)];
      c.scrollIntoView({ block: 'nearest' });
      pick(c.dataset.id);
    });
    function pick(id) {
      st.value = id;
      grid.querySelectorAll('.pk-card').forEach((c) => c.setAttribute('aria-selected', String(c.dataset.id === id)));
      opts.onPick && opts.onPick(id);
    }
    grid.addEventListener('click', (e) => {
      const c = e.target.closest('.pk-card');
      if (c) pick(c.dataset.id);
    });
    if (opts.onHover) {
      let ht = null;
      grid.addEventListener('mouseover', (e) => {
        const c = e.target.closest('.pk-card');
        if (!c) return;
        clearTimeout(ht);
        ht = setTimeout(() => opts.onHover(c.dataset.id), 120);
      });
      grid.addEventListener('mouseleave', () => {
        clearTimeout(ht);
        opts.onHover(null);
      });
    }
    render();
    return {
      setValue(v) {
        st.value = v;
        grid.querySelectorAll('.pk-card').forEach((c) => c.setAttribute('aria-selected', String(c.dataset.id === v)));
      },
      setBoost(b) {
        st.boost = b;
        render();
      },
      setQuery(q) {
        st.q = q || '';
        input.value = st.q;
        render();
      },
      focus: () => input.focus(),
    };
  }

  window.DesignerPicker = { search, recommend, mount, specimen, wire, preview, loadFonts, tokens, SYN };
})();
