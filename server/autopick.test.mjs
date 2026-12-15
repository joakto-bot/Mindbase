import test from 'node:test';
import assert from 'node:assert/strict';
import { decodePick, promptFor } from './autopick.mjs';
import { deferSelection } from './chat-priority.mjs';

const catalog = {
  skills: Array.from({ length: 10 }, (_, i) => ({ id: 'tool-' + i, description: 'x'.repeat(500) })),
  plugins: ['one', 'two'].map(m => ({ name: 'browser', id: 'browser@' + m })),
};

test('references stay scoped to the catalog and tool type', () => {
  const pick = decodePick({ skills: ['P0', 'S9', 'S9', 'S42'], plugins: ['P1'] }, catalog);
  assert.deepEqual(pick.skills, ['tool-9']);
  assert.deepEqual(pick.plugins, ['browser@two']);
  assert.throws(() => decodePick({ skills: [], plugins: ['P9'] }, catalog));
  assert.throws(() => decodePick({}, catalog));
  assert.equal(decodePick({ skills: catalog.skills.map((_, i) => 'S' + i), plugins: [] }, catalog).skills.length, 8);
});

test('catalog prefix is stable, bounded and includes every tool', () => {
  const prefix = task => promptFor(task, task, catalog).split('Project:')[0];
  assert.equal(prefix('one'), prefix('two'));
  assert.match(prefix('one'), /S9 tool-9/);
  assert.match(prefix('one'), /P1 browser/);
  assert.ok(!prefix('one').includes('x'.repeat(131)));
});

test('only standalone greetings and thanks defer automatic selection', () => {
  for (const text of ['Cześć!', 'Dzięki', 'hello', 'dzień dobry']) assert.ok(deferSelection(text, {}));
  for (const text of ['Hej popraw CSS', 'test', 'continue', 'cze']) assert.ok(!deferSelection(text, {}));
  assert.ok(!deferSelection('hi', { autoOnce: { model: 'one' } }));
  assert.ok(!deferSelection('hi', { route: 'multi' }));
  assert.ok(!deferSelection('hi', {}, true));
});
