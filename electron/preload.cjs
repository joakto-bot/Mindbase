// Bridge between the workbench page and the desktop shell. Only these few calls are exposed.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mbDesktop', {
  isDesktop: true,
  newWindow: (projectId) => ipcRenderer.invoke('mb:new-window', projectId),
  setTitleBar: (color, symbolColor) => ipcRenderer.invoke('mb:titlebar', { color, symbolColor }),
  pickFolder: () => ipcRenderer.invoke('mb:pick-folder'),
  reload: () => ipcRenderer.invoke('mb:reload'),
  devtools: () => ipcRenderer.invoke('mb:devtools'),
  quit: () => ipcRenderer.invoke('mb:quit'),
  zoom: (delta) => ipcRenderer.invoke('mb:zoom', delta),
  // a folder or file passed on the command line (Explorer menu, `mindbase <path>`)
  takeOpenRequest: () => ipcRenderer.invoke('mb:take-open-request'),
  applyLoginItem: () => ipcRenderer.invoke('mb:login-item'),
  onOpenRequest: (cb) => {
    const h = (_e, req) => cb(req);
    ipcRenderer.on('mb:open-request', h);
    return () => ipcRenderer.removeListener('mb:open-request', h);
  },
});
