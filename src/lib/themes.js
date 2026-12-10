// The Mindbase styles: id, label, light or dark scheme, a one-line description and editor syntax colours.
// CSS for each lives in styles/themes.css. The scheme goes to data-theme (light/dark logic everywhere),
// the style id to data-style.
export const THEMES = [
  { id: 'dark', label: 'Dark Modern', scheme: 'dark', desc: 'VS Code default dark' },
  { id: 'light', label: 'Light Modern', scheme: 'light', desc: 'VS Code default light' },
  {
    id: 'graphite',
    label: 'Graphite',
    scheme: 'dark',
    desc: 'Swiss grid, safety orange, square corners, DIN type',
    syntax: { keyword: 'ff5a1f', string: 'd9cfa8', comment: '5f5c57', number: 'f0a35e', type: 'f3f0e8', fn: 'e8e4da', variable: 'd4d1ca' },
  },
  {
    id: 'paper',
    label: 'Paper',
    scheme: 'light',
    desc: 'Editorial: warm stock, serif reading text, oxblood ink',
    syntax: { keyword: '8c2a1c', string: '4f6b2c', comment: '9a9080', number: 'a8451f', type: '2d4a6b', fn: '15110c', variable: '2b2620' },
  },
  {
    id: 'brutal',
    label: 'Neo-Brutal',
    scheme: 'light',
    desc: 'Thick black rules, hard offset shadows, yellow and cobalt',
    syntax: { keyword: '2340ff', string: 'b3261e', comment: '6b6b6b', number: 'c2410c', type: '111111', fn: '111111', variable: '111111' },
  },
  {
    id: 'riso',
    label: 'Risograph',
    scheme: 'light',
    desc: 'Cream stock, fluorescent pink and riso blue, paper grain',
    syntax: { keyword: 'e0218a', string: '007a4d', comment: '8f8a99', number: '0062b1', type: '0062b1', fn: '14132b', variable: '26253a' },
  },
  {
    id: 'blueprint',
    label: 'Blueprint',
    scheme: 'dark',
    desc: 'Drafting navy, cyan linework, grid paper, dashed frames',
    syntax: { keyword: '7fd3ff', string: '9df2c4', comment: '5f8ab3', number: 'ffd166', type: 'ffffff', fn: 'e3f1ff', variable: 'cfe5fb' },
  },
  {
    id: 'phosphor',
    label: 'Amber Phosphor',
    scheme: 'dark',
    desc: 'CRT amber on black, scanlines, everything monospaced',
    syntax: { keyword: 'ffd58a', string: 'ff9d2e', comment: '6f4d14', number: 'ffe0a3', type: 'ffc233', fn: 'ffd58a', variable: 'ffb547' },
  },
  {
    id: 'moss',
    label: 'Moss',
    scheme: 'dark',
    desc: 'Quiet forest dark, lichen green, soft corners, serif titles',
    syntax: { keyword: 'a6bd62', string: 'd8b987', comment: '646d5b', number: 'e0a066', type: '86b6c9', fn: 'eceee2', variable: 'd0d4c4' },
  },
  {
    id: 'terracotta',
    label: 'Terracotta',
    scheme: 'light',
    desc: 'Sun-baked clay, sand and deep green, rounded and warm',
    syntax: { keyword: 'c0532b', string: '1f5c4a', comment: 'a68f7d', number: 'c8962e', type: '7a3b1d', fn: '241710', variable: '3b2b22' },
  },
];

export const themeById = (id) => THEMES.find((t) => t.id === id) || THEMES[0];

export function applyThemeAttrs(id) {
  const t = themeById(id);
  const root = document.documentElement;
  root.dataset.theme = t.scheme;
  if (t.id === 'dark' || t.id === 'light') delete root.dataset.style;
  else root.dataset.style = t.id;
  try {
    localStorage.setItem('mindbase-theme', t.scheme);
    localStorage.setItem('mindbase-style', t.id);
  } catch {
    // storage is a convenience only
  }
  return t;
}
