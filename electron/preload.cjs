const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('fledxDesktop', {
  isDesktop: true,
  platform: process.platform,
  version: '3.2.0',
});
