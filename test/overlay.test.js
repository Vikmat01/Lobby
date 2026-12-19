import { test } from 'node:test';
import assert from 'node:assert/strict';
import windows from '../app/src/overlay-windows.js';

test('only the tracked executable or explicit process name matches a custom game', () => {
  const target = { exe: 'C:/Games/North/Game.exe' };
  assert.equal(windows.matchesGame('c:\\GAMES\\North\\game.exe', target), true);
  assert.equal(windows.matchesGame('D:/Other/Game.exe', target), false);
  assert.equal(windows.matchesGame('Game.exe', target), false);
  assert.equal(windows.matchesGame('C:/Games/North/bin/game64.exe', { ...target, track: 'Game64.exe' }), true);
});

test('a Steam game must be inside its install folder', () => {
  const dir = 'D:/Steam/steamapps/common/Ridge';
  assert.equal(windows.matchesGame(dir + '/bin/game.exe', { dir }), true);
  assert.equal(windows.matchesGame(dir + ' II/game.exe', { dir }), false);
  assert.equal(windows.matchesGame(dir + '/../Other/game.exe', { dir }), false);
  assert.equal(windows.matchesGame('C:/Windows/notepad.exe', { dir: 'C:/' }), false);
  assert.equal(windows.matchesGame('C:/Windows/notepad.exe', {}), false);
});
