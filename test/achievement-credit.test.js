import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import bro from '../app/src/bro.js';
import achievements from '../app/src/achievements.js';

test('a delayed Steam unlock completes only the matching daily task, once across restarts', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'lobby-ach-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'bro.json');
  const getGames = () => [{ id: 'steam:7', source: 'steam', installed: true, steamMinutes: 5 }];
  bro.create({ file, getGames }).view();
  const initial = JSON.parse(readFileSync(file, 'utf8'));
  const now = Date.now();
  const issuedAt = now - 3600000;
  initial.challenges = [{ id: 'task', kind: 'ach', gameId: 'steam:7', issuedAt, target: 1, progress: 0, xp: 120 }];
  writeFileSync(file, JSON.stringify(initial));
  const service = achievements.create({ dir, getKey: () => 'mock', getSteamId: () => '42' });
  Object.assign(service.cached('7'), {
    schema: [{ id: 'WIN' }], schemaAt: now, global: {}, globalAt: now,
  });
  let playerstats = { success: true, achievements: [] };
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => ({ playerstats }) }));
  const tracker = bro.create({ file, getGames });
  const check = async force => {
    const data = await service.forGame('7', { force });
    return tracker.unlocked('steam:7', service.summary(data).last);
  };
  assert.deepEqual(await check(true), []);
  assert.deepEqual(tracker.unlocked('steam:8', now), []);
  assert.deepEqual(tracker.unlocked('steam:7', issuedAt - 2000), []);
  playerstats = { success: false };
  await assert.rejects(check(true), /Steam/);
  playerstats = { success: true, achievements: [{ apiname: 'WIN', achieved: 1, unlocktime: Math.floor((issuedAt + 60000) / 1000) }] };
  assert.deepEqual(await check(false), []); // still cached
  assert.equal((await check(true)).length, 1);
  assert.deepEqual(await check(true), []);
  const restored = bro.create({ file, getGames });
  assert.deepEqual(restored.unlocked('steam:7', now), []);
  assert.equal(restored.view().xp, 120);
  assert.equal(restored.view().done, 1);
});
