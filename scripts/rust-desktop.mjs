import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const project = join(root, '..', 'mindbase-rust');
const local = join(homedir(), '.cargo', 'bin', 'cargo.exe');
const cargo = existsSync(local) ? local : 'cargo';
const test = process.argv.includes('--test');
function run(cwd, executable, ...args) {
  const result = spawnSync(executable, args, { cwd, windowsHide: true, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
if (!existsSync(join(project, 'engine', 'Cargo.toml'))) {
  throw new Error('Rust desktop requires the sibling project at ' + project);
}
if (test) run(project, cargo, 'test', '--workspace', '--locked');
run(project, cargo, 'build', '--locked', '-p', 'mindbase-engine');
run(root, process.execPath, 'scripts/fetch-vscodium.mjs');
process.env.MINDBASE_RUST = '1';
run(root, process.execPath, 'scripts/desktop.mjs', test ? 'scripts/smoke-desktop.mjs' : '.');
