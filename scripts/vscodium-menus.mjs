import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// The web workbench does not expose its top-level menubar to extensions.
// Use the pinned bundle's own MenuRegistry and fail visibly if its format changes.
export function installMenus(dir) {
  const file = join(dir, 'out/vs/code/browser/workbench/workbench.js');
  const menus = JSON.parse(readFileSync(join(dir, 'extensions/mindbase/menus.json'), 'utf8'));
  const original = readFileSync(file, 'utf8');
  const start = '/*mindbase-menus*/';
  const end = '/*end-mindbase-menus*/';
  const source = original.replace(/\/\*mindbase-menus\*\/[\s\S]*?\/\*end-mindbase-menus\*\//, '');
  const anchor = /([\w$]+)\.appendMenuItem\(([\w$]+)\.MenubarMainMenu,\{submenu:\2\.MenubarFileMenu,/;
  const match = source.match(anchor);
  const visibility = /("window\.menuBarVisibility":\{[^}]*?default:)(?:[\w$]+\?"compact":"classic"|"visible")/;
  if (!match || !visibility.test(source)) throw Error('Review VSCodium menu integration for this version');
  const [, registry, ids] = match;
  const lines = [start, '(()=>{'];
  let order = 2;
  for (const [name, entries] of Object.entries(menus)) {
    const menu = name === 'File' ? ids + '.MenubarFileMenu' : 'mb' + name;
    if (name !== 'File') {
      order += 0.25;
      lines.push('const ' + menu + '=new ' + ids + '("Mindbase' + name + '");');
      const title = JSON.stringify({ value: name, original: name });
      lines.push(registry + '.appendMenuItem(' + ids + '.MenubarMainMenu,{submenu:' + menu + ',title:' + title + ',order:' + order + '});');
    }
    let group = 1;
    entries.forEach((entry, index) => {
      if (!entry) { group++; return; }
      const [title, key] = entry;
      const id = key.startsWith('@') ? 'mindbase.' + key.slice(1) : 'mindbase.menu.' + key;
      const item = { command: { id, title }, group: '1_projects' + group, order: index + 1 };
      lines.push(registry + '.appendMenuItem(' + menu + ',' + JSON.stringify(item) + ');');
    });
  }
  lines.push('})();', end);
  const next = source.replace(visibility, '$1"visible"').replace(anchor, m => lines.join('') + m);
  if (next !== original) writeFileSync(file, next);
}
