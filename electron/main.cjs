const { app, BrowserWindow, Menu, ipcMain, dialog, shell, clipboard, nativeImage } = require('electron');
const path = require('path');
const http = require('http');
const net = require('net');
const fs = require('fs');

// Hardware GPU acceleration flags for lag-free 12x36 300-DPI canvas rendering
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
// added by fizal shaik to fix app window not launching after exe build
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=8192');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('force_high_performance_gpu');


let mainWindow = null;
let splitImagesWindow = null;
let activePort = 3000;
let lastSplitState = null;
let isForceQuitting = false;

const { createNativeMouseBridge } = require('./nativeMouseBridge.cjs');
const nativeMouseBridge = createNativeMouseBridge({
  getWindowBounds: () =>
    mainWindow && !mainWindow.isDestroyed() ? mainWindow.getBounds() : null,
});
global.__rapidNativeMouseBridge = nativeMouseBridge;

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function getAppSettingsPath() {
  return path.join(app.getPath('userData'), 'rapid_settings.json');
}

function readAppSettingsDisk() {
  try {
    const p = getAppSettingsPath();
    if (!fs.existsSync(p)) return null;
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function writeAppSettingsDisk(patch) {
  try {
    const p = getAppSettingsPath();
    const existing = readAppSettingsDisk() || {};
    const next = {
      ...existing,
      ...(patch && typeof patch === 'object' ? patch : {}),
      updatedAt: Date.now(),
    };
    if (
      patch &&
      patch.studioSettings &&
      typeof patch.studioSettings === 'object' &&
      existing.studioSettings &&
      typeof existing.studioSettings === 'object'
    ) {
      next.studioSettings = {
        ...existing.studioSettings,
        ...patch.studioSettings,
        defaultPaths: {
          ...(existing.studioSettings.defaultPaths || {}),
          ...(patch.studioSettings.defaultPaths || {}),
        },
      };
    }
    fs.mkdirSync(path.dirname(p), { recursive: true });
    const tmp = `${p}.rapidtmp`;
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8');
    fs.renameSync(tmp, p);
    return { ok: true, filePath: p, data: next };
  } catch (err) {
    return { ok: false, error: err && err.message ? String(err.message) : 'Failed to save settings' };
  }
}

function shutdownAllServices() {
  try {
    nativeMouseBridge.stop();
  } catch {}
  try {
    if (typeof global.__rapidCloseServer === 'function') {
      global.__rapidCloseServer();
    }
  } catch {}
}

function getDialogDirsPath() {
  return path.join(app.getPath('userData'), 'dialog-dirs.json');
}

function getWorkRecordsPath() {
  return path.join(app.getPath('userData'), 'rapid_work_records.json');
}

function readDialogDirs() {
  try {
    const p = getDialogDirsPath();
    if (!fs.existsSync(p)) return {};
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveDialogDir(key, dirPath) {
  if (!key || !dirPath || typeof dirPath !== 'string') return;
  try {
    const dirs = readDialogDirs();
    dirs[key] = dirPath;
    fs.mkdirSync(path.dirname(getDialogDirsPath()), { recursive: true });
    fs.writeFileSync(getDialogDirsPath(), JSON.stringify(dirs, null, 2), 'utf8');
  } catch {
    // ignore
  }
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function getWorkRecordsDir() {
  return path.dirname(getWorkRecordsPath());
}

function getMonthKeyFromTimestamp(ts) {
  const d = new Date(typeof ts === 'number' && Number.isFinite(ts) ? ts : Date.now());
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function getMonthLabelFromKey(ym) {
  const m = /^(\d{4})-(\d{2})$/.exec(ym || '');
  if (!m) return ym || 'Archive';
  const idx = Math.max(0, Math.min(11, parseInt(m[2], 10) - 1));
  return `${MONTH_NAMES[idx]} ${m[1]}`;
}

function getMonthlyWorkRecordsPath(ym) {
  return path.join(getWorkRecordsDir(), `rapid_records_${ym}.json`);
}

function listMonthlyWorkRecordFiles() {
  try {
    const dir = getWorkRecordsDir();
    if (!fs.existsSync(dir)) return [];
    return fs
      .readdirSync(dir)
      .filter((f) => /^rapid_records_\d{4}-\d{2}\.json$/i.test(f))
      .sort()
      .reverse();
  } catch {
    return [];
  }
}

function readJsonArraySafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return [];
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeJsonArraySafe(filePath, records) {
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(records, null, 2), 'utf8');
    return true;
  } catch {
    return false;
  }
}

function readAllWorkRecords() {
  const dir = getWorkRecordsDir();
  const files = listMonthlyWorkRecordFiles();
  const merged = [];
  const seenIds = new Set();

  for (const fileName of files) {
    const m = /^rapid_records_(\d{4}-\d{2})\.json$/i.exec(fileName);
    const ym = m ? m[1] : '';
    const monthLabel = getMonthLabelFromKey(ym);
    const rows = readJsonArraySafe(path.join(dir, fileName));
    for (const r of rows) {
      if (!r || typeof r !== 'object') continue;
      if (r.id && seenIds.has(r.id)) continue;
      if (r.id) seenIds.add(r.id);
      merged.push({ ...r, recordFile: fileName, monthLabel });
    }
  }

  // Backward-compatible read of legacy single-file log if present
  const legacyPath = getWorkRecordsPath();
  if (fs.existsSync(legacyPath)) {
    const legacyRows = readJsonArraySafe(legacyPath);
    for (const r of legacyRows) {
      if (!r || typeof r !== 'object') continue;
      if (r.id && seenIds.has(r.id)) continue;
      if (r.id) seenIds.add(r.id);
      const ym = getMonthKeyFromTimestamp(r.timestamp);
      merged.push({
        ...r,
        recordFile: r.recordFile || `rapid_records_${ym}.json`,
        monthLabel: r.monthLabel || getMonthLabelFromKey(ym),
      });
    }
  }

  merged.sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0));
  return { records: merged, files };
}

function registerIpcHandlers() {
  // Native Windows Folder Picker
  ipcMain.handle('dialog:open-folder', async (_event, opts = {}) => {
    const title = typeof opts.title === 'string' ? opts.title : 'Select Folder';
    const memoryKey = typeof opts.memoryKey === 'string' ? opts.memoryKey : 'default';
    const dirs = readDialogDirs();
    const defaultPath =
      typeof opts.defaultPath === 'string' && opts.defaultPath.trim() && fs.existsSync(opts.defaultPath.trim())
        ? opts.defaultPath.trim()
        : dirs[memoryKey] && fs.existsSync(dirs[memoryKey])
        ? dirs[memoryKey]
        : undefined;

    const owner = BrowserWindow.fromWebContents(_event.sender) || mainWindow;
    const res = await dialog.showOpenDialog(owner, {
      title,
      defaultPath,
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || !res.filePaths || res.filePaths.length === 0) {
      return null;
    }
    const chosen = res.filePaths[0];
    saveDialogDir(memoryKey, chosen);
    return chosen;
  });

  // Native Windows File Picker
  ipcMain.handle('dialog:open-files', async (_event, opts = {}) => {
    const title = typeof opts.title === 'string' ? opts.title : 'Open Files';
    const memoryKey = typeof opts.memoryKey === 'string' ? opts.memoryKey : 'files';
    const dirs = readDialogDirs();
    const defaultPath =
      typeof opts.defaultPath === 'string' && opts.defaultPath.trim() && fs.existsSync(opts.defaultPath.trim())
        ? opts.defaultPath.trim()
        : dirs[memoryKey] && fs.existsSync(dirs[memoryKey])
        ? dirs[memoryKey]
        : undefined;

    const filters = Array.isArray(opts.filters)
      ? opts.filters
      : [{ name: 'Images & PSD', extensions: ['psd', 'jpg', 'jpeg', 'png', 'webp', 'avif'] }];

    const properties = ['openFile'];
    if (opts.multiple !== false) properties.push('multiSelections');

    const owner = BrowserWindow.fromWebContents(_event.sender) || mainWindow;
    const res = await dialog.showOpenDialog(owner, {
      title,
      defaultPath,
      filters,
      properties,
    });
    if (res.canceled || !res.filePaths || res.filePaths.length === 0) {
      return [];
    }
    saveDialogDir(memoryKey, path.dirname(res.filePaths[0]));
    return res.filePaths;
  });

  // Native Windows Save File Dialog (*.psd)
  ipcMain.handle('dialog:save-file', async (_event, opts = {}) => {
    const title = typeof opts.title === 'string' ? opts.title : 'Save PSD File';
    const memoryKey = typeof opts.memoryKey === 'string' ? opts.memoryKey : 'save-psd';
    const defaultName =
      typeof opts.defaultName === 'string' && opts.defaultName.trim()
        ? opts.defaultName.trim()
        : 'spread.psd';
    const dirs = readDialogDirs();
    const baseDir =
      typeof opts.defaultDir === 'string' && opts.defaultDir.trim() && fs.existsSync(opts.defaultDir.trim())
        ? opts.defaultDir.trim()
        : dirs[memoryKey] && fs.existsSync(dirs[memoryKey])
        ? dirs[memoryKey]
        : app.getPath('documents');

    const filters = Array.isArray(opts.filters)
      ? opts.filters
      : [{ name: 'Adobe Photoshop Document', extensions: ['psd'] }];

    const owner = BrowserWindow.fromWebContents(_event.sender) || mainWindow;
    const res = await dialog.showSaveDialog(owner, {
      title,
      defaultPath: path.join(baseDir, defaultName),
      filters,
    });
    if (res.canceled || !res.filePath) return null;
    saveDialogDir(memoryKey, path.dirname(res.filePath));
    return res.filePath;
  });

  // Direct silent PSD write (Ctrl+S / Ctrl+Shift+S)
  ipcMain.handle('fs:write-file', async (_event, filePath, data) => {
    if (typeof filePath !== 'string' || !filePath.trim()) {
      return { ok: false, error: 'Invalid file path' };
    }
    try {
      const resolved = path.resolve(filePath);
      if (path.extname(resolved).toLowerCase() !== '.psd') {
        return { ok: false, error: 'Only .psd files can be written directly' };
      }
      const buf = Buffer.isBuffer(data)
        ? data
        : data instanceof Uint8Array
        ? Buffer.from(data.buffer, data.byteOffset, data.byteLength)
        : data instanceof ArrayBuffer
        ? Buffer.from(data)
        : null;
      if (!buf) {
        return { ok: false, error: 'Invalid binary buffer' };
      }
      fs.mkdirSync(path.dirname(resolved), { recursive: true });
      const tmp = `${resolved}.rapidtmp`;
      fs.writeFileSync(tmp, buf);
      fs.renameSync(tmp, resolved);
      return { ok: true, filePath: resolved, bytes: buf.length };
    } catch (err) {
      return { ok: false, error: err && err.message ? String(err.message) : 'Write failed' };
    }
  });

  // Batch binary write for Auto Album & PDF Converter (.psd, .jpg, .jpeg, .pdf)
  ipcMain.handle('fs:save-binary', async (_event, filePath, data) => {
    if (typeof filePath !== 'string' || !filePath.trim()) {
      return { ok: false, error: 'Invalid file path' };
    }
    try {
      const resolved = path.resolve(filePath);
      const ext = path.extname(resolved).toLowerCase();
      if (!['.psd', '.jpg', '.jpeg', '.pdf'].includes(ext)) {
        return { ok: false, error: `Unsupported extension: ${ext}` };
      }
      const buf = Buffer.isBuffer(data)
        ? data
        : data instanceof Uint8Array
        ? Buffer.from(data.buffer, data.byteOffset, data.byteLength)
        : data instanceof ArrayBuffer
        ? Buffer.from(data)
        : null;
      if (!buf) {
        return { ok: false, error: 'Invalid binary buffer' };
      }
      fs.mkdirSync(path.dirname(resolved), { recursive: true });
      const tmp = `${resolved}.rapidtmp`;
      fs.writeFileSync(tmp, buf);
      fs.renameSync(tmp, resolved);
      return { ok: true, filePath: resolved, bytes: buf.length };
    } catch (err) {
      return { ok: false, error: err && err.message ? String(err.message) : 'Write failed' };
    }
  });

  // List files in a folder filtered by allowed extensions
  ipcMain.handle('fs:list-files', async (_event, dirPath, extensions) => {
    if (typeof dirPath !== 'string' || !dirPath.trim()) {
      return [];
    }
    try {
      const resolved = path.resolve(dirPath);
      const allowed = Array.isArray(extensions)
        ? new Set(extensions.map((e) => String(e).toLowerCase()))
        : null;
      const entries = fs.readdirSync(resolved, { withFileTypes: true });
      const files = [];
      for (const entry of entries) {
        if (!entry.isFile()) continue;
        const ext = path.extname(entry.name).toLowerCase();
        if (allowed && !allowed.has(ext)) continue;
        const full = path.join(resolved, entry.name);
        try {
          const stat = fs.statSync(full);
          files.push({ name: entry.name, path: full, size: stat.size });
        } catch {
          // skip unreadable file
        }
      }
      files.sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
      );
      return files;
    } catch {
      return [];
    }
  });

  // Read binary file bytes from disk (used by PDF Converter for .psd / .jpg batch conversion)
  ipcMain.handle('fs:read-file', async (_event, filePath) => {
    if (typeof filePath !== 'string' || !filePath.trim()) {
      return { ok: false, error: 'Invalid file path' };
    }
    try {
      const resolved = path.resolve(filePath);
      const buf = fs.readFileSync(resolved);
      return { ok: true, data: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength) };
    } catch (err) {
      return { ok: false, error: err && err.message ? String(err.message) : 'Read failed' };
    }
  });

  // Open folder in Windows Explorer
  ipcMain.handle('shell:open-path', async (_event, targetPath) => {
    if (typeof targetPath !== 'string' || !targetPath.trim()) {
      return { ok: false };
    }
    try {
      const errMsg = await shell.openPath(path.resolve(targetPath));
      return { ok: !errMsg, error: errMsg || undefined };
    } catch (err) {
      return { ok: false, error: err && err.message ? String(err.message) : 'Open failed' };
    }
  });

  // Write PNG/JPEG image bytes directly to OS clipboard (for WhatsApp / browser Ctrl+V paste)
  ipcMain.handle('clipboard:write-image', async (_event, data) => {
    try {
      if (!data) return { ok: false, error: 'No image data' };
      const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
      const img = nativeImage.createFromBuffer(buf);
      if (img.isEmpty()) {
        return { ok: false, error: 'Decoded image was empty' };
      }
      clipboard.writeImage(img);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err && err.message ? String(err.message) : 'Clipboard failed' };
    }
  });

  // Confirm full app exit after renderer finishes checking/saving all dirty sheets
  ipcMain.handle('app:confirm-exit', async () => {
    isForceQuitting = true;
    shutdownAllServices();
    if (splitImagesWindow && !splitImagesWindow.isDestroyed()) {
      splitImagesWindow.destroy();
      splitImagesWindow = null;
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.destroy();
      mainWindow = null;
    }
    app.quit();
    return { ok: true };
  });

  // Permanent disk settings (rapid_settings.json in userData — survives port changes & reinstalls)
  ipcMain.handle('load-app-settings', async () => readAppSettingsDisk());
  ipcMain.handle('save-app-settings', async (_event, patch) => writeAppSettingsDisk(patch));

  // Mobile Controller persistent User32 native mouse & keyboard bridge IPC
  ipcMain.handle('controller:status', async () => nativeMouseBridge.getStatus());
  ipcMain.handle('controller:start', async () => nativeMouseBridge.start());
  ipcMain.handle('controller:stop', async () => nativeMouseBridge.stop());
  ipcMain.handle('controller:set-mode', async (_event, mode) =>
    nativeMouseBridge.setMode(mode === 'studio' ? 'studio' : 'pc')
  );
  ipcMain.handle('controller:release-keys', async () => nativeMouseBridge.releaseAll());
  ipcMain.on('controller:input', (_event, payload) => {
    if (!payload || typeof payload !== 'object') return;
    console.log('[Controller Input]', payload);
    const type = String(payload.t || payload.type || '');
    if (type === 'm' || type === 'move') nativeMouseBridge.move(Number(payload.dx) || 0, Number(payload.dy) || 0);
    else if (type === 'w' || type === 'wheel') nativeMouseBridge.wheel(Number(payload.dy) || 0, Number(payload.dx) || 0);
    else if (type === 'c' || type === 'click' || type === 'mouse') {
      const btn = payload.btn === 'right' || payload.btn === 'middle' ? payload.btn : 'left';
      const kind = payload.kind === 'down' || payload.kind === 'up' || payload.kind === 'dblclick' ? payload.kind : 'click';
      nativeMouseBridge.mouseButton(btn, kind);
    } else if (type === 'k' || type === 'key') {
      const action = payload.action === 'down' || payload.action === 'up' ? payload.action : 'tap';
      nativeMouseBridge.key(String(payload.key || ''), action);
    } else if (type === 'cb' || type === 'combo') {
      nativeMouseBridge.combo(Array.isArray(payload.mods) ? payload.mods : [], String(payload.key || ''));
    } else if (type === 'rel' || type === 'release_all') {
      nativeMouseBridge.releaseAll();
    }
  });

  // Monthly partitioned work records (rapid_records_YYYY-MM.json inside userData)
  ipcMain.handle('work-records:load', async () => {
    const { records, files } = readAllWorkRecords();
    return {
      filePath: getWorkRecordsDir(),
      files,
      records,
    };
  });

  ipcMain.handle('work-records:append', async (_event, record) => {
    if (!record || typeof record !== 'object') {
      return { ok: false, error: 'Invalid record' };
    }
    const ym = getMonthKeyFromTimestamp(record.timestamp);
    const fileName = `rapid_records_${ym}.json`;
    const filePath = getMonthlyWorkRecordsPath(ym);
    const monthLabel = getMonthLabelFromKey(ym);
    const existing = readJsonArraySafe(filePath);
    const enriched = { ...record, recordFile: fileName, monthLabel };
    const next = [enriched, ...existing.filter((r) => !r || r.id !== enriched.id)].slice(0, 5000);
    const ok = writeJsonArraySafe(filePath, next);
    return { ok, filePath, count: next.length };
  });

  ipcMain.handle('work-records:clear', async () => {
    const dir = getWorkRecordsDir();
    let ok = true;
    try {
      for (const fileName of listMonthlyWorkRecordFiles()) {
        fs.unlinkSync(path.join(dir, fileName));
      }
      const legacyPath = getWorkRecordsPath();
      if (fs.existsSync(legacyPath)) {
        fs.unlinkSync(legacyPath);
      }
    } catch {
      ok = false;
    }
    return { ok, filePath: dir };
  });

  // Detachable Full Images Browser Window ("Split THIS")
  ipcMain.handle('split-images:open', async (_event, initialBounds) => {
    if (splitImagesWindow && !splitImagesWindow.isDestroyed()) {
      splitImagesWindow.focus();
      return { ok: true, alreadyOpen: true };
    }
    const width = Math.max(480, Math.round((initialBounds && initialBounds.width) || 1080));
    const height = Math.max(260, Math.round((initialBounds && initialBounds.height) || 380));

    splitImagesWindow = new BrowserWindow({
      width,
      height,
      minWidth: 420,
      minHeight: 240,
      title: 'RapidAlbum Studio — Images Browser',
      icon: path.join(__dirname, 'icon.ico'),
      autoHideMenuBar: true,
      backgroundColor: '#1E1E1E',
      resizable: true,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        preload: path.join(__dirname, 'preload.cjs'),
      },
    });
    splitImagesWindow.setMenuBarVisibility(false);

    const url = `http://127.0.0.1:${activePort}/?split=images`;
    splitImagesWindow.loadURL(url).catch(() => {
      splitImagesWindow?.loadFile(path.join(__dirname, '../dist/index.html'), {
        query: { split: 'images' },
      });
    });

    splitImagesWindow.webContents.on('did-finish-load', () => {
      if (lastSplitState && splitImagesWindow && !splitImagesWindow.isDestroyed()) {
        splitImagesWindow.webContents.send('split-images:state', lastSplitState);
      }
    });

    splitImagesWindow.on('closed', () => {
      splitImagesWindow = null;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('split-images:closed');
      }
    });

    return { ok: true };
  });

  ipcMain.handle('split-images:close', async () => {
    if (splitImagesWindow && !splitImagesWindow.isDestroyed()) {
      splitImagesWindow.close();
    }
    return { ok: true };
  });

  ipcMain.on('split-images:send-state', (_event, state) => {
    lastSplitState = state;
    if (splitImagesWindow && !splitImagesWindow.isDestroyed()) {
      splitImagesWindow.webContents.send('split-images:state', state);
    }
  });

  ipcMain.on('split-images:send-action', (_event, action) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('split-images:action', action);
    }
  });
}

