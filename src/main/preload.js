'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('fotos', {
  getInfo: () => ipcRenderer.invoke('app:info'),
  setTheme: (mode) => ipcRenderer.invoke('theme:set', { mode }),
  openImages: () => ipcRenderer.invoke('dialog:open-images'),
  readImage: (filePath) => ipcRenderer.invoke('image:read', filePath),
  exportImage: (options) => ipcRenderer.invoke('image:export', options),
  saveProject: (payload) => ipcRenderer.invoke('project:save', payload),
  openProject: () => ipcRenderer.invoke('project:open'),
  revealFile: (filePath) => ipcRenderer.invoke('shell:reveal', filePath),
  pathForFile: (file) => {
    try { return webUtils.getPathForFile(file); } catch (_) { return ''; }
  },
  onOpenFiles: (cb) => {
    try { ipcRenderer.on('files:open', (_e, paths) => cb(paths)); } catch (_) {}
  },
});
