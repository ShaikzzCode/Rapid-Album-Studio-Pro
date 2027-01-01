const { app, BrowserWindow, Menu, ipcMain, dialog, shell, clipboard, nativeImage } = require('electron');
const path = require('path');
const http = require('http');
const net = require('net');
const fs = require('fs');
const os = require('os');
const { execFile } = require('child_process');

// Compute safe JS heap limit from saved Performance settings before Chromium spawns
let startupMaxOldSpaceMb = 8192;
try {
  const settingsPath = path.join(app.getPath('userData'), 'rapid_settings.json');
  if (fs.existsSync(settingsPath)) {
    const parsed = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    const requested = Number(parsed?.studioSettings?.performance?.memoryLimitMb);
    const totalMb = Math.round(os.totalmem() / (1024 * 1024));
    if (Number.isFinite(requested) && requested >= 1024) {
      const upper = Math.max(2048, Math.round(totalMb * 0.9));
      startupMaxOldSpaceMb = Math.min(upper, Math.max(2048, Math.round(requested)));
    }
  }
} catch {}

// Hardware GPU acceleration flags for lag-free 12x36 300-DPI canvas rendering
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
// added by fizal shaik to fix app window not launching after exe build
app.commandLine.appendSwitch('js-flags', `--max-old-space-size=${startupMaxOldSpaceMb}`);
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('force_high_performance_gpu');

const trackedThumbDirs = new Set();

function hideDirOnWindows(dirPath) {
  if (process.platform !== 'win32' || !dirPath) return;
  try {
    execFile('attrib', ['+h', dirPath], { windowsHide: true }, () => {});
  } catch {}
}