// Automatically find a free port on 0.0.0.0 (3000..3999, fallback to OS ephemeral port 0)
function getFreePort(startPort = 3000, maxPort = 3999) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.unref();
    server.on('error', () => {
      if (startPort >= maxPort) {
        const ephem = net.createServer();
        ephem.unref();
        ephem.on('error', () => resolve(0));
        ephem.listen(0, '0.0.0.0', () => {
          const addr = ephem.address();
          const chosen = addr && typeof addr === 'object' ? addr.port : 0;
          ephem.close(() => resolve(chosen));
        });
      } else {
        resolve(getFreePort(startPort + 1, maxPort));
      }
    });
    server.listen(startPort, '0.0.0.0', () => {
      const addr = server.address();
      const port = addr && typeof addr === 'object' ? addr.port : startPort;
      server.close(() => resolve(port));
    });
  });
}

function createWindow(port) {
  Menu.setApplicationMenu(null);
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    icon: path.join(__dirname, 'icon.ico'),
    autoHideMenuBar: true,
    backgroundColor: '#121214',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });
  mainWindow.setMenuBarVisibility(false);

  // Route any file:///api/... requests from loadFile() directly to the local Express server
  mainWindow.webContents.session.webRequest.onBeforeRequest(
    { urls: ['file:///*'] },
    (details, callback) => {
      const idx = details.url.indexOf('/api/');
      if (idx !== -1) {
        callback({ redirectURL: `http://127.0.0.1:${port}${details.url.slice(idx)}` });
        return;
      }
      callback({});
    }
  );

  // Prevent bare Alt key press from ever stealing focus to native window menu bar (Photoshop behavior!)
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.key === 'Alt' && !input.control && !input.meta) {
      mainWindow.setMenuBarVisibility(false);
    }
  });

  let rendererReady = false;
  mainWindow.webContents.on('did-finish-load', () => {
    rendererReady = true;
  });

  mainWindow.maximize();
  mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));

  // Real Photoshop Full-App Close Guard (X button, Alt+F4, File -> Exit)
  mainWindow.on('close', (event) => {
    if (isForceQuitting || !rendererReady) return;
    if (mainWindow && !mainWindow.isDestroyed()) {
      event.preventDefault();
      mainWindow.webContents.send('app:close-requested');
    }
  });

  mainWindow.on('move', () => nativeMouseBridge.syncBoundsClamp(false));
  mainWindow.on('resize', () => nativeMouseBridge.syncBoundsClamp(false));

  mainWindow.on('closed', () => {
    try {
      nativeMouseBridge.releaseAll();
    } catch {}
    if (splitImagesWindow && !splitImagesWindow.isDestroyed()) {
      splitImagesWindow.close();
    }
    mainWindow = null;
  });
}



