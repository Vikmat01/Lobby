'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('overlay', {
  action: (name, value) => ipcRenderer.invoke('overlay:action', name, value),
  onHide: callback => ipcRenderer.once('overlay:hide', () => callback()),
});
