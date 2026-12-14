import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('desktop API creates a project, persists a note and retrieves it', { timeout: 30000 }, async t => {
  const home = mkdtempSync(join(tmpdir(), 'mindbase api '));
  const child = spawn(process.execPath, ['--import', './scripts/workbench-fixture.mjs', 'server/index.mjs'], {
    env: { ...process.env, MINDBASE_API_FIXTURE: '1', HOME: home, USERPROFILE: home, MINDBASE_PORT: '0' },
    windowsHide: true, stdio: ['ignore', 'pipe', 'inherit']
  });
  t.after(async () => {
    if (child.exitCode == null && child.signalCode == null) {
      const closed = once(child, 'close');
      child.kill();
      await closed;
    }
    rmSync(home, { recursive: true, force: true, maxRetries: 5 });
  });
  let log = '';
  const timer = setTimeout(() => child.kill(), 15000);
  for await (const chunk of child.stdout) {
    log += chunk;
    if (/Mindbase server: http:.*\n/.test(log)) break;
  }
  clearTimeout(timer);
  const origin = log.match(/Mindbase server: (\S+)/)?.[1];
  assert.ok(origin, log);
  async function api(path, body) {
    const res = await fetch(origin + '/api/' + path, { method: body ? 'POST' : 'GET',
      headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json();
    assert.ok(res.ok, JSON.stringify(data));
    return data;
  }
  const p = await api('projects', { name: 'Test API', models:[{model:'sonnet'},{model:'opus'}], dir: join(home, 'sample') });
  const root = 'projects/' + p.id;
  await api(root + '/memory/note', { title: 'Calibration', type: 'knowledge', body: 'Calibration fixture' });
  assert.match(JSON.stringify(await api(root + '/memory/search?q=Calibration')), /Calibration/);
  assert.deepEqual(await api(root + '/sessions'), []);
  await api(root + '/memory/note', { title: 'Calibration copy', type: 'knowledge', body: 'Calibration fixture' });
  const diag = await api(root + '/diagnostics');
  assert.equal(diag.duplicates.length, 1);
  await api(root + '/memory/note', { ref: diag.duplicates[0].id, patch: {status:'archived'} });
  assert.equal((await api(root + '/diagnostics')).duplicates.length, 0);
  const { key } = await api(root + '/send', { text:'Create app', mode:'autopilot', modeOptions:{checks:true,supervised:true}, options:{route:'auto',autoPick:false} });
  const waitIdle = async () => {
    for (let i=0;i<120;i++) {
      await new Promise(resolve => setTimeout(resolve, 150));
      const [session] = await api(root + '/sessions');
      if (session.status === 'idle') return session;
    }
    assert.fail('API run timed out');
  };
  const path = root + '/sessions/' + key;
  for (const approval of ['spec','plan']) {
    assert.equal((await waitIdle()).loop.approval, approval);
    await assert.rejects(api(path + '/resume-pilot', {}), /Explicit approval/);
    await api(path + '/resume-pilot', {approval});
  }
  const paused = await waitIdle();
  assert.equal(paused.loop.phase, 'implement', JSON.stringify(await api(path + '/transcript')));
  assert.equal(paused.loop.active, false);
  await api(path + '/resume-pilot', {});
  const milestone = await waitIdle();
  assert.equal(milestone.loop.approval, 'milestone');
  assert.equal(milestone.loop.tokens, 44);
  await api(path + '/resume-pilot', {approval:'milestone'});
  assert.equal((await waitIdle()).loop.finished, true, JSON.stringify(await api(path + '/transcript')));
  await api(root + '/send', { key, text:'Follow up' });
  await waitIdle();
  assert.equal((await api(path + '/transcript')).filter(i => i.route).length, 1);
  const stats = await api('usage/stats');
  assert.equal(stats.bySession[0].turns, 5);
  assert.equal(stats.routes.length, 5);
});