function waitForServer(initialPort, callback) {
  let attempts = 0;
  let launched = false;
  const launchOnce = (portToUse) => {
    if (launched) return;
    launched = true;
    clearInterval(interval);
    callback(portToUse);
  };

  const interval = setInterval(() => {
    attempts++;
    const livePort =
      typeof global.__rapidActivePort === 'number' && global.__rapidActivePort > 0
        ? global.__rapidActivePort
        : initialPort;
    activePort = livePort;

    if (!livePort || attempts > 12) {
      // Max ~2.4 seconds wait; open window immediately even if server is still warming up
      launchOnce(livePort || initialPort);
      return;
    }

    http
      .get(`http://127.0.0.1:${livePort}`, (res) => {
        if (res.statusCode && res.statusCode < 500) {
          launchOnce(livePort);
        }
      })
      .on('error', () => {
        if (attempts >= 12) {
          launchOnce(livePort);
        }
      });
  }, 200);
}


if (gotSingleInstanceLock) {
  app.whenReady().then(async () => {
    registerIpcHandlers();

    activePort = await getFreePort(3000, 3999);
    process.env.PORT = String(activePort);
    process.env.NODE_ENV = 'production';
    process.env.RAPID_USER_DATA_DIR = app.getPath('userData');

    try {
      require(path.join(__dirname, '../dist-server/server.cjs'));
    } catch (err) {
      console.error('Server start error:', err);
    }

    waitForServer(activePort, createWindow);
  });
}

app.on('before-quit', () => {
  shutdownAllServices();
});

app.on('will-quit', () => {
  shutdownAllServices();
});

app.on('window-all-closed', () => {
  shutdownAllServices();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
