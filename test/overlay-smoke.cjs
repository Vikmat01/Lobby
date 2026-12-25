// Run separately with Electron from the repository root. No real games or audio devices required.
'use strict';
const { app, BrowserWindow, globalShortcut } = require('electron');
const assert = require('node:assert/strict');
const windows = require('../app/src/overlay-windows');
const guide = require('../app/src/guide');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

let overlayScale;
let volume = 65, media = '', closed = 0, canClose = true;
guide.batteries = () => [{ level: 2, wired: false }];
let exclusive = false, foreground = true, presses = [], activations = 0;
guide.forceForeground = () => { activations++; };
guide.navigation = () => presses;
windows.create = () => ({
  fullscreen: () => exclusive ? 123 : null,
  stillForeground: hwnd => hwnd === 123 && foreground,
  capture: () => canClose ? { pid: 123 } : null,
  restore: () => {},
  requestClose: () => ++closed,
  media: cmd => { media = cmd; },
  volume: value => (volume = value ?? volume),
});
const overlay = require('../app/src/overlay').create({
  snapshot: () => ({
    overlayScale,
    name: canClose ? 'Mewgenics' : 'Long game title '.repeat(16),
    since: Date.now() - 42 * 60000, minutes: 946, steam: canClose,
    theme: { accent: '#baff78' }, level: 4, fresh: 0,
    tasks: [{ kind: 'play', target: 60, progress: 0, xp: 120 }],
  }),
  achievements: async () => ({ total: 30, unlocked: 12, recent: ['Первый снег'] }),
  onShortcutError: () => console.warn('Global shortcut unavailable in this environment'),
});

async function openPanel() {
  assert.equal(overlay.toggle(), true);
  const [window] = BrowserWindow.getAllWindows();
  window.setResizable(true);
  window.setBounds({ x: 0, y: 0, width: 1366, height: 768 });
  const js = code => window.webContents.executeJavaScript(code);
  const body = () => js('document.body.innerText');
  const expected = canClose ? '12/30' : '42/60';
  for (let i = 0; i < 40 && !(await body()).includes(expected); i++) await wait(100);
  assert.ok((await body()).includes(expected));
  const key = async keyCode => {
    for (const type of ['keyDown', 'keyUp']) window.webContents.sendInputEvent({ type, keyCode });
    await wait(100);
  };
  const click = async selector => {
    await js(`document.querySelector('${selector}').click()`);
    await wait(100);
  };
  return { window, js, body, key, click };
}

app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  assert.equal(overlay.toggle(), false);
  overlay.start({ gameId: 'test' }, {});
  const { window, js, body, key, click } = await openPanel();
  assert.match(await body(), /42\/60/);
  assert.ok(await js('document.querySelector("aside").getBoundingClientRect().width <= innerWidth * .3'));
  const width = () => js('document.querySelector("aside").getBoundingClientRect().width');
  const standard = await width();
  for (overlayScale of [70, 150, 100]) {
    await js('refresh()');
    assert.equal(await js('document.body.getBoundingClientRect().bottom'), await js('innerHeight'));
    assert.equal(await js('document.elementFromPoint(1, innerHeight - 1) === document.body'), true);
    assert.ok(Math.abs(await width() - standard * overlayScale / 100) < 1);
  }
  await key('Down');
  await key('Enter');
  await key('Right');
  assert.equal(volume, 70);
  assert.equal(await js('getComputedStyle(document.activeElement).outlineStyle'), 'none');
  assert.equal(await js('document.activeElement.style.getPropertyValue("--level")'), '70%');
  await key('Escape');
  await click('#bro');
  assert.match(await body(), /120 XP/);
  await key('Escape');
  await click('#music');
  await key('Enter');
  assert.equal(media, 'pause');
  await key('Escape');
  await click('#ach');
  assert.match(await body(), /Первый снег/);
  await key('Escape');
  await click('#exit');
  await key('Enter');
  assert.equal(closed, 0);
  await js(`window.testPad = { connected: true, buttons: [], axes: [0,0] };
    navigator.getGamepads = () => [window.testPad]; void 0`);
  const pad = async (code, down) => {
    await js(code + ' = ' + down);
    await wait(110);
    await js(code + ' = 0');
    await wait(80);
  };
  await js('document.querySelector("#resume").focus()');
  await pad('testPad.axes[1]', 1);
  await pad('testPad.buttons[0]', '{pressed:true}');
  assert.match(await body(), /Громкость · 70%/);
  await pad('testPad.axes[0]', -1);
  assert.equal(volume, 65);
  await pad('testPad.buttons[1]', '{pressed:true}');
  assert.equal(await js('document.activeElement.id'), 'volume');
  await click('#exit');
  await key('Down');
  await key('Enter');
  await wait(300);
  assert.equal(closed, 1);
  assert.ok(window.isDestroyed());

  canClose = false;
  const second = await openPanel();
  second.window.setBounds({ x: 0, y: 0, width: 960, height: 540 });
  await wait(300);
  assert.ok(await second.js('document.querySelector("aside").getBoundingClientRect().bottom <= innerHeight'));
  await second.click('#ach');
  assert.match(await second.body(), /Достижения доступны для игр Steam/);
  await second.key('Escape');
  assert.equal(await second.js('document.querySelector("#exit").disabled'), true);
  await second.click('#exit');
  assert.equal(closed, 1);
  overlay.toggle();
  await wait(300);
  assert.equal(BrowserWindow.getAllWindows().length, 0);
  exclusive = canClose = true;
  const before = activations;
  const bindings = new Map();
  const { register, unregister } = globalShortcut;
  globalShortcut.register = (key, fn) => {
    if (key === 'Left') return false; // already taken by another app
    bindings.set(key, fn);
    return true;
  };
  globalShortcut.unregister = key => assert.ok(bindings.delete(key));
  const third = await openPanel();
  await wait(300);
  assert.equal(activations, before);
  assert.equal(await third.js('state.inactive'), true);
  presses = ['down'];
  await wait(150);
  presses = [];
  assert.equal(await third.js('document.activeElement.id'), 'volume');
  bindings.get('Enter')();
  await wait(150);
  assert.match(await third.body(), /Громкость ·/);
  foreground = false;
  await wait(400);
  assert.ok(third.window.isDestroyed());
  assert.equal(bindings.size, 0);
  Object.assign(globalShortcut, { register, unregister });
  overlay.stop();
  assert.equal(overlay.toggle(), false);
  console.log('Overlay smoke passed');
  app.exit(0);
}).catch(error => { console.error(error); app.exit(1); });
