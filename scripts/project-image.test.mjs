import test from 'node:test';
import assert from 'node:assert/strict';
import { projectImageUrl } from '../src/lib/projectImage.js';

const project = { id: 'demo', dir: 'C:\\site maker\\mindbase' };

test('chat images resolve inside the current project', () => {
  for (const prefix of ['./', 'C:\\site maker\\mindbase\\', 'file:///c:/site%20maker/mindbase/']) {
    assert.equal(projectImageUrl(prefix + 'design/logo 1.png', project), '/raw/demo/design/logo%201.png');
  }
});

test('leave remote images alone and reject parent traversal', () => {
  const remote = 'https://example.org/logo.png?v=2';
  assert.equal(projectImageUrl(remote, project), remote);
  assert.equal(projectImageUrl('%2e%2e/logo.png', project), '');
});
