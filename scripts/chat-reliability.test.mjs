import test from 'node:test';
import assert from 'node:assert/strict';
import { createDraftStore, mergeTranscript } from '../src/chat/drafts.mjs';
import { connect } from '../src/lib/api.js';

function storage() {
  const values = new Map();
  return () => ({
    getItem: key => values.get(key),
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  });
}

test('drafts survive reload and stay within the project, chat and panel', () => {
  const disk = storage();
  const draft = createDraftStore(disk)('a', 'one', 'aux');
  draft.text('hello');
  draft.files(() => ['x']);
  const reload = createDraftStore(disk);
  assert.equal(reload('a', 'one', 'aux').read().text, 'hello');
  assert.deepEqual(reload('a', 'one', 'aux').read().attach, ['x']);
  for (const id of [['b','one','aux'], ['a',null,'aux'], ['a','two','aux'], ['a','one','editor']]) {
    assert.equal(reload(...id).read().text, '');
    assert.deepEqual(reload(...id).read().attach, []);
  }
});

test('failed send retains text and files, retry clears persisted draft only once', async () => {
  const disk = storage();
  const draft = createDraftStore(disk)('a');
  draft.text('message');
  draft.files(() => ['x']);
  await assert.rejects(draft.send(async () => { throw Error('offline'); }));
  assert.equal(draft.read().text, 'message');
  assert.deepEqual(draft.read().attach, ['x']);
  const request = Promise.withResolvers();
  const pending = draft.send(() => request.promise);
  await draft.send(() => assert.fail('duplicate send'));
  request.resolve({key:'new'});
  await pending;
  assert.equal(createDraftStore(disk)('a').read().text, '');
  assert.deepEqual(draft.read().attach, []);
});

test('late edits and attachments survive an earlier send', async () => {
  const draft = createDraftStore(storage())('a');
  draft.text('first');
  await draft.send(async () => {
    draft.text('second');
    draft.files(() => ['new']);
  });
  assert.equal(draft.read().text, 'second');
  assert.deepEqual(draft.read().attach, ['new']);
});

test('multiple pending uploads block send, deduplicate paths and recover after errors', async () => {
  const draft = createDraftStore(storage())('a');
  const upload = Promise.withResolvers();
  const pending = draft.upload(() => upload.promise);
  await draft.upload(async () => 'one');
  await assert.rejects(draft.upload(async () => { throw Error('failed'); }));
  assert.equal(draft.read().uploading, 1);
  await draft.send(() => assert.fail('premature send'));
  upload.resolve('one');
  await pending;
  assert.deepEqual(draft.read().attach, ['one']);
  assert.equal(draft.read().uploading, 0);
});

test('storage failure keeps in-memory drafts usable', () => {
  const drafts = createDraftStore(() => { throw Error('disabled'); });
  drafts('a').text('hello');
  assert.equal(drafts('a').read().text, 'hello');
});

test('live transcript updates retain order and replace duplicate IDs', () => {
  assert.deepEqual(mergeTranscript([{id:1},{id:2}], [{id:1,v:1},{id:3},{id:1,v:2}]),
    [{id:1,v:2},{id:2},{id:3}]);
});

test('closing a view removes socket handlers and cancels pending reconnect', t => {
  let socket;
  const previous = globalThis.WebSocket;
  const location = globalThis.location;
  t.after(() => { globalThis.WebSocket = previous; globalThis.location = location; });
  globalThis.location = {protocol:'http:',host:'localhost'};
  globalThis.WebSocket = class {
    constructor() { socket = this; }
    close() { this.closed = true; }
  };
  const disconnect = connect();
  socket.onclose();
  disconnect();
  assert.equal(socket.onmessage, null);
  assert.equal(socket.onclose, null);
  assert.ok(socket.closed);
});

test('selection survives reload and clears only after successful send', async () => {
  const get = storage();
  const draft = createDraftStore(get)('p', 'one', 'aux');
  const selection = { path: 'a.js', from: 1, to: 2, text: 'code' };
  draft.select(selection);
  assert.deepEqual(createDraftStore(get)('p', 'one', 'aux').read().selection, selection);
  await assert.rejects(draft.send(async () => { throw Error('offline'); }));
  assert.equal(draft.read().selection, selection);
  await draft.send(async () => ({}));
  assert.equal(draft.read().selection, undefined);
});
