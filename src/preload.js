'use strict';

const { contextBridge, ipcRenderer, clipboard } = require('electron');

contextBridge.exposeInMainWorld('api', {
  init: () => ipcRenderer.invoke('app:init'),
  addAccount: (serviceId, name) => ipcRenderer.invoke('account:add', serviceId, name),
  renameAccount: (serviceId, accountId, name) => ipcRenderer.invoke('account:rename', serviceId, accountId, name),
  removeAccount: (serviceId, accountId) => ipcRenderer.invoke('account:remove', serviceId, accountId),
  listAccounts: serviceId => ipcRenderer.invoke('account:list', serviceId),
  openAccountFolder: (serviceId, accountId) => ipcRenderer.invoke('account:openFolder', serviceId, accountId),
  setCommand: (serviceId, command) => ipcRenderer.invoke('command:set', serviceId, command),
  pickFolder: current => ipcRenderer.invoke('folder:pick', current),
  openExternal: url => ipcRenderer.invoke('shell:openExternal', url),
  spawn: opts => ipcRenderer.invoke('pty:spawn', opts),
  write: (tabId, data) => ipcRenderer.send('pty:write', tabId, data),
  resize: (tabId, cols, rows) => ipcRenderer.send('pty:resize', tabId, cols, rows),
  kill: tabId => ipcRenderer.invoke('pty:kill', tabId),
  confirmClose: label => ipcRenderer.invoke('tab:confirmClose', label),
  clipboardRead: () => clipboard.readText(),
  clipboardWrite: text => clipboard.writeText(String(text)),
  onData: cb => ipcRenderer.on('pty:data', (_e, tabId, data) => cb(tabId, data)),
  onExit: cb => ipcRenderer.on('pty:exit', (_e, tabId, code) => cb(tabId, code))
});
