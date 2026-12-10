import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installPlugin } from './catalog.mjs';

// Mindbase turns plugins on per project through `--settings enabledPlugins`; left enabled at user scope they
// would also load in every plain `claude` CLI session.
test('installPlugin installs at user scope and turns the plugin off for the plain CLI', async () => {
  const calls = [];
  await installPlugin('superpowers@claude-plugins-official', async (args) => calls.push(args));
  assert.deepEqual(calls, [
    ['plugin', 'install', 'superpowers@claude-plugins-official', '--scope', 'user', '-y'],
    ['plugin', 'disable', 'superpowers@claude-plugins-official', '--scope', 'user'],
  ]);
});
