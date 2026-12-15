// Designer page renderer. Turns a design document (*.design.json) into HTML and CSS.
// The same output is used for the live canvas (inside a shadow root), the picker previews and the exported page,
// so what you see is what you export. Sections respond to their own width (@container), the page frame responds to
// the page width (@container mbp), which lets the canvas preview any device width.
//
// Styles (colours, type, effects) live in catalog-styles.js, layouts (page frames and starter sections) in
// catalog-layouts.js. Both are loaded before this file.
(function () {
  'use strict';

  const CAT = window.DesignerCatalog || {};
  const FONTS = CAT.FONTS || {};
  const DEFAULT_STYLE = 'swiss';
  const DEFAULT_LAYOUT = 'classic';
  const DEFAULT_BRAND = 'Northwind';
  const FRAMES = ['stack', 'narrow', 'article', 'center', 'sidebar', 'split', 'boxed', 'framed', 'bento', 'cards', 'slides', 'horizontal', 'window', 'desktop', 'terminal', 'magazine', 'newspaper', 'timeline', 'zigzag', 'docs', 'dashboard', 'gutter', 'linkbio', 'masonry', 'gridlines', 'book', 'panels', 'receipt', 'bizcard', 'depth', 'zoom', 'coverflow', 'app', 'mobile', 'game', 'hud', 'tv', 'settings'];
  const LEVELS = { 1: 'Bare', 2: 'Simple', 3: 'Pro', 4: 'Bold', 5: 'Advanced' };

  const uid = () => Math.random().toString(36).slice(2, 9);
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const lines = (s) => String(s || '').split('\n').map((x) => x.trim()).filter(Boolean);
  const words = (s) => (Array.isArray(s) ? s : String(s || '').toLowerCase().split(/[\s,]+/)).filter(Boolean);
  const safeUrl = (u) => (/^\s*(javascript|data|vbscript):/i.test(String(u || '')) ? '#' : String(u || '#'));
  const em = (v) => (/^-?[\d.]+$/.test(String(v)) ? `${v}em` : String(v));

  function luminance(hex) {
    const m = /^#?([0-9a-f]{6})/i.exec(String(hex || '').trim());
    if (!m) return 1;
    const n = parseInt(m[1], 16);
    const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  }
  function fontOf(key) {
    const f = FONTS[key];
    return f ? { stack: `${f[0]}, ${f[2]}`, spec: f[1] } : { stack: key || 'system-ui, sans-serif', spec: null };
  }

  // ---------- styles ----------
  function normalizeStyle(id, s) {
    const d = fontOf(s.font?.[0]);
    const b = fontOf(s.font?.[1] || s.font?.[0]);
    const c = { accent2: s.c.accent, ...s.c };
    return {
      id,
      label: s.label || id,
      note: s.note || '',
      ai: s.ai || '', // why this style reads as AI-made when used without a reason ('' = not a known AI look)
      level: Math.min(5, Math.max(1, s.level || 3)),
      tags: words(s.tags),
      fit: words(s.fit),
      fonts: { display: d.stack, body: b.stack, google: [...new Set([d.spec, b.spec].filter(Boolean))] },
      colors: c,
      radius: s.radius ?? 8,
      displayWeight: s.weight ?? 600,
      displayCase: s.case || 'none',
      tracking: em(s.tracking ?? '-0.02em'),
      scale: s.scale ?? 1.25,
      rules: s.rules ?? true,
      fx: { ...(s.fx || {}) },
      css: s.css || '',
      dark: luminance(c.bg) < 0.2,
    };
  }
  const RAW_STYLES = CAT.STYLES || {
    editorial: { label: 'Editorial', font: ["Georgia, serif", 'system-ui, sans-serif'], c: { bg: '#f4f1ea', surface: '#ebe5d8', ink: '#1b1a17', muted: '#6b655a', line: '#d6cfc0', accent: '#c2410c', accentInk: '#ffffff' }, weight: 400 },
  };
  const PRESETS = {};
  for (const [id, s] of Object.entries(RAW_STYLES)) PRESETS[id] = normalizeStyle(id, s);

  // ---------- layouts ----------
  const LAYOUTS = {};
  for (const [id, l] of Object.entries(CAT.LAYOUTS || { classic: { label: 'Classic landing', frame: 'stack' } })) {
    LAYOUTS[id] = { id, label: l.label || id, note: l.note || '', level: Math.min(5, Math.max(1, l.level || 3)), frame: FRAMES.includes(l.frame) ? l.frame : 'stack', vars: l.vars || null, tags: words(l.tags), fit: words(l.fit), styles: (l.styles || []).filter((x) => PRESETS[x]), wire: l.wire || '', recipe: l.recipe || null };
  }

  // ---------- section library ----------
  // fields drive the inspector: text, textarea, select, image, list (strings), items (objects).
  const SECTIONS = {
    banner: {
      label: 'Announcement bar',
      icon: 'bell',
      fields: [
        { key: 'text', label: 'Text', type: 'text' },
        { key: 'link', label: 'Link text', type: 'text' },
      ],
      make: () => ({ text: 'Now booking projects for spring 2027.', link: 'Get in touch' }),
    },
    nav: {
      label: 'Navigation',
      icon: 'menu',
      fields: [
        { key: 'brand', label: 'Brand (empty = page brand)', type: 'text' },
        { key: 'links', label: 'Links', type: 'list' },
        { key: 'cta', label: 'Button', type: 'text' },
      ],
      make: () => ({ brand: '', links: ['Work', 'Studio', 'Journal', 'Contact'], cta: 'Book a call' }),
    },
    hero: {
      label: 'Hero',
      icon: 'star-empty',
      fields: [
        { key: 'variant', label: 'Layout', type: 'select', options: [['split', 'Split with image'], ['editorial', 'Editorial (big type)'], ['centered', 'Centered'], ['fullbleed', 'Full-bleed image'], ['poster', 'Poster (giant type)'], ['minimal', 'Minimal (text only)']] },
        { key: 'eyebrow', label: 'Eyebrow', type: 'text' },
        { key: 'title', label: 'Headline', type: 'textarea' },
        { key: 'text', label: 'Text', type: 'textarea' },
        { key: 'primary', label: 'Primary button', type: 'text' },
        { key: 'secondary', label: 'Secondary link', type: 'text' },
        { key: 'image', label: 'Image', type: 'image' },
        { key: 'note', label: 'Small print', type: 'text' },
      ],
      make: () => ({
        variant: 'split',
        eyebrow: 'Independent design studio',
        title: 'Considered spaces for people who stay a while.',
        text: 'We design and build small hotels, cafés and homes across the north. Every project starts with a long walk around the site.',
        primary: 'See our work',
        secondary: 'How we work',
        image: '',
        note: 'Currently booking projects for spring.',
      }),
    },
    profile: {
      label: 'Profile',
      icon: 'account',
      fields: [
        { key: 'image', label: 'Photo', type: 'image' },
        { key: 'name', label: 'Name', type: 'text' },
        { key: 'role', label: 'Role', type: 'text' },
        { key: 'bio', label: 'Bio', type: 'textarea' },
      ],
      make: () => ({ image: '', name: 'Ingrid Sæther', role: 'Architect · {brand}', bio: 'I design small hotels, cafés and homes across the north, and I walk every site before I draw.' }),
    },
    logos: {
      label: 'Logo strip',
      icon: 'organization',
      fields: [
        { key: 'label', label: 'Label', type: 'text' },
        { key: 'items', label: 'Names', type: 'list' },
      ],
      make: () => ({ label: 'Trusted by', items: ['Halden', 'Morrow & Co', 'Saltworks', 'Fjell', 'Oaken'] }),
    },
    marquee: {
      label: 'Marquee',
      icon: 'arrow-both',
      fields: [{ key: 'items', label: 'Words', type: 'list' }],
      make: () => ({ items: ['Hotels', 'Cafés', 'Homes', 'Restoration', 'Interiors', 'Landscape'] }),
    },
    statement: {
      label: 'Big statement',
      icon: 'whole-word',
      fields: [
        { key: 'eyebrow', label: 'Eyebrow', type: 'text' },
        { key: 'text', label: 'Statement', type: 'textarea' },
      ],
      make: () => ({ eyebrow: 'What we believe', text: 'A building should get better with age. We design for the second owner as much as the first.' }),
    },
    features: {
      label: 'Features',
      icon: 'list-ordered',
      fields: [
        { key: 'variant', label: 'Layout', type: 'select', options: [['numbered', 'Numbered columns'], ['rows', 'Rows with rules'], ['cards', 'Cards']] },
        { key: 'eyebrow', label: 'Eyebrow', type: 'text' },
        { key: 'title', label: 'Title', type: 'textarea' },
        { key: 'items', label: 'Items', type: 'items', sub: [{ key: 'title', label: 'Title', type: 'text' }, { key: 'text', label: 'Text', type: 'textarea' }] },
      ],
      make: () => ({
        variant: 'numbered',
        eyebrow: 'How we work',
        title: 'Three stages, one small team from first sketch to opening day.',
        items: [
          { title: 'Listen', text: 'Two weeks on site and with the people who will use the space, before any drawing.' },
          { title: 'Draw', text: 'Plans, materials and light studies, refined together in weekly sessions.' },
          { title: 'Build', text: 'We stay through construction and handle every detail with local makers.' },
        ],
      }),
    },
    bento: {
      label: 'Bento tiles',
      icon: 'layout',
      fields: [
        { key: 'eyebrow', label: 'Eyebrow', type: 'text' },
        { key: 'title', label: 'Title', type: 'textarea' },
        {
          key: 'items',
          label: 'Tiles',
          type: 'items',
          sub: [
            { key: 'title', label: 'Title', type: 'text' },
            { key: 'text', label: 'Text', type: 'textarea' },
            { key: 'size', label: 'Size', type: 'select', options: [['', 'Small'], ['wide', 'Wide'], ['tall', 'Tall'], ['big', 'Big']] },
            { key: 'tone', label: 'Colour', type: 'select', options: [['', 'Card'], ['accent', 'Accent'], ['ink', 'Dark']] },
            { key: 'image', label: 'Image', type: 'image' },
          ],
        },
      ],
      make: () => ({
        eyebrow: 'Services',
        title: 'Everything a small building needs, under one roof.',
        items: [
          { title: 'Architecture', text: 'Plans, permits and the drawings builders actually use.', size: 'big', tone: '', image: '' },
          { title: 'Interiors', text: 'Furniture, lighting and materials chosen with the building.', size: '', tone: 'accent', image: '' },
          { title: 'Restoration', text: 'Careful repair of old timber and stone.', size: '', tone: 'ink', image: '' },
          { title: 'Landscape', text: 'Gardens and paths that belong to the site.', size: 'wide', tone: '', image: '' },
        ],
      }),
    },
    stats: {
      label: 'Numbers',
      icon: 'graph',
      fields: [{ key: 'items', label: 'Numbers', type: 'items', sub: [{ key: 'value', label: 'Value', type: 'text' }, { key: 'label', label: 'Label', type: 'text' }] }],
      make: () => ({ items: [{ value: '42', label: 'projects completed' }, { value: '11', label: 'years in practice' }, { value: '6', label: 'people in the studio' }] }),
    },
    text: {
      label: 'Text block',
      icon: 'symbol-text',
      fields: [
        { key: 'eyebrow', label: 'Eyebrow', type: 'text' },
        { key: 'title', label: 'Title', type: 'textarea' },
        { key: 'body', label: 'Body (blank line = new paragraph)', type: 'textarea' },
      ],
      make: () => ({ eyebrow: 'About', title: 'Small on purpose.', body: 'We take on six projects a year so that every one of them gets our full attention.\n\nThat means fewer meetings, faster decisions and a building that feels like it was always there.' }),
    },
    timeline: {
      label: 'Timeline',
      icon: 'history',
      fields: [
        { key: 'variant', label: 'Layout', type: 'select', options: [['line', 'Vertical line'], ['agenda', 'Agenda rows']] },
        { key: 'eyebrow', label: 'Eyebrow', type: 'text' },
        { key: 'title', label: 'Title', type: 'textarea' },
        { key: 'items', label: 'Entries', type: 'items', sub: [{ key: 'date', label: 'Date', type: 'text' }, { key: 'title', label: 'Title', type: 'text' }, { key: 'text', label: 'Text', type: 'textarea' }] },
      ],
      make: () => ({
        variant: 'line',
        eyebrow: 'Our story',
        title: 'Eleven years, one street at a time',
        items: [
          { date: '2014', title: 'A studio above the bakery', text: 'Two architects, one desk and a borrowed plotter.' },
          { date: '2018', title: 'Café Lumen opens', text: 'Our first full building, from site walk to opening night.' },
          { date: '2022', title: 'Six people, forty projects', text: 'We moved into the old harbour office.' },
          { date: '2025', title: 'Harbour House', text: 'A warehouse turned into a twelve-room hotel.' },
        ],
      }),
    },
    gallery: {
      label: 'Gallery',
      icon: 'file-media',
      fields: [
        { key: 'variant', label: 'Layout', type: 'select', options: [['mosaic', 'Mosaic'], ['grid', 'Even grid'], ['strip', 'Scrolling strip']] },
        { key: 'title', label: 'Title', type: 'text' },
        { key: 'images', label: 'Images', type: 'items', sub: [{ key: 'src', label: 'Image', type: 'image' }, { key: 'caption', label: 'Caption', type: 'text' }] },
      ],
      make: () => ({ variant: 'mosaic', title: 'Selected work', images: [{ src: '', caption: 'Harbour House, 2025' }, { src: '', caption: 'Café Lumen, 2024' }, { src: '', caption: 'The Barn, 2024' }] }),
    },
    team: {
      label: 'Team',
      icon: 'organization',
      fields: [
        { key: 'title', label: 'Title', type: 'text' },
        { key: 'people', label: 'People', type: 'items', sub: [{ key: 'name', label: 'Name', type: 'text' }, { key: 'role', label: 'Role', type: 'text' }, { key: 'image', label: 'Photo', type: 'image' }] },
      ],
      make: () => ({
        title: 'The people',
        people: [
          { name: 'Ingrid Sæther', role: 'Founding architect', image: '' },
          { name: 'Erik Halden', role: 'Architect', image: '' },
          { name: 'Sana Mir', role: 'Interiors', image: '' },
          { name: 'Ola Brekke', role: 'Site & build', image: '' },
        ],
      }),
    },
    quote: {
      label: 'Testimonial',
      icon: 'quote',
      fields: [
        { key: 'text', label: 'Quote', type: 'textarea' },
        { key: 'name', label: 'Name', type: 'text' },
        { key: 'role', label: 'Role', type: 'text' },
      ],
      make: () => ({ text: 'They listened longer than anyone we spoke to, and it shows in every corner of the building.', name: 'Ingrid Sæther', role: 'Owner, Harbour House' }),
    },
    products: {
      label: 'Products',
      icon: 'package',
      fields: [
        { key: 'title', label: 'Title', type: 'text' },
        { key: 'link', label: 'Link text', type: 'text' },
        { key: 'items', label: 'Products', type: 'items', sub: [{ key: 'name', label: 'Name', type: 'text' }, { key: 'price', label: 'Price', type: 'text' }, { key: 'tag', label: 'Badge', type: 'text' }, { key: 'image', label: 'Image', type: 'image' }] },
      ],
      make: () => ({
        title: 'New this season',
        link: 'View all',
        items: [
          { name: 'Stoneware mug', price: '€28', tag: 'New', image: '' },
          { name: 'Linen napkins, set of 4', price: '€36', tag: '', image: '' },
          { name: 'Oak serving board', price: '€64', tag: '', image: '' },
          { name: 'Hand-thrown vase', price: '€82', tag: 'Last few', image: '' },
        ],
      }),
    },
    menu: {
      label: 'Menu / price list',
      icon: 'checklist',
      fields: [
        { key: 'title', label: 'Title', type: 'text' },
        { key: 'items', label: 'Items', type: 'items', sub: [{ key: 'name', label: 'Name', type: 'text' }, { key: 'desc', label: 'Description', type: 'text' }, { key: 'price', label: 'Price', type: 'text' }] },
      ],
      make: () => ({
        title: 'Starters',
        items: [
          { name: 'Sourdough, cultured butter', desc: 'Baked this morning', price: '6' },
          { name: 'Smoked mackerel, rye, pickles', desc: 'From the harbour smokehouse', price: '14' },
          { name: 'Beetroot, goat cheese, walnut', desc: 'Vegetarian', price: '12' },
        ],
      }),
    },
    pricing: {
      label: 'Pricing',
      icon: 'tag',
      fields: [
        { key: 'title', label: 'Title', type: 'text' },
        { key: 'plans', label: 'Plans', type: 'items', sub: [{ key: 'name', label: 'Name', type: 'text' }, { key: 'price', label: 'Price', type: 'text' }, { key: 'period', label: 'Period', type: 'text' }, { key: 'features', label: 'Features (one per line)', type: 'textarea' }, { key: 'cta', label: 'Button', type: 'text' }, { key: 'featured', label: 'Highlight', type: 'select', options: [['', 'no'], ['yes', 'yes']] }] },
      ],
      make: () => ({
        title: 'Ways to work with us',
        plans: [
          { name: 'Consultation', price: '€900', period: 'one day', features: 'Site visit\nWritten recommendations\nMaterial direction', cta: 'Book a day', featured: '' },
          { name: 'Full project', price: 'from €18k', period: 'per project', features: 'Concept to opening\nConstruction oversight\nFurniture and lighting', cta: 'Start a project', featured: 'yes' },
        ],
      }),
    },
    table: {
      label: 'Table',
      icon: 'table',
      fields: [
        { key: 'title', label: 'Title', type: 'text' },
        { key: 'columns', label: 'Columns', type: 'list' },
        { key: 'rows', label: 'Rows', type: 'items', sub: [{ key: 'label', label: 'Row label', type: 'text' }, { key: 'values', label: 'Values (one per line, ✓ or — allowed)', type: 'textarea' }] },
      ],
      make: () => ({
        title: 'How we compare',
        columns: ['{brand}', 'Typical firm'],
        rows: [
          { label: 'One team from sketch to opening', values: '✓\n—' },
          { label: 'Fixed fee agreed up front', values: '✓\n—' },
          { label: 'On site during construction', values: 'Weekly\nMonthly' },
          { label: 'Projects per year', values: '6\n30+' },
        ],
      }),
    },
    code: {
      label: 'Code block',
      icon: 'code',
      fields: [
        { key: 'title', label: 'Title', type: 'text' },
        { key: 'text', label: 'Text', type: 'textarea' },
        { key: 'lang', label: 'Language label', type: 'text' },
        { key: 'code', label: 'Code', type: 'textarea' },
      ],
      make: () => ({ title: 'Deploy in one line', text: 'No account needed for your first site.', lang: 'bash', code: '$ curl -fsSL https://northwind.dev/install | sh\n$ northwind deploy ./site\n✓ Uploaded 24 files in 0.8s\n✓ Live at https://harbour.northwind.app' }),
    },
    faq: {
      label: 'FAQ',
      icon: 'question',
      fields: [
        { key: 'title', label: 'Title', type: 'text' },
        { key: 'items', label: 'Questions', type: 'items', sub: [{ key: 'q', label: 'Question', type: 'text' }, { key: 'a', label: 'Answer', type: 'textarea' }] },
      ],
      make: () => ({
        title: 'Questions',
        items: [
          { q: 'Where do you work?', a: 'Mostly within a day’s drive of the studio, occasionally further for the right project.' },
          { q: 'How long does a project take?', a: 'Between four months for a café and eighteen for a new building.' },
        ],
      }),
    },
    posts: {
      label: 'Posts / articles',
      icon: 'book',
      fields: [
        { key: 'variant', label: 'Layout', type: 'select', options: [['list', 'List'], ['cards', 'Cards with images']] },
        { key: 'title', label: 'Title', type: 'text' },
        { key: 'items', label: 'Posts', type: 'items', sub: [{ key: 'title', label: 'Title', type: 'text' }, { key: 'meta', label: 'Date / category', type: 'text' }, { key: 'text', label: 'Summary', type: 'textarea' }, { key: 'image', label: 'Image', type: 'image' }] },
      ],
      make: () => ({
        variant: 'list',
        title: 'From the journal',
        items: [
          { title: 'Why we keep the old beams', meta: '12 Feb 2026 · Materials', text: 'Timber that has stood for a century has earned another one.', image: '' },
          { title: 'Designing for the second owner', meta: '3 Jan 2026 · Essay', text: 'What happens to a building after the people who commissioned it move on.', image: '' },
          { title: 'A week on site in Lofoten', meta: '14 Nov 2025 · Field notes', text: 'Wind, light and a very patient builder.', image: '' },
        ],
      }),
    },
    links: {
      label: 'Link buttons',
      icon: 'link',
      fields: [{ key: 'items', label: 'Links', type: 'items', sub: [{ key: 'label', label: 'Label', type: 'text' }, { key: 'url', label: 'URL', type: 'text' }] }],
      make: () => ({ items: [{ label: 'Our latest project', url: '#' }, { label: 'Book a site visit', url: '#' }, { label: 'Instagram', url: '#' }, { label: 'Journal', url: '#' }] }),
    },
    newsletter: {
      label: 'Newsletter',
      icon: 'mail',
      fields: [
        { key: 'title', label: 'Title', type: 'text' },
        { key: 'text', label: 'Text', type: 'textarea' },
        { key: 'placeholder', label: 'Field placeholder', type: 'text' },
        { key: 'button', label: 'Button', type: 'text' },
        { key: 'note', label: 'Small print', type: 'text' },
      ],
      make: () => ({ title: 'Notes from the studio', text: 'A short letter every month: one project, one material, one good book.', placeholder: 'you@example.com', button: 'Subscribe', note: 'No spam. Unsubscribe in one click.' }),
    },
    contact: {
      label: 'Contact form',
      icon: 'comment',
      fields: [
        { key: 'title', label: 'Title', type: 'text' },
        { key: 'text', label: 'Text', type: 'textarea' },
        { key: 'fields', label: 'Form fields', type: 'list' },
        { key: 'button', label: 'Button', type: 'text' },
        { key: 'details', label: 'Details (one per line)', type: 'textarea' },
      ],
      make: () => ({ title: 'Write to us', text: 'Tell us about the site, the budget and the timeline. We reply within two days.', fields: ['Name', 'Email', 'About the project'], button: 'Send message', details: 'hello@northwind.studio\nHarbour Street 4, Bergen\nMon–Fri 9:00–17:00' }),
    },
    cta: {
      label: 'Call to action',
      icon: 'megaphone',
      fields: [
        { key: 'title', label: 'Title', type: 'textarea' },
        { key: 'text', label: 'Text', type: 'textarea' },
        { key: 'button', label: 'Button', type: 'text' },
      ],
      make: () => ({ title: 'Have a site in mind?', text: 'Tell us about it. We reply to every message within two days.', button: 'Write to us' }),
    },
    // ----- 3D and app interface (GUI) sections -----
    object3d: {
      label: '3D object (turns on scroll)',
      icon: 'symbol-namespace',
      fields: [
        { key: 'variant', label: 'Object', type: 'select', options: [['phone', 'Phone'], ['cube', 'Cube / box'], ['card', 'Card'], ['layers', 'Exploded layers'], ['globe', 'Wire globe']] },
        { key: 'eyebrow', label: 'Eyebrow', type: 'text' },
        { key: 'title', label: 'Title', type: 'textarea' },
        { key: 'label', label: 'Text on the object', type: 'text' },
        { key: 'image', label: 'Image on the front', type: 'image' },
        { key: 'items', label: 'Steps (one per screen of scrolling)', type: 'items', sub: [{ key: 'title', label: 'Title', type: 'text' }, { key: 'text', label: 'Text', type: 'textarea' }] },
      ],
      make: () => ({
        variant: 'phone',
        eyebrow: 'Turn it around',
        title: 'One object, seen from every side.',
        label: '{brand}',
        image: '',
        items: [
          { title: 'Front', text: 'The face people see first. Scroll and the object turns with you.' },
          { title: 'Edge', text: 'Every side is drawn, so the turn never shows a hole.' },
          { title: 'Back', text: 'The last step lands on the reverse, where the detail lives.' },
        ],
      }),
    },
    chart: {
      label: 'Chart',
      icon: 'graph',
      fields: [
        { key: 'variant', label: 'Kind', type: 'select', options: [['bars', 'Bars'], ['area', 'Area line'], ['progress', 'Progress rows']] },
        { key: 'eyebrow', label: 'Eyebrow', type: 'text' },
        { key: 'title', label: 'Title', type: 'text' },
        { key: 'items', label: 'Values', type: 'items', sub: [{ key: 'label', label: 'Label', type: 'text' }, { key: 'value', label: 'Value (number)', type: 'text' }] },
        { key: 'note', label: 'Note', type: 'text' },
      ],
      make: () => ({
        variant: 'bars',
        eyebrow: 'This half-year',
        title: 'Nights booked per month',
        items: [{ label: 'Jan', value: '42' }, { label: 'Feb', value: '51' }, { label: 'Mar', value: '64' }, { label: 'Apr', value: '58' }, { label: 'May', value: '77' }, { label: 'Jun', value: '91' }],
        note: 'Up 18% on last year',
      }),
    },
    chat: {
      label: 'Chat thread',
      icon: 'comment-discussion',
      fields: [
        { key: 'title', label: 'Conversation name', type: 'text' },
        { key: 'status', label: 'Status', type: 'text' },
        { key: 'items', label: 'Messages', type: 'items', sub: [{ key: 'who', label: 'Who', type: 'text' }, { key: 'text', label: 'Message', type: 'textarea' }, { key: 'side', label: 'Side', type: 'select', options: [['', 'Them'], ['me', 'Me']] }] },
        { key: 'placeholder', label: 'Input placeholder', type: 'text' },
      ],
      make: () => ({
        title: 'Site team',
        status: '3 online',
        items: [
          { who: 'Ingrid', text: 'The oak arrived this morning. Two boards are cupped, the rest look good.', side: '' },
          { who: 'Me', text: 'Send a photo of the two? We can use them for the bench.', side: 'me' },
          { who: 'Erik', text: 'Plaster crew starts on the north wall tomorrow at seven.', side: '' },
        ],
        placeholder: 'Write a message',
      }),
    },
    board: {
      label: 'Kanban board',
      icon: 'project',
      fields: [
        { key: 'title', label: 'Title', type: 'text' },
        { key: 'columns', label: 'Columns', type: 'items', sub: [{ key: 'title', label: 'Column', type: 'text' }, { key: 'cards', label: 'Cards (one per line)', type: 'textarea' }] },
      ],
      make: () => ({
        title: 'Harbour hotel',
        columns: [
          { title: 'To do', cards: 'Order lime plaster\nConfirm window sizes\nBook crane for beams' },
          { title: 'Doing', cards: 'North wall insulation\nKitchen drawings' },
          { title: 'Review', cards: 'Lighting plan' },
          { title: 'Done', cards: 'Demolition\nRoof repair\nSurvey' },
        ],
      }),
    },
    controls: {
      label: 'Settings / controls',
      icon: 'settings',
      fields: [
        { key: 'title', label: 'Group title', type: 'text' },
        { key: 'text', label: 'Description', type: 'text' },
        { key: 'items', label: 'Rows', type: 'items', sub: [{ key: 'label', label: 'Label', type: 'text' }, { key: 'hint', label: 'Hint', type: 'text' }, { key: 'control', label: 'Control', type: 'select', options: [['toggle', 'Switch (off)'], ['on', 'Switch (on)'], ['select', 'Drop-down'], ['slider', 'Slider (value 0–100)'], ['input', 'Text field'], ['button', 'Button']] }, { key: 'value', label: 'Value', type: 'text' }] },
      ],
      make: () => ({
        title: 'General',
        text: 'How the app looks and behaves.',
        items: [
          { label: 'Dark mode', hint: 'Follow the system setting', control: 'on', value: '' },
          { label: 'Language', hint: '', control: 'select', value: 'English' },
          { label: 'Volume', hint: '', control: 'slider', value: '64' },
          { label: 'Display name', hint: 'Shown to your team', control: 'input', value: 'Ingrid' },
          { label: 'Notifications', hint: 'Email me a daily summary', control: 'toggle', value: '' },
          { label: 'Data', hint: 'Download everything as a zip', control: 'button', value: 'Export' },
        ],
      }),
    },
    player: {
      label: 'Media player',
      icon: 'play-circle',
      fields: [
        { key: 'image', label: 'Cover', type: 'image' },
        { key: 'title', label: 'Track / video', type: 'text' },
        { key: 'artist', label: 'Artist / channel', type: 'text' },
        { key: 'time', label: 'Time', type: 'text' },
        { key: 'progress', label: 'Progress (0–100)', type: 'text' },
        { key: 'queue', label: 'Up next', type: 'list' },
      ],
      make: () => ({ image: '', title: 'Salt and Timber', artist: 'Harbour Sessions', time: '1:24 / 3:58', progress: '36', queue: ['North Light — Fjell', 'Slow Rooms — Oaken', 'Lime and Oak — Saltworks'] }),
    },
    inbox: {
      label: 'List + detail (inbox)',
      icon: 'mail',
      fields: [
        { key: 'title', label: 'Title', type: 'text' },
        { key: 'items', label: 'Items', type: 'items', sub: [{ key: 'title', label: 'Title', type: 'text' }, { key: 'meta', label: 'From / meta', type: 'text' }, { key: 'text', label: 'Text', type: 'textarea' }, { key: 'badge', label: 'Badge', type: 'text' }] },
      ],
      make: () => ({
        title: 'Inbox',
        items: [
          { title: 'Window sizes for the north wall', meta: 'Erik Halden · 09:12', text: 'Attached are the final sizes. The two at the stair are 20 mm narrower than drawn, so the frames need to change.', badge: 'New' },
          { title: 'Invoice 2041', meta: 'Saltworks · Yesterday', text: 'Lime plaster, 40 bags, delivered Tuesday.', badge: '' },
          { title: 'Opening date', meta: 'Morrow & Co · Mon', text: 'Can we move the soft opening to the 14th?', badge: '' },
          { title: 'Photos from the site walk', meta: 'Ingrid · Sun', text: 'Forty-two photos, mostly the beams.', badge: '' },
        ],
      }),
    },
    signin: {
      label: 'Sign-in form',
      icon: 'lock',
      fields: [
        { key: 'title', label: 'Title', type: 'text' },
        { key: 'text', label: 'Text', type: 'text' },
        { key: 'fields', label: 'Fields', type: 'list' },
        { key: 'button', label: 'Button', type: 'text' },
        { key: 'alt', label: 'Other ways in', type: 'list' },
        { key: 'note', label: 'Small print', type: 'text' },
      ],
      make: () => ({ title: 'Welcome back', text: 'Sign in to {brand}.', fields: ['Email', 'Password'], button: 'Sign in', alt: ['Continue with Google', 'Use a passkey'], note: 'No account yet? Ask your studio for an invite.' }),
    },
    footer: {
      label: 'Footer',
      icon: 'layout-panel',
      fields: [
        { key: 'brand', label: 'Brand (empty = page brand)', type: 'text' },
        { key: 'note', label: 'Note', type: 'textarea' },
        { key: 'columns', label: 'Columns', type: 'items', sub: [{ key: 'title', label: 'Title', type: 'text' }, { key: 'links', label: 'Links (one per line)', type: 'textarea' }] },
      ],
      make: () => ({
        brand: '',
        note: '{brand} · Harbour Street 4 · Open by appointment',
        columns: [
          { title: 'Studio', links: 'About\nJournal\nCareers' },
          { title: 'Contact', links: 'hello@northwind.studio\nInstagram' },
        ],
      }),
    },
  };
  const LEAD_TYPES = new Set(['banner', 'nav']);
  const TAIL_TYPES = new Set(['footer']);
  const DEFAULT_RECIPE = [['nav'], ['hero'], ['logos'], ['features'], ['gallery'], ['quote'], ['cta'], ['footer']];

  function makeSection(type, over) {
    const def = SECTIONS[type];
    return { id: uid(), type, props: { ...(def ? def.make() : {}), ...(over ? JSON.parse(JSON.stringify(over)) : {}) } };
  }
  function newDocument(name, preset, layout, brand) {
    const L = LAYOUTS[layout] ? layout : LAYOUTS[DEFAULT_LAYOUT] ? DEFAULT_LAYOUT : Object.keys(LAYOUTS)[0];
    const recipe = (LAYOUTS[L] && LAYOUTS[L].recipe) || DEFAULT_RECIPE;
    return {
      $schema: 'mindbase-designer/1',
      name: name || 'Untitled design',
      brand: { name: String(brand || '').trim() || DEFAULT_BRAND, logo: '', show: 'both' },
      layout: L,
      preset: PRESETS[preset] ? preset : PRESETS[DEFAULT_STYLE] ? DEFAULT_STYLE : Object.keys(PRESETS)[0],
      overrides: {},
      sections: recipe.filter(([t]) => SECTIONS[t]).map(([type, over]) => makeSection(type, over)),
    };
  }
  function newSection(type) {
    return makeSection(type);
  }
  // Switch a document to another layout. The sections stay unless replace is set, which swaps in the layout's starter
  // sections (keeping the brand name from the current navigation or footer).
  function applyLayout(doc, layoutId, replace) {
    if (!LAYOUTS[layoutId]) return doc;
    doc.layout = layoutId;
    if (replace) {
      const brand = (doc.sections || []).find((s) => s.props && s.props.brand)?.props.brand;
      doc.sections = newDocument(doc.name, doc.preset, layoutId).sections;
      if (brand) for (const s of doc.sections) if (s.type === 'nav' || s.type === 'footer') s.props.brand = brand;
    }
    return doc;
  }

  // ---------- brand ----------
  // One name and logo for the whole page: navigation, footer, window and terminal chrome, page title and favicon.
  // Text anywhere can say {brand}. Without a logo image the mark is a monogram in the style's accent colour.
  // show: both (mark and name), logo (mark only) or name (name only).
  function initialsOf(name) {
    const w = String(name || '').trim().split(/[\s\-_.·&+]+/).filter((x) => /[\p{L}\p{N}]/u.test(x));
    const first = (x) => Array.from(x.replace(/^[^\p{L}\p{N}]+/u, ''))[0] || '';
    return (w.length >= 2 ? first(w[0]) + first(w[1]) : first(w[0] || '?')).toUpperCase();
  }
  function brandOf(doc) {
    const b = (doc && doc.brand) || {};
    const fromSection = ((doc && doc.sections) || []).find((x) => (x.type === 'nav' || x.type === 'footer') && x.props && x.props.brand && !String(x.props.brand).includes('{brand}'));
    const name = String(b.name || (fromSection && fromSection.props.brand) || DEFAULT_BRAND).trim();
    return { name, logo: b.logo || '', show: ['both', 'logo', 'name'].includes(b.show) ? b.show : 'both', initials: initialsOf(name) };
  }
  function fillBrand(v, name) {
    if (typeof v === 'string') return v.split('{brand}').join(name);
    if (Array.isArray(v)) return v.map((x) => fillBrand(x, name));
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fillBrand(x, name)]));
    return v;
  }
  function faviconHref(doc, img) {
    const B = brandOf(doc);
    if (B.logo) return (img || ((x) => x))(B.logo);
    const t = theme(doc);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="${Math.min(Math.round(t.radius * 1.6), 18)}" fill="${t.colors.accent}"/><text x="32" y="${B.initials.length > 1 ? 42 : 45}" font-family="Segoe UI,system-ui,Arial,sans-serif" font-size="${B.initials.length > 1 ? 28 : 36}" font-weight="700" text-anchor="middle" fill="${t.colors.accentInk}">${esc(B.initials)}</text></svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }

  function layoutOf(doc) {
    return LAYOUTS[doc && doc.layout] || LAYOUTS[DEFAULT_LAYOUT] || { id: 'stack', frame: 'stack' };
  }
  function theme(doc) {
    const p = PRESETS[doc && doc.preset] || PRESETS[DEFAULT_STYLE] || Object.values(PRESETS)[0];
    const o = (doc && doc.overrides) || {};
    const colors = { ...p.colors };
    for (const key of ['bg', 'ink', 'accent']) {
      if (/^#[0-9a-f]{6}$/i.test(o[key])) colors[key] = o[key];
    }
    if (o.bg && o.ink) {
      // Derive secondary surfaces from the chosen palette, including when switching tone.
      const blend = amount => '#' + [1, 3, 5].map(i => {
        const channel = hex => parseInt(hex.slice(i, i + 2), 16);
        return Math.round(channel(colors.bg) * (1 - amount) + channel(colors.ink) * amount).toString(16).padStart(2, '0');
      }).join('');
      colors.surface = blend(0.055);
      colors.line = blend(0.2);
      colors.muted = blend(0.72);
    }
    if (o.bg && o.ink && o.accent) {
      colors.accent2 = colors.accent;
      colors.accentInk = luminance(colors.accent) > 0.179 ? '#000000' : '#ffffff';
    }
    return {
      ...p,
      dark: luminance(colors.bg) < 0.2,
      colors,
      radius: o.radius != null && o.radius !== '' ? Number(o.radius) : p.radius,
      density: o.density || p.fx.density || 'regular',
    };
  }
  function fontLinks(doc) {
    const t = theme(doc);
    return googleHref(t.fonts.google);
  }
  function googleHref(specs) {
    return specs && specs.length ? `https://fonts.googleapis.com/css2?${specs.map((f) => `family=${f}`).join('&')}&display=swap` : '';
  }

  // ---------- CSS ----------
  const NOISE = (o) => `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='${o}'/%3E%3C/svg%3E")`;
  const mix = (v, p) => `color-mix(in srgb,var(${v}) ${p}%,transparent)`;

  const SHADOWS = {
    none: 'none',
    soft: '0 1px 2px rgba(15,20,30,.06),0 10px 28px -8px rgba(15,20,30,.14)',
    lift: '0 1px 2px rgba(0,0,0,.08),0 28px 56px -18px rgba(0,0,0,.32)',
    hard: '5px 5px 0 var(--ink)',
    accent: '6px 6px 0 var(--accent2)',
    glow: `0 0 0 1px ${mix('--accent', 30)},0 0 44px -10px ${mix('--accent', 60)}`,
    clay: `14px 14px 28px -6px ${mix('--ink', 16)},inset -8px -8px 16px ${mix('--ink', 7)},inset 8px 8px 16px rgba(255,255,255,.75)`,
    neu: '10px 10px 20px color-mix(in srgb,var(--bg) 76%,#000),-10px -10px 20px color-mix(in srgb,var(--bg) 60%,#fff)',
    bevel: 'inset -2px -2px 0 #0a0a0a,inset 2px 2px 0 #ffffff,inset -4px -4px 0 #808080,inset 4px 4px 0 #dfdfdf',
    pixel: '0 -4px 0 0 var(--ink),0 4px 0 0 var(--ink),-4px 0 0 0 var(--ink),4px 0 0 0 var(--ink)',
  };

  const BACKGROUNDS = {
    grid: `background-image:linear-gradient(${mix('--line', 60)} 1px,transparent 1px),linear-gradient(90deg,${mix('--line', 60)} 1px,transparent 1px);background-size:44px 44px`,
    dots: `background-image:radial-gradient(${mix('--ink', 16)} 1px,transparent 1.6px);background-size:20px 20px`,
    lines: `background-image:linear-gradient(90deg,transparent 56px,#f0a8a8 56px 58px,transparent 58px),repeating-linear-gradient(180deg,transparent 0 31px,${mix('--line', 85)} 31px 32px)`,
    noise: `background-image:${NOISE(0.1)}`,
    paper: `background-image:${NOISE(0.06)}`,
    chalk: `background-image:${NOISE(0.14)},radial-gradient(80% 60% at 50% 0%,rgba(255,255,255,.07),transparent)`,
    mesh: `background-image:radial-gradient(55% 45% at 12% 0%,${mix('--accent', 45)},transparent 70%),radial-gradient(45% 40% at 88% 6%,${mix('--accent2', 50)},transparent 70%),radial-gradient(40% 35% at 55% 28%,rgba(255,184,107,.32),transparent 70%);background-size:100% 1500px;background-repeat:no-repeat`,
    meshsoft: 'background-image:radial-gradient(45% 40% at 15% 8%,#b8c9ff,transparent 70%),radial-gradient(40% 40% at 85% 18%,#ffd1e8,transparent 70%),radial-gradient(50% 45% at 60% 70%,#c8f1ff,transparent 70%);background-size:100% 1800px',
    stars: 'background-image:radial-gradient(1.5px 1.5px at 20px 30px,#fff,transparent),radial-gradient(1px 1px at 90px 120px,#fff,transparent),radial-gradient(1.5px 1.5px at 160px 60px,#ffd,transparent),radial-gradient(1px 1px at 230px 190px,#fff,transparent),radial-gradient(2px 2px at 300px 90px,#aaf,transparent),radial-gradient(1px 1px at 60px 210px,#fff,transparent);background-size:340px 240px',
    checker: `background-image:conic-gradient(${mix('--ink', 6)} 25%,transparent 0 50%,${mix('--ink', 6)} 0 75%,transparent 0);background-size:32px 32px`,
    stripes: `background-image:repeating-linear-gradient(45deg,${mix('--ink', 4)} 0 12px,transparent 12px 24px)`,
    blueprint: 'background-image:linear-gradient(rgba(255,255,255,.22) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.22) 1px,transparent 1px),linear-gradient(rgba(255,255,255,.08) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.08) 1px,transparent 1px);background-size:100px 100px,100px 100px,20px 20px,20px 20px',
    sunset: 'background-image:linear-gradient(180deg,#2b1055 0,#5b1f78 500px,#a23a85 950px,var(--bg) 1500px);background-size:100% 1500px;background-repeat:no-repeat',
    retrogrid: `background-image:radial-gradient(60% 40% at 50% 0%,${mix('--accent', 30)},transparent 70%);background-size:100% 1200px;background-repeat:no-repeat`,
    halftone: `background-image:radial-gradient(${mix('--accent', 22)} 2px,transparent 2.6px);background-size:14px 14px`,
    memphis: `background-image:radial-gradient(${mix('--accent2', 45)} 3px,transparent 3.5px),repeating-linear-gradient(-45deg,transparent 0 22px,${mix('--accent', 12)} 22px 26px);background-size:46px 46px,auto`,
    wood: 'background-image:repeating-linear-gradient(90deg,rgba(0,0,0,.10) 0 2px,transparent 2px 11px,rgba(255,255,255,.03) 11px 13px,transparent 13px 29px),linear-gradient(90deg,#3b2416,#4a2e1c 30%,#3e2616 60%,#53341f)',
    iridescent: 'background-image:radial-gradient(50% 40% at 15% 5%,#ffd6f5,transparent 70%),radial-gradient(45% 40% at 85% 10%,#c9f3ff,transparent 70%),radial-gradient(50% 40% at 50% 40%,#e4d9ff,transparent 70%);background-size:100% 1600px',
    deco: `background-image:repeating-radial-gradient(circle at 50% 100%,transparent 0 18px,${mix('--accent', 12)} 18px 19px);background-size:120px 60px`,
    lightleak: `background-image:radial-gradient(35% 30% at 0% 0%,rgba(255,120,40,.35),transparent 70%),radial-gradient(30% 25% at 100% 12%,rgba(255,60,60,.22),transparent 70%),${NOISE(0.09)};background-size:100% 1400px,100% 1400px,auto;background-repeat:no-repeat,no-repeat,repeat`,
  };

  function css(doc, opts = {}) {
    const t = theme(doc);
    const L = layoutOf(doc);
    const c = t.colors;
    const fx = t.fx;
    const pad = { compact: 64, regular: 96, airy: 136 }[t.density] || 96;
    const s = t.scale;
    const W = t.displayWeight;
    const T = t.tracking;
    const CASE = t.displayCase;
    const h1 = Math.round(36 * s * s * s);
    const h2 = Math.round(30 * s * s);
    const h3 = Math.round(18 * s);
    const surfaceMode = fx.surface || 'surface';
    const card = c.card || (surfaceMode === 'glass' ? 'color-mix(in srgb,var(--surface) 55%,transparent)' : surfaceMode === 'bg' ? 'var(--bg)' : surfaceMode === 'outline' ? 'transparent' : 'var(--surface)');
    const bw = fx.border ?? (surfaceMode === 'outline' || surfaceMode === 'glass' ? 1 : 0);
    const cl = fx.bc === 'ink' ? 'var(--ink)' : fx.bc === 'accent' ? 'var(--accent)' : surfaceMode === 'glass' ? 'rgba(255,255,255,.22)' : 'var(--line)';
    const motion = fx.motion ?? 1;
    const base = fx.base || 17;
    const bg = BACKGROUNDS[fx.bg] ? `${BACKGROUNDS[fx.bg]};` : '';
    const code = t.dark ? 'background:var(--surface);color:var(--ink)' : 'background:#111318;color:#e8e8e8';
    const out = [];

    // ----- base -----
    out.push(`
.mbp{container:mbp/inline-size;--bg:${c.bg};--surface:${c.surface};--ink:${c.ink};--muted:${c.muted};--line:${c.line};--accent:${c.accent};--accent-ink:${c.accentInk};--accent2:${c.accent2};--card:${card};--cl:${cl};--bw:${bw}px;--sh:${SHADOWS[fx.shadow] || SHADOWS.none};--r:${t.radius}px;--pad:${pad}px;--display:${t.fonts.display};--body:${t.fonts.body};
  position:relative;isolation:isolate;background-color:var(--bg);${bg}color:var(--ink);font:400 ${base}px/1.6 var(--body);-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility;min-height:100%;overflow-x:clip}
.mbp *{box-sizing:border-box}
.mbp img{display:block;max-width:100%}
.mbp a{color:inherit}
.mbp :is(a,button,input,textarea,[tabindex]):focus-visible{outline:2px solid var(--ink);outline-offset:3px}
.mbp .pg{position:relative;z-index:1}
.mbp .pg :is(.p-lead,.p-main,.p-tail)>*{container-type:inline-size}
.mbp .wrap{width:min(1180px,100% - 64px);margin:0 auto}
.mbp section{padding:var(--pad) 0}
.mbp .rule{border-top:1px solid ${t.rules ? 'var(--line)' : 'transparent'}}
.mbp h1,.mbp h2,.mbp h3{font-family:var(--display);font-weight:${W};letter-spacing:${T};line-height:1.04;margin:0;text-transform:${CASE};text-wrap:balance}
.mbp h1{font-size:clamp(40px,7.2cqi,${h1}px)}
.mbp h2{font-size:clamp(30px,4.4cqi,${h2}px)}
.mbp h3{font-size:${h3}px;line-height:1.2}
.mbp p{margin:0;text-wrap:pretty}
.mbp .eyebrow{font:600 12px/1.2 var(--body);letter-spacing:.14em;text-transform:uppercase;color:var(--muted);margin-bottom:22px;display:flex;gap:10px;align-items:center}
.mbp .eyebrow::before{content:"";width:22px;height:1px;background:var(--accent);flex:none}
.mbp .lead{font-size:20px;line-height:1.55;color:var(--muted);max-width:38ch}
.mbp .btn{display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:50px;padding:0 24px;border-radius:var(--r);background:var(--accent);color:var(--accent-ink);font:600 15px/1 var(--body);text-decoration:none;border:0;cursor:pointer;transition:transform .2s,box-shadow .2s,background-color .2s;position:relative}
.mbp .btn::after{content:"→";transition:transform .2s}
.mbp .btn:hover::after{transform:translateX(3px)}
.mbp .link{font:500 15px/1 var(--body);text-decoration:underline;text-underline-offset:5px;text-decoration-color:var(--line)}
.mbp .ph{background:repeating-linear-gradient(135deg,var(--surface) 0 14px,color-mix(in srgb,var(--surface) 82%,var(--ink)) 14px 15px);border-radius:var(--r);display:grid;place-items:center;color:var(--muted);font:500 12px/1 var(--body);letter-spacing:.08em;text-transform:uppercase;width:100%;height:100%;min-height:200px}
.mbp .media{border-radius:var(--r);overflow:hidden;background:var(--surface)}
.mbp .media img{width:100%;height:100%;object-fit:cover}
.mbp .card{background:var(--card);border:var(--bw) solid var(--cl);border-radius:var(--r);box-shadow:var(--sh)}
.mbp input,.mbp textarea{font:inherit;font-size:16px;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:min(var(--r),10px);padding:12px 14px;width:100%}
.mbp .banner{background:var(--accent);color:var(--accent-ink);font:500 14px/1.4 var(--body);padding:10px 0;text-align:center}
.mbp .banner .wrap{display:flex;gap:14px;justify-content:center;flex-wrap:wrap}
.mbp .banner a{font-weight:700;text-underline-offset:3px}
/* nav */
.mbp .nav{padding:22px 0;border-bottom:1px solid ${t.rules ? 'var(--line)' : 'transparent'}}
.mbp .nav .wrap{display:flex;align-items:center;gap:36px}
.mbp .nav .brand{font:${W >= 600 ? 700 : 400} 22px/1 var(--display);letter-spacing:${T};text-transform:${CASE}}
.mbp .brand{display:inline-flex;align-items:center;gap:.42em;text-decoration:none;color:inherit}
.mbp .logo{flex:none;display:block;height:1.5em;width:auto;max-width:6em;object-fit:contain;border-radius:min(var(--r),.3em)}
.mbp .logo.mono{display:inline-grid;place-items:center;width:2.5em;height:2.5em;max-width:none;font:700 .6em/1 var(--display);letter-spacing:0;text-transform:uppercase;background:var(--accent);color:var(--accent-ink);border-radius:min(var(--r),.7em);box-shadow:var(--sh)}
.mbp .brand.b-logo .bn{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.mbp .f-newspaper .nav .logo{display:none}
.mbp .nav ul{display:flex;gap:28px;list-style:none;margin:0 0 0 auto;padding:0;font-size:15px;color:var(--muted)}
.mbp .nav .btn{min-height:40px;padding:0 18px;font-size:14px}
.mbp .nav .btn::after{content:none}
/* hero */
.mbp .hero.split .wrap{display:grid;grid-template-columns:1.05fr .95fr;gap:64px;align-items:end}
.mbp .hero.split .media,.mbp .hero.split .ph{aspect-ratio:4/5;min-height:0}
.mbp .hero .lead{margin-top:28px}
.mbp .hero .actions{display:flex;gap:28px;align-items:center;margin-top:40px;flex-wrap:wrap}
.mbp .hero .note{margin-top:56px;font-size:13px;color:var(--muted);display:flex;gap:8px;align-items:center}
.mbp .hero .note::before{content:"";width:7px;height:7px;border-radius:50%;background:var(--accent)}
.mbp .hero.editorial h1{font-size:clamp(56px,11cqi,${Math.round(44 * s * s * s * s)}px);max-width:14ch}
.mbp .hero.editorial .cols{display:grid;grid-template-columns:1fr 1fr;gap:64px;margin-top:56px;align-items:start}
.mbp .hero.editorial .media,.mbp .hero.editorial .ph{aspect-ratio:16/7;margin-top:64px;min-height:0}
.mbp .hero.centered{text-align:center}
.mbp .hero.centered h1{max-width:16ch;margin:0 auto}
.mbp .hero.centered .lead{margin:28px auto 0}
.mbp .hero.centered .eyebrow,.mbp .hero.centered .actions,.mbp .hero.centered .note{justify-content:center}
.mbp .hero.centered .media,.mbp .hero.centered .ph{aspect-ratio:16/8;margin-top:72px;min-height:0}
.mbp .hero.fullbleed{position:relative;min-height:min(86vh,820px);display:flex;flex-direction:column;justify-content:flex-end;color:#fff;padding-top:calc(var(--pad) * 1.6)}
.mbp .hero.fullbleed .bgimg{position:absolute;inset:0;z-index:0}
.mbp .hero.fullbleed .bgimg .media,.mbp .hero.fullbleed .bgimg .ph{height:100%;border-radius:0;min-height:0;padding:0;rotate:none;box-shadow:none}
.mbp .hero.fullbleed .bgimg .ph{font-size:0;background-color:color-mix(in srgb,var(--ink) 70%,var(--accent))}
.mbp .hero.fullbleed .bgimg::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.05),rgba(0,0,0,.66))}
.mbp .hero.fullbleed .wrap{position:relative;z-index:1}
.mbp .hero.fullbleed h1{max-width:16ch}
.mbp .hero.fullbleed :is(.lead,.note,.eyebrow){color:rgba(255,255,255,.86)}
.mbp .hero.fullbleed .link{text-decoration-color:rgba(255,255,255,.5)}
.mbp .hero.poster h1{font-size:clamp(64px,15cqi,${Math.round(h1 * 2)}px);line-height:.88;letter-spacing:calc(${T} - .02em)}
.mbp .hero.poster .cols{display:grid;grid-template-columns:1fr auto;gap:40px;align-items:end;margin-top:44px}
.mbp .hero.poster .cols .actions{margin-top:0}
.mbp .hero.poster .media,.mbp .hero.minimal .media{aspect-ratio:21/9;margin-top:56px}
.mbp .hero.minimal h1{font-size:clamp(36px,5.6cqi,${Math.round(h2 * 1.35)}px);max-width:20ch}
/* profile */
.mbp .profile .wrap{display:flex;flex-direction:column;align-items:center;text-align:center;gap:14px}
.mbp .avatar{width:120px;height:120px;aspect-ratio:1;border-radius:50%;overflow:hidden;flex:none;margin-bottom:8px}
.mbp .avatar :is(.ph,.media){border-radius:50%!important;padding:0!important;rotate:none!important}
.mbp .avatar .ph.av-mono{background:var(--accent);color:var(--accent-ink);font:700 44px/1 var(--display);letter-spacing:0;text-transform:uppercase;box-shadow:var(--sh)}
.mbp .avatar .av-logo{background:var(--surface)}
.mbp .avatar .av-logo img{width:64%;height:64%;object-fit:contain}
.mbp .avatar .ph,.mbp .avatar .media{min-height:0;height:100%;border-radius:50%;font-size:0}
.mbp .profile h1{font-size:clamp(32px,6cqi,56px)}
.mbp .profile .role{color:var(--accent);font-weight:600}
.mbp .profile .lead{margin:0 auto;max-width:34ch}
/* logos, marquee, statement */
.mbp .logos{padding:40px 0}
.mbp .logos .wrap{display:flex;gap:48px;align-items:center;flex-wrap:wrap}
.mbp .logos .lbl{font-size:13px;color:var(--muted)}
.mbp .logos ul{display:flex;gap:48px;list-style:none;margin:0;padding:0;flex-wrap:wrap;font:${W >= 600 ? 700 : 400} 22px/1 var(--display);color:color-mix(in srgb,var(--ink) 55%,var(--bg));letter-spacing:${T};text-transform:${CASE}}
.mbp .marquee{padding:26px 0;border-block:1px solid var(--line);overflow:hidden}
.mbp .mq{display:flex;overflow:hidden;-webkit-mask-image:linear-gradient(90deg,transparent,#000 6%,#000 94%,transparent);mask-image:linear-gradient(90deg,transparent,#000 6%,#000 94%,transparent)}
.mbp .mq-track{display:flex;flex:none;gap:48px;padding-right:48px;font:${W} clamp(28px,4.6cqi,68px)/1.1 var(--display);letter-spacing:${T};text-transform:${CASE};white-space:nowrap;animation:mbp-marquee 32s linear infinite}
.mbp .mq-track span{display:inline-flex;align-items:center;gap:48px}
.mbp .mq-track span::after{content:"✦";color:var(--accent);font-size:.45em}
.mbp .statement .big{font:${W} clamp(30px,5.4cqi,${Math.round(h1 * 0.85)}px)/1.12 var(--display);letter-spacing:${T};text-transform:${CASE};max-width:24ch;text-wrap:balance}
/* features */
.mbp .head{display:grid;grid-template-columns:1fr 1.4fr;gap:64px;margin-bottom:64px;align-items:end}
.mbp .features.numbered .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:48px}
.mbp .features.numbered .item{border-top:1px solid var(--line);padding-top:24px}
.mbp .num{font:500 13px/1 var(--body);color:var(--accent);letter-spacing:.06em;margin-bottom:28px;display:block;font-variant-numeric:tabular-nums}
.mbp .item h3{margin-bottom:12px}
.mbp .item p{color:var(--muted)}
.mbp .features.rows .item{display:grid;grid-template-columns:80px 1fr 1.3fr;gap:32px;padding:32px 0;border-top:1px solid var(--line);align-items:baseline}
.mbp .features.rows .item .num{margin:0}
.mbp .features.cards .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px}
.mbp .features.cards .item{padding:32px}
/* bento tiles */
.mbp .bgrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));grid-auto-rows:minmax(190px,auto);gap:14px;grid-auto-flow:dense}
.mbp .tile{padding:28px;display:flex;flex-direction:column;gap:10px;justify-content:flex-end;overflow:hidden;position:relative}
.mbp .tile.wide{grid-column:span 2}
.mbp .tile.tall{grid-row:span 2}
.mbp .tile.big{grid-column:span 2;grid-row:span 2}
.mbp .tile .media,.mbp .tile .ph{flex:1;min-height:120px;margin:-28px -28px 8px;width:auto;border-radius:0}
.mbp .tile p{color:var(--muted)}
.mbp .tile.t-accent{background:var(--accent);color:var(--accent-ink)}
.mbp .tile.t-ink{background:var(--ink);color:var(--bg)}
.mbp .tile:is(.t-accent,.t-ink) p{color:inherit;opacity:.82}
.mbp .tile.big h3{font-size:${Math.round(h3 * 1.6)}px}
/* stats */
.mbp .stats .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:32px}
.mbp .stats .v{font:${W} clamp(48px,7cqi,88px)/1 var(--display);letter-spacing:${T};font-variant-numeric:tabular-nums}
.mbp .stats .l{color:var(--muted);margin-top:12px;font-size:15px;border-top:1px solid var(--line);padding-top:12px}
/* text */
.mbp .text .wrap{display:grid;grid-template-columns:1fr 1.25fr;gap:64px}
.mbp .text .body p+p{margin-top:1.1em}
.mbp .text .body{font-size:19px}
/* timeline */
.mbp .tl{list-style:none;margin:48px 0 0;padding:0;display:grid}
.mbp .tl li{display:grid;grid-template-columns:180px 1fr;gap:32px;padding:26px 0;border-top:1px solid var(--line);position:relative}
.mbp .timeline.line .tl{border-left:2px solid var(--line);margin-left:7px}
.mbp .timeline.line .tl li{border-top:0;padding:0 0 40px 36px;grid-template-columns:1fr;gap:8px}
.mbp .timeline.line .tl li::before{content:"";position:absolute;left:-9px;top:2px;width:16px;height:16px;border-radius:50%;background:var(--accent);box-shadow:0 0 0 4px var(--bg)}
.mbp .tl .d{font:600 13px/1.3 var(--body);letter-spacing:.08em;text-transform:uppercase;color:var(--accent)}
.mbp .tl h3{margin-bottom:6px}
.mbp .tl p{color:var(--muted)}
/* gallery */
.mbp .gallery .grid{display:grid;grid-template-columns:repeat(6,1fr);gap:16px;margin-top:48px}
.mbp .gallery figure{margin:0;grid-column:span 2}
.mbp .gallery figure:nth-child(3n+1){grid-column:span 4}
.mbp .gallery .media,.mbp .gallery .ph{aspect-ratio:4/3;min-height:0}
.mbp .gallery figcaption{font-size:13px;color:var(--muted);margin-top:10px}
.mbp .gallery.g-grid .grid{grid-template-columns:repeat(3,minmax(0,1fr))}
.mbp .gallery.g-grid figure,.mbp .gallery.g-grid figure:nth-child(3n+1){grid-column:auto}
.mbp .gallery.g-strip .grid{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;padding-bottom:8px}
.mbp .gallery.g-strip figure,.mbp .gallery.g-strip figure:nth-child(3n+1){flex:0 0 min(72%,560px);scroll-snap-align:start}
/* team */
.mbp .team .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:28px;margin-top:48px}
.mbp .team figure{margin:0}
.mbp .team .media,.mbp .team .ph{aspect-ratio:4/5;min-height:0}
.mbp .team figcaption{margin-top:14px}
.mbp .team figcaption b{display:block;font:600 17px/1.3 var(--body)}
.mbp .team figcaption span{color:var(--muted);font-size:14px}
/* quote */
.mbp .quote blockquote{margin:0;font:${W >= 700 ? 500 : W} clamp(28px,3.6cqi,46px)/1.22 var(--display);letter-spacing:${T};max-width:26ch;text-wrap:balance}
.mbp .quote blockquote::before{content:"“";color:var(--accent);display:block;font-size:1.6em;line-height:.6;margin-bottom:12px}
.mbp .quote .who{margin-top:36px;font-size:15px}
.mbp .quote .who span{color:var(--muted);display:block}
/* products */
.mbp .row-head{display:flex;justify-content:space-between;align-items:end;gap:24px;flex-wrap:wrap}
.mbp .products .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:22px;margin-top:40px}
.mbp .prod{position:relative}
.mbp .prod .media,.mbp .prod .ph{aspect-ratio:4/5;min-height:0}
.mbp .prod .tag{position:absolute;top:12px;left:12px;z-index:1;background:var(--accent);color:var(--accent-ink);font:600 11px/1 var(--body);letter-spacing:.08em;text-transform:uppercase;padding:6px 8px;border-radius:min(var(--r),99px)}
.mbp .pinfo{display:flex;justify-content:space-between;gap:12px;margin-top:12px}
.mbp .pinfo h3{font:500 16px/1.3 var(--body);letter-spacing:0;text-transform:none}
.mbp .pinfo .pr{font-variant-numeric:tabular-nums;color:var(--muted)}
/* menu */
.mbp .menu h2{margin-bottom:36px}
.mbp .mlist{list-style:none;padding:0;margin:0;display:grid;gap:22px;max-width:760px}
.mbp .mrow{display:flex;align-items:baseline;gap:12px;font:600 19px/1.3 var(--body)}
.mbp .mrow i{flex:1;border-bottom:2px dotted var(--line);transform:translateY(-4px)}
.mbp .mrow .pr{font-family:var(--display);color:var(--accent);font-variant-numeric:tabular-nums}
.mbp .mlist p{color:var(--muted);font-size:15px;margin-top:4px}
/* pricing */
.mbp .pricing .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px;margin-top:48px}
.mbp .plan{padding:36px;display:flex;flex-direction:column;gap:20px}
.mbp .plan.featured{background:var(--ink);color:var(--bg);border-color:var(--ink)}
.mbp .plan.featured .per,.mbp .plan.featured li{color:color-mix(in srgb,var(--bg) 72%,var(--ink))}
.mbp .plan .price{font:${W} 44px/1 var(--display);letter-spacing:${T}}
.mbp .plan .per{color:var(--muted);font-size:14px;margin-top:6px}
.mbp .plan ul{list-style:none;padding:0;margin:0;display:grid;gap:8px;color:var(--muted);font-size:15px}
.mbp .plan li::before{content:"—  ";color:var(--accent)}
.mbp .plan .btn{margin-top:auto;align-self:flex-start}
/* table, code */
.mbp .tbl{overflow-x:auto;margin-top:40px;border:1px solid var(--line);border-radius:var(--r)}
.mbp table{width:100%;border-collapse:collapse;font-size:15px}
.mbp th,.mbp td{padding:14px 18px;text-align:left;border-bottom:1px solid var(--line)}
.mbp thead th{font:600 12px/1.2 var(--body);letter-spacing:.1em;text-transform:uppercase;color:var(--muted);background:var(--surface)}
.mbp tbody th{font-weight:600}
.mbp td.y{color:var(--accent);font-weight:700}
.mbp td.n{color:var(--muted)}
.mbp tbody tr:last-child>*{border-bottom:0}
.mbp .code .lead{margin-top:16px}
.mbp .codebox{margin-top:32px;overflow:hidden;border-radius:var(--r);${code}}
.mbp .cbar{display:flex;gap:6px;align-items:center;padding:10px 14px;border-bottom:1px solid rgba(128,128,128,.25);font:500 12px/1 var(--body);opacity:.75}
.mbp .cbar i{width:10px;height:10px;border-radius:50%;background:currentColor;opacity:.35}
.mbp .cbar span{margin-left:auto}
.mbp pre{margin:0;padding:22px;overflow:auto;font:400 14px/1.65 ui-monospace,'Cascadia Mono',Consolas,monospace;white-space:pre}
/* faq */
.mbp .faq .wrap{display:grid;grid-template-columns:1fr 1.6fr;gap:64px}
.mbp .faq details{border-top:1px solid var(--line);padding:22px 0}
.mbp .faq summary{cursor:pointer;font:500 19px/1.4 var(--body);list-style:none;display:flex;justify-content:space-between;gap:16px}
.mbp .faq summary::after{content:"+";color:var(--accent);font-size:22px;line-height:1}
.mbp .faq details[open] summary::after{content:"–"}
.mbp .faq details p{color:var(--muted);margin-top:12px;max-width:60ch}
/* posts */
.mbp .plist{display:grid;margin-top:40px}
.mbp .posts.list .post{display:grid;grid-template-columns:200px 1fr;gap:6px 32px;padding:24px 0;border-top:1px solid var(--line)}
.mbp .posts.list .post .meta{grid-row:span 2;padding-top:4px}
.mbp .posts.cards .plist{grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:28px}
.mbp .posts.cards .media,.mbp .posts.cards .ph{aspect-ratio:3/2;min-height:0;margin-bottom:16px}
.mbp .post .meta{font:500 13px/1.3 var(--body);color:var(--muted)}
.mbp .post h3{margin:4px 0 6px}
.mbp .post p{color:var(--muted)}
/* links */
.mbp .links ul{list-style:none;margin:0 auto;padding:0;display:grid;gap:12px;max-width:560px}
.mbp .lnk{display:flex;justify-content:center;align-items:center;min-height:58px;padding:0 20px;font:600 16px/1.2 var(--body);text-decoration:none;text-align:center;transition:transform .2s}
.mbp .lnk:hover{transform:translateY(-2px)}
/* newsletter, contact, cta */
.mbp .nl{padding:clamp(28px,5cqi,56px);display:grid;grid-template-columns:1.2fr 1fr;gap:32px;align-items:center}
.mbp .nl p{color:var(--muted);margin-top:12px}
.mbp .nl form{display:flex;gap:10px;flex-wrap:wrap}
.mbp .nl input{flex:1;min-width:200px;min-height:50px;width:auto}
.mbp .nl small{grid-column:1/-1;color:var(--muted);font-size:13px}
.mbp .contact .wrap{display:grid;grid-template-columns:1fr 1.1fr;gap:64px;align-items:start}
.mbp .contact .lead{margin-top:20px}
.mbp .details{list-style:none;padding:0;margin:32px 0 0;display:grid;gap:6px}
.mbp .form{padding:32px;display:grid;gap:16px}
.mbp .form label{display:grid;gap:6px;font-size:14px;color:var(--muted)}
.mbp .form .btn{justify-self:start}
.mbp .cta .box{padding:clamp(40px,7cqi,96px);display:grid;grid-template-columns:1.4fr 1fr;gap:48px;align-items:end}
.mbp .cta .box p{color:var(--muted);margin-bottom:28px}
.mbp .plan.featured .btn,.mbp .tile .btn{background:var(--accent)}
/* footer */
.mbp .footer{padding:72px 0 40px;border-top:1px solid var(--line)}
.mbp .footer .top{display:grid;grid-template-columns:2fr repeat(var(--cols,2),1fr);gap:40px}
.mbp .footer .brand{font:${W >= 600 ? 700 : 400} 30px/1 var(--display);letter-spacing:${T};text-transform:${CASE}}
.mbp .footer h4{font:600 12px/1 var(--body);letter-spacing:.14em;text-transform:uppercase;color:var(--muted);margin:0 0 16px}
.mbp .footer ul{list-style:none;padding:0;margin:0;display:grid;gap:8px;font-size:15px}
.mbp .footer .note{margin-top:72px;font-size:13px;color:var(--muted)}
.mbp .chrome{display:flex;align-items:center;gap:8px;height:42px;padding:0 16px;background:var(--surface);border-bottom:1px solid var(--line);font:500 12px/1 var(--body);color:var(--muted)}
.mbp .chrome i{width:12px;height:12px;border-radius:50%;background:#ff5f57;flex:none}
.mbp .chrome i:nth-child(2){background:#febc2e}
.mbp .chrome i:nth-child(3){background:#28c840}
.mbp .chrome span{margin:0 auto;padding:6px 18px;min-width:40%;text-align:center;background:var(--bg);border-radius:7px;border:1px solid var(--line);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
@keyframes mbp-marquee{to{transform:translateX(-100%)}}
@keyframes mbp-rise{from{opacity:0;transform:translateY(28px)}to{opacity:1;transform:none}}
@keyframes mbp-fade{from{opacity:0}to{opacity:1}}
@keyframes mbp-slide{from{opacity:0;transform:translateX(-40px)}to{opacity:1;transform:none}}
@keyframes mbp-wipe{from{opacity:.2;clip-path:inset(0 0 100% 0)}to{opacity:1;clip-path:inset(0)}}
@keyframes mbp-sheen{to{background-position:100% 50%}}
@keyframes mbp-aurora{to{transform:translate3d(0,50px,0) scale(1.1);filter:blur(44px) hue-rotate(30deg)}}
@keyframes mbp-glitch{0%,92%,100%{transform:none}93%{transform:translate(-2px,1px)}95%{transform:translate(2px,-1px)}97%{transform:translate(-1px,0)}}
@keyframes mbp-blink{50%{opacity:0}}
@keyframes mbp-drift{to{transform:translateY(7%) scale(1.08)}}`);

    out.push(GUI_CSS);
    out.push(fxCss(t, motion));
    if (t.css) out.push(t.css);
    out.push(FRAME_CSS[L.frame] || '');

    // ----- responsive (sections respond to their own width) -----
    out.push(`
@container (max-width: 900px){
  .mbp :is(.hero.split .wrap,.head,.text .wrap,.faq .wrap,.cta .box,.hero.editorial .cols,.contact .wrap,.nl,.hero.poster .cols){grid-template-columns:1fr;gap:32px}
  .mbp .features.rows .item{grid-template-columns:48px 1fr}
  .mbp .features.rows .item p{grid-column:2}
  .mbp .footer .top{grid-template-columns:1fr 1fr}
  .mbp .bgrid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .mbp .tl li{grid-template-columns:1fr;gap:6px}
  .mbp .posts.list .post{grid-template-columns:1fr}
  .mbp .posts.list .post .meta{grid-row:auto}
  .mbp .gallery.g-grid .grid{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@container (max-width: 620px){
  .mbp section{padding:calc(var(--pad) * .62) 0}
  .mbp .wrap{width:calc(100% - 40px)}
  .mbp .nav ul{display:none}
  .mbp .nav .btn{margin-left:auto}
  .mbp .gallery .grid,.mbp .gallery.g-grid .grid{grid-template-columns:1fr}
  .mbp .gallery figure,.mbp .gallery figure:nth-child(3n+1){grid-column:auto}
  .mbp .footer .top{grid-template-columns:1fr}
  .mbp .lead{font-size:18px}
  .mbp .bgrid{grid-template-columns:1fr}
  .mbp .tile.wide,.mbp .tile.big{grid-column:auto}
  .mbp .text .body{columns:1}
}
@container mbp (max-width: 620px){ .mbp .pg{font-size:${Math.min(base, 16)}px} }
@media (prefers-reduced-motion: reduce){ .mbp *,.mbp *::before,.mbp *::after{animation:none!important;transition:none!important} }
.mbp.static *,.mbp.static *::before,.mbp.static *::after,.mbp.static::before{animation:none!important;transition:none!important}`);
    return out.join('\n');
  }

  function fxCss(t, motion) {
    const fx = t.fx;
    const o = [];
    // buttons
    const B = {
      pill: '.mbp .btn{border-radius:999px}',
      outline: '.mbp .btn{background:transparent;color:var(--ink);box-shadow:inset 0 0 0 1.5px var(--ink)}',
      hard: '.mbp .btn{border:max(var(--bw),2px) solid var(--ink);box-shadow:4px 4px 0 var(--ink)}.mbp .btn:hover{transform:translate(2px,2px);box-shadow:2px 2px 0 var(--ink)}',
      glow: `.mbp .btn{box-shadow:0 0 0 1px ${mix('--accent', 60)},0 10px 36px -6px ${mix('--accent', 70)}}.mbp .btn:hover{box-shadow:0 0 0 1px var(--accent),0 12px 44px -4px ${mix('--accent', 85)}}`,
      gradient: `.mbp .btn{background:linear-gradient(120deg,var(--accent),var(--accent2));box-shadow:0 10px 30px -10px ${mix('--accent', 80)}}`,
      glossy: `.mbp .btn{border-radius:999px;background:linear-gradient(180deg,rgba(255,255,255,.7),rgba(255,255,255,0) 52%),linear-gradient(90deg,var(--accent),var(--accent2));box-shadow:inset 0 -2px 6px rgba(0,0,0,.18),0 6px 18px -4px ${mix('--accent', 70)};text-shadow:0 1px 0 rgba(0,0,0,.2)}`,
      bevel: '.mbp .btn{background:#c0c0c0;color:#000;border-radius:0;min-height:36px;font:400 14px/1 var(--body);box-shadow:inset -1px -1px 0 #0a0a0a,inset 1px 1px 0 #fff,inset -2px -2px 0 #808080,inset 2px 2px 0 #dfdfdf}.mbp .btn:active{box-shadow:inset 1px 1px 0 #0a0a0a,inset -1px -1px 0 #fff,inset 2px 2px 0 #808080}',
      native: '.mbp .btn{background:#efefef;color:#000;border:1px solid #767676;border-radius:3px;min-height:0;padding:3px 10px;font:13.33px/1.2 Arial,sans-serif}.mbp .btn::after{content:none}',
      underline: '.mbp .btn{background:none;color:var(--ink);padding:0;min-height:0;border-radius:0;text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:7px;text-decoration-color:var(--accent)}.mbp .nav .btn{min-height:0;padding:0}',
      pixel: '.mbp .btn{border-radius:0;margin:4px;box-shadow:0 -4px 0 0 var(--ink),0 4px 0 0 var(--ink),-4px 0 0 0 var(--ink),4px 0 0 0 var(--ink),inset -4px -4px 0 rgba(0,0,0,.25)}.mbp .btn:active{transform:translateY(2px)}',
      chrome: '.mbp .btn{background:linear-gradient(180deg,#fafafa,#c9ced6 45%,#8d939d 52%,#e6e8ec);color:#111;box-shadow:inset 0 1px 0 #fff,0 8px 24px -8px rgba(0,0,0,.6)}',
      clay: `.mbp .btn{border-radius:999px;box-shadow:inset -4px -5px 10px rgba(0,0,0,.2),inset 4px 5px 10px rgba(255,255,255,.45),0 14px 26px -8px ${mix('--accent', 65)}}.mbp .btn:active{transform:scale(.96)}`,
      neu: '.mbp .btn{background:var(--bg);color:var(--accent);box-shadow:6px 6px 12px color-mix(in srgb,var(--bg) 75%,#000),-6px -6px 12px color-mix(in srgb,var(--bg) 60%,#fff)}.mbp .btn:active{box-shadow:inset 4px 4px 8px color-mix(in srgb,var(--bg) 75%,#000),inset -4px -4px 8px color-mix(in srgb,var(--bg) 60%,#fff)}',
      chamfer: '.mbp .btn{border-radius:0;clip-path:polygon(12px 0,100% 0,100% calc(100% - 12px),calc(100% - 12px) 100%,0 100%,0 12px)}',
    };
    if (B[fx.btn]) o.push(B[fx.btn]);
    if (fx.arrow === false) o.push('.mbp .btn::after{content:none}');
    if (fx.link === 'web') o.push('.mbp :is(.nav li,.footer li,.link,.text .body a,.details li){color:var(--accent);text-decoration:underline}');

    // eyebrows
    const E = {
      plain: '.mbp .eyebrow::before{content:none}',
      pill: `.mbp .eyebrow{display:inline-flex;padding:7px 13px;border-radius:999px;background:${mix('--accent', 14)};color:var(--accent);letter-spacing:.08em}.mbp .eyebrow::before{content:none}`,
      bracket: '.mbp .eyebrow::before{content:"[";width:auto;height:auto;background:none;color:var(--accent)}.mbp .eyebrow::after{content:"]";color:var(--accent)}',
      hash: '.mbp .eyebrow{font-family:ui-monospace,monospace;letter-spacing:.06em}.mbp .eyebrow::before{content:"//";width:auto;height:auto;background:none;color:var(--accent)}',
      dot: '.mbp .eyebrow::before{width:8px;height:8px;border-radius:50%}',
      tag: '.mbp .eyebrow{display:inline-flex;background:var(--ink);color:var(--bg);padding:6px 10px}.mbp .eyebrow::before{content:none}',
      sticker: '.mbp .eyebrow{display:inline-flex;background:var(--accent2);color:var(--ink);padding:7px 12px;border:2px solid var(--ink);rotate:-2deg;box-shadow:3px 3px 0 var(--ink);font-weight:800}.mbp .eyebrow::before{content:none}',
      smallcaps: '.mbp .eyebrow{text-transform:lowercase;font-variant:small-caps;letter-spacing:.12em;font-size:15px;font-weight:500}',
    };
    if (E[fx.eyebrow]) o.push(E[fx.eyebrow]);

    // headings (the .ht span inside h1/h2)
    const clip = '-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-fill-color:transparent';
    const chrome = t.dark ? 'linear-gradient(180deg,#ffffff 0%,#d4d8de 42%,#6b7280 52%,#e5e7eb 70%,#ffffff 100%)' : 'linear-gradient(180deg,#4d5466 0%,#b9bfcc 38%,#1c2130 52%,#6f778a 78%,#30364a 100%)';
    const H = {
      gradient: `.mbp h1 .ht{background-image:linear-gradient(100deg,var(--ink) 0%,var(--accent) 55%,var(--accent2) 100%);background-size:200% 100%;${clip}}`,
      chrome: `.mbp h1 .ht{background-image:${chrome};background-size:100% 100%;${clip};filter:drop-shadow(0 1px 0 rgba(0,0,0,.25))}`,
      gold: `.mbp :is(h1,h2) .ht{background-image:linear-gradient(180deg,#f8e7a8 0%,#d4af37 45%,#8a6a1f 62%,#f0d77c 100%);${clip}}`,
      sunset: `.mbp h1 .ht{background-image:linear-gradient(180deg,#ffe66d 0%,#ff8e53 35%,#ff2a6d 62%,#b026ff 100%);${clip};filter:drop-shadow(0 0 14px rgba(255,42,109,.45))}`,
      rainbow: `.mbp h1 .ht{background-image:linear-gradient(90deg,#ff3b3b,#ff9f1a,#ffe600,#2bd94a,#1ac6ff,#8b5cff,#ff3bd4,#ff3b3b);background-size:200% 100%;${clip}}`,
      outline: '.mbp h1 .ht{-webkit-text-stroke:1.5px var(--ink);color:transparent;-webkit-text-fill-color:transparent}',
      highlight: `.mbp :is(h1,h2) .ht{background:linear-gradient(transparent 58%,${mix('--accent', 55)} 58% 92%,transparent 92%);-webkit-box-decoration-break:clone;box-decoration-break:clone;padding:0 .06em}`,
      shadow: '.mbp :is(h1,h2) .ht{text-shadow:.06em .06em 0 var(--accent)}',
      glow: `.mbp :is(h1,h2) .ht{text-shadow:0 0 .3em ${mix('--accent', 75)},0 0 .05em var(--accent)}`,
      glitch: '.mbp h1 .ht{text-shadow:-.045em 0 var(--accent),.045em 0 var(--accent2)}',
      misreg: `.mbp :is(h1,h2) .ht{text-shadow:.05em .035em 0 ${mix('--accent', 85)}}`,
      italic: '.mbp :is(h1,h2) .ht{font-style:italic}',
      underline: '.mbp :is(h1,h2) .ht{text-decoration:underline;text-decoration-color:var(--accent);text-decoration-thickness:.07em;text-underline-offset:.12em}',
    };
    if (H[fx.heading]) o.push(H[fx.heading]);

    // images and placeholders
    const I = {
      grayscale: '.mbp .media img{filter:grayscale(1)}',
      sepia: '.mbp .media img{filter:sepia(.55) contrast(1.05) saturate(.9)}',
      contrast: '.mbp .media img{filter:grayscale(1) contrast(1.35)}',
      duotone: '.mbp .media{background:var(--accent)}.mbp .media img{filter:grayscale(1) contrast(1.1);mix-blend-mode:multiply}',
      pixel: '.mbp .media img{image-rendering:pixelated}',
      arch: '.mbp :is(.hero,.gallery,.team) :is(.media,.ph){border-radius:999px 999px var(--r) var(--r)}',
      round: '.mbp :is(.media,.ph){border-radius:max(var(--r),24px)}',
      polaroid: '.mbp :is(.gallery,.team,.posts,.hero) .media,.mbp :is(.gallery,.team,.posts,.hero) .ph{background:#fff;padding:10px 10px 34px;box-shadow:0 8px 22px rgba(0,0,0,.2);border-radius:2px}.mbp figure:nth-child(odd) :is(.media,.ph){rotate:-2deg}.mbp figure:nth-child(even) :is(.media,.ph){rotate:1.5deg}',
      vignette: '.mbp .media{position:relative}.mbp .media::after{content:"";position:absolute;inset:0;box-shadow:inset 0 0 90px rgba(40,20,0,.55);pointer-events:none}.mbp .media img{filter:sepia(.35) contrast(1.05)}',
    };
    if (I[fx.img]) o.push(I[fx.img]);
    const P = {
      plain: '.mbp .ph{background:color-mix(in srgb,var(--ink) 9%,var(--bg))}',
      cross: '.mbp .ph{background:linear-gradient(to top right,transparent calc(50% - 1px),var(--line) calc(50% - 1px) calc(50% + 1px),transparent calc(50% + 1px)),linear-gradient(to bottom right,transparent calc(50% - 1px),var(--line) calc(50% - 1px) calc(50% + 1px),transparent calc(50% + 1px)),var(--surface);border:2px dashed var(--line)}',
      gradient: `.mbp .ph{background:radial-gradient(80% 80% at 20% 20%,${mix('--accent', 70)},transparent 70%),radial-gradient(70% 70% at 80% 80%,${mix('--accent2', 70)},transparent 70%),var(--surface);color:color-mix(in srgb,var(--ink) 55%,transparent)}`,
    };
    if (P[fx.ph]) o.push(P[fx.ph]);

    // shape extras
    if (fx.tilt) {
      const d = fx.tilt >= 2 ? 2.4 : 1.2;
      o.push(`.mbp .card:nth-child(odd){rotate:-${d}deg}.mbp .card:nth-child(even){rotate:${d * 0.8}deg}.mbp .card{transition:rotate .3s,transform .3s}.mbp .card:hover{rotate:0deg}`);
    }
    if (fx.wobble) o.push('.mbp :is(.card,.btn,.media,.ph,input,textarea){border-radius:255px 15px 225px 15px/15px 225px 15px 255px}');
    if (fx.chamfer) o.push('.mbp .card{clip-path:polygon(18px 0,100% 0,100% calc(100% - 18px),calc(100% - 18px) 100%,0 100%,0 18px)}');
    if (fx.dropcap) o.push(`.mbp .text .body p:first-child::first-letter{float:left;font:${t.displayWeight} 4.2em/.8 var(--display);margin:.06em .1em 0 0;color:var(--accent)}`);
    if (fx.surface === 'glass') o.push('.mbp .card,.mbp .nav{-webkit-backdrop-filter:blur(18px) saturate(1.4);backdrop-filter:blur(18px) saturate(1.4)}');
    if (fx.alt === 'surface') o.push('.mbp :where(.p-main)>section:nth-child(even){background:var(--surface)}');
    if (fx.alt === 'color') o.push(`.mbp :where(.p-main)>section:nth-child(4n+2){background:color-mix(in srgb,var(--accent) 14%,var(--bg))}.mbp :where(.p-main)>section:nth-child(4n){background:color-mix(in srgb,var(--accent2) 18%,var(--bg))}`);

    // animated or layered backgrounds
    if (fx.bg === 'aurora') o.push(`.mbp::before{content:"";position:absolute;inset:0 0 auto;height:1700px;z-index:0;pointer-events:none;background:radial-gradient(40% 35% at 20% 10%,${mix('--accent', 55)},transparent 70%),radial-gradient(35% 30% at 80% 5%,${mix('--accent2', 50)},transparent 70%),radial-gradient(40% 30% at 50% 38%,rgba(60,240,197,.28),transparent 70%);filter:blur(30px);animation:mbp-aurora 18s ease-in-out infinite alternate}`);
    if (fx.bg === 'glow') o.push(`.mbp::before{content:"";position:absolute;inset:0 0 auto;height:1300px;z-index:0;pointer-events:none;background:radial-gradient(42% 32% at 72% 0%,${mix('--accent', 38)},transparent 70%),radial-gradient(30% 26% at 8% 14%,${mix('--accent2', 26)},transparent 70%);filter:blur(20px)}`);
    if (fx.bg === 'scanlines') o.push('.mbp::after{content:"";position:absolute;inset:0;pointer-events:none;z-index:3;background:repeating-linear-gradient(180deg,rgba(0,0,0,.22) 0 1px,transparent 1px 3px)}');
    if (fx.bg === 'retrogrid') o.push('.mbp .hero{position:relative;overflow:hidden}.mbp .hero::after{content:"";position:absolute;left:-50%;right:-50%;bottom:0;height:46%;background-image:linear-gradient(var(--accent) 1px,transparent 1px),linear-gradient(90deg,var(--accent) 1px,transparent 1px);background-size:64px 64px;transform:perspective(380px) rotateX(62deg);transform-origin:bottom;opacity:.5;-webkit-mask-image:linear-gradient(transparent,#000 70%);mask-image:linear-gradient(transparent,#000 70%);pointer-events:none;z-index:0}.mbp .hero>.wrap{position:relative;z-index:1}');

    // motion
    if (motion <= 0) o.push('.mbp *,.mbp *::before,.mbp *::after{transition:none!important;animation:none!important}');
    if (motion >= 2) {
      o.push('.mbp .card{transition:transform .35s cubic-bezier(.2,.7,.2,1),box-shadow .35s,rotate .35s}.mbp .card:hover{transform:translateY(-4px)}');
      // four different entrances in turn: the same fade-up on every section reads as generated
      const R0 = '.mbp .pg:not(.f-horizontal)>.p-main>*';
      o.push(`@supports (animation-timeline: view()){${R0}>.wrap{animation:mbp-rise linear both;animation-timeline:view();animation-range:entry 0% entry 55%}${R0}:nth-child(4n+2)>.wrap{animation-name:mbp-fade}${R0}:nth-child(4n+3)>.wrap{animation-name:mbp-slide}${R0}:nth-child(4n)>.wrap{animation-name:mbp-wipe}}`);
    }
    if (motion >= 3) {
      o.push('.mbp .btn{overflow:hidden}.mbp .btn::before{content:"";position:absolute;inset:0;background:linear-gradient(110deg,transparent 30%,rgba(255,255,255,.38) 50%,transparent 70%);transform:translateX(-120%);transition:transform .7s}.mbp .btn:hover::before{transform:translateX(120%)}');
      o.push('.mbp .media img{transition:transform .8s cubic-bezier(.2,.7,.2,1)}.mbp .media:hover img{transform:scale(1.04)}');
      o.push('@supports (animation-timeline: scroll()){.mbp .hero .media img{animation:mbp-drift linear both;animation-timeline:scroll(nearest);animation-range:0 120vh}}');
      if (['gradient', 'rainbow'].includes(fx.heading)) o.push('.mbp h1 .ht{animation:mbp-sheen 7s ease-in-out infinite alternate}');
      if (fx.heading === 'glitch') o.push('.mbp h1 .ht{display:inline-block;animation:mbp-glitch 3.2s infinite}');
      o.push('.mbp .card:hover{box-shadow:var(--sh),0 24px 50px -20px rgba(0,0,0,.35)}');
    }
    return o.join('\n');
  }

  // ---------- 3D and app interface (GUI) sections ----------
  // The 3D object is plain CSS 3D (no libraries, works in the export). Where the browser supports scroll-driven
  // animations it turns with the scroll through its steps; elsewhere it spins slowly on its own.
  const GUI_CSS = `
/* 3D object */
.mbp .o3d{view-timeline:--o3d block;overflow:clip}
.mbp .o3d>.wrap{display:grid;grid-template-columns:1fr 1fr;gap:clamp(24px,5cqi,72px);align-items:start}
.mbp .o3-stage{position:sticky;top:0;height:min(100vh,860px);display:grid;place-items:center;perspective:1200px;perspective-origin:50% 38%}
.mbp .o3-obj{--w:210px;--h:210px;--d:210px;position:relative;width:var(--w);height:var(--h);transform-style:preserve-3d;transform:rotateX(-16deg) rotateY(-30deg);animation:mbp-o3spin 24s linear infinite}
.mbp .o3-obj>i{position:absolute;left:50%;top:50%;display:grid;place-items:center;overflow:hidden;font-style:normal}
.mbp .o3-obj img{width:100%;height:100%;object-fit:cover}
.mbp .o3-l{font:700 clamp(16px,2cqi,24px)/1.1 var(--display);letter-spacing:.02em;text-align:center;padding:12px}
.mbp .fc{background:color-mix(in srgb,var(--accent) 78%,#000);border:1px solid color-mix(in srgb,var(--accent) 60%,#fff);color:var(--accent-ink)}
.mbp .f-front{width:var(--w);height:var(--h);margin:calc(var(--h) / -2) 0 0 calc(var(--w) / -2);transform:translateZ(calc(var(--d) / 2));background:linear-gradient(140deg,var(--accent),color-mix(in srgb,var(--accent2) 70%,var(--accent)))}
.mbp .f-back{width:var(--w);height:var(--h);margin:calc(var(--h) / -2) 0 0 calc(var(--w) / -2);transform:rotateY(180deg) translateZ(calc(var(--d) / 2));background:color-mix(in srgb,var(--accent) 55%,var(--ink))}
.mbp .f-right{width:var(--d);height:var(--h);margin:calc(var(--h) / -2) 0 0 calc(var(--d) / -2);transform:rotateY(90deg) translateZ(calc(var(--w) / 2))}
.mbp .f-left{width:var(--d);height:var(--h);margin:calc(var(--h) / -2) 0 0 calc(var(--d) / -2);transform:rotateY(-90deg) translateZ(calc(var(--w) / 2))}
.mbp .f-top{width:var(--w);height:var(--d);margin:calc(var(--d) / -2) 0 0 calc(var(--w) / -2);transform:rotateX(90deg) translateZ(calc(var(--h) / 2));background:color-mix(in srgb,var(--accent) 70%,#fff)}
.mbp .f-bottom{width:var(--w);height:var(--d);margin:calc(var(--d) / -2) 0 0 calc(var(--w) / -2);transform:rotateX(-90deg) translateZ(calc(var(--h) / 2));background:color-mix(in srgb,var(--accent) 40%,#000)}
.mbp .v-phone .o3-obj{--w:196px;--h:404px;--d:20px}
.mbp .v-phone .fc{border-radius:0;background:color-mix(in srgb,var(--ink) 82%,var(--accent))}
.mbp .v-phone :is(.f-front,.f-back){border-radius:36px;border:6px solid color-mix(in srgb,var(--ink) 88%,#888)}
.mbp .v-phone .f-front{background:linear-gradient(170deg,var(--accent),color-mix(in srgb,var(--accent2) 60%,var(--ink)));box-shadow:inset 0 0 0 2px rgba(255,255,255,.08)}
.mbp .v-phone .f-front::before{content:"";position:absolute;top:10px;left:50%;width:70px;height:20px;margin-left:-35px;border-radius:12px;background:#0b0b0d}
.mbp .v-phone .f-back::before{content:"";position:absolute;top:18px;left:18px;width:58px;height:58px;border-radius:16px;background:#0b0b0d;box-shadow:inset 0 0 0 5px #222}
.mbp .v-phone :is(.f-top,.f-bottom,.f-left,.f-right){width:var(--d)}
.mbp .v-phone :is(.f-top,.f-bottom){width:calc(var(--w) - 40px);margin-left:calc((var(--w) - 40px) / -2)}
.mbp .v-phone :is(.f-left,.f-right){height:calc(var(--h) - 40px);margin-top:calc((var(--h) - 40px) / -2)}
.mbp .v-card .o3-obj{--w:340px;--h:214px;--d:6px}
.mbp .v-card :is(.f-front,.f-back){border-radius:16px}
.mbp .v-card .f-front{place-items:end start;padding:22px;background:linear-gradient(125deg,var(--accent) 0%,color-mix(in srgb,var(--accent2) 80%,var(--accent)) 60%,color-mix(in srgb,var(--accent) 50%,#fff) 100%)}
.mbp .v-card .f-front::before{content:"";position:absolute;top:30%;left:22px;width:46px;height:34px;border-radius:7px;background:linear-gradient(135deg,#f1d98a,#b8933a)}
.mbp .v-card .f-back::before{content:"";position:absolute;top:26px;left:0;right:0;height:40px;background:#111}
.mbp .v-card :is(.f-top,.f-bottom){width:calc(var(--w) - 32px);margin-left:calc((var(--w) - 32px) / -2)}
.mbp .v-card :is(.f-left,.f-right){height:calc(var(--h) - 32px);margin-top:calc((var(--h) - 32px) / -2)}
.mbp .v-layers .o3-obj{--w:260px;--h:180px;transform:rotateX(58deg) rotateZ(-38deg);animation:mbp-o3float 6s ease-in-out infinite alternate}
.mbp .ly{width:var(--w);height:var(--h);margin:calc(var(--h) / -2) 0 0 calc(var(--w) / -2);border-radius:calc(var(--r) + 8px);background:color-mix(in srgb,var(--accent) calc(90% - var(--k) * 18%),var(--surface));border:1px solid color-mix(in srgb,var(--ink) 25%,transparent);color:var(--accent-ink);transform:translateZ(calc((3 - var(--k)) * 46px));box-shadow:0 30px 40px -20px rgba(0,0,0,.35)}
.mbp .ly:not(:first-child){color:var(--ink)}
.mbp .v-globe .o3-obj{--w:280px;--h:280px}
.mbp .rg{width:var(--w);height:var(--h);margin:calc(var(--h) / -2) 0 0 calc(var(--w) / -2);border-radius:50%;border:1.5px solid color-mix(in srgb,var(--accent) 80%,transparent);transform:rotateY(calc(var(--k) * 30deg))}
.mbp .rg.lat{transform:rotateX(90deg)}
.mbp .rg.lat.l2{transform:rotateX(90deg) translateZ(80px) scale(.82)}
.mbp .core{width:46%;height:46%;margin:-23% 0 0 -23%;border-radius:50%;background:radial-gradient(circle at 35% 30%,color-mix(in srgb,var(--accent) 40%,#fff),var(--accent) 55%,color-mix(in srgb,var(--accent) 50%,#000));color:var(--accent-ink)}
.mbp .core .o3-l{font-size:14px}
.mbp .o3-floor{position:absolute;bottom:12%;left:50%;width:240px;height:40px;margin-left:-120px;border-radius:50%;background:radial-gradient(closest-side,color-mix(in srgb,var(--ink) 28%,transparent),transparent);filter:blur(4px)}
.mbp .o3-copy{padding:calc(var(--pad) * .4) 0}
.mbp .o3-step{min-height:min(72vh,640px);display:flex;flex-direction:column;justify-content:center;gap:10px;border-top:1px solid var(--line)}
.mbp .o3-step .num{margin:0}
.mbp .o3-step p{color:var(--muted);max-width:40ch;font-size:18px}
@keyframes mbp-o3spin{from{transform:rotateX(-16deg) rotateY(-30deg)}to{transform:rotateX(-16deg) rotateY(330deg)}}
@keyframes mbp-o3turn{0%{transform:rotateX(-22deg) rotateY(-35deg) scale(.88)}50%{transform:rotateX(14deg) rotateY(160deg) scale(1.06)}100%{transform:rotateX(-8deg) rotateY(325deg) scale(.96)}}
@keyframes mbp-o3float{from{transform:rotateX(58deg) rotateZ(-38deg) translateZ(0)}to{transform:rotateX(52deg) rotateZ(-30deg) translateZ(30px)}}
@keyframes mbp-o3lift{from{transform:translateZ(calc((3 - var(--k)) * 6px))}to{transform:translateZ(calc((3 - var(--k)) * 70px))}}
@keyframes mbp-o3tilt{from{transform:rotateX(64deg) rotateZ(-50deg)}to{transform:rotateX(48deg) rotateZ(-20deg)}}
@supports (animation-timeline: view()){
  .mbp .o3d:not(.v-layers) .o3-obj{animation:mbp-o3turn linear both;animation-timeline:--o3d;animation-range:contain 0% contain 100%}
  .mbp .v-layers .o3-obj{animation:mbp-o3tilt linear both;animation-timeline:--o3d;animation-range:contain 0% contain 100%}
  .mbp .v-layers .ly{animation:mbp-o3lift linear both;animation-timeline:--o3d;animation-range:contain 0% contain 60%}
}
@container (max-width: 760px){
  .mbp .o3d>.wrap{grid-template-columns:1fr}
  .mbp .o3-stage{height:420px;z-index:0}
  .mbp .o3-obj{scale:.72}
  .mbp .o3-step{min-height:0;padding:28px 0}
}
/* chart */
.mbp .ch-head{display:flex;justify-content:space-between;align-items:end;gap:20px;margin-bottom:28px;flex-wrap:wrap}
.mbp .ch-head h2{font-size:clamp(22px,3cqi,34px)}
.mbp .ch-note{font:600 13px/1 var(--body);color:var(--ink);padding:8px 12px;border-radius:999px;background:color-mix(in srgb,var(--accent) 12%,transparent)}
.mbp .ch-bars{display:flex;align-items:flex-end;gap:clamp(6px,1.4cqi,18px);height:240px;border-bottom:1px solid var(--line)}
.mbp .ch-bars .bar{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;gap:6px;position:relative}
.mbp .ch-bars .bar i{display:block;width:100%;max-width:56px;height:calc(var(--v) * 1%);min-height:4px;border-radius:min(var(--r),8px) min(var(--r),8px) 0 0;background:var(--accent);opacity:calc(.45 + var(--v) / 180)}
.mbp .ch-bars .bar:last-child i{opacity:1;background:linear-gradient(180deg,var(--accent2),var(--accent))}
.mbp .ch-bars b{font:600 12px/1 var(--body);font-variant-numeric:tabular-nums}
.mbp .ch-bars span{position:absolute;bottom:-24px;font-size:12px;color:var(--muted)}
.mbp .c-bars .wrap{padding-bottom:26px}
.mbp .ch-area{display:block;width:100%;height:220px;overflow:visible}
.mbp .ch-area polygon{fill:color-mix(in srgb,var(--accent) 18%,transparent)}
.mbp .ch-area polyline{fill:none;stroke:var(--accent);stroke-width:2;vector-effect:non-scaling-stroke;stroke-linejoin:round}
.mbp .ch-x{display:flex;justify-content:space-between;font-size:12px;color:var(--muted);margin-top:10px;border-top:1px solid var(--line);padding-top:8px}
.mbp .ch-prog{display:grid;gap:16px}
.mbp .ch-prog>div{display:grid;grid-template-columns:1fr auto;gap:6px 12px;font-size:15px}
.mbp .ch-prog b{font-variant-numeric:tabular-nums}
.mbp .ch-prog i{grid-column:1/-1;height:8px;border-radius:99px;background:linear-gradient(90deg,var(--accent) calc(var(--v) * 1%),color-mix(in srgb,var(--ink) 9%,transparent) 0)}
/* chat */
.mbp .ct{display:flex;flex-direction:column;max-width:760px;overflow:hidden;padding:0}
.mbp .ct-head{display:flex;align-items:center;gap:12px;padding:14px 18px;border-bottom:1px solid var(--line)}
.mbp .ct-head .logo{font-size:16px}
.mbp .ct-head small{margin-left:auto;color:var(--muted);font-size:13px;display:flex;align-items:center;gap:6px}
.mbp .ct-head small::before{content:"";width:8px;height:8px;border-radius:50%;background:#2fbf71}
.mbp .ct-msgs{display:flex;flex-direction:column;gap:12px;padding:20px 18px}
.mbp .msg{max-width:78%;align-self:flex-start;display:grid;gap:4px}
.mbp .msg b{font-size:12px;color:var(--muted);font-weight:600}
.mbp .msg p{padding:10px 14px;border-radius:16px 16px 16px 4px;background:color-mix(in srgb,var(--ink) 7%,var(--bg));font-size:15px;line-height:1.45}
.mbp .msg.me{align-self:flex-end;text-align:right}
.mbp .msg.me p{background:var(--accent);color:var(--accent-ink);border-radius:16px 16px 4px 16px;text-align:left}
.mbp .ct-in{display:flex;gap:8px;padding:12px;border-top:1px solid var(--line)}
.mbp .ct-in .btn{min-height:44px}
/* kanban */
.mbp .kb{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:14px;margin-top:24px;align-items:start}
.mbp .kb-col{background:color-mix(in srgb,var(--ink) 5%,var(--bg));border-radius:max(var(--r),10px);padding:10px;display:grid;gap:8px}
.mbp .kb-h{display:flex;justify-content:space-between;align-items:center;padding:4px 6px;font-size:14px}
.mbp .kb-h span{font-size:12px;color:var(--muted);background:var(--bg);border-radius:99px;padding:2px 8px}
.mbp .kb-card{padding:12px 14px;font-size:14px;line-height:1.4;display:grid;gap:8px;background:var(--bg)}
.mbp .kb-tag{display:block;width:36px;height:5px;border-radius:9px;background:var(--accent)}
.mbp .kb-tag.t1{background:var(--accent2)}
.mbp .kb-tag.t2{background:var(--muted);width:24px}
/* settings controls */
.mbp .cg-head{margin-bottom:18px}
.mbp .cg-head h2{font-size:clamp(20px,2.6cqi,28px)}
.mbp .cg-head p{color:var(--muted);margin-top:6px}
.mbp .cg{padding:0;overflow:hidden}
.mbp .cg-row{display:flex;align-items:center;justify-content:space-between;gap:20px;padding:14px 20px;border-top:1px solid var(--line)}
.mbp .cg-row:first-child{border-top:0}
.mbp .cg-row b{display:block;font-weight:500;font-size:15px}
.mbp .cg-row small{display:block;color:var(--muted);font-size:13px;margin-top:2px}
.mbp .cg-row input{width:min(220px,46%);padding:8px 12px}
.mbp .tg{flex:none;width:44px;height:26px;border-radius:99px;background:color-mix(in srgb,var(--ink) 18%,var(--bg));position:relative}
.mbp .tg::after{content:"";position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.3);transition:transform .2s}
.mbp .tg.on{background:var(--accent)}
.mbp .tg.on::after{transform:translateX(18px)}
.mbp .sel{flex:none;font-size:14px;padding:7px 12px;border:1px solid var(--line);border-radius:min(var(--r),8px);background:var(--bg)}
.mbp .sel::after{content:" ▾";color:var(--muted)}
.mbp .sl{flex:none;width:min(200px,40%);height:6px;border-radius:9px;background:linear-gradient(90deg,var(--accent) calc(var(--v) * 1%),color-mix(in srgb,var(--ink) 14%,transparent) 0);position:relative}
.mbp .sl i{position:absolute;top:50%;left:calc(var(--v) * 1%);width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:#fff;border:2px solid var(--accent)}
.mbp .btn.sm{min-height:34px;padding:0 14px;font-size:13px}
.mbp .btn.sm::after{content:none}
/* player */
.mbp .pl{display:grid;grid-template-columns:minmax(120px,220px) 1fr;gap:24px;padding:20px;align-items:center}
.mbp .pl-cover :is(.media,.ph){aspect-ratio:1;min-height:0}
.mbp .pl-main{display:grid;gap:6px}
.mbp .pl-t{font:700 clamp(20px,2.6cqi,30px)/1.1 var(--display)}
.mbp .pl-a{color:var(--muted)}
.mbp .pl-bar{height:5px;border-radius:9px;margin-top:16px;background:linear-gradient(90deg,var(--accent) calc(var(--v) * 1%),color-mix(in srgb,var(--ink) 14%,transparent) 0);position:relative}
.mbp .pl-bar i{position:absolute;top:50%;left:calc(var(--v) * 1%);width:13px;height:13px;margin:-6.5px 0 0 -6.5px;border-radius:50%;background:var(--ink)}
.mbp .pl-time{font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums}
.mbp .pl-ctl{display:flex;gap:22px;align-items:center;font-size:20px;margin-top:8px}
.mbp .pl-ctl .play{display:grid;place-items:center;width:54px;height:54px;border-radius:50%;background:var(--accent);color:var(--accent-ink);font-size:18px}
.mbp .pl-q{grid-column:1/-1;list-style:none;margin:6px 0 0;padding:12px 0 0;border-top:1px solid var(--line);display:grid;gap:8px;counter-reset:q;font-size:14px;color:var(--muted)}
.mbp .pl-q li{counter-increment:q;display:flex;gap:12px}
.mbp .pl-q li::before{content:counter(q);width:16px;color:var(--accent);font-variant-numeric:tabular-nums}
/* inbox */
.mbp .ib{display:grid;grid-template-columns:minmax(220px,38%) 1fr;padding:0;overflow:hidden;min-height:380px}
.mbp .ib-list{border-right:1px solid var(--line)}
.mbp .ib-h{padding:14px 16px;font:600 13px/1 var(--body);letter-spacing:.08em;text-transform:uppercase;color:var(--muted);border-bottom:1px solid var(--line)}
.mbp .ib-item{padding:12px 16px;border-bottom:1px solid var(--line);display:grid;gap:3px}
.mbp .ib-item.on{background:color-mix(in srgb,var(--accent) 12%,var(--bg));box-shadow:inset 3px 0 0 var(--accent)}
.mbp .ib-m{display:flex;justify-content:space-between;gap:8px;font-size:12px;color:var(--muted)}
.mbp .ib-m em{font-style:normal;font-weight:700;color:var(--accent-ink);background:var(--accent);padding:1px 7px;border-radius:99px}
.mbp .ib-item b{font-size:14px;font-weight:600}
.mbp .ib-item p{font-size:13px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mbp .ib-detail{padding:24px clamp(18px,3cqi,36px);display:grid;gap:12px;align-content:start}
.mbp .ib-from{font-size:13px;color:var(--muted)}
.mbp .ib-detail p{color:var(--muted);max-width:60ch}
.mbp .ib-act{display:flex;gap:18px;align-items:center;margin-top:12px}
/* sign-in */
.mbp .si{width:min(420px,100%);margin:0 auto;padding:clamp(24px,4cqi,40px);display:grid;gap:14px}
.mbp .si .brand{font:700 18px/1 var(--display);margin-bottom:6px}
.mbp .si h2{font-size:clamp(24px,3cqi,32px)}
.mbp .si>p{color:var(--muted)}
.mbp .si label{display:grid;gap:6px;font-size:14px;color:var(--muted)}
.mbp .si .btn{width:100%}
.mbp .si-or{display:flex;align-items:center;gap:10px;font-size:12px;color:var(--muted);text-transform:uppercase;letter-spacing:.1em}
.mbp .si-or::before,.mbp .si-or::after{content:"";flex:1;height:1px;background:var(--line)}
.mbp .si-alt{font:500 15px/1 var(--body);min-height:46px;border:1px solid var(--line);border-radius:var(--r);background:var(--bg);color:var(--ink);cursor:pointer}
.mbp .si small{color:var(--muted);font-size:13px;text-align:center}
@container (max-width: 620px){
  .mbp .ib{grid-template-columns:1fr}
  .mbp .ib-detail{display:none}
  .mbp .pl{grid-template-columns:1fr}
  .mbp .cg-row{flex-wrap:wrap}
}
/* tab bar (phone and tablet frames) */
.mbp .tabbar{position:sticky;bottom:0;z-index:6;display:flex;justify-content:space-around;padding:8px 6px 16px;background:color-mix(in srgb,var(--bg) 92%,transparent);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);border-top:1px solid var(--line);font:500 11px/1 var(--body);color:var(--muted)}
.mbp .tabbar span{display:grid;justify-items:center;gap:5px;min-width:52px}
.mbp .tabbar i{width:22px;height:22px;border:2px solid currentColor;border-radius:7px}
.mbp .tabbar span:nth-child(2) i{border-radius:50%}
.mbp .tabbar span:nth-child(3) i{border-radius:3px 3px 11px 11px}
.mbp .tabbar span:nth-child(4) i{border-radius:50% 50% 6px 6px}
.mbp .tabbar .on{color:var(--accent)}
.mbp .tabbar .on i{background:currentColor}
@keyframes mbp-tilt{from{transform:rotateX(26deg) translateY(70px) scale(.9);opacity:.2}to{transform:none;opacity:1}}
@keyframes mbp-zoomin{from{transform:scale(.74);opacity:.15;border-radius:56px}to{transform:none;opacity:1;border-radius:0}}
@keyframes mbp-flow{0%{transform:rotateY(42deg) scale(.84);opacity:.45}50%{transform:none;opacity:1}100%{transform:rotateY(-42deg) scale(.84);opacity:.45}}`;

  // ---------- page frames (one per layout) ----------
  const SIDE_NAV = (f) => `
.mbp .f-${f} .nav{border-bottom:0;padding:36px 0}
.mbp .f-${f} .nav .wrap{flex-direction:column;align-items:flex-start;gap:28px;width:calc(100% - 48px)}
.mbp .f-${f} .nav ul{display:flex;flex-direction:column;margin:0;gap:12px;font-size:16px}
.mbp .f-${f} .banner .wrap{width:calc(100% - 32px)}
@container mbp (max-width: 900px){
  .mbp .f-${f}{display:block}
  .mbp .f-${f}>.p-lead{position:static;min-height:0;border-right:0}
  .mbp .f-${f} .nav{padding:18px 0;border-bottom:1px solid var(--line)}
  .mbp .f-${f} .nav .wrap{flex-direction:row;align-items:center;width:calc(100% - 40px)}
  .mbp .f-${f} .nav ul{display:none}
}`;
  const CARD_SECTION = 'background:var(--card);border:var(--bw) solid var(--cl);box-shadow:var(--sh)';
  const FRAME_CSS = {
    stack: '',
    narrow: '.mbp .f-narrow>:is(.p-lead,.p-main,.p-tail){max-width:760px;margin-inline:auto}.mbp .f-narrow .nav{border-bottom:0}',
    article: `.mbp .f-article>.p-main>*{max-width:780px;margin-inline:auto}
.mbp .f-article>.p-main>:is([data-k=gallery],[data-k=quote],[data-k=newsletter]){max-width:1180px}
.mbp .f-article .text .body{font-size:20px;line-height:1.75}
.mbp .f-article>.p-main>[data-k=hero]{text-align:left}`,
    center: `.mbp .f-center>:is(.p-lead,.p-main,.p-tail)>*{max-width:920px;margin-inline:auto;text-align:center}
.mbp .f-center :is(.eyebrow,.actions,.note,.logos .wrap,.logos ul,.nav .wrap,.row-head){justify-content:center}
.mbp .f-center .nav .wrap{flex-direction:column;gap:14px}
.mbp .f-center .nav ul{margin:0}
.mbp .f-center :is(.lead,blockquote,.mlist,h1,h2,.statement .big){margin-inline:auto}
.mbp .f-center .hero.split .wrap{align-items:center}
.mbp .f-center :is(.mlist,details,.form,.footer .top,.tl,.plan,.nl form){text-align:left}
.mbp .f-center>.p-main>*{border-top:0}`,
    sidebar: `.mbp .f-sidebar{display:grid;grid-template-columns:clamp(200px,22cqi,280px) minmax(0,1fr)}
.mbp .f-sidebar>.p-lead{grid-row:1/span 2;position:sticky;top:0;align-self:start;min-height:100vh;border-right:1px solid var(--line);background:var(--bg)}
.mbp .f-sidebar>.p-main,.mbp .f-sidebar>.p-tail{grid-column:2}${SIDE_NAV('sidebar')}`,
    split: `.mbp .f-split>.p-main{display:grid;grid-template-columns:minmax(0,var(--col-l,1fr)) minmax(0,var(--col-r,1fr))}
.mbp .f-split>.p-main>:first-child{grid-row:1/span 60;position:sticky;top:0;align-self:start;min-height:100vh;display:flex;flex-direction:column;justify-content:center;background:var(--surface);border-top:0}
.mbp .f-split>.p-main>:not(:first-child){grid-column:2}
@container mbp (max-width: 900px){.mbp .f-split>.p-main{display:block}.mbp .f-split>.p-main>:first-child{position:static;min-height:0}}`,
    boxed: `.mbp.F-boxed{padding:clamp(0px,3cqi,44px);background-color:color-mix(in srgb,var(--bg),var(--ink) 7%)}
.mbp .f-boxed{max-width:1240px;margin:0 auto;background:var(--bg);border-radius:calc(var(--r) + 14px);overflow:clip;box-shadow:0 1px 3px rgba(0,0,0,.08),0 40px 80px -36px rgba(0,0,0,.4)}`,
    framed: `.mbp.F-framed{padding:clamp(8px,1.6cqi,20px);background-color:var(--accent);background-image:none}
.mbp.F-framed::before{display:none}
.mbp .f-framed{background:var(--bg);border-radius:calc(var(--r) * .6 + 4px);overflow:clip;min-height:calc(100vh - 40px)}
.mbp .f-framed>.p-lead{position:sticky;top:0;z-index:5;background:var(--bg)}`,
    bento: `.mbp .f-bento>.p-main{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:14px;padding:14px;grid-auto-flow:dense}
.mbp .f-bento>.p-main>*{grid-column:span 3;${CARD_SECTION};border-radius:calc(var(--r) + 8px);padding:clamp(28px,4cqi,56px) 0;overflow:hidden}
.mbp .f-bento>.p-main>:is([data-k=features],[data-k=pricing],[data-k=bento],[data-k=marquee],[data-k=logos],[data-k=table],[data-k=products],[data-k=posts],[data-k=timeline],[data-k=gallery],[data-k=team]){grid-column:span 6}
.mbp .f-bento>.p-main>[data-k=hero]{grid-column:span 4;grid-row:span 2}
.mbp .f-bento>.p-main>[data-k=stats]{grid-column:span 2;grid-row:span 2;background:var(--accent);color:var(--accent-ink)}
.mbp .f-bento>.p-main>[data-k=stats] .l{color:inherit;opacity:.8;border-color:currentColor}
.mbp .f-bento .stats .grid{grid-template-columns:1fr}
.mbp .f-bento .rule{border-top-color:transparent}
@container mbp (max-width: 760px){.mbp .f-bento>.p-main>*{grid-column:1/-1!important;grid-row:auto!important}}`,
    cards: `.mbp .f-cards>.p-main{display:grid;gap:18px;padding:18px}
.mbp .f-cards>.p-main>*{position:sticky;top:calc(14px + var(--i,0) * 12px);background:var(--bg);border:max(var(--bw),1px) solid var(--cl);border-radius:calc(var(--r) + 12px);box-shadow:0 -12px 40px -24px rgba(0,0,0,.4),var(--sh);min-height:min(78vh,760px);display:flex;flex-direction:column;justify-content:center}
.mbp .f-cards>.p-main>:nth-child(even){background:var(--surface)}
.mbp .f-cards>.p-main>:nth-child(even) .card{background:var(--bg)}`,
    slides: `.mbp .f-slides>.p-main>*{min-height:100vh;display:flex;flex-direction:column;justify-content:center;position:relative;scroll-snap-align:start;border-top:0}
.mbp .f-slides>.p-main>:nth-child(even){background:var(--surface)}
.mbp .f-slides>.p-main>*::after{content:attr(data-n);position:absolute;right:28px;bottom:22px;font:600 12px/1 var(--body);letter-spacing:.14em;color:var(--muted)}`,
    horizontal: `.mbp .f-horizontal>.p-main{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;overscroll-behavior-x:contain;scrollbar-width:thin}
.mbp .f-horizontal>.p-main>*{flex:0 0 min(88%,1180px);min-height:min(82vh,820px);display:flex;flex-direction:column;justify-content:center;scroll-snap-align:start;border-right:1px solid var(--line);border-top:0}
.mbp .f-horizontal>.p-main>:nth-child(even){background:var(--surface)}
@container mbp (max-width: 620px){.mbp .f-horizontal>.p-main{display:block}.mbp .f-horizontal>.p-main>*{min-height:0;border-right:0}}`,
    window: `.mbp.F-window{padding:clamp(14px,4cqi,56px);background-color:color-mix(in srgb,var(--bg),var(--ink) 9%)}
.mbp .f-window{max-width:1280px;margin:0 auto;background:var(--bg);border:1px solid var(--line);border-radius:14px;overflow:clip;box-shadow:0 2px 6px rgba(0,0,0,.08),0 40px 90px -30px rgba(0,0,0,.45)}`,
    desktop: `.mbp.F-desktop{background-color:color-mix(in srgb,var(--accent2) 45%,var(--surface))}
.mbp .f-desktop>.p-main{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:26px;padding:26px;align-items:start}
.mbp .f-desktop>.p-main>*{grid-column:span 6;position:relative;background:var(--bg);border:2px solid var(--ink);border-radius:min(var(--r),10px);box-shadow:6px 6px 0 color-mix(in srgb,var(--ink) 35%,transparent);padding:0 0 clamp(24px,3cqi,40px);overflow:hidden}
.mbp .f-desktop>.p-main>*::before{content:attr(data-t);display:flex;align-items:center;height:32px;padding:0 44px 0 12px;margin-bottom:clamp(20px,3cqi,36px);background:var(--accent);color:var(--accent-ink);font:700 12px/1 var(--body);letter-spacing:.04em;white-space:nowrap;overflow:hidden}
.mbp .f-desktop>.p-main>*::after{content:"✕";position:absolute;top:0;right:0;width:32px;height:32px;display:grid;place-items:center;font-size:12px;color:var(--accent-ink)}
.mbp .f-desktop>.p-main>:nth-child(4n+1){grid-column:1/span 7}
.mbp .f-desktop>.p-main>:nth-child(4n+2){grid-column:8/span 5;margin-top:48px}
.mbp .f-desktop>.p-main>:nth-child(4n+3){grid-column:2/span 5}
.mbp .f-desktop>.p-main>:nth-child(4n){grid-column:7/span 6;margin-top:-24px}
.mbp .f-desktop .p-lead .nav{background:var(--surface);padding:8px 0;border-bottom:2px solid var(--ink)}
.mbp .f-desktop .p-tail .footer{background:var(--surface);border-top:2px solid var(--ink);padding:24px 0}
.mbp .f-desktop .p-tail .footer .note{margin-top:20px}
.mbp .f-desktop .hero.fullbleed{min-height:420px}
@container mbp (max-width: 760px){.mbp .f-desktop>.p-main>*{grid-column:1/-1!important;margin-top:0!important}}`,
    terminal: `.mbp.F-terminal{padding:clamp(10px,3cqi,40px);background-color:color-mix(in srgb,var(--bg),#000 35%)}
.mbp .f-terminal{max-width:1200px;margin:0 auto;border:1px solid var(--line);border-radius:10px;overflow:clip;box-shadow:0 30px 80px -30px rgba(0,0,0,.6);background:var(--bg)}
.mbp .f-terminal .chrome span{background:none;border:0;font-family:ui-monospace,monospace}
.mbp .f-terminal>.p-main>*{padding:calc(var(--pad) * .55) 0;border-top:0}
.mbp .f-terminal>.p-main>*::before{content:"$ cat ./" attr(data-k) ".md";display:block;width:min(1180px,100% - 64px);margin:0 auto 22px;font:500 13px/1.2 ui-monospace,'Cascadia Mono',Consolas,monospace;color:var(--accent)}
.mbp .f-terminal>.p-main>[data-k=hero]::before{content:"$ ./welcome --interactive"}
.mbp .f-terminal>.p-tail::after{content:"$ ▍";display:block;width:min(1180px,100% - 64px);margin:0 auto;padding:0 0 28px;font:500 14px/1 ui-monospace,monospace;color:var(--accent);animation:mbp-blink 1s steps(1) infinite}`,
    magazine: `.mbp .f-magazine>.p-main{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));grid-auto-flow:dense}
.mbp .f-magazine>.p-main>*{grid-column:span 12;border-top:2px solid var(--ink)}
.mbp .f-magazine>.p-main>[data-k=hero]{border-top:0}
.mbp .f-magazine>.p-main>:is([data-k=text],[data-k=features],[data-k=gallery],[data-k=timeline],[data-k=faq],[data-k=code]){grid-column:span 8}
.mbp .f-magazine>.p-main>:is([data-k=quote],[data-k=stats],[data-k=cta],[data-k=newsletter],[data-k=statement],[data-k=team],[data-k=links]){grid-column:span 4;border-left:1px solid var(--line)}
.mbp .f-magazine .text .body{columns:2;column-gap:36px}
.mbp .f-magazine .text .body p:first-child::first-letter{float:left;font:${'700'} 3.6em/.8 var(--display);margin:.05em .08em 0 0}
.mbp .f-magazine .stats .grid{grid-template-columns:1fr}
.mbp .f-magazine .nl{grid-template-columns:1fr;padding:0;background:none;border:0;box-shadow:none}
@container mbp (max-width: 900px){.mbp .f-magazine>.p-main>*{grid-column:1/-1!important;border-left:0!important}}`,
    newspaper: `.mbp .f-newspaper .p-lead .nav{border-bottom:0;padding:28px 0 0}
.mbp .f-newspaper .nav .wrap{flex-direction:column;gap:16px;text-align:center}
.mbp .f-newspaper .nav .brand{font-size:clamp(36px,8cqi,112px);line-height:1}
.mbp .f-newspaper .nav ul{margin:0;justify-content:center;border-block:1px solid var(--ink);padding:10px 0;width:100%}
.mbp .f-newspaper .nav .btn{display:none}
.mbp .f-newspaper .p-lead::after{content:"Late edition · Printed on the web · Free";display:block;text-align:center;font:600 11px/1 var(--body);letter-spacing:.2em;text-transform:uppercase;color:var(--muted);padding:12px 0 14px;border-bottom:4px double var(--ink);width:min(1180px,100% - 40px);margin:0 auto}
.mbp .f-newspaper>.p-main{columns:3 300px;column-gap:0;column-rule:1px solid var(--line);width:min(1180px,100% - 24px);margin:0 auto}
.mbp .f-newspaper>.p-main>*{break-inside:avoid;padding:28px 0;border-top:0}
.mbp .f-newspaper>.p-main>:is([data-k=hero],[data-k=stats],[data-k=gallery],[data-k=statement],[data-k=marquee],[data-k=logos],[data-k=posts],[data-k=table]){column-span:all;border-bottom:1px solid var(--ink)}
.mbp .f-newspaper>.p-main>*>.wrap{width:calc(100% - 36px)}`,
    timeline: `.mbp .f-timeline>.p-main{position:relative;--tl:clamp(20px,5cqi,64px)}
.mbp .f-timeline>.p-main::before{content:"";position:absolute;left:var(--tl);top:0;bottom:0;width:2px;background:var(--line)}
.mbp .f-timeline>.p-main>*{position:relative;border-top:0;padding-top:calc(var(--pad) * .7 + 34px)}
.mbp .f-timeline>.p-main>*>.wrap{width:auto;max-width:1080px;margin-left:calc(var(--tl) + 48px);margin-right:clamp(20px,5cqi,64px)}
.mbp .f-timeline>.p-main>*::before{content:"";position:absolute;left:calc(var(--tl) - 8px);top:calc(var(--pad) * .7 - 4px);width:18px;height:18px;border-radius:50%;background:var(--bg);border:3px solid var(--accent);z-index:2}
.mbp .f-timeline>.p-main .eyebrow{display:none}
.mbp .f-timeline>.p-main>*::after{content:attr(data-n) " · " attr(data-t);position:absolute;left:calc(var(--tl) + 48px);top:calc(var(--pad) * .7);font:600 11px/1 var(--body);letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}`,
    zigzag: `.mbp .f-zigzag>.p-main>*{position:relative;overflow:clip}
.mbp .f-zigzag>.p-main>*>.wrap{width:min(900px,74%);margin-left:6%;position:relative;z-index:1}
.mbp .f-zigzag>.p-main>:nth-child(even)>.wrap{margin-left:auto;margin-right:6%}
.mbp .f-zigzag>.p-main>*::after{content:attr(data-n);position:absolute;top:50%;right:4%;transform:translateY(-50%);font:800 clamp(90px,20cqi,280px)/1 var(--display);color:color-mix(in srgb,var(--ink) 7%,transparent);z-index:0;pointer-events:none}
.mbp .f-zigzag>.p-main>:nth-child(even)::after{right:auto;left:4%}
@container mbp (max-width: 760px){.mbp .f-zigzag>.p-main>*>.wrap,.mbp .f-zigzag>.p-main>:nth-child(even)>.wrap{width:calc(100% - 40px);margin:0 auto}}`,
    docs: `.mbp .f-docs{display:grid;grid-template-columns:minmax(200px,250px) minmax(0,1fr);grid-template-areas:"lead lead" "toc main" "tail tail"}
.mbp .f-docs>.p-lead{grid-area:lead;position:sticky;top:0;z-index:5;background:var(--bg);border-bottom:1px solid var(--line)}
.mbp .f-docs .nav{border-bottom:0;padding:16px 0}
.mbp .f-docs .nav .wrap{width:calc(100% - 48px);max-width:none}
.mbp .f-docs>.toc{grid-area:toc;position:sticky;top:72px;align-self:start;padding:36px 20px 36px 24px;max-height:calc(100vh - 80px);overflow:auto;border-right:1px solid var(--line)}
.mbp .f-docs>.p-main{grid-area:main;min-width:0}
.mbp .f-docs>.p-main>*{max-width:900px;padding:calc(var(--pad) * .42) 0;border-top:0}
.mbp .f-docs>.p-main>*>.wrap{width:calc(100% - 72px);margin-left:48px}
.mbp .f-docs>.p-tail{grid-area:tail}
.mbp .toc b{display:block;font:600 12px/1 var(--body);letter-spacing:.12em;text-transform:uppercase;color:var(--muted);margin-bottom:14px}
.mbp .toc ol{list-style:none;margin:0;padding:0;display:grid;gap:2px}
.mbp .toc a{display:block;padding:7px 10px;border-radius:6px;text-decoration:none;font-size:14px;color:var(--muted)}
.mbp .toc li:first-child a{color:var(--ink);background:var(--surface)}
.mbp .f-docs :is(.head,.text .wrap,.faq .wrap){grid-template-columns:1fr;gap:18px}
.mbp .f-docs .head{margin-bottom:32px}
@container mbp (max-width: 900px){.mbp .f-docs{display:block}.mbp .f-docs>.toc{display:none}.mbp .f-docs>.p-main>*>.wrap{width:calc(100% - 40px);margin:0 auto}}`,
    dashboard: `.mbp .f-dashboard{display:grid;grid-template-columns:232px minmax(0,1fr);background:var(--surface)}
.mbp .f-dashboard>.p-lead{grid-row:1/span 2;position:sticky;top:0;align-self:start;min-height:100vh;background:var(--bg);border-right:1px solid var(--line)}
.mbp .f-dashboard>.p-main{grid-column:2;display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:16px;padding:20px;align-content:start}
.mbp .f-dashboard>.p-tail{grid-column:2}
.mbp .f-dashboard>.p-main>*{grid-column:span 6;background:var(--bg);border:1px solid var(--line);border-radius:max(var(--r),8px);padding:26px 0;box-shadow:var(--sh)}
.mbp .f-dashboard>.p-main>[data-k=hero]{grid-column:span 12;background:none;border:0;box-shadow:none;padding:10px 0}
.mbp .f-dashboard>.p-main>:is([data-k=stats],[data-k=features],[data-k=bento],[data-k=products],[data-k=posts],[data-k=logos],[data-k=marquee],[data-k=pricing]){grid-column:span 12}
.mbp .f-dashboard>.p-main>:is([data-k=table],[data-k=gallery]){grid-column:span 8}
.mbp .f-dashboard>.p-main>:is([data-k=timeline],[data-k=quote],[data-k=newsletter]){grid-column:span 4}
.mbp .f-dashboard>.p-main>[data-k=stats]{background:none;border:0;box-shadow:none;padding:0}
.mbp .f-dashboard>.p-main .wrap{width:calc(100% - 48px)}
.mbp .f-dashboard .hero h1{font-size:clamp(28px,3.4cqi,42px)}
.mbp .f-dashboard h2{font-size:22px}
.mbp .f-dashboard h3{font-size:16px}
.mbp .f-dashboard .head{grid-template-columns:1fr;gap:6px;margin-bottom:20px}
.mbp .f-dashboard .stats .grid{gap:16px}
.mbp .f-dashboard .stats .grid>div{background:var(--bg);border:1px solid var(--line);border-radius:max(var(--r),8px);padding:20px;box-shadow:var(--sh)}
.mbp .f-dashboard .stats .v{font-size:clamp(30px,4cqi,44px)}
.mbp .f-dashboard .stats .l{border:0;padding:0}
.mbp .f-dashboard :is(.tl,.tbl,.grid,.plist){margin-top:18px}
.mbp .f-dashboard .tl li{grid-template-columns:1fr;gap:4px;padding:14px 0}
.mbp .f-dashboard .features.cards .item{padding:20px}
.mbp .f-dashboard .footer{padding:24px 0;border-top:0}
.mbp .f-dashboard .footer .note{margin-top:8px}${SIDE_NAV('dashboard')}
@container mbp (max-width: 900px){.mbp .f-dashboard>.p-main>*{grid-column:1/-1!important}}`,
    gutter: `.mbp .f-gutter>.p-main>*{display:grid;grid-template-columns:minmax(130px,20%) minmax(0,1fr);border-top:1px solid var(--line)}
.mbp .f-gutter>.p-main>*::before{content:attr(data-n) "\\A" attr(data-t);white-space:pre-wrap;padding:6px 16px 0 32px;font:600 12px/1.7 var(--body);letter-spacing:.12em;text-transform:uppercase;color:var(--muted);position:sticky;top:24px;align-self:start}
.mbp .f-gutter>.p-main .eyebrow{display:none}
.mbp .f-gutter>.p-main>*>:is(.wrap,.mq){width:auto;margin:0 32px 0 0;min-width:0}
@container mbp (max-width: 760px){.mbp .f-gutter>.p-main>*{display:block}.mbp .f-gutter>.p-main>*::before{display:block;position:static;padding:0 20px 16px}.mbp .f-gutter>.p-main>*>.wrap{margin:0 auto;width:calc(100% - 40px)}}`,
    linkbio: `.mbp .f-linkbio{padding:clamp(24px,6cqi,64px) 0}
.mbp .f-linkbio>:is(.p-lead,.p-main,.p-tail){max-width:540px;margin-inline:auto}
.mbp .f-linkbio>.p-main>*{padding:18px 0;text-align:center;border-top:0}
.mbp .f-linkbio :is(.eyebrow,.actions,.nl form){justify-content:center}
.mbp .f-linkbio .nl{grid-template-columns:1fr;padding:24px}
.mbp .f-linkbio .footer{border-top:0;padding:24px 0}
.mbp .f-linkbio .footer .top{grid-template-columns:1fr;text-align:center}
.mbp .f-linkbio .footer .note{margin-top:10px}`,
    masonry: `.mbp .f-masonry>.p-main{columns:3 300px;column-gap:18px;padding:18px}
.mbp .f-masonry>.p-main>*{break-inside:avoid;margin-bottom:18px;${CARD_SECTION};border-radius:calc(var(--r) + 6px);padding:36px 0}
.mbp .f-masonry>.p-main>:nth-child(3n+2){background:var(--surface)}
.mbp .f-masonry>.p-main>[data-k=hero]{column-span:all;background:none;border:0;box-shadow:none}
.mbp .f-masonry .rule{border-top-color:transparent}`,
    gridlines: `.mbp .f-gridlines{background-image:linear-gradient(90deg,color-mix(in srgb,var(--line) 40%,transparent) 1px,transparent 1px);background-size:calc(100% / 12) 100%}
.mbp .f-gridlines>:is(.p-lead,.p-main,.p-tail)>*{border-bottom:1px solid var(--ink);border-top:0}
.mbp .f-gridlines .wrap{width:calc(100% / 12 * 10);margin-left:calc(100% / 12)}
.mbp .f-gridlines h1{font-size:clamp(56px,10cqi,180px);line-height:.9}
.mbp .f-gridlines .nav{border-bottom:1px solid var(--ink)}
@container mbp (max-width: 620px){.mbp .f-gridlines .wrap{width:calc(100% - 40px);margin:0 auto}}`,
    book: `.mbp .f-book>:is(.p-lead,.p-main,.p-tail){max-width:740px;margin-inline:auto}
.mbp .f-book>.p-main{counter-reset:ch}
.mbp .f-book>.p-main>*{padding:calc(var(--pad) * .8) 0;border-top:0}
.mbp .f-book>.p-main>*::before{counter-increment:ch;content:"Chapter " counter(ch,upper-roman);display:block;text-align:center;font:500 13px/1 var(--body);letter-spacing:.24em;text-transform:uppercase;color:var(--accent);margin-bottom:28px}
.mbp .f-book>.p-main>[data-k=hero]::before{counter-increment:none;content:"✦"}
.mbp .f-book>.p-main>*:not(:last-child)::after{content:"❦";display:block;text-align:center;font-size:22px;color:var(--muted);margin-top:calc(var(--pad) * .6)}
.mbp .f-book :is(h1,h2){text-align:center;margin-inline:auto}
.mbp .f-book :is(.eyebrow,.actions,.note){justify-content:center}
.mbp .f-book .hero .lead{margin-inline:auto;text-align:center}
.mbp .f-book .text .body{font-size:19px;line-height:1.75;text-align:justify;hyphens:auto}
.mbp .f-book .text .body p:first-child::first-letter{float:left;font:400 4.4em/.78 var(--display);margin:.08em .1em 0 0;color:var(--accent)}
.mbp .f-book .quote blockquote{margin-inline:auto;text-align:center}
.mbp .f-book .quote .who{text-align:center}`,
    panels: `.mbp .f-panels>.p-main{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:12px;padding:12px;background:var(--ink)}
.mbp .f-panels>.p-main>*{grid-column:span 3;background:var(--bg);position:relative;padding:clamp(40px,4cqi,64px) 0 clamp(28px,4cqi,56px);overflow:hidden;border-top:0}
.mbp .f-panels>.p-main>:nth-child(5n+1){grid-column:span 6}
.mbp .f-panels>.p-main>:nth-child(5n+2){grid-column:span 4}
.mbp .f-panels>.p-main>:nth-child(5n+3){grid-column:span 2}
.mbp .f-panels>.p-main>:nth-child(3n+2){background:var(--surface)}
.mbp .f-panels>.p-main .eyebrow{display:none}
.mbp .f-panels>.p-main>*::before{content:attr(data-t);position:absolute;top:0;left:0;z-index:2;background:var(--accent2);color:var(--ink);font:700 12px/1 var(--body);letter-spacing:.06em;text-transform:uppercase;padding:8px 12px;border-right:2px solid var(--ink);border-bottom:2px solid var(--ink)}
@container mbp (max-width: 760px){.mbp .f-panels>.p-main>*{grid-column:1/-1!important}}`,
    receipt: `.mbp.F-receipt{background-color:color-mix(in srgb,var(--bg),var(--ink) 12%);padding:clamp(16px,5cqi,64px) 12px}
.mbp .f-receipt{max-width:440px;margin:0 auto;background:var(--bg);padding:12px 0 34px;-webkit-mask:linear-gradient(#000 0 0) top/100% calc(100% - 10px) no-repeat,conic-gradient(from -45deg at bottom,#0000,#000 1deg 89deg,#0000 90deg) bottom/16px 10px repeat-x;mask:linear-gradient(#000 0 0) top/100% calc(100% - 10px) no-repeat,conic-gradient(from -45deg at bottom,#0000,#000 1deg 89deg,#0000 90deg) bottom/16px 10px repeat-x}
.mbp .f-receipt>:is(.p-lead,.p-main,.p-tail)>*{text-align:center;padding:24px 0;border-top:2px dashed var(--line)}
.mbp .f-receipt>.p-main>:first-child{border-top:0}
.mbp .f-receipt :is(.eyebrow,.actions,.note){justify-content:center}
.mbp .f-receipt :is(.mlist,details){text-align:left}
.mbp .f-receipt .lead{margin-inline:auto}
.mbp .f-receipt h1{font-size:clamp(28px,9cqi,40px)}
.mbp .f-receipt h2{font-size:24px}
.mbp .f-receipt .mrow{font-size:16px}
.mbp .f-receipt>.p-tail::after{content:"*** THANK YOU ***";display:block;text-align:center;font:600 13px/1 ui-monospace,monospace;letter-spacing:.2em;padding-top:10px;color:var(--muted)}
.mbp .f-receipt .footer .top{grid-template-columns:1fr}
.mbp .f-receipt .footer .note{margin-top:12px}`,
    bizcard: `.mbp .f-bizcard{min-height:100vh;display:grid;place-items:center;align-content:center;gap:18px;padding:32px 16px}
.mbp .f-bizcard>.p-main{width:min(560px,100%);${CARD_SECTION};border-radius:calc(var(--r) + 10px);padding:18px 0}
.mbp .f-bizcard>.p-main>*{padding:22px 0;text-align:center;border-top:0}
.mbp .f-bizcard>:is(.p-tail,.p-lead){width:min(560px,100%)}
.mbp .f-bizcard .footer{border:0;padding:0}
.mbp .f-bizcard .footer .top{grid-template-columns:1fr;text-align:center}
.mbp .f-bizcard .footer .note{margin-top:8px}
.mbp .f-bizcard .footer .brand{font-size:18px}`,
    // ----- 3D scroll frames -----
    depth: `.mbp .f-depth>.p-main{perspective:1400px;perspective-origin:50% 0}
.mbp .f-depth>.p-main>*{transform-origin:50% 0;border-top:0}
.mbp .f-depth>.p-main>:nth-child(even){background:var(--surface)}
@supports (animation-timeline: view()){.mbp .f-depth>.p-main>:not([data-k=object3d]){animation:mbp-tilt linear both;animation-timeline:view();animation-range:entry 0% cover 38%}}`,
    zoom: `.mbp .f-zoom>.p-main>*{min-height:92vh;display:flex;flex-direction:column;justify-content:center;border-top:0;transform-origin:50% 30%;overflow:clip}
.mbp .f-zoom>.p-main>:nth-child(odd){background:var(--surface)}
.mbp .f-zoom>.p-main>[data-k=object3d]{display:block;min-height:0}
@supports (animation-timeline: view()){.mbp .f-zoom>.p-main>:not([data-k=object3d]){animation:mbp-zoomin linear both;animation-timeline:view();animation-range:entry 0% cover 45%}}`,
    coverflow: `.mbp .f-coverflow>.p-main{display:flex;gap:0;overflow-x:auto;scroll-snap-type:x mandatory;overscroll-behavior-x:contain;perspective:1600px;padding:clamp(20px,4cqi,56px) calc((100cqi - min(72cqi,980px)) / 2);scrollbar-width:thin}
.mbp .f-coverflow>.p-main>*{flex:0 0 min(72cqi,980px);min-height:min(74vh,760px);display:flex;flex-direction:column;justify-content:center;scroll-snap-align:center;background:var(--bg);border:1px solid var(--line);border-radius:calc(var(--r) + 16px);box-shadow:0 30px 70px -36px rgba(0,0,0,.5);border-top:1px solid var(--line);overflow:hidden}
.mbp .f-coverflow>.p-main>:nth-child(even){background:var(--surface)}
.mbp .f-coverflow>.p-main>*>.wrap{width:calc(100% - 64px)}
@supports (animation-timeline: view()){.mbp .f-coverflow>.p-main>*{animation:mbp-flow linear both;animation-timeline:view(inline)}}
@container mbp (max-width: 620px){.mbp .f-coverflow>.p-main{display:block;padding:12px}.mbp .f-coverflow>.p-main>*{min-height:0;margin-bottom:12px;animation:none}}`,
    // ----- app interface (GUI) frames -----
    app: `.mbp.F-app{padding:clamp(8px,3cqi,40px);background-color:color-mix(in srgb,var(--bg),var(--ink) 14%)}
.mbp .f-app{max-width:1380px;margin:0 auto;display:grid;grid-template-columns:clamp(180px,18cqi,240px) minmax(0,1fr);grid-template-rows:auto minmax(0,1fr) auto;grid-template-areas:"chrome chrome" "lead main" "tail tail";height:min(calc(100vh - 32px),920px);min-height:560px;background:var(--bg);border:1px solid var(--line);border-radius:12px;overflow:hidden;box-shadow:0 2px 6px rgba(0,0,0,.1),0 40px 90px -30px rgba(0,0,0,.5)}
.mbp .f-app>.chrome{grid-area:chrome;height:38px}
.mbp .f-app>.chrome span{background:none;border:0;min-width:0;margin:0 0 0 12px;padding:0;font-weight:600;color:var(--ink)}
.mbp .f-app>.chrome em{margin-left:auto;font-style:normal;padding:5px 14px;min-width:30%;border-radius:7px;background:var(--bg);border:1px solid var(--line)}
.mbp .f-app>.p-lead{grid-area:lead;background:var(--surface);border-right:1px solid var(--line);overflow:auto}
.mbp .f-app>.p-main{grid-area:main;overflow:auto;display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:12px;padding:14px;align-content:start;background:color-mix(in srgb,var(--surface) 45%,var(--bg))}
.mbp .f-app>.p-main>*{grid-column:span 12;padding:20px 0;border:1px solid var(--line);border-radius:max(var(--r),8px);background:var(--bg)}
.mbp .f-app>.p-main>:is([data-k=chart],[data-k=player],[data-k=quote],[data-k=newsletter],[data-k=signin],[data-k=timeline],[data-k=faq]){grid-column:span 6}
.mbp .f-app>.p-main>:is([data-k=hero],[data-k=stats]){background:none;border:0;padding:6px 0}
.mbp .f-app>.p-main>:is([data-k=inbox],[data-k=chat],[data-k=controls],[data-k=board]){padding:0;border:0;background:none}
.mbp .f-app>.p-main>:is([data-k=inbox],[data-k=chat],[data-k=controls],[data-k=board])>.wrap{width:100%}
.mbp .f-app>.p-main .ct{max-width:none}
.mbp .f-app .wrap{width:calc(100% - 40px)}
.mbp .f-app .hero h1{font-size:clamp(24px,3cqi,34px)}
.mbp .f-app .hero .lead{font-size:15px;margin-top:8px}
.mbp .f-app .hero .actions{margin-top:14px}
.mbp .f-app :is(.hero .media,.hero .ph){display:none}
.mbp .f-app h2{font-size:20px}
.mbp .f-app .head{grid-template-columns:1fr;gap:4px;margin-bottom:16px}
.mbp .f-app .stats .grid{gap:12px}
.mbp .f-app .stats .grid>div{background:var(--bg);border:1px solid var(--line);border-radius:max(var(--r),8px);padding:16px}
.mbp .f-app .stats .v{font-size:clamp(26px,3cqi,36px)}
.mbp .f-app .stats .l{border:0;padding:0;margin-top:6px}
.mbp .f-app>.p-tail{grid-area:tail}
.mbp .f-app .footer{padding:0;border-top:1px solid var(--line);background:var(--surface)}
.mbp .f-app .footer .wrap{display:flex;align-items:center;justify-content:space-between;gap:16px;height:28px;width:calc(100% - 24px);max-width:none}
.mbp .f-app .footer .top{display:flex;align-items:center;gap:16px}
.mbp .f-app .footer .top>div:not(.brand){display:none}
.mbp .f-app .footer .brand{font:600 12px/1 var(--body)}
.mbp .f-app .footer .logo{display:none}
.mbp .f-app .footer .note{margin:0;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mbp .f-app .nav li{padding:7px 10px;border-radius:6px;font-size:14px}
.mbp .f-app .nav li:first-child{background:color-mix(in srgb,var(--accent) 14%,transparent);color:var(--ink);font-weight:600}${SIDE_NAV('app')}
.mbp .f-app .nav .wrap{gap:18px;width:calc(100% - 24px)}
.mbp .f-app .nav ul{gap:2px;width:100%}
.mbp .f-app .nav{padding:18px 0}
@container mbp (max-width: 900px){.mbp .f-app{display:flex;flex-direction:column;height:auto}.mbp .f-app>.p-main{overflow:visible}.mbp .f-app>.p-main>*{grid-column:1/-1!important}}`,
    mobile: `.mbp.F-mobile{padding:24px 12px;background-color:color-mix(in srgb,var(--bg),var(--ink) 10%)}
.mbp .f-mobile{width:min(var(--dev-w,392px),100%);height:min(var(--dev-h,820px),calc(100vh - 48px));min-height:560px;margin:0 auto;overflow-y:auto;overflow-x:hidden;scrollbar-width:none;background:var(--bg);border:11px solid #121214;border-radius:var(--dev-r,56px);box-shadow:0 0 0 2px #3a3a3e,0 40px 90px -30px rgba(0,0,0,.6)}
.mbp .f-mobile::before{content:"9:41";position:sticky;top:0;z-index:7;display:flex;align-items:center;height:36px;padding:0 28px;background:var(--bg);font:600 14px/1 var(--body)}
.mbp .f-mobile>.p-lead::before{content:"";position:absolute;top:-30px;left:50%;width:92px;height:24px;margin-left:-46px;border-radius:20px;background:#121214;z-index:8}
.mbp .f-mobile>.p-lead{position:sticky;top:36px;z-index:6;background:color-mix(in srgb,var(--bg) 94%,transparent);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px)}
.mbp .f-mobile .nav{padding:10px 0}
.mbp .f-mobile .nav .wrap{width:calc(100% - 32px);gap:12px}
.mbp .f-mobile .nav ul{display:none}
.mbp .f-mobile .nav .brand{font-size:18px}
.mbp .f-mobile .nav .btn{margin-left:auto;min-height:34px;padding:0 14px;font-size:13px}
.mbp .f-mobile>.p-main>*{padding:22px 0;border-top:0}
.mbp .f-mobile .wrap{width:calc(100% - 32px)}
.mbp .f-mobile h1{font-size:clamp(28px,8cqi,40px)}
.mbp .f-mobile h2{font-size:22px}
.mbp .f-mobile .hero .lead{font-size:16px;margin-top:12px}
.mbp .f-mobile .hero .actions{margin-top:20px}
.mbp .f-mobile .hero .note{margin-top:20px}
.mbp .f-mobile .stats .v{font-size:34px}
.mbp .f-mobile .head{margin-bottom:20px}
.mbp .f-mobile .footer{padding:24px 0 12px}
.mbp .f-mobile .footer .note{margin-top:16px}
.mbp .f-mobile .o3-stage{height:380px}
.mbp .f-mobile .o3-obj{scale:.62}
.mbp .f-mobile .pg,.mbp .f-mobile .p-main{position:relative}`,
    game: `.mbp.F-game{background-color:color-mix(in srgb,var(--bg),#000 30%);background-image:radial-gradient(60% 50% at 75% 20%,color-mix(in srgb,var(--accent) 35%,transparent),transparent 70%),radial-gradient(40% 40% at 10% 90%,color-mix(in srgb,var(--accent2) 25%,transparent),transparent 70%)}
.mbp .f-game{display:grid;grid-template-columns:minmax(240px,30%) minmax(0,1fr);grid-template-areas:"lead main" "tail tail";min-height:100vh}
.mbp .f-game>.p-lead{grid-area:lead;position:sticky;top:0;align-self:start;min-height:100vh;display:flex;flex-direction:column;justify-content:center;background:linear-gradient(90deg,color-mix(in srgb,#000 55%,transparent),transparent)}
.mbp .f-game .nav{border:0;padding:40px 0}
.mbp .f-game .nav .wrap{flex-direction:column;align-items:flex-start;gap:36px;width:calc(100% - 56px)}
.mbp .f-game .nav .brand{font-size:clamp(28px,3.6cqi,48px);line-height:1}
.mbp .f-game .nav ul{display:flex;flex-direction:column;gap:4px;margin:0;width:100%;font:700 clamp(18px,2.2cqi,28px)/1.1 var(--display);text-transform:uppercase;letter-spacing:.04em;color:color-mix(in srgb,var(--ink) 70%,transparent)}
.mbp .f-game .nav li{padding:10px 16px;border-left:3px solid transparent}
.mbp .f-game .nav li:first-child{color:var(--ink);border-color:var(--accent);background:linear-gradient(90deg,color-mix(in srgb,var(--accent) 30%,transparent),transparent)}
.mbp .f-game .nav li:first-child::before{content:"▶ ";color:var(--accent);font-size:.7em;vertical-align:.12em}
.mbp .f-game .nav .btn{display:none}
.mbp .f-game>.p-main{grid-area:main;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px;padding:clamp(16px,3cqi,40px);align-content:start}
.mbp .f-game>.p-main>*{padding:26px 0;border:1px solid color-mix(in srgb,var(--accent) 45%,transparent);background:color-mix(in srgb,var(--bg) 78%,transparent);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);clip-path:polygon(18px 0,100% 0,100% calc(100% - 18px),calc(100% - 18px) 100%,0 100%,0 18px)}
.mbp .f-game>.p-main>:is([data-k=hero],[data-k=gallery],[data-k=products],[data-k=features],[data-k=bento],[data-k=table],[data-k=board],[data-k=object3d]){grid-column:1/-1}
.mbp .f-game>.p-main>[data-k=hero]{background:none;border:0;clip-path:none;backdrop-filter:none}
.mbp .f-game .wrap{width:calc(100% - 44px)}
.mbp .f-game h2{font-size:clamp(20px,2.4cqi,28px);text-transform:uppercase;letter-spacing:.04em}
.mbp .f-game .head{grid-template-columns:1fr;gap:6px;margin-bottom:20px}
.mbp .f-game>.p-tail{grid-area:tail}
.mbp .f-game>.p-tail::after{content:"Press any key";display:block;text-align:center;padding:18px 0 28px;font:700 13px/1 var(--body);letter-spacing:.3em;text-transform:uppercase;color:var(--accent);animation:mbp-blink 1.4s steps(1) infinite}
.mbp .f-game .footer{border-top:1px solid color-mix(in srgb,var(--accent) 30%,transparent);padding:24px 0 0}
@container mbp (max-width: 900px){.mbp .f-game{display:block}.mbp .f-game>.p-lead{position:static;min-height:0}.mbp .f-game>.p-main{grid-template-columns:1fr}}`,
    hud: `.mbp .f-hud{background-image:linear-gradient(color-mix(in srgb,var(--accent) 7%,transparent) 1px,transparent 1px),linear-gradient(90deg,color-mix(in srgb,var(--accent) 7%,transparent) 1px,transparent 1px);background-size:32px 32px}
.mbp .f-hud .nav{border-bottom:1px solid color-mix(in srgb,var(--accent) 40%,transparent)}
.mbp .f-hud .p-lead::after{content:"SYS ONLINE · SIGNAL 98% · T+00:42:17";display:block;width:min(1180px,100% - 64px);margin:0 auto;padding:8px 0;font:500 11px/1 ui-monospace,monospace;letter-spacing:.18em;color:var(--accent)}
.mbp .f-hud>.p-main{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:16px;padding:16px;align-content:start}
.mbp .f-hud>.p-main>*{--c:color-mix(in srgb,var(--accent) 85%,transparent);grid-column:span 6;position:relative;padding:46px 0 26px;border-top:0;background:linear-gradient(var(--c),var(--c)) top left/22px 2px,linear-gradient(var(--c),var(--c)) top left/2px 22px,linear-gradient(var(--c),var(--c)) top right/22px 2px,linear-gradient(var(--c),var(--c)) top right/2px 22px,linear-gradient(var(--c),var(--c)) bottom left/22px 2px,linear-gradient(var(--c),var(--c)) bottom left/2px 22px,linear-gradient(var(--c),var(--c)) bottom right/22px 2px,linear-gradient(var(--c),var(--c)) bottom right/2px 22px,color-mix(in srgb,var(--surface) 55%,transparent);background-repeat:no-repeat}
.mbp .f-hud>.p-main>*::before{content:"// " attr(data-n) "  " attr(data-t);position:absolute;top:16px;left:22px;font:500 11px/1 ui-monospace,monospace;letter-spacing:.16em;text-transform:uppercase;color:var(--accent)}
.mbp .f-hud>.p-main>*::after{content:"● LIVE";position:absolute;top:16px;right:22px;font:500 10px/1 ui-monospace,monospace;letter-spacing:.16em;color:color-mix(in srgb,var(--accent) 70%,var(--ink))}
.mbp .f-hud>.p-main>:is([data-k=hero],[data-k=gallery],[data-k=table],[data-k=board],[data-k=object3d],[data-k=features],[data-k=bento]){grid-column:span 12}
.mbp .f-hud>.p-main>:is([data-k=stats],[data-k=chart]){grid-column:span 8}
.mbp .f-hud>.p-main>:is([data-k=controls],[data-k=timeline]){grid-column:span 4}
.mbp .f-hud .wrap{width:calc(100% - 44px)}
.mbp .f-hud .eyebrow{display:none}
.mbp .f-hud h2{font-size:clamp(20px,2.4cqi,28px)}
.mbp .f-hud .head{grid-template-columns:1fr;gap:6px;margin-bottom:20px}
.mbp .f-hud .stats .v{font-family:ui-monospace,monospace;color:var(--accent)}
@container mbp (max-width: 900px){.mbp .f-hud>.p-main>*{grid-column:1/-1!important}}`,
    tv: `.mbp .f-tv .nav{border:0;padding:26px 0}
.mbp .f-tv .nav ul{font-size:18px;gap:10px;align-items:center}
.mbp .f-tv .nav li{padding:8px 18px;border-radius:999px}
.mbp .f-tv .nav li:first-child{background:var(--ink);color:var(--bg)}
.mbp .f-tv>.p-main>[data-k=hero]{min-height:min(70vh,700px)}
.mbp .f-tv>.p-main>:not([data-k=hero]){padding:26px 0;border-top:0}
.mbp .f-tv>.p-main>:not([data-k=hero]) :is(h2,.row-head h2){font-size:clamp(20px,2.2cqi,28px)}
.mbp .f-tv>.p-main>:not([data-k=hero]) .head{display:block;margin-bottom:14px}
.mbp .f-tv>.p-main>:not([data-k=hero]) .head .eyebrow{margin-bottom:6px}
.mbp .f-tv>.p-main>:not([data-k=hero]) :is(.grid,.plist,.bgrid){display:flex!important;align-items:flex-start;overflow-x:auto;gap:18px;scroll-snap-type:x mandatory;padding:12px 6px 20px;margin-top:6px;scrollbar-width:none}
.mbp .f-tv>.p-main>:not([data-k=hero]) :is(.grid,.plist,.bgrid)>*{flex:0 0 clamp(220px,24cqi,340px);scroll-snap-align:start;grid-column:auto!important;transition:transform .2s}
.mbp .f-tv>.p-main>:not([data-k=hero]) :is(.grid,.plist,.bgrid)>:first-child{outline:4px solid var(--accent);outline-offset:4px;transform:scale(1.03);border-radius:var(--r)}
.mbp .f-tv .gallery figure :is(.media,.ph){aspect-ratio:16/9;min-height:0}
.mbp .f-tv>.p-main>:not([data-k=hero]) :is(.grid,.plist,.bgrid)>* :is(.media,.ph){height:auto}`,
    settings: `.mbp .f-settings{display:grid;grid-template-columns:minmax(210px,270px) minmax(0,1fr);grid-template-areas:"lead lead" "toc main" "toc tail";background:var(--surface);min-height:100vh}
.mbp .f-settings>.p-lead{grid-area:lead;background:var(--bg);border-bottom:1px solid var(--line)}
.mbp .f-settings .nav{border:0;padding:14px 0}
.mbp .f-settings .nav .wrap{width:calc(100% - 40px);max-width:none}
.mbp .f-settings>.toc{grid-area:toc;position:sticky;top:0;align-self:start;padding:18px 12px;max-height:100vh;min-height:calc(100vh - 62px);overflow:auto;border-right:1px solid var(--line);background:var(--bg)}
.mbp .f-settings>.toc ol{list-style:none;margin:0;padding:0;display:grid;gap:2px}
.mbp .f-settings>.toc a{padding:8px 10px;border-radius:8px;text-decoration:none;font-size:14px;color:var(--ink)}
.mbp .f-settings>.toc li:first-child a{background:color-mix(in srgb,var(--accent) 12%,transparent);font-weight:600}
.mbp .f-settings>.toc input{padding:8px 12px;font-size:14px;margin-bottom:12px}
.mbp .f-settings>.toc a{display:flex;align-items:center;gap:10px}
.mbp .f-settings>.toc a::before{content:"";flex:none;width:22px;height:22px;border-radius:6px;background:var(--accent)}
.mbp .f-settings>.toc li:nth-child(3n+2) a::before{background:var(--accent2)}
.mbp .f-settings>.toc li:nth-child(3n) a::before{background:var(--muted)}
.mbp .f-settings>.p-main{grid-area:main;padding:24px clamp(16px,3cqi,40px);display:grid;gap:18px;align-content:start;max-width:980px;width:100%}
.mbp .f-settings>.p-main>*{padding:0;border:0}
.mbp .f-settings>.p-main>:not([data-k=controls]){background:var(--bg);border:1px solid var(--line);border-radius:max(var(--r),10px);padding:24px 0}
.mbp .f-settings .wrap{width:calc(100% - 40px)}
.mbp .f-settings>.p-main>[data-k=controls]>.wrap{width:100%}
.mbp .f-settings .hero h1{font-size:clamp(24px,3cqi,32px)}
.mbp .f-settings .hero .lead{font-size:15px;margin-top:8px}
.mbp .f-settings :is(.hero .media,.hero .ph){display:none}
.mbp .f-settings h2{font-size:20px}
.mbp .f-settings .head{grid-template-columns:1fr;gap:4px;margin-bottom:14px}
.mbp .f-settings>.p-tail{grid-area:tail}
.mbp .f-settings .footer{border:0;padding:16px clamp(16px,3cqi,40px)}
.mbp .f-settings .footer .wrap{width:100%}
@container mbp (max-width: 900px){.mbp .f-settings{display:block}.mbp .f-settings>.toc{display:none}}`,
  };

  // ---------- HTML ----------
  // img(src) resolves an image reference (project path or URL) to a usable URL; editable marks text that can be
  // edited in place on the canvas; static switches off animations (thumbnails and previews).
  function html(doc, opts = {}) {
    const t = theme(doc);
    const L = layoutOf(doc);
    const fx = t.fx;
    const img = opts.img || ((s) => s);
    const editable = !!opts.editable;
    const E = editable ? (sid, path) => ` data-edit="${sid}:${path}"` : () => '';
    const media = (src, label, sid, path) => (src ? `<div class="media"${editable ? ` data-img="${sid}:${path}"` : ''}><img src="${esc(img(src))}" alt="${esc(label || '')}" loading="lazy"></div>` : `<div class="ph" data-img="${sid}:${path}">${esc(label || 'Image')}</div>`);
    const H = (tag, sid, path, text, cls) => `<${tag}${cls ? ` class="${cls}"` : ''}${E(sid, path)}><span class="ht">${esc(text)}</span></${tag}>`;
    const eyebrow = (p, sid) => (p.eyebrow ? `<div class="eyebrow"${E(sid, 'eyebrow')}>${esc(p.eyebrow)}</div>` : '');
    const B = brandOf(doc);
    // the brand element: a section's own brand text if it has one, otherwise the page brand (edited in the Page panel)
    const brandEl = (raw, sid, tag = 'span', attrs = '') => {
      const own = raw && String(raw).trim();
      const name = own ? fillBrand(own, B.name) : B.name;
      const edit = own ? E(sid, 'brand') : E('__brand', 'name');
      const pick = editable ? ' data-img="__brand:logo"' : '';
      const mark = B.show === 'name' ? '' : B.logo ? `<img class="logo"${pick} src="${esc(img(B.logo))}" alt="">` : `<span class="logo mono"${pick} aria-hidden="true">${esc(B.initials)}</span>`;
      return `<${tag} class="brand b-${B.show}"${attrs}>${mark}<span class="bn"${edit}>${esc(name)}</span></${tag}>`;
    };
    const secs = doc.sections || [];
    const target = secs.find((s) => s.type === 'cta' || s.type === 'contact' || s.type === 'newsletter');
    const href = target ? `#s-${target.id}` : '#';

    let a = 0;
    while (a < secs.length && LEAD_TYPES.has(secs[a].type)) a++;
    let b = secs.length;
    while (b > a && TAIL_TYPES.has(secs[b - 1].type)) b--;

    const render = (s, n) => {
      const raw = s.props || {};
      const p = fillBrand(raw, B.name);
      const sid = s.id;
      const def = SECTIONS[s.type];
      const label = String(p.eyebrow || def?.label || s.type).slice(0, 40);
      const at = ` id="s-${esc(sid)}" data-k="${esc(s.type)}" data-n="${String(n).padStart(2, '0')}" data-t="${esc(label)}" style="--i:${n}"${editable ? ` data-sid="${esc(sid)}"` : ''}`;
      switch (s.type) {
        case 'banner':
          return `<aside class="banner"${at}><div class="wrap"><span${E(sid, 'text')}>${esc(p.text)}</span>${p.link ? `<a href="${href}"${E(sid, 'link')}>${esc(p.link)}</a>` : ''}</div></aside>`;
        case 'nav':
          return `<nav class="nav"${at}><div class="wrap">${brandEl(raw.brand, sid, 'a', ' href="#" aria-label="Home"')}<ul>${(p.links || []).map((l, i) => `<li${E(sid, `links.${i}`)}>${esc(l)}</li>`).join('')}</ul>${p.cta ? `<a class="btn" href="${href}"${E(sid, 'cta')}>${esc(p.cta)}</a>` : ''}</div></nav>`;
        case 'hero': {
          const v = p.variant || 'split';
          const actions = p.primary || p.secondary ? `<div class="actions">${p.primary ? `<a class="btn" href="${href}"${E(sid, 'primary')}>${esc(p.primary)}</a>` : ''}${p.secondary ? `<a class="link" href="#"${E(sid, 'secondary')}>${esc(p.secondary)}</a>` : ''}</div>` : '';
          const note = p.note ? `<div class="note"${E(sid, 'note')}>${esc(p.note)}</div>` : '';
          const h1 = H('h1', sid, 'title', p.title);
          const lead = p.text ? `<p class="lead"${E(sid, 'text')}>${esc(p.text)}</p>` : '';
          const ey = eyebrow(p, sid);
          if (v === 'editorial') return `<section class="hero editorial"${at}><div class="wrap">${ey}${h1}<div class="cols"><div>${lead}</div><div>${actions}${note}</div></div>${media(p.image, 'Hero image', sid, 'image')}</div></section>`;
          if (v === 'centered') return `<section class="hero centered"${at}><div class="wrap">${ey}${h1}${lead}${actions}${note}${media(p.image, 'Hero image', sid, 'image')}</div></section>`;
          if (v === 'fullbleed') return `<section class="hero fullbleed"${at}><div class="bgimg">${media(p.image, 'Background image', sid, 'image')}</div><div class="wrap">${ey}${h1}${lead}${actions}${note}</div></section>`;
          if (v === 'poster') return `<section class="hero poster"${at}><div class="wrap">${ey}${h1}<div class="cols"><div>${lead}${note}</div>${actions}</div>${p.image ? media(p.image, 'Hero image', sid, 'image') : ''}</div></section>`;
          if (v === 'minimal') return `<section class="hero minimal"${at}><div class="wrap">${ey}${h1}${lead}${actions}${note}${p.image ? media(p.image, 'Hero image', sid, 'image') : ''}</div></section>`;
          return `<section class="hero split"${at}><div class="wrap"><div>${ey}${h1}${lead}${actions}${note}</div>${media(p.image, 'Hero image', sid, 'image')}</div></section>`;
        }
        case 'profile':
          return `<section class="profile"${at}><div class="wrap"><div class="avatar">${p.image ? media(p.image, p.name, sid, 'image') : B.logo ? `<div class="ph av-logo"${editable ? ` data-img="${sid}:image"` : ''}><img src="${esc(img(B.logo))}" alt=""></div>` : `<div class="ph av-mono"${editable ? ` data-img="${sid}:image"` : ''}>${esc(B.initials)}</div>`}</div>${H('h1', sid, 'name', p.name)}${p.role ? `<p class="role"${E(sid, 'role')}>${esc(p.role)}</p>` : ''}${p.bio ? `<p class="lead"${E(sid, 'bio')}>${esc(p.bio)}</p>` : ''}</div></section>`;
        case 'logos':
          return `<section class="logos rule"${at}><div class="wrap"><span class="lbl"${E(sid, 'label')}>${esc(p.label)}</span><ul>${(p.items || []).map((l, i) => `<li${E(sid, `items.${i}`)}>${esc(l)}</li>`).join('')}</ul></div></section>`;
        case 'marquee': {
          const items = p.items || [];
          const track = (edit) => items.map((w, i) => `<span${edit ? E(sid, `items.${i}`) : ''}>${esc(w)}</span>`).join('');
          return `<section class="marquee"${at}><div class="mq" role="marquee" aria-label="${esc(items.join(', '))}"><div class="mq-track">${track(true)}</div><div class="mq-track" aria-hidden="true">${track(false)}</div></div></section>`;
        }
        case 'statement':
          return `<section class="statement rule"${at}><div class="wrap">${eyebrow(p, sid)}<p class="big"${E(sid, 'text')}>${esc(p.text)}</p></div></section>`;
        case 'features': {
          const v = p.variant || 'numbered';
          const items = (p.items || []).map((it, i) => `<div class="item${v === 'cards' ? ' card' : ''}"><span class="num">${String(i + 1).padStart(2, '0')}</span><h3${E(sid, `items.${i}.title`)}>${esc(it.title)}</h3><p${E(sid, `items.${i}.text`)}>${esc(it.text)}</p></div>`).join('');
          return `<section class="features ${esc(v)} rule"${at}><div class="wrap"><div class="head"><div>${eyebrow(p, sid)}</div>${H('h2', sid, 'title', p.title)}</div>${v === 'rows' ? items : `<div class="grid">${items}</div>`}</div></section>`;
        }
        case 'bento':
          return `<section class="bento rule"${at}><div class="wrap"><div class="head"><div>${eyebrow(p, sid)}</div>${H('h2', sid, 'title', p.title)}</div><div class="bgrid">${(p.items || [])
            .map((it, i) => `<div class="tile card ${esc(it.size || '')} ${it.tone ? `t-${esc(it.tone)}` : ''}">${it.image ? media(it.image, it.title, sid, `items.${i}.image`) : ''}<h3${E(sid, `items.${i}.title`)}>${esc(it.title)}</h3><p${E(sid, `items.${i}.text`)}>${esc(it.text)}</p></div>`)
            .join('')}</div></div></section>`;
        case 'stats':
          return `<section class="stats rule"${at}><div class="wrap"><div class="grid">${(p.items || []).map((it, i) => `<div><div class="v"${E(sid, `items.${i}.value`)}>${esc(it.value)}</div><div class="l"${E(sid, `items.${i}.label`)}>${esc(it.label)}</div></div>`).join('')}</div></div></section>`;
        case 'text':
          return `<section class="text rule"${at}><div class="wrap"><div>${eyebrow(p, sid)}${H('h2', sid, 'title', p.title)}</div><div class="body"${E(sid, 'body')}>${String(p.body || '').split(/\n\s*\n/).map((para) => `<p>${esc(para)}</p>`).join('')}</div></div></section>`;
        case 'timeline':
          return `<section class="timeline ${p.variant === 'agenda' ? 'agenda' : 'line'} rule"${at}><div class="wrap">${eyebrow(p, sid)}${p.title ? H('h2', sid, 'title', p.title) : ''}<ol class="tl">${(p.items || []).map((it, i) => `<li><span class="d"${E(sid, `items.${i}.date`)}>${esc(it.date)}</span><div><h3${E(sid, `items.${i}.title`)}>${esc(it.title)}</h3>${it.text ? `<p${E(sid, `items.${i}.text`)}>${esc(it.text)}</p>` : ''}</div></li>`).join('')}</ol></div></section>`;
        case 'gallery':
          return `<section class="gallery g-${esc(p.variant || 'mosaic')} rule"${at}><div class="wrap">${p.title ? H('h2', sid, 'title', p.title) : ''}<div class="grid">${(p.images || []).map((im, i) => `<figure>${media(im.src, im.caption, sid, `images.${i}.src`)}${im.caption ? `<figcaption${E(sid, `images.${i}.caption`)}>${esc(im.caption)}</figcaption>` : ''}</figure>`).join('')}</div></div></section>`;
        case 'team':
          return `<section class="team rule"${at}><div class="wrap">${p.title ? H('h2', sid, 'title', p.title) : ''}<div class="grid">${(p.people || []).map((m, i) => `<figure>${media(m.image, m.name, sid, `people.${i}.image`)}<figcaption><b${E(sid, `people.${i}.name`)}>${esc(m.name)}</b><span${E(sid, `people.${i}.role`)}>${esc(m.role)}</span></figcaption></figure>`).join('')}</div></div></section>`;
        case 'quote':
          return `<section class="quote rule"${at}><div class="wrap"><blockquote${E(sid, 'text')}>${esc(p.text)}</blockquote><div class="who"><b${E(sid, 'name')}>${esc(p.name)}</b><span${E(sid, 'role')}>${esc(p.role)}</span></div></div></section>`;
        case 'products':
          return `<section class="products rule"${at}><div class="wrap"><div class="row-head">${H('h2', sid, 'title', p.title)}${p.link ? `<a class="link" href="#"${E(sid, 'link')}>${esc(p.link)}</a>` : ''}</div><div class="grid">${(p.items || []).map((it, i) => `<article class="prod">${it.tag ? `<span class="tag"${E(sid, `items.${i}.tag`)}>${esc(it.tag)}</span>` : ''}${media(it.image, it.name, sid, `items.${i}.image`)}<div class="pinfo"><h3${E(sid, `items.${i}.name`)}>${esc(it.name)}</h3><span class="pr"${E(sid, `items.${i}.price`)}>${esc(it.price)}</span></div></article>`).join('')}</div></div></section>`;
        case 'menu':
          return `<section class="menu rule"${at}><div class="wrap">${H('h2', sid, 'title', p.title)}<ul class="mlist">${(p.items || []).map((it, i) => `<li><div class="mrow"><b${E(sid, `items.${i}.name`)}>${esc(it.name)}</b><i></i><span class="pr"${E(sid, `items.${i}.price`)}>${esc(it.price)}</span></div>${it.desc ? `<p${E(sid, `items.${i}.desc`)}>${esc(it.desc)}</p>` : ''}</li>`).join('')}</ul></div></section>`;
        case 'pricing':
          return `<section class="pricing rule"${at}><div class="wrap">${H('h2', sid, 'title', p.title)}<div class="grid">${(p.plans || []).map((pl, i) => `<div class="plan card ${pl.featured ? 'featured' : ''}"><h3${E(sid, `plans.${i}.name`)}>${esc(pl.name)}</h3><div><div class="price"${E(sid, `plans.${i}.price`)}>${esc(pl.price)}</div><div class="per"${E(sid, `plans.${i}.period`)}>${esc(pl.period)}</div></div><ul>${lines(pl.features).map((f) => `<li>${esc(f)}</li>`).join('')}</ul>${pl.cta ? `<a class="btn" href="${href}"${E(sid, `plans.${i}.cta`)}>${esc(pl.cta)}</a>` : ''}</div>`).join('')}</div></div></section>`;
        case 'table': {
          const cols = p.columns || [];
          const cell = (v) => (/^(✓|✔|yes|tak)$/i.test(v) ? '<td class="y">✓</td>' : /^(—|-|–|✗|no|nie)$/i.test(v) ? '<td class="n">—</td>' : `<td>${esc(v)}</td>`);
          return `<section class="table rule"${at}><div class="wrap">${p.title ? H('h2', sid, 'title', p.title) : ''}<div class="tbl"><table><thead><tr><th></th>${cols.map((c2, i) => `<th${E(sid, `columns.${i}`)}>${esc(c2)}</th>`).join('')}</tr></thead><tbody>${(p.rows || []).map((r, i) => {
            const vals = String(r.values || '').split('\n').map((x) => x.trim());
            return `<tr><th${E(sid, `rows.${i}.label`)}>${esc(r.label)}</th>${cols.map((_, j) => cell(vals[j] ?? '')).join('')}</tr>`;
          }).join('')}</tbody></table></div></div></section>`;
        }
        case 'code':
          return `<section class="code rule"${at}><div class="wrap">${p.title ? H('h2', sid, 'title', p.title) : ''}${p.text ? `<p class="lead"${E(sid, 'text')}>${esc(p.text)}</p>` : ''}<div class="codebox"><div class="cbar"><i></i><i></i><i></i><span${E(sid, 'lang')}>${esc(p.lang)}</span></div><pre><code${E(sid, 'code')}>${esc(p.code)}</code></pre></div></div></section>`;
        case 'faq':
          return `<section class="faq rule"${at}><div class="wrap">${H('h2', sid, 'title', p.title)}<div>${(p.items || []).map((it, i) => `<details${i === 0 ? ' open' : ''}><summary${E(sid, `items.${i}.q`)}>${esc(it.q)}</summary><p${E(sid, `items.${i}.a`)}>${esc(it.a)}</p></details>`).join('')}</div></div></section>`;
        case 'posts': {
          const cards = p.variant === 'cards';
          return `<section class="posts ${cards ? 'cards' : 'list'} rule"${at}><div class="wrap">${p.title ? H('h2', sid, 'title', p.title) : ''}<div class="plist">${(p.items || []).map((it, i) => `<article class="post">${cards ? media(it.image, it.title, sid, `items.${i}.image`) : ''}<span class="meta"${E(sid, `items.${i}.meta`)}>${esc(it.meta)}</span><h3${E(sid, `items.${i}.title`)}>${esc(it.title)}</h3><p${E(sid, `items.${i}.text`)}>${esc(it.text)}</p></article>`).join('')}</div></div></section>`;
        }
        case 'links':
          return `<section class="links"${at}><div class="wrap"><ul>${(p.items || []).map((it, i) => `<li><a class="lnk card" href="${esc(safeUrl(it.url))}"${E(sid, `items.${i}.label`)}>${esc(it.label)}</a></li>`).join('')}</ul></div></section>`;
        case 'newsletter':
          return `<section class="newsletter rule"${at}><div class="wrap"><div class="nl card"><div>${H('h2', sid, 'title', p.title)}${p.text ? `<p${E(sid, 'text')}>${esc(p.text)}</p>` : ''}</div><form onsubmit="return false"><input type="email" placeholder="${esc(p.placeholder || 'you@example.com')}" aria-label="Email"><button class="btn" type="button"${E(sid, 'button')}>${esc(p.button || 'Subscribe')}</button></form>${p.note ? `<small${E(sid, 'note')}>${esc(p.note)}</small>` : ''}</div></div></section>`;
        case 'contact':
          return `<section class="contact rule"${at}><div class="wrap"><div>${H('h2', sid, 'title', p.title)}${p.text ? `<p class="lead"${E(sid, 'text')}>${esc(p.text)}</p>` : ''}<ul class="details"${E(sid, 'details')}>${lines(p.details).map((l) => `<li>${esc(l)}</li>`).join('')}</ul></div><form class="form card" onsubmit="return false">${(p.fields || []).map((f) => `<label><span>${esc(f)}</span>${/message|about|project|wiadomo|opis|notes?/i.test(f) ? '<textarea rows="4"></textarea>' : `<input${/mail/i.test(f) ? ' type="email"' : ''}>`}</label>`).join('')}<button class="btn" type="button"${E(sid, 'button')}>${esc(p.button || 'Send')}</button></form></div></section>`;
        case 'cta':
          return `<section class="cta"${at}><div class="wrap"><div class="box card">${H('h2', sid, 'title', p.title)}<div><p${E(sid, 'text')}>${esc(p.text)}</p>${p.button ? `<a class="btn" href="#"${E(sid, 'button')}>${esc(p.button)}</a>` : ''}</div></div></div></section>`;
        case 'object3d': {
          const v = ['phone', 'cube', 'card', 'layers', 'globe'].includes(p.variant) ? p.variant : 'phone';
          const face = p.image ? `<img src="${esc(img(p.image))}" alt="">` : `<span class="o3-l">${esc(p.label || B.name)}</span>`;
          const pick = editable ? ` data-img="${sid}:image"` : '';
          let obj;
          if (v === 'layers') obj = ['Interface', 'Logic', 'Data', 'Hardware'].map((l, i) => `<i class="ly" style="--k:${i}">${i === 0 ? face : `<span class="o3-l">${l}</span>`}</i>`).join('');
          else if (v === 'globe') obj = `${[0, 1, 2, 3, 4, 5].map((i) => `<i class="rg" style="--k:${i}"></i>`).join('')}<i class="rg lat"></i><i class="rg lat l2"></i><i class="core">${face}</i>`;
          else obj = `<i class="fc f-front"${pick}>${face}</i><i class="fc f-back"><span class="o3-l">${esc(p.label || B.name)}</span></i><i class="fc f-right"></i><i class="fc f-left"></i><i class="fc f-top"></i><i class="fc f-bottom"></i>`;
          const steps = (p.items || []).map((it, i) => `<div class="o3-step"><span class="num">${String(i + 1).padStart(2, '0')}</span><h3${E(sid, `items.${i}.title`)}>${esc(it.title)}</h3><p${E(sid, `items.${i}.text`)}>${esc(it.text)}</p></div>`).join('');
          return `<section class="o3d v-${v}"${at}><div class="wrap"><div class="o3-stage" aria-hidden="true"><div class="o3-obj">${obj}</div><div class="o3-floor"></div></div><div class="o3-copy"><div class="o3-head">${eyebrow(p, sid)}${H('h2', sid, 'title', p.title)}</div>${steps}</div></div></section>`;
        }
        case 'chart': {
          const v = ['bars', 'area', 'progress'].includes(p.variant) ? p.variant : 'bars';
          const items = p.items || [];
          const num = (x) => {
            const n = parseFloat(String(x ?? '').replace(/[^\d.-]/g, ''));
            return Number.isFinite(n) ? n : 0;
          };
          const max = Math.max(1, ...items.map((it) => num(it.value)));
          const pc = (x) => Math.max(0, Math.min(100, Math.round((num(x) / max) * 100)));
          let body;
          if (v === 'area') {
            const step = items.length > 1 ? 100 / (items.length - 1) : 100;
            const pts = items.map((it, i) => `${(i * step).toFixed(2)},${(40 - pc(it.value) * 0.36).toFixed(2)}`);
            const line = pts.length ? pts.join(' ') : '0,40 100,40';
            body = `<svg class="ch-area" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><polygon points="0,40 ${line} 100,40"/><polyline points="${line}"/></svg><div class="ch-x">${items.map((it, i) => `<span${E(sid, `items.${i}.label`)}>${esc(it.label)}</span>`).join('')}</div>`;
          } else if (v === 'progress') {
            body = `<div class="ch-prog">${items.map((it, i) => `<div><span${E(sid, `items.${i}.label`)}>${esc(it.label)}</span><b${E(sid, `items.${i}.value`)}>${esc(it.value)}</b><i style="--v:${pc(it.value)}"></i></div>`).join('')}</div>`;
          } else {
            body = `<div class="ch-bars">${items.map((it, i) => `<div class="bar" style="--v:${pc(it.value)}"><b${E(sid, `items.${i}.value`)}>${esc(it.value)}</b><i></i><span${E(sid, `items.${i}.label`)}>${esc(it.label)}</span></div>`).join('')}</div>`;
          }
          return `<section class="chart c-${v} rule"${at}><div class="wrap"><div class="ch-head"><div>${eyebrow(p, sid)}${p.title ? H('h2', sid, 'title', p.title) : ''}</div>${p.note ? `<span class="ch-note"${E(sid, 'note')}>${esc(p.note)}</span>` : ''}</div>${body}</div></section>`;
        }
        case 'chat':
          return `<section class="chat rule"${at}><div class="wrap"><div class="ct card"><div class="ct-head"><span class="logo mono" aria-hidden="true">${esc(initialsOf(p.title || B.name))}</span><b${E(sid, 'title')}>${esc(p.title)}</b>${p.status ? `<small${E(sid, 'status')}>${esc(p.status)}</small>` : ''}</div><div class="ct-msgs">${(p.items || []).map((m, i) => `<div class="msg${m.side === 'me' ? ' me' : ''}"><b${E(sid, `items.${i}.who`)}>${esc(m.who)}</b><p${E(sid, `items.${i}.text`)}>${esc(m.text)}</p></div>`).join('')}</div><form class="ct-in" onsubmit="return false"><input placeholder="${esc(p.placeholder || 'Write a message')}" aria-label="Message"><button class="btn" type="button">Send</button></form></div></div></section>`;
        case 'board':
          return `<section class="board rule"${at}><div class="wrap">${p.title ? H('h2', sid, 'title', p.title) : ''}<div class="kb">${(p.columns || []).map((c2, i) => {
            const cards = lines(c2.cards);
            return `<div class="kb-col"><div class="kb-h"><b${E(sid, `columns.${i}.title`)}>${esc(c2.title)}</b><span>${cards.length}</span></div>${cards.map((x, j) => `<div class="kb-card card"><i class="kb-tag t${(i + j) % 3}"></i>${esc(x)}</div>`).join('')}</div>`;
          }).join('')}</div></div></section>`;
        case 'controls': {
          const ctl = (it) => {
            const c2 = it.control || 'toggle';
            if (c2 === 'on' || c2 === 'toggle') return `<span class="tg${c2 === 'on' ? ' on' : ''}" role="switch" aria-checked="${c2 === 'on'}" aria-label="${esc(it.label)}"></span>`;
            if (c2 === 'select') return `<span class="sel">${esc(it.value || 'Choose')}</span>`;
            if (c2 === 'slider') {
              const n = Math.max(0, Math.min(100, parseFloat(it.value) || 0));
              return `<span class="sl" style="--v:${n}" role="slider" aria-valuenow="${n}" aria-label="${esc(it.label)}"><i></i></span>`;
            }
            if (c2 === 'input') return `<input value="${esc(it.value)}" aria-label="${esc(it.label)}">`;
            return `<a class="btn sm" href="#">${esc(it.value || 'Open')}</a>`;
          };
          return `<section class="controls rule"${at}><div class="wrap"><div class="cg-head">${p.title ? H('h2', sid, 'title', p.title) : ''}${p.text ? `<p${E(sid, 'text')}>${esc(p.text)}</p>` : ''}</div><div class="cg card">${(p.items || []).map((it, i) => `<div class="cg-row"><div><b${E(sid, `items.${i}.label`)}>${esc(it.label)}</b>${it.hint ? `<small${E(sid, `items.${i}.hint`)}>${esc(it.hint)}</small>` : ''}</div>${ctl(it)}</div>`).join('')}</div></div></section>`;
        }
        case 'player': {
          const n = Math.max(0, Math.min(100, parseFloat(p.progress) || 0));
          return `<section class="player rule"${at}><div class="wrap"><div class="pl card"><div class="pl-cover">${media(p.image, 'Cover', sid, 'image')}</div><div class="pl-main"><b class="pl-t"${E(sid, 'title')}>${esc(p.title)}</b><span class="pl-a"${E(sid, 'artist')}>${esc(p.artist)}</span><div class="pl-bar" style="--v:${n}"><i></i></div><div class="pl-time"${E(sid, 'time')}>${esc(p.time)}</div><div class="pl-ctl" aria-hidden="true"><span>⇄</span><span>⏮</span><span class="play">▶</span><span>⏭</span><span>↻</span></div></div>${(p.queue || []).length ? `<ol class="pl-q">${p.queue.map((q, i) => `<li${E(sid, `queue.${i}`)}>${esc(q)}</li>`).join('')}</ol>` : ''}</div></div></section>`;
        }
        case 'inbox': {
          const items = p.items || [];
          const first = items[0] || {};
          return `<section class="inbox rule"${at}><div class="wrap"><div class="ib card"><div class="ib-list"><div class="ib-h"${E(sid, 'title')}>${esc(p.title)}</div>${items.map((it, i) => `<div class="ib-item${i === 0 ? ' on' : ''}"><div class="ib-m"><span${E(sid, `items.${i}.meta`)}>${esc(it.meta)}</span>${it.badge ? `<em${E(sid, `items.${i}.badge`)}>${esc(it.badge)}</em>` : ''}</div><b${E(sid, `items.${i}.title`)}>${esc(it.title)}</b><p>${esc(it.text)}</p></div>`).join('')}</div><article class="ib-detail"><span class="ib-from">${esc(first.meta)}</span><h3>${esc(first.title)}</h3><p>${esc(first.text)}</p><div class="ib-act"><a class="btn sm" href="#">Reply</a><a class="link" href="#">Forward</a></div></article></div></div></section>`;
        }
        case 'signin':
          return `<section class="signin"${at}><div class="wrap"><form class="si card" onsubmit="return false">${brandEl('', sid, 'div')}${H('h2', sid, 'title', p.title)}${p.text ? `<p${E(sid, 'text')}>${esc(p.text)}</p>` : ''}${(p.fields || []).map((f) => `<label><span>${esc(f)}</span><input${/mail/i.test(f) ? ' type="email"' : /pass|hasł/i.test(f) ? ' type="password"' : ''}></label>`).join('')}<button class="btn" type="button"${E(sid, 'button')}>${esc(p.button || 'Sign in')}</button>${(p.alt || []).length ? `<div class="si-or"><span>or</span></div>${p.alt.map((a2, i) => `<button class="si-alt" type="button"${E(sid, `alt.${i}`)}>${esc(a2)}</button>`).join('')}` : ''}${p.note ? `<small${E(sid, 'note')}>${esc(p.note)}</small>` : ''}</form></div></section>`;
        case 'footer':
          return `<footer class="footer"${at}><div class="wrap"><div class="top" style="--cols:${Math.max(1, (p.columns || []).length)}">${brandEl(raw.brand, sid, 'div')}${(p.columns || []).map((c2, i) => `<div><h4${E(sid, `columns.${i}.title`)}>${esc(c2.title)}</h4><ul>${lines(c2.links).map((l) => `<li>${esc(l)}</li>`).join('')}</ul></div>`).join('')}</div>${p.note ? `<div class="note"${E(sid, 'note')}>${esc(p.note)}</div>` : ''}</div></footer>`;
        default:
          return `<section${at}><div class="wrap"><p>Unknown section type: ${esc(s.type)}</p></div></section>`;
      }
    };

    const lead = secs.slice(0, a).map((s, i) => render(s, i + 1)).join('\n');
    const mainSecs = secs.slice(a, b);
    const main = mainSecs.map((s, i) => render(s, i + 1)).join('\n');
    const tail = secs.slice(b).map((s, i) => render(s, mainSecs.length + i + 1)).join('\n');
    const frame = L.frame;
    const host = String(B.name || 'site').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'site';
    const chrome = frame === 'window' ? `<div class="chrome" aria-hidden="true"><i></i><i></i><i></i><span>${esc(host)}.com</span></div>` : frame === 'terminal' ? `<div class="chrome" aria-hidden="true"><i></i><i></i><i></i><span>~/${esc(host)} — zsh</span></div>` : frame === 'app' ? `<div class="chrome" aria-hidden="true"><i></i><i></i><i></i><span>${esc(B.name)}</span><em>⌕ Search</em></div>` : '';
    const tocItems = () => mainSecs.map((s) => ({ s, x: s.props?.title || s.props?.name || SECTIONS[s.type]?.label })).filter((o) => o.x).map((o) => `<li><a href="#s-${esc(o.s.id)}">${esc(String(o.x).slice(0, 48))}</a></li>`).join('');
    const toc = frame === 'docs' ? `<aside class="toc"><b>On this page</b><ol>${tocItems()}</ol></aside>` : frame === 'settings' ? `<aside class="toc"><input type="search" placeholder="Find a setting" aria-label="Find a setting"><ol>${tocItems()}</ol></aside>` : '';
    // phones and tablets get a bottom tab bar made from the navigation links
    const navLinks = (secs.find((s) => s.type === 'nav')?.props?.links || []).filter(Boolean);
    const tabbar = frame === 'mobile' ? `<nav class="tabbar" aria-label="Tabs">${(navLinks.length ? navLinks : ['Home', 'Search', 'Saved', 'Profile']).slice(0, 5).map((l, i) => `<span${i === 0 ? ' class="on"' : ''}><i></i>${esc(fillBrand(l, B.name))}</span>`).join('')}</nav>` : '';
    const cls = ['mbp', `s-${t.id}`, `F-${frame}`, `m${fx.motion ?? 1}`, fx.heading ? `h-${fx.heading}` : '', t.dark ? 'is-dark' : 'is-light', opts.static ? 'static' : ''].filter(Boolean).join(' ');
    const vars = L.vars ? ` style="${esc(Object.entries(L.vars).map(([k, v]) => `${k}:${v}`).join(';'))}"` : '';
    return `<div class="${cls}"><div class="pg f-${frame}"${vars}>${chrome}<div class="p-lead">${lead}</div>${toc}<div class="p-main">${main}</div><div class="p-tail">${tail}</div>${tabbar}</div></div>`;
  }

  // A complete standalone page for export.
  function page(doc, opts = {}) {
    const fonts = fontLinks(doc);
    const t = theme(doc);
    const L = layoutOf(doc);
    const B = brandOf(doc);
    const title = doc.title ? fillBrand(doc.title, B.name) : B.name;
    return `<!doctype html>
<html lang="${esc(opts.lang || 'en')}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="theme-color" content="${esc(t.colors.bg)}">
<meta property="og:site_name" content="${esc(B.name)}">
<meta property="og:title" content="${esc(title)}">
<link rel="icon" href="${esc(faviconHref(doc, opts.img))}">
${fonts ? `<link rel="preconnect" href="https://fonts.googleapis.com">\n<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n<link rel="stylesheet" href="${fonts}">` : ''}
<style>
html,body{margin:0;background:${t.colors.bg}}
html{scroll-behavior:smooth${L.frame === 'slides' ? ';scroll-snap-type:y proximity' : ''}}
${css(doc)}
</style>
</head>
<body>
<!-- Generated by the Mindbase Designer from ${esc(opts.source || 'a design file')}. Layout: ${esc(L.id)}, style: ${esc(t.id)}. -->
${html(doc, { img: opts.img })}
</body>
</html>
`;
  }

  // dotted path helpers for nested props, e.g. "items.2.title"
  function getPath(obj, path) {
    return path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
  }
  function setPath(obj, path, value) {
    const keys = path.split('.');
    let o = obj;
    for (let i = 0; i < keys.length - 1; i++) {
      if (o[keys[i]] == null) o[keys[i]] = /^\d+$/.test(keys[i + 1]) ? [] : {};
      o = o[keys[i]];
    }
    o[keys[keys.length - 1]] = value;
  }

  window.DesignerRender = { brandOf, fillBrand, faviconHref, initialsOf, DEFAULT_BRAND, PRESETS, LAYOUTS, SECTIONS, FRAMES, LEVELS, SHADOWS, BACKGROUNDS, DEFAULT_STYLE, DEFAULT_LAYOUT, newDocument, newSection, applyLayout, layoutOf, theme, css, html, page, fontLinks, googleHref, getPath, setPath, esc, uid };
})();
