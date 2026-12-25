'use strict';
const path = require('path');
const { BrowserWindow, globalShortcut, ipcMain, screen } = require('electron');
const guide = require('./guide');
const shortcut = 'Shift+F1';

function create({ snapshot, achievements, onShortcutError }) {
  let active = null, panel = null, native = null, registered = false;
  function stop() {
    active = null;
    if (registered) globalShortcut.unregister(shortcut);
    registered = false;
    if (panel) panel.destroy();
  }

  let lastPress = 0;
  function onShortcut() {
    const now = Date.now();
    if (now - lastPress > 300) toggle();
    lastPress = now;
  }

  function start(s, target) {
    if (active?.session === s) return;
    stop();
    active = { session: s, target };
    try { registered = globalShortcut.register(shortcut, onShortcut); } catch { registered = false; }
    if (!registered) onShortcutError();
  }

  function dismiss(restore) {
    const w = panel;
    if (!w || w.closing) return;
    w.closing = true;
    w.webContents.send('overlay:hide');
    setTimeout(() => {
      if (w.isDestroyed()) return;
      const refocus = restore && w.isFocused();
      w.destroy();
      if (refocus) native?.restore(w.game);
    }, 145);
  }

  function toggle() {
    if (!active) return false;
    if (panel) { dismiss(true); return true; }
    try { native ||= require('./overlay-windows').create(); } catch { /* no native controls */ }
    const fullscreen = native?.fullscreen?.();
    let game;
    try { game = native?.capture(active.target); } catch { /* never close an unidentified window */ }
    const display = screen.getDisplayNearestPoint(game?.point
      ? screen.screenToDipPoint(game.point) : screen.getCursorScreenPoint());
    const w = new BrowserWindow({
      ...display.bounds, show: false, frame: false, transparent: true, backgroundColor: '#00000000',
      focusable: !fullscreen, resizable: false, skipTaskbar: true, hasShadow: false, fullscreenable: !fullscreen && process.platform === 'win32',
      webPreferences: { backgroundThrottling: !fullscreen, preload: path.join(__dirname, 'overlay-preload.js'), sandbox: true, contextIsolation: true },
    });
    panel = w;
    w.game = game;
    w.inactive = !!fullscreen;
    w.setAlwaysOnTop(true, 'screen-saver');
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('will-navigate', e => e.preventDefault());
    w.once('closed', () => { if (panel === w) panel = null; });
    w.once('blur', () => { if (panel === w) dismiss(false); });
    w.webContents.once('render-process-gone', () => { if (!w.isDestroyed()) w.destroy(); });
    w.once('ready-to-show', () => {
      if (panel !== w || w.closing) return;
      if (fullscreen) {
        if (!native.stillForeground(fullscreen)) return w.destroy();
        w.setBounds(display.bounds);
        w.showInactive();
        const shortcuts = [];
        const keys = { Up: 'up', Down: 'down', Left: 'left', Right: 'right', Enter: 'select', Escape: 'back' };
        for (const [key, command] of Object.entries(keys)) {
          if (globalShortcut.register(key, () => {
            if (!w.closing && native.stillForeground(fullscreen)) w.webContents.send('overlay:key', command);
          })) shortcuts.push(key);
        }
        // An inactive window never gets a blur event on Alt+Tab.
        const timer = setInterval(() => {
          if (w.closing) return;
          if (!native.stillForeground(fullscreen)) return dismiss(false);
          w.webContents.send('overlay:pad', guide.navigation());
        }, 50);
        w.once('closed', () => {
          clearInterval(timer);
          for (const key of shortcuts) globalShortcut.unregister(key);
        });
        return;
      }
      // Windows can constrain a frameless window to the work area (above the taskbar).
      if (process.platform === 'win32') {
        w.setBounds(display.bounds);
        const actual = w.getContentBounds();
        if (Object.keys(display.bounds).some(key => actual[key] !== display.bounds[key])) {
          w.setFullScreen(true);
        }
      }
      w.show();
      guide.forceForeground(w);
      w.focus();
    });
    w.loadFile(path.join(__dirname, '../renderer/overlay.html')).catch(() => {
      if (!w.isDestroyed()) w.destroy();
    });
    return true;
  }

  ipcMain.handle('overlay:action', (event, action, value) => {
    const w = panel;
    if (!active || !w || w.closing || event.sender !== w.webContents || event.senderFrame !== w.webContents.mainFrame) return null;
    switch (action) {
      case 'state': return { ...snapshot(active.session), inactive: w.inactive, canClose: !!w.game, media: !!native, pads: guide.batteries() };
      case 'back': dismiss(true); return true;
      case 'achievements': return achievements(active.session.gameId);
      case 'volume':
        try { return native?.volume(value) ?? null; } catch { return null; }
      case 'media': native?.media(value); return !!native;
      case 'close':
        if (!w.game || !native.requestClose(w.game)) return false;
        dismiss(true);
        return true;
      default: return null;
    }
  });
  return { start, stop, toggle };
}
module.exports = { create };
