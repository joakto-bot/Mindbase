import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const app = resolve(root, '../mindbase-rust');
const engine = resolve(root, '../rust-editor');
const target = join(app, 'target');
const args = process.argv.slice(2);
const test = args.includes('--test');
const standalone = args.includes('--editor');
const folder = resolve(args.find(arg => !arg.startsWith('--')) || root);
const local = join(homedir(), '.cargo', 'bin', 'cargo.exe');
const cargo = existsSync(local) ? local : 'cargo';

function run(cwd, command, ...args) {
  const result = spawnSync(command, args, { cwd, windowsHide: true, stdio: 'inherit',
    timeout: command === cargo ? undefined : test ? 30000 : undefined });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
for (const project of test ? [engine, app] : [standalone ? engine : app]) {
  const flags = ['--locked', '--workspace', '--target-dir', target];
  if (test) run(project, cargo, 'test', ...flags);
  run(project, cargo, 'build', ...flags);
}
const demo = join(target, 'debug', 'rust-editor.exe');
const native = join(target, 'debug', 'mindbase-rust.exe');
if (test) {
  run(root, demo, root, 'PROJECT.md', '--smoke');
  run(root, native, root, args.includes('--check-chat') ? '--check-chat' : '--smoke');
  console.log('Both native windows passed startup checks.');
} else if (standalone) {
  run(root, demo, folder, ...(existsSync(join(folder, 'PROJECT.md')) ? ['PROJECT.md'] : []));
} else {
  run(root, native, folder);
}
