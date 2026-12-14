import test from 'node:test';
import assert from 'node:assert/strict';
import { codexCatalog } from './providers.mjs';

test('Codex uses the selected account and lists visible models once', async () => {
  let request;
  const models = await codexCatalog('second', async (...args) => {
    request = args;
    return { code: 0, out: JSON.stringify({ models: [
      { slug: 'new', visibility: 'list', display_name: 'New' },
      { slug: 'internal', visibility: 'hide' },
      { slug: 'other', visibility: 'list' },
      { slug: 'other', visibility: 'list' },
    ] }) };
  });
  assert.equal(request[2].env.CODEX_HOME, 'second');
  assert.deepEqual(models, [['new', 'New'], ['other', 'other']]);
});

test('older or unavailable Codex allows fallback', async () => {
  for (const result of [{ code: 1 }, { code: 0, out: 'invalid' }])
    assert.deepEqual(await codexCatalog(undefined, async () => result), []);
});
