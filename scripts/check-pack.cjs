// electron-builder afterPack hook: fail the build if the bundled VSCodium was not copied completely.
// electron-builder silently drops a node_modules folder at the root of an extraResources source, which once
// shipped a VSCodium server that could not start; package.json maps build/vscodium/node_modules separately.
const { readdirSync, existsSync } = require('node:fs');
const { join, relative } = require('node:path');

function files(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) files(p, out);
    else out.push(p);
  }
  return out;
}

function checkVscodium(src, packed) {
  const all = files(src).map((f) => relative(src, f));
  const missing = all.filter((f) => !existsSync(join(packed, f)));
  if (missing.length) throw new Error(`Bundled VSCodium is incomplete: ${missing.length} of ${all.length} files missing in ${packed}, e.g. ${missing.slice(0, 3).join(', ')}`);
  return all.length;
}

module.exports = async function afterPack(ctx) {
  const src = join(ctx.packager.projectDir, 'build', 'vscodium');
  console.log(`  • bundled VSCodium complete (${checkVscodium(src, join(ctx.appOutDir, 'resources', 'vscodium'))} files)`);
};
module.exports.checkVscodium = checkVscodium;
