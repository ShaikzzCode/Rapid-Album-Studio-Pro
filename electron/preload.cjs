const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('rapidElectron', {
  isElectron: true,
  openFolderDialog: (opts) => ipcRenderer.invoke('dialog:open-folder', opts),
  openFilesDialog: (opts) => ipcRenderer.invoke('dialog:open-files', opts),
  saveFileDialog: (opts) => ipcRenderer.invoke('dialog:save-file', opts),
  writeFile: (filePath, data) => ipcRenderer.invoke('fs:write-file', filePath, data),
  saveBinary: (filePath, data) => ipcRenderer.invoke('fs:save-binary', filePath, data),
  listFiles: (dirPath, extensions) => ipcRenderer.invoke('fs:list-files', dirPath, extensions),
  readFile: (filePath) => ipcRenderer.invoke('fs:read-file', filePath),
  openPath: (targetPath) => ipcRenderer.invoke('shell:open-path', targetPath),
  copyImageToClipboard: (data) => ipcRenderer.invoke('clipboard:write-image', data),
  confirmExit: () => ipcRenderer.invoke('app:confirm-exit'),
  onCloseRequested: (cb) => {
    const handler = () => cb();
    ipcRenderer.on('app:close-requested', handler);
    return () => ipcRenderer.removeListener('app:close-requested', handler);
  },
  loadWorkRecords: () => ipcRenderer.invoke('work-records:load'),
  appendWorkRecord: (record) => ipcRenderer.invoke('work-records:append', record),
  clearWorkRecords: () => ipcRenderer.invoke('work-records:clear'),
  openSplitImagesWindow: (bounds) => ipcRenderer.invoke('split-images:open', bounds),
  closeSplitImagesWindow: () => ipcRenderer.invoke('split-images:close'),
  sendSplitImagesState: (state) => ipcRenderer.send('split-images:send-state', state),
  sendSplitImagesAction: (action) => ipcRenderer.send('split-images:send-action', action),
  onSplitImagesState: (cb) => {
    const handler = (_event, state) => cb(state);
    ipcRenderer.on('split-images:state', handler);
    return () => ipcRenderer.removeListener('split-images:state', handler);
  },
  onSplitImagesAction: (cb) => {
    const handler = (_event, action) => cb(action);
    ipcRenderer.on('split-images:action', handler);
    return () => ipcRenderer.removeListener('split-images:action', handler);
  },
  onSplitImagesClosed: (cb) => {
    const handler = () => cb();
    ipcRenderer.on('split-images:closed', handler);
    return () => ipcRenderer.removeListener('split-images:closed', handler);
  },
  controllerStatus: () => ipcRenderer.invoke('controller:status'),
  controllerStart: () => ipcRenderer.invoke('controller:start'),
  controllerStop: () => ipcRenderer.invoke('controller:stop'),
  controllerSetMode: (mode) => ipcRenderer.invoke('controller:set-mode', mode),
  controllerReleaseKeys: () => ipcRenderer.invoke('controller:release-keys'),
  loadAppSettings: () => ipcRenderer.invoke('load-app-settings'),
  saveAppSettings: (patch) => ipcRenderer.invoke('save-app-settings', patch),
  getSystemInfo: () => ipcRenderer.invoke('system:get-info'),
  trackThumbDir: (dirPath) => ipcRenderer.invoke('thumbs:track-dir', dirPath),
  generateThumbsBatch: (args) => ipcRenderer.invoke('thumbs:generate-batch', args),
  onThumbsProgress: (cb) => {
    const handler = (_event, p) => cb(p);
    ipcRenderer.on('thumbs:progress', handler);
    return () => ipcRenderer.removeListener('thumbs:progress', handler);
  },
  listRapidWorkPsds: (dirPath) => ipcRenderer.invoke('fs:list-rapid-work-psds', dirPath),
  detectPhotoshopPath: (customPath) => ipcRenderer.invoke('photoshop:detect-path', customPath),
  enterPhotoshopMode: (opts) => ipcRenderer.invoke('photoshop:enter-mode', opts),
  exitPhotoshopMode: () => ipcRenderer.invoke('photoshop:exit-mode'),
  setIgnoreMouseEvents: (ignore) => ipcRenderer.invoke('photoshop:set-ignore-mouse', ignore),
  runPhotoshopCommand: (payload) => ipcRenderer.invoke('photoshop:run-command', payload),
  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
  toggleMaximizeWindow: () => ipcRenderer.invoke('window:toggle-maximize'),
  closeWindow: () => ipcRenderer.invoke('window:close'),
});
