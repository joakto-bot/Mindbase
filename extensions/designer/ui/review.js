// Designer design check: deterministic rules that catch what makes a page look AI-made or unfinished. Loaded after
// render.js. check(doc) returns findings that point at a section and a prop path, like comments do, so the editor can
// pin a finding to its element and hand it to AI.
//
// A finding: { key, rule, severity, section, path, message }
//   severity  fix (clearly wrong) · check (verify it is true) · idea (a common AI look, fine if deliberate)
//   section   section id, '__brand' for the page brand, '' for the whole page
//   path      prop path inside the section, e.g. 'title' or 'items.2.text'; '' for the whole section
//
// The rules follow the patterns described in the research on AI-made pages (first wave: stock copy, purple
// gradients, Inter everywhere, hero + logos + three cards; second wave: cream paper with serif and terracotta,
// near-black with one acid accent, labels above every heading, "A · B · C" chrome; glass, gradient text, the SaaS
// card kit, bento + marquee, newspaper cosplay) plus the colour contrast that web accessibility audits check first.
(function () {
  'use strict';
  const R = window.DesignerRender;

  const SEVERITY = { fix: 'Fix', check: 'Check', idea: 'Idea' };

  // Stock marketing phrases, English and Polish. Matched on letter boundaries, case-insensitive.
  const CLICHES = [
    'unlock', 'unleash', 'seamless', 'seamlessly', 'revolutionize', 'revolutionise', 'revolutionary', 'game-changer', 'game changer', 'game-changing',
    'supercharge', 'elevate your', 'empower', 'empowering', 'cutting-edge', 'cutting edge', 'next-level', 'next level', 'world-class', 'best-in-class',
    'effortless', 'effortlessly', 'streamline', 'leverage', 'synergy', 'harness the power', 'transform your', 'all-in-one', 'one-stop',
    'state-of-the-art', 'innovative solutions', 'reimagine', 'reimagined', 'look no further', 'tailored solutions', 'unparalleled', 'delve',
    "in today's fast-paced", 'in today’s fast-paced', 'boost your productivity', 'take your business to the next level', 'like never before',
    'odblokuj', 'rewolucyjn', 'zrewolucjonizuj', 'bezproblemow', 'bezproblemowo', 'innowacyjne rozwiązania', 'kompleksowe rozwiązania', 'na wyższy poziom',
    'najwyższej jakości', 'nowoczesne rozwiązania', 'wyjątkowe doświadczenie', 'w dzisiejszym dynamicznym', 'w dzisiejszym cyfrowym', 'szyte na miarę rozwiązania',
  ];
  // words where a prefix match is meant (Polish inflection): they end without a full word
  const PREFIX = new Set(['rewolucyjn', 'bezproblemow']);
  const clicheRe = new RegExp(
    `(?<![\\p{L}])(${CLICHES.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[-\s]/g, '[-\\s]')).map((w, i) => (PREFIX.has(CLICHES[i]) ? `${w}\\p{L}*` : w)).join('|')})(?![\\p{L}])`,
    'giu',
  );
  const GENERIC_CTA = /^(get started|learn more|read more|click here|submit|sign up now|start now|start today|discover more|find out more|explore|dowiedz się więcej|zacznij teraz|kliknij tutaj|wyślij|sprawdź|więcej)\.?$/i;
  const LOREM = /\blorem ipsum\b|\bdolor sit amet\b/i;
  const ROUND_NUMBER = /(?<![\p{L}\d])(\d{1,3}(?:[ ,.\u00a0]\d{3})+\+|\d+(?:[.,]\d+)?\s?[kKmM]\+|\d{2,}\+|\d+(?:[.,]\d+)?[x×]|99(?:[.,]9+)?\s?%)(?![\p{L}\d])/u;
  const NOT_EMOJI = new Set(['©', '®', '™', '✔', '↗', '↘', '↖', '↙', '↔', '↕', '▶', '◀']);
  const hasEmoji = (s) => Array.from(s).some((ch) => !NOT_EMOJI.has(ch) && /\p{Extended_Pictographic}/u.test(ch));
  const wordCount = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;
  const BUTTON_PATHS = /^(primary|secondary|cta|button|link)$|\.cta$/;
  const HEADLINE_PATHS = /^title$/;
  const EYEBROW_TYPES = new Set(['hero', 'statement', 'features', 'bento', 'text', 'timeline']);

  // ---------- helpers ----------
  // every string leaf of an object with its dotted path
  function leaves(obj, base = '', out = []) {
    if (typeof obj === 'string') out.push([base, obj]);
    else if (Array.isArray(obj)) obj.forEach((v, i) => leaves(v, base ? `${base}.${i}` : String(i), out));
    else if (obj && typeof obj === 'object') for (const [k, v] of Object.entries(obj)) leaves(v, base ? `${base}.${k}` : k, out);
    return out;
  }
  // which leaves are free text (not variants, sizes, tones, images or urls)
  const isText = (path) => !/(^|\.)(variant|size|tone|featured|image|src|logo|url|lang|placeholder|show)$/.test(path);

  // The sample copy the Designer ships with (the Northwind studio): every string of every section's starter props and
  // of the layouts' starter overrides that is long enough to be content rather than a label.
  // Lists of short words (logo names, menu links) count as sample copy when the whole list is unchanged.
  let STARTER = null;
  let STARTER_LISTS = null;
  function starterStrings() {
    if (STARTER) return STARTER;
    STARTER = new Set();
    STARTER_LISTS = new Set();
    const add = (o) => {
      leaves(o).forEach(([p, v]) => isText(p) && wordCount(v) >= 3 && STARTER.add(v.trim()));
      for (const v of Object.values(o)) if (Array.isArray(v) && v.length > 1 && v.every((x) => typeof x === 'string')) STARTER_LISTS.add(JSON.stringify(v));
    };
    for (const def of Object.values(R.SECTIONS)) add(def.make());
    for (const l of Object.values(R.LAYOUTS)) for (const [, over] of l.recipe || []) if (over) add(over);
    return STARTER;
  }
  const isStarterList = (v) => Array.isArray(v) && STARTER_LISTS.has(JSON.stringify(v));

  function hexToHsl(hex) {
    const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return null;
    const h6 = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1];
    const n = parseInt(h6, 16);
    const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const d = max - min;
    if (!d) return { h: 0, s: 0, l, r, g, b };
    const s = d / (1 - Math.abs(2 * l - 1));
    let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
    return { h, s, l, r, g, b };
  }
  const isSerif = (stack) => /(^|[,\s'])serif\s*$/i.test(String(stack || '').trim()) && !/sans-serif\s*$/i.test(String(stack || '').trim());
  const isInter = (stack) => /^'?inter'?\s*(,|$)/i.test(String(stack || '').trim());
  // WCAG contrast ratio of two #rgb/#rrggbb colours; null when either is not a plain hex colour
  function contrast(a, b) {
    const L = (hex) => {
      const c = hexToHsl(hex);
      if (!c) return null;
      const [r, g, b2] = [c.r, c.g, c.b].map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b2;
    };
    const x = L(a);
    const y = L(b);
    return x == null || y == null ? null : (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
  const ratio = (n) => `${(Math.floor(n * 10) / 10).toFixed(1)}:1`;
  const CARD_SECTIONS = (s) => (s.type === 'features' && s.props?.variant === 'cards') || (s.type === 'posts' && s.props?.variant === 'cards') || ['bento', 'pricing', 'products'].includes(s.type);

  // ---------- the check ----------
  function check(doc) {
    const out = [];
    const add = (rule, severity, section, path, message) => out.push({ key: `${rule}|${section}|${path}`, rule, severity, section, path, message });
    const secs = (doc && doc.sections) || [];
    const B = R.brandOf(doc);
    const starter = starterStrings();
    const main = secs.filter((s) => !['banner', 'nav', 'footer'].includes(s.type));

    // brand still the sample one
    if (B.name === R.DEFAULT_BRAND) add('sample-brand', 'fix', '__brand', 'name', `The brand is still the sample name “${R.DEFAULT_BRAND}”. Set the real product, company or person in the Page panel.`);

    const texts = []; // [section, path, value] of all free text, for the duplicate check
    for (const s of secs) {
      const props = s.props || {};
      const label = R.SECTIONS[s.type]?.label || s.type;
      const all = leaves(props).filter(([p]) => isText(p));
      // sample copy left from the template: one finding per section
      const lists = Object.keys(props).filter((k) => isStarterList(props[k]));
      const left = [...lists.map((k) => [k]), ...all.filter(([p, v]) => starter.has(v.trim()) && !lists.some((k) => p.startsWith(`${k}.`)))];
      if (left.length) add('sample-copy', 'fix', s.id, left.length === 1 ? left[0][0] : '', left.length === 1 ? `This is the template's sample text (the Northwind studio). Replace it with real content for ${B.name}.` : `${left.length} texts in this ${label.toLowerCase()} are still the template's sample copy (the Northwind studio). Replace them with real content for ${B.name}.`);
      for (const [path, raw] of all) {
        const v = R.fillBrand(raw, B.name).trim();
        if (!v || starter.has(raw.trim())) continue; // sample copy is reported once above
        texts.push([s.id, path, v]);
        if (LOREM.test(v)) add('lorem', 'fix', s.id, path, 'Placeholder Latin. Write the real text.');
        const cl = [...new Set((v.match(clicheRe) || []).map((x) => x.toLowerCase()))];
        if (cl.length) add('cliche', 'fix', s.id, path, `“${cl.join('”, “')}” is stock marketing copy that reads as AI-written. Say concretely what it does, for whom, with a real detail.`);
        if (hasEmoji(v) && !(s.type === 'table' && /\.values$/.test(path))) add('emoji', 'fix', s.id, path, 'Emoji used as icons or decoration look generated. Remove them or use a real icon or image.');
        if (ROUND_NUMBER.test(v)) add('round-number', 'check', s.id, path, `“${v.match(ROUND_NUMBER)[0]}” looks like an invented round number. Use a real, checkable figure from the project, or cut it.`);
        if (BUTTON_PATHS.test(path) && GENERIC_CTA.test(v)) add('generic-button', 'idea', s.id, path, `“${v}” is a generic button label. Name the action and what the visitor gets, e.g. “Book a site visit”.`);
        if (HEADLINE_PATHS.test(path) && ['hero', 'statement', 'features', 'bento', 'text', 'cta'].includes(s.type) && (wordCount(v) > 14 || v.length > 100)) add('long-headline', 'idea', s.id, path, `The headline has ${wordCount(v)} words. Headlines read best at 4–10 words with one idea; move the rest into the lead.`);
        if (/(^|\.)(eyebrow|note|label)$/.test(path) && (v.match(/ · /g) || []).length >= 2) add('dot-chrome', 'idea', s.id, path, '“A · B · C” strings in small labels are template chrome. Write one plain phrase, or drop the label.');
      }
      // empty image placeholders (poster and minimal heroes show no image when it is empty)
      const empty = leaves(props).filter(([p, v]) => /(^|\.)(image|src)$/.test(p) && !v);
      if (s.type === 'hero' && !props.image && !['poster', 'minimal'].includes(props.variant)) add('empty-hero-image', 'fix', s.id, 'image', 'The hero shows an empty image placeholder. Add a real photo or screenshot, or switch the hero to the poster or minimal variant.');
      else if (empty.length && ['gallery', 'team', 'products'].includes(s.type)) add('empty-images', 'check', s.id, '', `${empty.length} empty image placeholder${empty.length > 1 ? 's' : ''} in this ${label.toLowerCase()}. Add real images before you publish.`);
      // three equal cards
      if (s.type === 'features' && props.variant === 'cards' && (props.items || []).length === 3) add('three-cards', 'idea', s.id, '', 'Three equal cards in a row is the most common AI section. Try the rows or numbered variant, or an uneven number of items.');
    }

    // a small label above (almost) every heading
    const eyeSecs = main.filter((s) => EYEBROW_TYPES.has(s.type));
    const withEye = eyeSecs.filter((s) => String(s.props?.eyebrow || '').trim());
    if (withEye.length >= 3 && withEye.length / eyeSecs.length >= 0.75) add('eyebrow-everywhere', 'idea', '', '', `${withEye.length} of ${eyeSecs.length} sections have a small label above the heading${R.theme(doc).fx?.eyebrow === 'smallcaps' ? ' in spaced small caps' : ''}. Labels everywhere are template chrome: keep one or two where they add information.`);

    // the stock landing page skeleton
    const seq = main.map((s) => s.type);
    const iHero = seq.indexOf('hero');
    const iProof = seq.findIndex((t, i) => i > iHero && (t === 'logos' || t === 'stats'));
    const iCards = seq.findIndex((t, i) => i > iProof && (t === 'features' || t === 'bento'));
    if (iHero === 0 && iProof > 0 && iProof <= 2 && iCards > 0 && ['cta', 'pricing', 'newsletter'].includes(seq[seq.length - 1]) && seq.length <= 8)
      add('stock-skeleton', 'idea', '', '', 'The page follows the stock landing skeleton: hero, logo strip or numbers, features, … call to action. Lead with the product itself or the strongest real proof, and cut sections the content does not need.');

    // the same sentence twice
    const seen = new Map();
    for (const [sid, path, v] of texts) {
      if (wordCount(v) < 6) continue;
      const k = v.toLowerCase();
      if (seen.has(k)) add('duplicate', 'fix', sid, path, 'This text repeats word for word elsewhere on the page. Say something new here or remove it.');
      else seen.set(k, true);
    }

    if (main.length > 10) add('long-page', 'idea', '', '', `The page has ${main.length} content sections. Cut the ones the content does not need; long stock pages read as generated.`);

    // style-level looks that AI tools now produce by default
    const t = R.theme(doc);
    const bg = hexToHsl(t.colors.bg);
    const ac = hexToHsl(t.colors.accent);
    const fx = t.fx || {};
    if (bg && ac) {
      const warmPaper = bg.l > 0.88 && bg.r >= bg.g && bg.g >= bg.b && bg.r - bg.b > 0.03 && bg.r - bg.b < 0.16;
      if (warmPaper && isSerif(t.fonts.display) && ac.h >= 5 && ac.h <= 35 && ac.s > 0.45 && ac.l < 0.65)
        add('warm-editorial', 'idea', '', '', 'Cream paper, a serif headline and a terracotta or orange accent is the “warm editorial” look AI tools now use by default. Keep it if it is a deliberate choice for this brand; otherwise try a cold white editorial, Swiss, or colours from the brand’s own world.');
      if (!t.tags.includes('terminal') && bg.l < 0.08 && ac.s > 0.7 && ac.l > 0.4 && ac.l < 0.7 && ((ac.h >= 65 && ac.h <= 160) || ac.h <= 18 || ac.h >= 350))
        add('dark-signal', 'idea', '', '', 'Near-black with a single acid green or vermilion accent is the “dark signal” look AI tools now default to. Keep it if it fits the brand; otherwise give the dark palette a second colour or a texture with a reason.');
      const gradient = ['mesh', 'meshsoft', 'aurora', 'glow', 'iridescent'].includes(fx.bg) || fx.heading === 'gradient' || fx.btn === 'gradient';
      if (gradient && ac.h >= 235 && ac.h <= 295 && ac.s > 0.35)
        add('violet-gradient', 'idea', '', '', 'Purple and indigo gradients are the first-wave AI look. Pick an accent from the brand, or a style without gradients.');
    }
    if (isInter(t.fonts.display) && isInter(t.fonts.body)) add('inter-only', 'idea', '', '', 'Inter for headlines and text is the default AI typography. Pair it with a display face with character, or pick a style with its own type.');

    // a style the catalogue marks as a known AI look, when no palette rule above already said so and it is not customised
    const ov = doc.overrides || {};
    const palette = out.some((x) => ['warm-editorial', 'dark-signal', 'violet-gradient'].includes(x.rule));
    // (the newspaper style has its own content-aware rule below)
    if (t.ai && !palette && !ov.accent && !ov.bg && t.id !== 'newspaper') add('ai-style', 'idea', '', '', `The “${t.label}” style: ${t.ai} Keep it if you chose it for this brand; otherwise compare it with two other directions, or give it the brand’s own accent.`);

    // effects: glass, gradient text, and several expressive techniques at once
    if (fx.surface === 'glass') add('glass', 'idea', '', '', 'Frosted glass panels without a photo or video behind them are decoration, a first-wave AI look. Use glass only over real imagery, or solid surfaces.');
    if (['gradient', 'rainbow', 'chrome'].includes(fx.heading) && !out.some((x) => x.rule === 'violet-gradient')) add('gradient-text', 'idea', '', '', 'Gradient or chrome headline text is a component-library effect seen on most generated pages. Let the words and the typeface carry the headline.');
    const effects = [['mesh', 'meshsoft', 'aurora', 'glow', 'iridescent', 'lightleak'].includes(fx.bg) && 'an animated or glowing background', fx.surface === 'glass' && 'glass panels', ['gradient', 'rainbow', 'chrome', 'glitch', 'glow'].includes(fx.heading) && 'a headline effect', (fx.motion ?? 1) >= 3 && 'rich motion', (fx.tilt || 0) > 0 && 'tilting cards', ['gradient', 'glow', 'chrome', 'glossy'].includes(fx.btn) && 'effect buttons'].filter(Boolean);
    if (effects.length >= 3) add('too-many-effects', 'idea', '', '', `This page stacks ${effects.length} effects: ${effects.join(', ')}. One distinctive technique per page reads as designed; several at once read as a template. Keep the one that fits the brand.`);

    // the SaaS card kit: big round corners with the same soft shadow on every card
    if (t.radius >= 12 && ['soft', 'lift'].includes(fx.shadow) && main.filter(CARD_SECTIONS).length >= 2) add('card-kit', 'idea', '', '', `Cards with ${t.radius}px corners and the same soft shadow in every section is the “SaaS card kit” look. Use fewer cards (rows, lists, plain text), or smaller radii and a border instead of a shadow.`);

    // bento grid plus a logo strip or marquee
    if (seq.includes('bento') && (seq.includes('marquee') || seq.includes('logos'))) add('bento-marquee', 'idea', '', '', 'A bento grid plus a logo strip or marquee is a component-library signature of generated landing pages. Keep the one that carries real content.');

    // newspaper layout for content that is not news
    const L = R.layoutOf(doc);
    const reading = seq.filter((x) => x === 'posts').length + seq.filter((x) => x === 'text').length;
    if ((['newspaper', 'magazine'].includes(L.id) || t.id === 'newspaper') && reading < 2) add('newspaper-cosplay', 'idea', '', '', 'A newspaper or magazine look on a page without articles is “newspaper cosplay”, a second-wave AI look. Use it for real editorial content (posts, stories), or pick a layout that fits what the page does.');

    // colour contrast (WCAG AA: 4.5:1 for text, 3:1 at least for large or bold labels)
    const c = t.colors;
    const inkC = contrast(c.ink, c.bg);
    if (inkC != null && inkC < 4.5) add('contrast-text', 'fix', '', '', `Body text has a contrast of ${ratio(inkC)} on the background; it needs at least 4.5:1 to be readable. Change the ink or background colour in the Page panel.`);
    const mutedC = contrast(c.muted, c.bg);
    if (mutedC != null && mutedC < 4.5 && !(inkC != null && inkC < 4.5)) add('contrast-muted', 'check', '', '', `Secondary text (leads, captions, labels) has a contrast of ${ratio(mutedC)} on the background; WCAG AA asks for 4.5:1. Pick a darker background or a style whose grey text fits it.`);
    const btnC = ['outline', 'underline', 'native'].includes(fx.btn) ? null : contrast(c.accentInk, c.accent);
    if (btnC != null && btnC < 4.5) add('contrast-button', btnC < 3 ? 'fix' : 'check', '', '', `Button text has a contrast of ${ratio(btnC)} on the accent colour; WCAG AA asks for 4.5:1 at this size. Use a darker (or lighter) accent in the Page panel.`);

    const order = { fix: 0, check: 1, idea: 2 };
    const pos = (sid) => (sid === '__brand' ? -1 : sid ? secs.findIndex((s) => s.id === sid) : 1e6);
    return out.sort((a, b) => order[a.severity] - order[b.severity] || pos(a.section) - pos(b.section));
  }

  function checkSite(doc) {
    if (!Array.isArray(doc.pages) || !doc.pages.length) return check(doc);
    return [doc, ...doc.pages].map((page, i) => {
      const label = i ? page.name : doc.homeLabel || 'Home';
      const view = { ...doc, sections: page.sections, layout: page.layout || doc.layout };
      return check(view).map(f => ({ ...f, key: i + '|' + f.key, message: label + ' · ' + f.message }));
    }).flat();
  }

  window.DesignerReview = { checkSite, check, SEVERITY, CLICHES };
})();
