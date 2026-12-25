'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('overlay', {
  action: (name, value) => ipcRenderer.invoke('overlay:action', name, value),
  onKey: callback => ipcRenderer.on('overlay:key', (_, key) => callback(key)),
  onPad: callback => ipcRenderer.on('overlay:pad', (_, keys) => callback(keys)),
  onHide: callback => ipcRenderer.once('overlay:hide', () => callback()),
});
