import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modelMenuSections } from '../src/lib/modelMenu.mjs';

const PROVIDERS = [{ id: 'subscription', kind: 'subscription', name: 'Claude' }, { id: 'or1', kind: 'openrouter', name: 'OpenRouter' }, { id: 'cx', kind: 'codex', name: 'Codex' }];

test('sections follow the providers order and skip providers without project models', () => {
  const pm = [{ provider: 'or1', model: 'qwen/qwen3-coder:free' }, { provider: 'subscription', model: 'opus' }, { model: 'haiku' }];
  const out = modelMenuSections(pm, PROVIDERS);
  assert.deepEqual(out.map((s) => s.provider.id), ['subscription', 'or1']);
  assert.deepEqual(out[0].models.map((m) => m.label), ['Opus', 'Haiku']);
  assert.equal(out[1].models[0].label, 'qwen/qwen3-coder:free');
  assert.equal(out[0].models[1].provider, 'subscription');
});
test('models whose provider is gone are dropped', () => {
  assert.deepEqual(modelMenuSections([{ provider: 'gone', model: 'x' }], PROVIDERS), []);
});
test('an empty project gives no sections', () => {
  assert.deepEqual(modelMenuSections([], PROVIDERS), []);
  assert.deepEqual(modelMenuSections(undefined, undefined), []);
});
