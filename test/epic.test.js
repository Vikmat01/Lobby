import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('Epic Preview and legacy install discovery', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lobby-epic-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  process.env.LOCALAPPDATA = process.env.ProgramData = root;
  const { default: epic } = await import('../app/src/epic.js');
  const log = path.join(root, 'com.epicgames.eglv2', 'installations.jsonl');
  const dir = path.join(root, 'ManifoldGarden');
  fs.mkdirSync(dir);
  fs.mkdirSync(path.dirname(log));
  const pending = {
    installationId: 'test', complete: false, namespace: 'studio', itemId: 'id',
    artifactId: 'Lorikeet', launchExecutable: 'ManifoldGarden.exe', dir,
  };
  const done = { ...pending, complete: true };

  function scan(...events) {
    // The launcher can append records after the header and leave a partial line.
    const lines = [{ version: 1, entries: 0 }, ...events].map(e => JSON.stringify(e));
    fs.writeFileSync(log, lines.join('\r\n') + '\r\n{');
    return epic.scanInstalled();
  }

  assert.equal(scan(pending).Lorikeet.complete, false);
  const game = scan(pending, done).Lorikeet;
  assert.equal(game.complete, true);
  assert.equal(game.exe, path.join(dir, 'ManifoldGarden.exe'));
  assert.equal(game.name, 'ManifoldGarden');
  assert.match(epic.launchUri(game), /studio%3Aid%3ALorikeet/);
  assert.equal(scan(done, pending).Lorikeet.complete, false);
  assert.deepEqual(scan(done, { installationId: 'test', deleted: true }), {});
  assert.deepEqual(scan({ ...done, dir: dir + '-missing' }), {});

  const legacy = path.join(root, 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests');
  fs.mkdirSync(legacy, { recursive: true });
  fs.writeFileSync(path.join(legacy, 'old.item'), JSON.stringify({ AppName: 'Old', DisplayName: 'Older Game' }));
  assert.deepEqual(Object.keys(scan(done)).sort(), ['Lorikeet', 'Old']);
  fs.unlinkSync(log);
  assert.deepEqual(Object.keys(epic.scanInstalled()), ['Old']);
});