function cleanupTrackedThumbDirs() {
  for (const dir of Array.from(trackedThumbDirs)) {
    try {
      if (dir && path.basename(dir) === '.rapid_thumbs' && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    } catch {}
    trackedThumbDirs.delete(dir);
  }
}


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
    cleanupTrackedThumbDirs();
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

  // Write PNG/JPEG image bytes or data URL directly to OS clipboard (for WhatsApp / browser Ctrl+V paste)
  ipcMain.handle('clipboard:write-image', async (_event, data) => {
    try {
      if (!data) return { ok: false, error: 'No image data' };
      let img;
      if (typeof data === 'string' && data.startsWith('data:image/')) {
        img = nativeImage.createFromDataURL(data);
      } else {
        const buf = Buffer.isBuffer(data)
          ? data
          : data instanceof Uint8Array
          ? Buffer.from(data.buffer, data.byteOffset, data.byteLength)
          : data instanceof ArrayBuffer
          ? Buffer.from(data)
          : Buffer.from(data);
        img = nativeImage.createFromBuffer(buf);
      }
      if (!img || img.isEmpty()) {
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

  ipcMain.handle('system:get-info', async () => {
    const totalMemMb = Math.max(1024, Math.round(os.totalmem() / (1024 * 1024)));
    const freeMemMb = Math.max(256, Math.round(os.freemem() / (1024 * 1024)));
    const idealMinMb = Math.round(totalMemMb * 0.55);
    const idealMaxMb = Math.round(totalMemMb * 0.72);
    let gpuName = '';
    try {
      const info = await app.getGPUInfo('basic');
      const devices = Array.isArray(info?.gpuDevice) ? info.gpuDevice : [];
      const active = devices.find((d) => d && d.active) || devices[0];
      if (active) {
        gpuName = String(active.deviceString || active.description || '').trim();
        if (!gpuName && active.vendorId) {
          const vid = Number(active.vendorId).toString(16).toLowerCase();
          if (vid === '10de') gpuName = 'NVIDIA GPU';
          else if (vid === '1002') gpuName = 'AMD Radeon GPU';
          else if (vid === '8086') gpuName = 'Intel Graphics';
        }
      }
    } catch {}
    return {
      totalMemMb,
      freeMemMb,
      idealMinMb,
      idealMaxMb,
      gpuName,
      platform: process.platform,
    };
  });

  ipcMain.handle('thumbs:track-dir', async (_event, folderDir) => {
    try {
      if (!folderDir || typeof folderDir !== 'string') return { ok: false };
      const thumbDir = path.join(path.resolve(folderDir), '.rapid_thumbs');
      trackedThumbDirs.add(thumbDir);
      if (fs.existsSync(thumbDir)) {
        hideDirOnWindows(thumbDir);
      }
      return { ok: true, thumbDir };
    } catch {
      return { ok: false };
    }
  });

  ipcMain.handle('fs:list-rapid-work-psds', async (_event, folderDir) => {
    try {
      if (!folderDir || typeof folderDir !== 'string') {
        return { ok: false, rapidWorkDir: '', files: [] };
      }
      const absBase = path.resolve(folderDir);
      const rapidWorkDir =
        path.basename(absBase).toLowerCase() === 'rapid work'
          ? absBase
          : path.join(absBase, 'Rapid Work');
      if (!fs.existsSync(rapidWorkDir)) {
        return { ok: true, rapidWorkDir, files: [] };
      }
      const entries = fs.readdirSync(rapidWorkDir, { withFileTypes: true });
      const files = [];
      for (const entry of entries) {
        if (!entry.isFile() || !/\.psd$/i.test(entry.name)) continue;
        const fullPath = path.join(rapidWorkDir, entry.name);
        try {
          const st = fs.statSync(fullPath);
          files.push({
            name: entry.name,
            path: fullPath,
            size: st.size,
            mtime: Math.round(st.mtimeMs),
          });
        } catch {}
      }
      files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      return { ok: true, rapidWorkDir, files };
    } catch (err) {
      return { ok: false, rapidWorkDir: '', files: [], error: err && err.message ? String(err.message) : 'Failed' };
    }
  });

  // Pure-Node fast-path JPEG APP1 EXIF embedded thumbnail extractor for Electron batch thumbs
  const extractExifThumbElectron = async (filePath) => {
    let fh = null;
    try {
      fh = await fs.promises.open(filePath, 'r');
      const headSize = 256 * 1024;
      const head = Buffer.allocUnsafe(headSize);
      const { bytesRead } = await fh.read(head, 0, headSize, 0);
      if (bytesRead < 32 || head[0] !== 0xff || head[1] !== 0xd8) return null;
      const buf = head.subarray(0, bytesRead);
      let pos = 2;
      while (pos + 4 < buf.length) {
        if (buf[pos] !== 0xff) {
          pos += 1;
          continue;
        }
        const marker = buf[pos + 1];
        if (marker === 0xda || marker === 0xd9) break;
        if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
          pos += 2;
          continue;
        }
        const segLen = buf.readUInt16BE(pos + 2);
        if (segLen < 2 || pos + 2 + segLen > buf.length) break;
        if (marker === 0xe1 && segLen > 14 && buf.toString('ascii', pos + 4, pos + 10) === 'Exif\0\0') {
          const tiffStart = pos + 10;
          const bo = buf.toString('ascii', tiffStart, tiffStart + 2);
          const le = bo === 'II';
          if (!le && bo !== 'MM') return null;
          const r16 = (o) => (le ? buf.readUInt16LE(o) : buf.readUInt16BE(o));
          const r32 = (o) => (le ? buf.readUInt32LE(o) : buf.readUInt32BE(o));
          if (tiffStart + 8 > buf.length || r16(tiffStart + 2) !== 0x002a) return null;
          const ifd0Pos = tiffStart + r32(tiffStart + 4);
          if (ifd0Pos + 2 > buf.length) return null;
          const nextPtrPos = ifd0Pos + 2 + r16(ifd0Pos) * 12;
          if (nextPtrPos + 4 > buf.length) return null;
          const ifd1Off = r32(nextPtrPos);
          if (!ifd1Off) return null;
          const ifd1Pos = tiffStart + ifd1Off;
          if (ifd1Pos + 2 > buf.length) return null;
          const n1 = r16(ifd1Pos);
          let thumbOffset = 0;
          let thumbLen = 0;
          for (let i = 0; i < n1; i++) {
            const ent = ifd1Pos + 2 + i * 12;
            if (ent + 12 > buf.length) break;
            const tag = r16(ent);
            if (tag === 0x0201) thumbOffset = r32(ent + 8);
            else if (tag === 0x0202) thumbLen = r32(ent + 8);
          }
          if (thumbOffset > 0 && thumbLen > 512 && thumbLen < 200000) {
            const start = tiffStart + thumbOffset;
            const end = start + thumbLen;
            let raw;
            if (end <= buf.length) {
              raw = Buffer.from(buf.subarray(start, end));
            } else {
              raw = Buffer.allocUnsafe(thumbLen);
              const rr = await fh.read(raw, 0, thumbLen, start);
              if (rr.bytesRead < 512) return null;
              raw = raw.subarray(0, rr.bytesRead);
            }
            if (raw[0] === 0xff && raw[1] === 0xd8) return raw;
          }
          return null;
        }
        pos += 2 + segLen;
      }
      return null;
    } catch {
      return null;
    } finally {
      if (fh) {
        try {
          await fh.close();
        } catch {}
      }
    }
  };

  const makeSafeThumbFileNameElectron = (imageName, mtimeMs, sizeBytes) => {
    const clean = path
      .basename(String(imageName || ''))
      .replace(/[^a-zA-Z0-9._-]+/g, '_')
      .slice(0, 110);
    return `${clean}__${Math.round(mtimeMs || 0)}_${Math.round(sizeBytes || 0)}.jpg`;
  };

  ipcMain.handle('thumbs:generate-batch', async (event, args) => {
    try {
      const dir = String(args?.dir || '').trim();
      const items = Array.isArray(args?.items) ? args.items : [];
      const maxSize = Math.max(96, Math.min(240, Number(args?.maxSize) || 160));
      if (!dir || !fs.existsSync(dir)) {
        return { ok: false, ready: {}, remaining: items, error: 'Images folder not found' };
      }
      const absDir = path.resolve(dir);
      const cacheDir = path.join(absDir, '.rapid_thumbs');
      if (!fs.existsSync(cacheDir)) {
        fs.mkdirSync(cacheDir, { recursive: true });
      }
      trackedThumbDirs.add(cacheDir);
      hideDirOnWindows(cacheDir);

      const concurrency = Math.min(16, Math.max(8, os.cpus().length || 8));
      const ready = {};
      const remaining = [];
      let cursor = 0;
      let completed = 0;

      const processOne = async (raw) => {
        const name = path.basename(String(raw?.name || '').trim());
        if (!name) return;
        const fullPath = path.join(absDir, name);
        let mtime = Number(raw?.mtime) || 0;
        let size = Number(raw?.size) || 0;
        if (!mtime || !size) {
          try {
            const st = await fs.promises.stat(fullPath);
            mtime = Math.round(st.mtimeMs);
            size = Math.round(st.size);
          } catch {
            remaining.push({ name, mtime, size });
            return;
          }
        }
        const thumbFile = makeSafeThumbFileNameElectron(name, mtime, size);
        const thumbPath = path.join(cacheDir, thumbFile);
        const thumbUrl = `/api/fs/thumb?dir=${encodeURIComponent(absDir)}&file=${encodeURIComponent(thumbFile)}`;

        if (fs.existsSync(thumbPath)) {
          ready[name] = thumbUrl;
          return;
        }

        // Fast-path 1: Embedded JPEG EXIF thumbnail (<0.5ms)
        if (/\.jpe?g$/i.test(name)) {
          for (let attempt = 0; attempt < 2; attempt++) {
            const exifBuf = await extractExifThumbElectron(fullPath);
            if (exifBuf && exifBuf.length > 512) {
              try {
                await fs.promises.writeFile(thumbPath, exifBuf);
                ready[name] = thumbUrl;
                return;
              } catch {}
            }
            if (attempt === 0) await new Promise((r) => setTimeout(r, 12));
          }
        }

        // Fast-path 2: OS-native hardware thumbnailer (Windows WIC / macOS QuickLook)
        if (nativeImage && typeof nativeImage.createThumbnailFromPath === 'function') {
          for (let attempt = 0; attempt < 2; attempt++) {
            try {
              const ni = await nativeImage.createThumbnailFromPath(fullPath, {
                width: maxSize,
                height: maxSize,
              });
              if (ni && !ni.isEmpty()) {
                const jpgBuf = ni.toJPEG(72);
                if (jpgBuf && jpgBuf.length > 256) {
                  await fs.promises.writeFile(thumbPath, jpgBuf);
                  ready[name] = thumbUrl;
                  return;
                }
              }
            } catch {}
            if (attempt === 0) await new Promise((r) => setTimeout(r, 20));
          }
        }

        remaining.push({ name, mtime, size });
      };

      const workers = Array.from({ length: Math.min(concurrency, items.length || 1) }, async () => {
        while (cursor < items.length) {
          const idx = cursor++;
          await processOne(items[idx]);
          completed++;
          if (completed % 50 === 0 || completed === items.length) {
            try {
              event.sender.send('thumbs:progress', { done: completed, total: items.length });
            } catch {}
          }
        }
      });
      await Promise.all(workers);

      return { ok: true, dir: absDir, concurrency, ready, remaining, processedCount: Object.keys(ready).length, total: items.length };
    } catch (err) {
      return { ok: false, ready: {}, remaining: [], error: err && err.message ? String(err.message) : 'Failed' };
    }
  });

  // ── Adobe Photoshop 2025 Overlay & JSX Bridge IPC ─────────────────────────────
  const detectPhotoshopExePath = (customPath) => {
    const candidates = [
      customPath && typeof customPath === 'string' ? customPath.trim() : '',
      'C:\\Program Files\\Adobe\\Adobe Photoshop 2025\\Photoshop.exe',
      'C:\\Program Files\\Adobe\\Adobe Photoshop 2024\\Photoshop.exe',
      'C:\\Program Files\\Adobe\\Adobe Photoshop 2026\\Photoshop.exe',
      'C:\\Program Files\\Adobe\\Adobe Photoshop 2023\\Photoshop.exe',
    ].filter(Boolean);
    for (const c of candidates) {
      try {
        if (fs.existsSync(c)) return c;
      } catch {}
    }
    return '';
  };

  ipcMain.handle('photoshop:detect-path', async (_event, customPath) => {
    const found = detectPhotoshopExePath(customPath);
    return { ok: Boolean(found), path: found, platform: process.platform };
  });

  ipcMain.handle('photoshop:enter-mode', async (_event, opts) => {
    try {
      const exePath = detectPhotoshopExePath(opts?.exePath);
      if (process.platform === 'win32' && exePath) {
        try {
          const child = execFile(exePath, [], { windowsHide: false });
          child.unref?.();
        } catch {}
      }
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setAlwaysOnTop(true, 'screen-saver');
        mainWindow.setBackgroundColor('#00000000');
        mainWindow.setIgnoreMouseEvents(false);
        mainWindow.maximize();
      }
      return {
        ok: true,
        launched: Boolean(exePath && process.platform === 'win32'),
        exePath,
        platform: process.platform,
      };
    } catch (err) {
      return { ok: false, error: err && err.message ? String(err.message) : 'Failed to enter Photoshop Mode' };
    }
  });

  ipcMain.handle('photoshop:exit-mode', async () => {
    try {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setIgnoreMouseEvents(false);
        mainWindow.setAlwaysOnTop(false);
        mainWindow.setBackgroundColor('#00000000');
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err && err.message ? String(err.message) : 'Failed to exit Photoshop Mode' };
    }
  });

  ipcMain.handle('window:minimize', async () => {
    try {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize();
      return { ok: true };
    } catch {
      return { ok: false };
    }
  });

  ipcMain.handle('window:toggle-maximize', async () => {
    try {
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMaximized()) mainWindow.unmaximize();
        else mainWindow.maximize();
        return { ok: true, maximized: mainWindow.isMaximized() };
      }
      return { ok: false, maximized: false };
    } catch {
      return { ok: false, maximized: false };
    }
  });

  ipcMain.handle('window:close', async () => {
    try {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.close();
      }
      return { ok: true };
    } catch {
      return { ok: false };
    }
  });

  ipcMain.handle('photoshop:set-ignore-mouse', async (_event, ignore) => {
    try {
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (ignore) {
          mainWindow.setIgnoreMouseEvents(true, { forward: true });
        } else {
          mainWindow.setIgnoreMouseEvents(false);
        }
      }
      return { ok: true };
    } catch {
      return { ok: false };
    }
  });

  // Self-contained ES3 ExtendScript bridge (materialized to os.tmpdir() so packaged app.asar builds work with Photoshop COM)
  const RAPID_ALBUMS_BRIDGE_JSX_SOURCE = String.raw`#target photoshop
app.displayDialogs = DialogModes.NO;

(function () {
  var origRulerUnits = app.preferences.rulerUnits;
  app.preferences.rulerUnits = Units.PIXELS;

  var reqFilePath = (typeof arguments !== "undefined" && arguments.length > 0 && arguments[0]) ? String(arguments[0]) : $.getenv("RA_REQ");
  var resFilePath = (typeof arguments !== "undefined" && arguments.length > 1 && arguments[1]) ? String(arguments[1]) : $.getenv("RA_RES");

  function writeResult(obj) {
    try {
      if (!resFilePath) return;
      var f = new File(resFilePath);
      f.encoding = "UTF-8";
      f.open("w");
      f.write(stringifyES3(obj));
      f.close();
    } catch (e) {}
  }

  function escapeStr(s) {
    return String(s)
      .replace(/\\/g, "\\\\")
      .replace(/"/g, '\\"')
      .replace(/\r/g, "\\r")
      .replace(/\n/g, "\\n")
      .replace(/\t/g, "\\t");
  }

  function stringifyES3(val) {
    if (val === null || typeof val === "undefined") return "null";
    var t = typeof val;
    if (t === "number") return isFinite(val) ? String(val) : "0";
    if (t === "boolean") return String(val);
    if (t === "string") return '"' + escapeStr(val) + '"';
    if (val instanceof Array) {
      var arr = [];
      for (var i = 0; i < val.length; i++) arr.push(stringifyES3(val[i]));
      return "[" + arr.join(",") + "]";
    }
    var pairs = [];
    for (var k in val) {
      if (val.hasOwnProperty(k)) {
        pairs.push('"' + escapeStr(k) + '":' + stringifyES3(val[k]));
      }
    }
    return "{" + pairs.join(",") + "}";
  }

  function parseJSONES3(text) {
    if (!text) return {};
    return eval("(" + text + ")");
  }

  function cTID(s) { return app.charIDToTypeID(s); }
  function sTID(s) { return app.stringIDToTypeID(s); }

  function docSummary() {
    if (app.documents.length === 0) {
      return { hasDoc: false, name: "", width: 0, height: 0, dpi: 0, layerCount: 0, activeLayerName: "" };
    }
    var d = app.activeDocument;
    var activeName = "";
    try { activeName = d.activeLayer ? d.activeLayer.name : ""; } catch (e) {}
    return {
      hasDoc: true,
      name: d.name,
      width: Number(d.width.as("px")),
      height: Number(d.height.as("px")),
      dpi: Number(d.resolution),
      layerCount: d.layers.length,
      activeLayerName: activeName
    };
  }

  function getBoxBoundsPx(layer) {
    var b = layer.bounds;
    var left = Number(b[0].as("px"));
    var top = Number(b[1].as("px"));
    var right = Number(b[2].as("px"));
    var bottom = Number(b[3].as("px"));
    return {
      left: left,
      top: top,
      right: right,
      bottom: bottom,
      width: Math.max(1, right - left),
      height: Math.max(1, bottom - top)
    };
  }

  function addGuidesWithMargins(doc, widthIn, heightIn, dpi) {
    try {
      var marginPx = Math.round(dpi); // 1 inch outer & center margin
      var docW = Math.round(widthIn * dpi);
      var docH = Math.round(heightIn * dpi);
      var centerX = Math.round(docW / 2);
      // 1-inch outer margin guides
      doc.guides.add(Direction.HORIZONTAL, UnitValue(marginPx, "px"));
      doc.guides.add(Direction.HORIZONTAL, UnitValue(Math.max(marginPx + 1, docH - marginPx), "px"));
      doc.guides.add(Direction.VERTICAL, UnitValue(marginPx, "px"));
      doc.guides.add(Direction.VERTICAL, UnitValue(Math.max(marginPx + 1, docW - marginPx), "px"));
      // 3 vertical center fold guides (centerX, centerX - 1 in, centerX + 1 in)
      doc.guides.add(Direction.VERTICAL, UnitValue(centerX, "px"));
      if (centerX - marginPx > marginPx) {
        doc.guides.add(Direction.VERTICAL, UnitValue(centerX - marginPx, "px"));
      }
      if (centerX + marginPx < docW - marginPx) {
        doc.guides.add(Direction.VERTICAL, UnitValue(centerX + marginPx, "px"));
      }
    } catch (e) {}
  }

  function applyWhiteInsideStroke(strokePx) {
    try {
      var desc = new ActionDescriptor();
      var ref = new ActionReference();
      ref.putProperty(cTID("Prpr"), cTID("Lefx"));
      ref.putEnumerated(cTID("Lyr "), cTID("Ordn"), cTID("Trgt"));
      desc.putReference(cTID("null"), ref);

      var lefx = new ActionDescriptor();
      var frfx = new ActionDescriptor();
      frfx.putBoolean(cTID("enab"), true);
      frfx.putEnumerated(cTID("Styl"), cTID("FStl"), cTID("InsF")); // strokeStyleAlignInside
      frfx.putEnumerated(cTID("PntT"), cTID("FrFl"), cTID("SClr"));
      frfx.putEnumerated(cTID("Md  "), cTID("BlnM"), cTID("Nrml"));
      frfx.putUnitDouble(cTID("Opct"), cTID("#Prc"), 100.0);
      frfx.putUnitDouble(cTID("Sz  "), cTID("#Pxl"), Number(strokePx || 8));

      var col = new ActionDescriptor();
      col.putDouble(cTID("Rd  "), 255.0);
      col.putDouble(cTID("Grn "), 255.0);
      col.putDouble(cTID("Bl  "), 255.0);
      frfx.putObject(cTID("Clr "), cTID("RGBC"), col);

      lefx.putObject(cTID("FrFX"), cTID("FrFX"), frfx);
      desc.putObject(cTID("T   "), cTID("Lefx"), lefx);
      executeAction(cTID("setd"), desc, DialogModes.NO);
      return true;
    } catch (e) {
      return false;
    }
  }

  // Create a true Photoshop vector shape rectangle (contentLayer + solidColorLayer + rectangle)
  function makeShapeRect(doc, layerName, x, y, w, h, rgbArray, cornerRadiusPx, strokePx) {
    try {
      var desc = new ActionDescriptor();
      var ref = new ActionReference();
      ref.putClass(sTID("contentLayer"));
      desc.putReference(cTID("null"), ref);

      var layerDesc = new ActionDescriptor();
      var colorLayer = new ActionDescriptor();
      var colorObj = new ActionDescriptor();
      colorObj.putDouble(cTID("Rd  "), rgbArray ? rgbArray[0] : 62);
      colorObj.putDouble(cTID("Grn "), rgbArray ? rgbArray[1] : 68);
      colorObj.putDouble(cTID("Bl  "), rgbArray ? rgbArray[2] : 80);
      colorLayer.putObject(cTID("Clr "), cTID("RGBC"), colorObj);
      layerDesc.putObject(cTID("Type"), sTID("solidColorLayer"), colorLayer);

      var rectDesc = new ActionDescriptor();
      rectDesc.putInteger(sTID("unitValueQuadVersion"), 1);
      rectDesc.putUnitDouble(cTID("Top "), cTID("#Pxl"), y);
      rectDesc.putUnitDouble(cTID("Left"), cTID("#Pxl"), x);
      rectDesc.putUnitDouble(cTID("Btom"), cTID("#Pxl"), y + h);
      rectDesc.putUnitDouble(cTID("Rght"), cTID("#Pxl"), x + w);

      var rad = Number(cornerRadiusPx || 0);
      if (rad > 0) {
        rectDesc.putUnitDouble(sTID("topRight"), cTID("#Pxl"), rad);
        rectDesc.putUnitDouble(sTID("topLeft"), cTID("#Pxl"), rad);
        rectDesc.putUnitDouble(sTID("bottomLeft"), cTID("#Pxl"), rad);
        rectDesc.putUnitDouble(sTID("bottomRight"), cTID("#Pxl"), rad);
      }
      layerDesc.putObject(cTID("Shp "), cTID("Rctn"), rectDesc);

      var sWidth = Number(strokePx || 0);
      if (sWidth > 0) {
        var strokeStyle = new ActionDescriptor();
        strokeStyle.putInteger(sTID("strokeStyleVersion"), 2);
        strokeStyle.putBoolean(sTID("strokeEnabled"), true);
        strokeStyle.putBoolean(sTID("fillEnabled"), true);
        strokeStyle.putUnitDouble(sTID("strokeStyleLineWidth"), cTID("#Pxl"), sWidth);
        strokeStyle.putUnitDouble(sTID("strokeStyleOpacity"), cTID("#Prc"), 100.0);
        strokeStyle.putEnumerated(
          sTID("strokeStyleLineAlignment"),
          sTID("strokeStyleLineAlignment"),
          sTID("strokeStyleAlignInside")
        );
        var sContent = new ActionDescriptor();
        var sCol = new ActionDescriptor();
        sCol.putDouble(cTID("Rd  "), 255.0);
        sCol.putDouble(cTID("Grn "), 255.0);
        sCol.putDouble(cTID("Bl  "), 255.0);
        sContent.putObject(cTID("Clr "), cTID("RGBC"), sCol);
        strokeStyle.putObject(sTID("strokeStyleContent"), sTID("solidColorLayer"), sContent);
        layerDesc.putObject(sTID("strokeStyle"), sTID("strokeStyle"), strokeStyle);
      }

      desc.putObject(cTID("Usng"), sTID("contentLayer"), layerDesc);
      executeAction(cTID("Mk  "), desc, DialogModes.NO);

      var shapeLayer = doc.activeLayer;
      shapeLayer.name = layerName;
      return shapeLayer;
    } catch (e) {
      // Fallback to raster fill rectangle if vector descriptor is unsupported
      var artLayer = doc.artLayers.add();
      artLayer.name = layerName;
      doc.activeLayer = artLayer;
      var selRegion = [
        [x, y],
        [x + w, y],
        [x + w, y + h],
        [x, y + h]
      ];
      doc.selection.select(selRegion);
      var fillColor = new SolidColor();
      fillColor.rgb.red = rgbArray ? rgbArray[0] : 62;
      fillColor.rgb.green = rgbArray ? rgbArray[1] : 68;
      fillColor.rgb.blue = rgbArray ? rgbArray[2] : 80;
      doc.selection.fill(fillColor);
      doc.selection.deselect();
      if (Number(strokePx || 0) > 0) applyWhiteInsideStroke(Number(strokePx));
      return artLayer;
    }
  }

  function collectClipBoxes(container, outList) {
    for (var i = 0; i < container.layers.length; i++) {
      var lyr = container.layers[i];
      if (lyr.typename === "LayerSet") {
        collectClipBoxes(lyr, outList);
      } else {
        var upper = String(lyr.name || "").toUpperCase();
        if (upper.indexOf("RAPID_CLIP_BOX") === 0) {
          outList.push(lyr);
        }
      }
    }
  }

  function isLayerOccupied(container, boxLayer) {
    var idx = -1;
    for (var i = 0; i < container.layers.length; i++) {
      if (container.layers[i] === boxLayer) {
        idx = i;
        break;
      }
    }
    if (idx > 0) {
      var above = container.layers[idx - 1];
      if (above && above.grouped) return true;
    }
    return false;
  }

  function placeFileAsSmartObject(filePath) {
    var f = new File(filePath);
    if (!f.exists) return null;
    var desc = new ActionDescriptor();
    desc.putPath(cTID("null"), f);
    desc.putEnumerated(cTID("FTcs"), cTID("QCSt"), cTID("Qcsa"));
    var off = new ActionDescriptor();
    off.putUnitDouble(cTID("Hrzn"), cTID("#Pxl"), 0);
    off.putUnitDouble(cTID("Vrtc"), cTID("#Pxl"), 0);
    desc.putObject(cTID("Ofst"), cTID("Ofst"), off);
    executeAction(sTID("placeEvent"), desc, DialogModes.NO);
    return app.activeDocument.activeLayer;
  }

  function fitLayerToBox(layer, left, top, width, height, coverMode) {
    var b = getBoxBoundsPx(layer);
    if (b.width <= 0 || b.height <= 0) return;
    var scaleX = (width / b.width) * 100.0;
    var scaleY = (height / b.height) * 100.0;
    var targetScale = coverMode ? Math.max(scaleX, scaleY) : Math.min(scaleX, scaleY);
    layer.resize(targetScale, targetScale, AnchorPosition.MIDDLECENTER);
    var sb = getBoxBoundsPx(layer);
    var boxCx = left + width / 2.0;
    var boxCy = top + height / 2.0;
    var imgCx = sb.left + sb.width / 2.0;
    var imgCy = sb.top + sb.height / 2.0;
    layer.translate(boxCx - imgCx, boxCy - imgCy);
  }

  function placeAndClipImage(doc, targetBox, imagePath) {
    var imgFile = new File(imagePath);
    if (!imgFile.exists) return false;
    var boxBounds = getBoxBoundsPx(targetBox);
    doc.activeLayer = targetBox;
    var placedLayer = placeFileAsSmartObject(imagePath);
    if (!placedLayer) return false;
    try { placedLayer.move(targetBox, ElementPlacement.PLACEBEFORE); } catch (e) {}
    fitLayerToBox(placedLayer, boxBounds.left, boxBounds.top, boxBounds.width, boxBounds.height, true);
    placedLayer.grouped = true;
    return true;
  }

  // Exact Rapid Album.jsx drawRectangles formulas (1-inch outer & center margins, 20px spacing)
  function drawRectangles(count, halfX, halfW, docH, dpi, variant) {
    var margin = Math.round(dpi); // 1 inch outer & center fold margin
    var gap = Math.max(12, Math.round(20 * (dpi / 250)));
    var innerX = halfX + margin;
    var innerY = margin;
    var innerW = Math.max(100, halfW - margin * 2);
    var innerH = Math.max(100, docH - margin * 2);
    var boxes = [];
    var v = String(variant || "").toLowerCase();

    if (count === 1 || v === "fullhalf") {
      boxes.push({ x: innerX, y: innerY, w: innerW, h: innerH });
    } else if (count === 2 || v === "stack2") {
      if (v === "stack2h") {
        var w2 = (innerW - gap) / 2;
        boxes.push({ x: innerX, y: innerY, w: w2, h: innerH });
        boxes.push({ x: innerX + w2 + gap, y: innerY, w: w2, h: innerH });
      } else {
        var h2 = (innerH - gap) / 2;
        boxes.push({ x: innerX, y: innerY, w: innerW, h: h2 });
        boxes.push({ x: innerX, y: innerY + h2 + gap, w: innerW, h: h2 });
      }
    } else if (count === 3 || v === "stack3") {
      var h3 = (innerH - gap * 2) / 3;
      if (v === "stack3col") {
        var w3 = (innerW - gap * 2) / 3;
        boxes.push({ x: innerX, y: innerY, w: w3, h: innerH });
        boxes.push({ x: innerX + w3 + gap, y: innerY, w: w3, h: innerH });
        boxes.push({ x: innerX + (w3 + gap) * 2, y: innerY, w: w3, h: innerH });
      } else if (v === "stack3mix") {
        var bigW = Math.round(innerW * 0.56);
        var smW = innerW - bigW - gap;
        var smH = (innerH - gap) / 2;
        boxes.push({ x: innerX, y: innerY, w: bigW, h: innerH });
        boxes.push({ x: innerX + bigW + gap, y: innerY, w: smW, h: smH });
        boxes.push({ x: innerX + bigW + gap, y: innerY + smH + gap, w: smW, h: smH });
      } else {
        boxes.push({ x: innerX, y: innerY, w: innerW, h: h3 });
        boxes.push({ x: innerX, y: innerY + h3 + gap, w: innerW, h: h3 });
        boxes.push({ x: innerX, y: innerY + (h3 + gap) * 2, w: innerW, h: h3 });
      }
    } else if (count === 4 || v === "grid2x2") {
      var w4 = (innerW - gap) / 2;
      var h4 = (innerH - gap) / 2;
      boxes.push({ x: innerX, y: innerY, w: w4, h: h4 });
      boxes.push({ x: innerX + w4 + gap, y: innerY, w: w4, h: h4 });
      boxes.push({ x: innerX, y: innerY + h4 + gap, w: w4, h: h4 });
      boxes.push({ x: innerX + w4 + gap, y: innerY + h4 + gap, w: w4, h: h4 });
    } else if (count === 5 || v === "model1") {
      // Exact model1 proportions: top 2 cols 1450px H + bottom 3 cols 1033px H (base 2503px total)
      var topRatio = 1450 / (1450 + 1033);
      var topH = Math.round((innerH - gap) * topRatio);
      var botH = innerH - gap - topH;
      var topW = (innerW - gap) / 2;
      var botW = (innerW - gap * 2) / 3;
      boxes.push({ x: innerX, y: innerY, w: topW, h: topH });
      boxes.push({ x: innerX + topW + gap, y: innerY, w: topW, h: topH });
      boxes.push({ x: innerX, y: innerY + topH + gap, w: botW, h: botH });
      boxes.push({ x: innerX + botW + gap, y: innerY + topH + gap, w: botW, h: botH });
      boxes.push({ x: innerX + (botW + gap) * 2, y: innerY + topH + gap, w: botW, h: botH });
    } else if (count === 6 || v === "grid3x2" || v === "grid2x3") {
      var cols6 = v === "grid2x3" ? 2 : 3;
      var rows6 = v === "grid2x3" ? 3 : 2;
      var cw6 = (innerW - gap * (cols6 - 1)) / cols6;
      var ch6 = (innerH - gap * (rows6 - 1)) / rows6;
      for (var r6 = 0; r6 < rows6; r6++) {
        for (var c6 = 0; c6 < cols6; c6++) {
          boxes.push({ x: innerX + c6 * (cw6 + gap), y: innerY + r6 * (ch6 + gap), w: cw6, h: ch6 });
        }
      }
    } else if (count === 7 || v === "7boxes") {
      // Exact 7boxes: 2-row 840px-ratio side cols + 3-row middle col
      var colW7 = (innerW - gap * 2) / 3;
      var sideRowH = Math.round((innerH - gap) / 2);
      var midRowH = Math.round((innerH - gap * 2) / 3);
      var sideRatioH = Math.min(sideRowH, Math.round(innerH * (840 / 2500)));
      var sidePadTop = Math.round((innerH - (sideRatioH * 2 + gap)) / 2);
      // Left col (2 rows)
      boxes.push({ x: innerX, y: innerY + sidePadTop, w: colW7, h: sideRatioH });
      boxes.push({ x: innerX, y: innerY + sidePadTop + sideRatioH + gap, w: colW7, h: sideRatioH });
      // Middle col (3 rows)
      boxes.push({ x: innerX + colW7 + gap, y: innerY, w: colW7, h: midRowH });
      boxes.push({ x: innerX + colW7 + gap, y: innerY + midRowH + gap, w: colW7, h: midRowH });
      boxes.push({ x: innerX + colW7 + gap, y: innerY + (midRowH + gap) * 2, w: colW7, h: midRowH });
      // Right col (2 rows)
      boxes.push({ x: innerX + (colW7 + gap) * 2, y: innerY + sidePadTop, w: colW7, h: sideRatioH });
      boxes.push({ x: innerX + (colW7 + gap) * 2, y: innerY + sidePadTop + sideRatioH + gap, w: colW7, h: sideRatioH });
    } else if (count === 8 || v === "8boxes") {
      // Exact 8boxes: shuffled [3, 2, 3] cols with 920px-ratio height on the 2-row col
      var counts8 = [3, 2, 3];
      for (var si = counts8.length - 1; si > 0; si--) {
        var sj = Math.floor(Math.random() * (si + 1));
        var tmp = counts8[si];
        counts8[si] = counts8[sj];
        counts8[sj] = tmp;
      }
      var colW8 = (innerW - gap * 2) / 3;
      var h3_8 = (innerH - gap * 2) / 3;
      var h2_8 = Math.min((innerH - gap) / 2, Math.round(innerH * (920 / 2500)));
      var pad2_8 = Math.round((innerH - (h2_8 * 2 + gap)) / 2);
      for (var c8 = 0; c8 < 3; c8++) {
        var cx8 = innerX + c8 * (colW8 + gap);
        if (counts8[c8] === 2) {
          boxes.push({ x: cx8, y: innerY + pad2_8, w: colW8, h: h2_8 });
          boxes.push({ x: cx8, y: innerY + pad2_8 + h2_8 + gap, w: colW8, h: h2_8 });
        } else {
          boxes.push({ x: cx8, y: innerY, w: colW8, h: h3_8 });
          boxes.push({ x: cx8, y: innerY + h3_8 + gap, w: colW8, h: h3_8 });
          boxes.push({ x: cx8, y: innerY + (h3_8 + gap) * 2, w: colW8, h: h3_8 });
        }
      }
    } else {
      // 9boxes: exact 3x3 grid
      var cw9 = (innerW - gap * 2) / 3;
      var ch9 = (innerH - gap * 2) / 3;
      for (var r9 = 0; r9 < 3; r9++) {
        for (var c9 = 0; c9 < 3; c9++) {
          boxes.push({ x: innerX + c9 * (cw9 + gap), y: innerY + r9 * (ch9 + gap), w: cw9, h: ch9 });
        }
      }
    }
    return boxes;
  }

  // Exact Rapid Album.jsx L & P dimensions (scaled cleanly for 12x36 or 16x24 sheet ratios)
  function buildAutoArrangeSlots(imageCount, halfX, halfW, docH, dpi) {
    var margin = Math.round(dpi);
    var gap = Math.max(12, Math.round(20 * (dpi / 250)));
    var innerX = halfX + margin;
    var innerY = margin;
    var innerW = Math.max(100, halfW - margin * 2);
    var innerH = Math.max(100, docH - margin * 2);
    var isPortraitSheet = halfW < docH * 0.9;
    var n = Math.max(1, Math.min(18, imageCount));

    if (n === 1) {
      return [{ x: innerX, y: innerY, w: innerW, h: innerH, isV: innerH > innerW }];
    }
    if (n === 2) {
      if (isPortraitSheet) {
        var h2p = (innerH - gap) / 2;
        return [
          { x: innerX, y: innerY, w: innerW, h: h2p, isV: false },
          { x: innerX, y: innerY + h2p + gap, w: innerW, h: h2p, isV: false }
        ];
      }
      var w2l = (innerW - gap) / 2;
      return [
        { x: innerX, y: innerY, w: w2l, h: innerH, isV: innerH > w2l },
        { x: innerX + w2l + gap, y: innerY, w: w2l, h: innerH, isV: innerH > w2l }
      ];
    }
    if (n === 3) {
      // Exact L/P hero ratio: ~1203x2206 portrait left + two ~1574x1035 landscapes right
      var pRatioW = 1203 / (1203 + 1574);
      var pw = Math.round((innerW - gap) * pRatioW);
      var lw = innerW - gap - pw;
      var lh = Math.round((innerH - gap) * 0.5);
      return [
        { x: innerX, y: innerY, w: pw, h: innerH, isV: true },
        { x: innerX + pw + gap, y: innerY, w: lw, h: lh, isV: false },
        { x: innerX + pw + gap, y: innerY + lh + gap, w: lw, h: lh, isV: false }
      ];
    }
    if (n === 4) {
      // Exact ~1386x875 / ~1320x2500 balanced split
      var pW4 = Math.round(innerW * 0.34);
      var remW4 = innerW - pW4 - gap;
      var rH4 = (innerH - gap) / 2;
      if (innerW > innerH * 1.15) {
        return [
          { x: innerX, y: innerY, w: pW4, h: innerH, isV: true },
          { x: innerX + pW4 + gap, y: innerY, w: remW4, h: rH4, isV: false },
          { x: innerX + pW4 + gap, y: innerY + rH4 + gap, w: (remW4 - gap) / 2, h: rH4, isV: false },
          { x: innerX + pW4 + gap + (remW4 - gap) / 2 + gap, y: innerY + rH4 + gap, w: (remW4 - gap) / 2, h: rH4, isV: false }
        ];
      }
    }
    var preset = drawRectangles(Math.min(9, n), halfX, halfW, docH, dpi, "");
    var out = [];
    for (var i = 0; i < preset.length; i++) {
      var b = preset[i];
      out.push({ x: b.x, y: b.y, w: b.w, h: b.h, isV: b.h > b.w });
    }
    return out;
  }

  function replaceBackgroundLayer(doc, bgPath) {
    var bgFile = new File(bgPath);
    if (!bgFile.exists) return false;
    var docW = Number(doc.width.as("px"));
    var docH = Number(doc.height.as("px"));

    // Remove previous "new BG" or "RAPID_BACKGROUND" layer if present
    for (var i = doc.layers.length - 1; i >= 0; i--) {
      var lyr = doc.layers[i];
      var nm = String(lyr.name || "").toLowerCase();
      if (nm === "new bg" || nm === "rapid_background") {
        try { lyr.remove(); } catch (e) {}
      }
    }

    var bottomLayer = doc.layers[doc.layers.length - 1];
    if (bottomLayer && bottomLayer.isBackgroundLayer) {
      try { bottomLayer.isBackgroundLayer = false; } catch (e) {}
    }
    doc.activeLayer = bottomLayer;

    var bgLayer = placeFileAsSmartObject(bgPath);
    if (!bgLayer) return false;
    bgLayer.name = "new BG";
    fitLayerToBox(bgLayer, 0, 0, docW, docH, true);
    try {
      var curBottom = doc.layers[doc.layers.length - 1];
      if (curBottom && curBottom !== bgLayer) {
        bgLayer.move(curBottom, ElementPlacement.PLACEAFTER);
      }
    } catch (e) {}
    return true;
  }

  try {
    var reqFile = new File(reqFilePath);
    if (!reqFile.exists) {
      writeResult({ ok: false, error: "Request file not found: " + reqFilePath });
      return;
    }
    reqFile.encoding = "UTF-8";
    reqFile.open("r");
    var raw = reqFile.read();
    reqFile.close();

    var req = parseJSONES3(raw);
    var action = String(req.action || req.cmd || "");

    if (action === "get_active_doc_info") {
      writeResult({ ok: true, doc: docSummary() });
      return;
    }

    if (action === "new_sheet") {
      var widthIn = Number(req.widthInches || req.widthIn || 36);
      var heightIn = Number(req.heightInches || req.heightIn || 12);
      var dpi = Number(req.dpi || 250);
      var sheetName = String(req.name || req.title || "RS_01");

      var doc = app.documents.add(
        UnitValue(widthIn, "in"),
        UnitValue(heightIn, "in"),
        dpi,
        sheetName,
        NewDocumentMode.RGB,
        DocumentFill.WHITE
      );
      addGuidesWithMargins(doc, widthIn, heightIn, dpi);

      if (req.savePath) {
        try {
          var saveFile = new File(String(req.savePath));
          if (saveFile.parent && !saveFile.parent.exists) saveFile.parent.create();
          var psdOpts = new PhotoshopSaveOptions();
          psdOpts.layers = true;
          psdOpts.embedColorProfile = true;
          doc.saveAs(saveFile, psdOpts, false, Extension.LOWERCASE);
        } catch (saveErr) {}
      }

      writeResult({ ok: true, docName: doc.name, savedPath: req.savePath ? String(req.savePath) : "", doc: docSummary() });
      return;
    }

    if (action === "open_psd") {
      var openPath = String(req.psdPath || req.filePath || "");
      var psdFile = new File(openPath);
      if (!psdFile.exists) {
        writeResult({ ok: false, error: "PSD not found: " + openPath });
        return;
      }
      var opened = app.open(psdFile);
      writeResult({ ok: true, docName: opened.name, doc: docSummary() });
      return;
    }

    if (action === "build_manual_sheet") {
      var mTitle = String(req.title || req.name || "RS_01");
      var mwIn = Number(req.widthIn || req.widthInches || 36);
      var mhIn = Number(req.heightIn || req.heightInches || 12);
      var mDpi = Number(req.dpi || 250);
      var mDoc = app.documents.add(
        UnitValue(mwIn, "in"),
        UnitValue(mhIn, "in"),
        mDpi,
        mTitle,
        NewDocumentMode.RGB,
        DocumentFill.WHITE
      );
      addGuidesWithMargins(mDoc, mwIn, mhIn, mDpi);
      if (req.bgPath) replaceBackgroundLayer(mDoc, String(req.bgPath));

      var mW = Number(mDoc.width.as("px"));
      var mH = Number(mDoc.height.as("px"));
      var mClipped = [];
      var mHalves = req.halves || [];
      for (var hi = 0; hi < mHalves.length; hi++) {
        var hDef = mHalves[hi];
        var hSide = String(hDef.side || (hi === 0 ? "left" : "right")).toLowerCase();
        var hW = mW / 2.0;
        var hX = (hSide === "right") ? hW : 0;
        var hImgs = hDef.imagePaths || [];
        var hBoxes = [];
        var hPath = String(hDef.layoutPath || "");
        var hFile = hPath ? new File(hPath) : null;
        if (hFile && hFile.exists) {
          var hSrc = app.open(hFile);
          var hSrcW = Number(hSrc.width.as("px"));
          var hSrcH = Number(hSrc.height.as("px"));
          var hSet = mDoc.layerSets.add();
          hSet.name = (hSide === "right") ? "Rapid Right" : "Rapid Left";
          app.activeDocument = hSrc;
          for (var hli = hSrc.layers.length - 1; hli >= 0; hli--) {
            var hl = hSrc.layers[hli];
            if (hl.isBackgroundLayer) continue;
            try { hl.duplicate(hSet, ElementPlacement.INSIDE); } catch (e) {}
          }
          hSrc.close(SaveOptions.DONOTSAVECHANGES);
          app.activeDocument = mDoc;
          var hSx = (hW / Math.max(1, hSrcW)) * 100.0;
          var hSy = (mH / Math.max(1, hSrcH)) * 100.0;
          hSet.resize(hSx, hSy, AnchorPosition.TOPLEFT);
          var hgb = getBoxBoundsPx(hSet);
          hSet.translate(hX - hgb.left, 0 - hgb.top);
          collectClipBoxes(hSet, hBoxes);
        } else {
          var hCount = Number(hDef.builderCount || hImgs.length || 0);
          if (hCount <= 0) continue;
          var hGrp = mDoc.layerSets.add();
          hGrp.name = (hSide === "right") ? "Rapid Right" : "Rapid Left";
          var hSpecs = drawRectangles(hCount, hX, hW, mH, mDpi, hDef.variant || "");
          for (var hsi = 0; hsi < hSpecs.length; hsi++) {
            var hs = hSpecs[hsi];
            var hName = (hs.h > hs.w) ? "RAPID_CLIP_BOX_V" : "RAPID_CLIP_BOX";
            var hBoxLayer = makeShapeRect(mDoc, hName, hs.x, hs.y, hs.w, hs.h, [62, 68, 80], req.rounded ? 100 : 0, req.stroke ? 10 : 0);
            try { hBoxLayer.move(hGrp, ElementPlacement.INSIDE); } catch (e) {}
            hBoxes.push(hBoxLayer);
          }
        }
        for (var hci = 0; hci < hBoxes.length && hci < hImgs.length; hci++) {
          if (placeAndClipImage(mDoc, hBoxes[hci], String(hImgs[hci] || ""))) {
            mClipped.push(String(hImgs[hci]));
          }
        }
      }
      if (req.savePath) {
        try {
          var msFile = new File(String(req.savePath));
          if (msFile.parent && !msFile.parent.exists) msFile.parent.create();
          var msOpts = new PhotoshopSaveOptions();
          msOpts.layers = true;
          msOpts.embedColorProfile = true;
          mDoc.saveAs(msFile, msOpts, false, Extension.LOWERCASE);
        } catch (msErr) {}
      }
      writeResult({ ok: true, docName: mDoc.name, clippedPaths: mClipped, savedPath: req.savePath ? String(req.savePath) : "", doc: docSummary() });
      return;
    }

    if (app.documents.length === 0) {
      writeResult({ ok: false, error: "No active document open in Photoshop." });
      return;
    }

    var activeDoc = app.activeDocument;
    var docW = Number(activeDoc.width.as("px"));
    var docH = Number(activeDoc.height.as("px"));
    var docDpi = Number(activeDoc.resolution || 250);

    if (action === "layout_builder" || action === "builder_layout") {
      var count = Math.max(1, Math.min(9, Number(req.count || 4)));
      var side = String(req.side || "left").toLowerCase();
      var halfW = docW / 2.0;
      var halfX = (side === "right") ? halfW : 0;
      var cornerRad = req.rounded ? Number(req.cornerRadius || 100) : Number(req.cornerRadius || 0);
      var strokeW = req.stroke ? Number(req.strokeWidth || 10) : Number(req.strokeWidth || 0);

      var group = activeDoc.layerSets.add();
      group.name = (side === "right") ? "Rapid Right" : "Rapid Left";

      var specs = drawRectangles(count, halfX, halfW, docH, docDpi, req.variant || "");
      var createdNames = [];
      for (var i = 0; i < specs.length; i++) {
        var b = specs[i];
        var boxName = (b.h > b.w) ? "RAPID_CLIP_BOX_V" : "RAPID_CLIP_BOX";
        var boxLayer = makeShapeRect(activeDoc, boxName, b.x, b.y, b.w, b.h, [62, 68, 80], cornerRad, strokeW);
        try { boxLayer.move(group, ElementPlacement.INSIDE); } catch (e) {}
        createdNames.push(boxLayer.name);
      }

      writeResult({ ok: true, boxesCreated: specs.length, created: createdNames, doc: docSummary() });
      return;
    }

    if (action === "auto_arrange") {
      var arrImages = req.imagePaths || [];
      var arrSide = String(req.side || "full").toLowerCase();
      var arrGroup = activeDoc.layerSets.add();
      arrGroup.name = (arrSide === "right") ? "Rapid Right" : "Rapid Left";

      var slotList = [];
      if (arrSide === "full" && arrImages.length >= 2) {
        var leftCount = Math.ceil(arrImages.length / 2);
        var rightCount = arrImages.length - leftCount;
        var lSlots = buildAutoArrangeSlots(leftCount, 0, docW / 2.0, docH, docDpi);
        var rSlots = buildAutoArrangeSlots(rightCount, docW / 2.0, docW / 2.0, docH, docDpi);
        for (var ls = 0; ls < lSlots.length; ls++) slotList.push(lSlots[ls]);
        for (var rs = 0; rs < rSlots.length; rs++) slotList.push(rSlots[rs]);
      } else {
        var aHalfW = docW / 2.0;
        var aHalfX = (arrSide === "right") ? aHalfW : 0;
        slotList = buildAutoArrangeSlots(arrImages.length || 4, aHalfX, aHalfW, docH, docDpi);
      }

      var arrUsed = [];
      var arrCorner = req.rounded ? Number(req.cornerRadius || 100) : 0;
      var arrStroke = req.stroke ? Number(req.strokeWidth || 10) : 0;
      for (var ai = 0; ai < slotList.length; ai++) {
        var sl = slotList[ai];
        var abName = sl.isV ? "RAPID_CLIP_BOX_V" : "RAPID_CLIP_BOX";
        var abLayer = makeShapeRect(activeDoc, abName, sl.x, sl.y, sl.w, sl.h, [62, 68, 80], arrCorner, arrStroke);
        try { abLayer.move(arrGroup, ElementPlacement.INSIDE); } catch (e) {}
        if (ai < arrImages.length && arrImages[ai]) {
          if (placeAndClipImage(activeDoc, abLayer, String(arrImages[ai]))) {
            arrUsed.push(String(arrImages[ai]));
          }
        }
      }
      writeResult({ ok: true, placed: arrUsed.length, usedPaths: arrUsed, doc: docSummary() });
      return;
    }

    if (action === "place_layout_psd" || action === "apply_layout") {
      var tplPath = String(req.layoutPsdPath || req.filePath || "");
      var tplFile = new File(tplPath);
      if (!tplFile.exists) {
        writeResult({ ok: false, error: "Layout PSD not found: " + tplPath });
        return;
      }

      var targetSide = String(req.side || "left").toLowerCase();
      var halfWidth = docW / 2.0;
      var targetX = (targetSide === "right") ? halfWidth : 0;

      var tplDoc = app.open(tplFile);
      var tplW = Number(tplDoc.width.as("px"));
      var tplH = Number(tplDoc.height.as("px"));

      var importedGroup = activeDoc.layerSets.add();
      importedGroup.name = (targetSide === "right") ? "Rapid Right" : "Rapid Left";

      for (var li = tplDoc.layers.length - 1; li >= 0; li--) {
        var srcLyr = tplDoc.layers[li];
        if (srcLyr.isBackgroundLayer) continue;
        try { srcLyr.duplicate(importedGroup, ElementPlacement.INSIDE); } catch (e) {}
      }
      tplDoc.close(SaveOptions.DONOTSAVECHANGES);
      app.activeDocument = activeDoc;

      var sx = (halfWidth / Math.max(1, tplW)) * 100.0;
      var sy = (docH / Math.max(1, tplH)) * 100.0;
      importedGroup.resize(sx, sy, AnchorPosition.TOPLEFT);

      var afterBounds = getBoxBoundsPx(importedGroup);
      importedGroup.translate(targetX - afterBounds.left, 0 - afterBounds.top);

      var clippedPaths = [];
      if (req.autoClip && req.imagePaths && req.imagePaths.length > 0) {
        var boxes = [];
        collectClipBoxes(importedGroup, boxes);
        for (var bi = 0; bi < boxes.length && bi < req.imagePaths.length; bi++) {
          if (placeAndClipImage(activeDoc, boxes[bi], String(req.imagePaths[bi]))) {
            clippedPaths.push(String(req.imagePaths[bi]));
          }
        }
      }

      writeResult({ ok: true, clippedCount: clippedPaths.length, clippedPaths: clippedPaths, doc: docSummary() });
      return;
    }

    if (action === "clip_images" || action === "fill_images") {
      var images = req.imagePaths || [];
      var allBoxes = [];
      collectClipBoxes(activeDoc, allBoxes);

      var emptyBoxes = [];
      for (var k = 0; k < allBoxes.length; k++) {
        if (!isLayerOccupied(allBoxes[k].parent, allBoxes[k])) {
          emptyBoxes.push(allBoxes[k]);
        }
      }

      // Prioritize actively selected clip box if empty
      if (activeDoc.activeLayer) {
        var actUpper = String(activeDoc.activeLayer.name || "").toUpperCase();
        if (actUpper.indexOf("RAPID_CLIP_BOX") === 0) {
          var reordered = [activeDoc.activeLayer];
          for (var eb = 0; eb < emptyBoxes.length; eb++) {
            if (emptyBoxes[eb] !== activeDoc.activeLayer) reordered.push(emptyBoxes[eb]);
          }
          emptyBoxes = reordered;
        }
      }

      var usedPaths = [];
      for (var m = 0; m < images.length && m < emptyBoxes.length; m++) {
        if (placeAndClipImage(activeDoc, emptyBoxes[m], String(images[m]))) {
          usedPaths.push(String(images[m]));
        }
      }

      writeResult({ ok: true, placed: usedPaths.length, usedPaths: usedPaths, doc: docSummary() });
      return;
    }

    if (action === "set_background" || action === "apply_background") {
      var bgFilePath = String(req.bgPath || req.filePath || "");
      if (!replaceBackgroundLayer(activeDoc, bgFilePath)) {
        writeResult({ ok: false, error: "Background image not found: " + bgFilePath });
        return;
      }
      writeResult({ ok: true, doc: docSummary() });
      return;
    }

    if (action === "add_stroke") {
      var sPx = Number(req.strokeWidth || 8);
      var okStroke = applyWhiteInsideStroke(sPx);
      writeResult({ ok: okStroke, strokeWidth: sPx, doc: docSummary() });
      return;
    }

    if (action === "flip_layer") {
      if (activeDoc.activeLayer && !activeDoc.activeLayer.isBackgroundLayer) {
        var dir = String(req.direction || "horizontal").toLowerCase();
        if (dir === "vertical" || dir === "v") {
          activeDoc.activeLayer.resize(100, -100, AnchorPosition.MIDDLECENTER);
        } else {
          activeDoc.activeLayer.resize(-100, 100, AnchorPosition.MIDDLECENTER);
        }
      }
      writeResult({ ok: true, doc: docSummary() });
      return;
    }

    if (action === "rotate_layer") {
      if (activeDoc.activeLayer && !activeDoc.activeLayer.isBackgroundLayer) {
        var angle = Number(req.angle || 90);
        activeDoc.activeLayer.rotate(angle, AnchorPosition.MIDDLECENTER);
      }
      writeResult({ ok: true, doc: docSummary() });
      return;
    }

    if (action === "undo") {
      app.executeMenuCommand("undo");
      writeResult({ ok: true, doc: docSummary() });
      return;
    }

    if (action === "redo") {
      app.executeMenuCommand("redo");
      writeResult({ ok: true, doc: docSummary() });
      return;
    }

    if (action === "save" || action === "save_active") {
      if (req.outputPath) {
        var outF = new File(String(req.outputPath));
        if (outF.parent && !outF.parent.exists) outF.parent.create();
        var outOpts = new PhotoshopSaveOptions();
        outOpts.layers = true;
        outOpts.embedColorProfile = true;
        activeDoc.saveAs(outF, outOpts, false, Extension.LOWERCASE);
      } else {
        activeDoc.save();
      }
      writeResult({ ok: true, docName: activeDoc.name, doc: docSummary() });
      return;
    }

    if (action === "delete_layer") {
      if (activeDoc.activeLayer && !activeDoc.activeLayer.isBackgroundLayer) {
        activeDoc.activeLayer.remove();
      }
      writeResult({ ok: true, doc: docSummary() });
      return;
    }

    writeResult({ ok: false, error: "Unknown Photoshop bridge action: " + action });
  } catch (err) {
    writeResult({ ok: false, error: String(err && err.message ? err.message : err) });
  } finally {
    try { app.preferences.rulerUnits = origRulerUnits; } catch (e) {}
  }
})();
`;

  let photoshopComQueue = Promise.resolve();

  ipcMain.handle('photoshop:run-command', async (_event, payload) => {
    if (process.platform !== 'win32') {
      return { ok: false, error: 'Photoshop COM automation requires Windows desktop app.' };
    }

    const execute = async () => {
      const bridgeJsxPath = path.join(os.tmpdir(), 'RapidAlbumsBridge.jsx');
      const reqPath = path.join(os.tmpdir(), 'rapid_ps_req.json');
      const resPath = path.join(os.tmpdir(), 'rapid_ps_res.json');

      try {
        // Materialize self-contained ExtendScript & JSON payload to real physical files in os.tmpdir()
        fs.writeFileSync(bridgeJsxPath, RAPID_ALBUMS_BRIDGE_JSX_SOURCE, 'utf8');
        fs.writeFileSync(reqPath, JSON.stringify(payload || {}), 'utf8');
        if (fs.existsSync(resPath)) {
          try { fs.unlinkSync(resPath); } catch {}
        }

        const psScript = [
          '$ErrorActionPreference = "Stop"',
          'if (-not (Test-Path -LiteralPath $env:RA_JSX)) { throw "Missing JSX: $($env:RA_JSX)" }',
          '$ps = New-Object -ComObject Photoshop.Application',
          '$ps.Visible = $true',
          '[void]$ps.DoJavaScriptFile($env:RA_JSX, @($env:RA_REQ, $env:RA_RES), 1)',
        ].join('; ');

        await new Promise((resolve, reject) => {
          execFile(
            'powershell.exe',
            ['-NoProfile', '-NonInteractive', '-Command', psScript],
            {
              windowsHide: true,
              timeout: 60000,
              env: {
                ...process.env,
                RA_JSX: bridgeJsxPath,
                RA_REQ: reqPath,
                RA_RES: resPath,
              },
            },
            (err, _stdout, stderr) => {
              if (err) {
                const detail = (stderr && String(stderr).trim()) || err.message || 'Photoshop COM error';
                reject(new Error(detail));
              } else {
                resolve();
              }
            }
          );
        });

        if (fs.existsSync(resPath)) {
          const raw = await fs.promises.readFile(resPath, 'utf8');
          try {
            return JSON.parse(raw);
          } catch {
            return { ok: false, error: 'Malformed Photoshop response' };
          }
        }
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err && err.message ? String(err.message) : 'Photoshop COM error' };
      }
    };

    const next = photoshopComQueue.then(execute, execute);
    photoshopComQueue = next.catch(() => {});
    return next;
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
    transparent: true,
    frame: false,
    hasShadow: false,
    backgroundColor: '#00000000',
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

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    console.error('[RapidAlbum] Renderer failed to load:', errorCode, errorDescription, validatedURL);
    rendererReady = false;
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    console.error('[RapidAlbum] Render process gone:', details?.reason, details?.exitCode);
    rendererReady = false;
    if (isForceQuitting || !mainWindow || mainWindow.isDestroyed()) return;
    dialog
      .showMessageBox(mainWindow, {
        type: 'error',
        title: 'RapidAlbum Studio — Display Recovery',
        message: 'The workspace renderer ran out of memory or crashed.',
        detail: `Reason: ${details?.reason || 'unknown'}. Click Reload to recover the window, or Close to exit safely.`,
        buttons: ['Reload Window', 'Close App'],
        defaultId: 0,
        cancelId: 1,
      })
      .then((res) => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        if (res.response === 0) {
          mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
        } else {
          isForceQuitting = true;
          shutdownAllServices();
          mainWindow.destroy();
          app.quit();
        }
      })
      .catch(() => {});
  });

  mainWindow.on('unresponsive', () => {
    console.warn('[RapidAlbum] Main window became unresponsive');
  });

  mainWindow.maximize();
  mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));

  // Real Photoshop Full-App Close Guard (X button, Alt+F4, File -> Exit)
  mainWindow.on('close', (event) => {
    if (isForceQuitting || !rendererReady || !mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.webContents.isCrashed()) return;
    event.preventDefault();
    mainWindow.webContents.send('app:close-requested');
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
