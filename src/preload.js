'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
  init: () => ipcRenderer.invoke('app:init'),
  discover: () => ipcRenderer.invoke('cards:discover'),
  inspectPath: p => ipcRenderer.invoke('cards:inspectPath', p),
  addApp: input => ipcRenderer.invoke('cards:addApp', input),
  addCli: input => ipcRenderer.invoke('cards:addCli', input),
  updateCard: (id, patch) => ipcRenderer.invoke('cards:update', id, patch),
  removeCard: id => ipcRenderer.invoke('cards:remove', id),
  moveCard: (id, toIndex) => ipcRenderer.invoke('cards:move', id, toIndex),
  launch: id => ipcRenderer.invoke('cards:launch', id),
  openCliFolder: id => ipcRenderer.invoke('cards:openCliFolder', id),
  setCommand: (serviceId, command) => ipcRenderer.invoke('command:set', serviceId, command),
  pickApp: () => ipcRenderer.invoke('dialog:pickApp'),
  pickFolder: current => ipcRenderer.invoke('dialog:pickFolder', current),
  pickIcon: () => ipcRenderer.invoke('dialog:pickIcon'),
  pathForFile: file => webUtils.getPathForFile(file)
});
