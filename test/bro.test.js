import { test } from 'node:test';
import assert from 'node:assert/strict';
import bro from '../app/src/bro.js';

test('Game Bro recalculates levels from accumulated XP', () => {
  assert.deepEqual(bro.levelOf(79), { level: 1, into: 79, need: 80 });
  assert.deepEqual(bro.levelOf(80), { level: 2, into: 0, need: 166 });
  assert.deepEqual(bro.levelOf(90), { level: 2, into: 10, need: 166 });
  assert.equal(bro.levelOf(246).level, 3);
});
