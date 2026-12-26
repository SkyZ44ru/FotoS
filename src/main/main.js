'use strict';

const { app, BrowserWindow, dialog, ipcMain, nativeTheme, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const io = require('./image-io');

const APP_ID = 'com.fotos.editor';
const OVERLAY = {
  dark: { color: '#181a20', symbolColor: '#e6e8ef' },
  midnight: { color: '#0b0d13', symbolColor: '#dbe4ff' },
  light: { color: '#f1f2f5', symbolColor: '#1c2230' },
};

const EXPORT_FILTERS = {
  png: [{ name: 'PNG', extensions: ['png'] }],
  jpeg: [{ name: 'JPEG', extensions: ['jpg', 'jpeg'] }],
  webp: [{ name: 'WebP', extensions: ['webp'] }],
  avif: [{ name: 'AVIF', extensions: ['avif'] }],
  tiff: [{ name: 'TIFF', extensions: ['tif', 'tiff'] }],
  gif: [{ name: 'GIF', extensions: ['gif'] }],
  bmp: [{ name: 'BMP', extensions: ['bmp'] }],
  ico: [{ name: 'ICO', extensions: ['ico'] }],
};
const VALID_EXT = {
  png: ['png'], jpeg: ['jpg', 'jpeg'], webp: ['webp'], avif: ['avif'],
  tiff: ['tif', 'tiff'], gif: ['gif'], bmp: ['bmp'], ico: ['ico'],
};
const OPEN_FILTERS = [
  {
    name: 'Изображения',
    extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif', 'ico', 'svg', 'tif', 'tiff', 'heic', 'heif', 'psd', 'jp2', 'jxl'],
  },
  { name: 'Все файлы', extensions: ['*'] },
];

let mainWindow = null;

// Файлы картинок, переданные при запуске (двойной клик по картинке / «Открыть с помощью»)
const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif', 'ico', 'svg', 'tif', 'tiff', 'heic', 'heif']);
let pendingOpenFiles = [];
function filesFromArgv(argv) {
  return (argv || []).filter(a =>
    typeof a === 'string' && !a.startsWith('-') &&
    IMAGE_EXTS.has(path.extname(a).slice(1).toLowerCase()) &&
    (() => { try { return fs.existsSync(a); } catch (_) { return false; } })());
}
function deliverFiles(files) {
  if (!files || !files.length) return;
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents && !mainWindow.webContents.isDestroyed()) {
    mainWindow.webContents.send('files:open', files);
  } else {
    pendingOpenFiles.push(...files);
  }
}

function overlayFor(mode) {
  return OVERLAY[mode] || OVERLAY.dark;
}

function createWindow() {
  const overlay = overlayFor('dark');
  mainWindow = new BrowserWindow({
    width: 1500,
    height: 940,
    minWidth: 1024,
    minHeight: 680,
    center: true,
    show: false,
    backgroundColor: '#13151a',
    title: 'Фотожоп — FotoS',
    icon: path.join(__dirname, '..', '..', 'assets', 'icon.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { ...overlay, height: 36 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.loadFile(path.join(__dirname, '..', '..', 'index.html'));
  mainWindow.on('closed', () => { mainWindow = null; });
  mainWindow.webContents.once('did-finish-load', () => {
    if (pendingOpenFiles.length) {
      const files = pendingOpenFiles; pendingOpenFiles = [];
      mainWindow.webContents.send('files:open', files);
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== mainWindow.webContents.getURL()) event.preventDefault();
  });
}

function withForcedExt(filePath, format) {
  const valid = VALID_EXT[format] || [format];
  const cur = path.extname(filePath).slice(1).toLowerCase();
  if (valid.includes(cur)) return filePath;
  const ext = io.EXPORT_EXT[format] || format;
  if (cur) return filePath.slice(0, -(cur.length + 1)) + '.' + ext;
  return filePath + '.' + ext;
}

function registerIpc() {
  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    name: 'FotoS',
    platform: process.platform,
    electron: process.versions.electron,
  }));

  ipcMain.handle('theme:set', (_event, payload) => {
    const mode = payload && payload.mode === 'light' ? 'light' : payload && payload.mode === 'midnight' ? 'midnight' : 'dark';
    nativeTheme.themeSource = mode === 'light' ? 'light' : 'dark';
    const overlay = overlayFor(mode);
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.setTitleBarOverlay) {
      try { mainWindow.setTitleBarOverlay({ ...overlay, height: 36 }); } catch (_) { /* older Windows */ }
    }
    return { mode };
  });

  ipcMain.handle('dialog:open-images', async () => {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Открыть изображения',
      properties: ['openFile', 'multiSelections'],
      filters: OPEN_FILTERS,
    });
    if (res.canceled || !res.filePaths.length) return { canceled: true, items: [] };
    const items = [];
    for (const filePath of res.filePaths) {
      try {
        items.push({ ok: true, image: await io.readImageFile(filePath) });
      } catch (err) {
        items.push({ ok: false, name: path.basename(filePath), error: err.message });
      }
    }
    return { canceled: false, items };
  });

  ipcMain.handle('image:read', async (_event, filePath) => {
    if (typeof filePath !== 'string' || !filePath) throw new Error('Не указан файл');
    return io.readImageFile(filePath);
  });

  ipcMain.handle('image:export', async (_event, opts) => {
    const format = String(opts?.format || 'png').toLowerCase();
    const fmt = format === 'jpg' ? 'jpeg' : format;
    if (!EXPORT_FILTERS[fmt]) throw new Error(`Формат экспорта «${format}» не поддерживается`);
    const suggested = String(opts?.suggestedName || 'image').replace(/[\\/:*?"<>|]+/g, '_') || 'image';
    const base = suggested.replace(/\.[a-z0-9]{1,5}$/i, '') || 'image';
    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'Экспортировать изображение',
      defaultPath: path.join(app.getPath('pictures'), `${base}.${io.EXPORT_EXT[fmt] || fmt}`),
      filters: EXPORT_FILTERS[fmt],
    });
    if (res.canceled || !res.filePath) return { canceled: true };
    const filePath = withForcedExt(res.filePath, fmt);
    const info = await io.exportImage({ ...opts, format: fmt, filePath });
    return { canceled: false, ...info };
  });

  ipcMain.handle('project:save', async (_event, payload) => {
    const suggested = String(payload?.suggestedName || 'project').replace(/[\\/:*?"<>|]+/g, '_').replace(/\.[a-z0-9]{1,5}$/i, '') || 'project';
    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'Сохранить проект',
      defaultPath: path.join(app.getPath('documents'), `${suggested}.fotos`),
      filters: [{ name: 'Проект FotoS', extensions: ['fotos'] }],
    });
    if (res.canceled || !res.filePath) return { canceled: true };
    const filePath = /\.fotos$/i.test(res.filePath) ? res.filePath : res.filePath.replace(/\.[^./\\]+$/, '') + '.fotos';
    await fs.promises.writeFile(filePath, String(payload?.content || ''), 'utf8');
    return { canceled: false, filePath };
  });

  ipcMain.handle('project:open', async () => {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Открыть проект',
      properties: ['openFile'],
      filters: [{ name: 'Проект FotoS', extensions: ['fotos', 'json'] }],
    });
    if (res.canceled || !res.filePaths.length) return { canceled: true };
    const filePath = res.filePaths[0];
    const content = await fs.promises.readFile(filePath, 'utf8');
    return { canceled: false, filePath, content };
  });

  ipcMain.handle('shell:reveal', (_event, filePath) => {
    if (typeof filePath === 'string' && filePath) shell.showItemInFolder(filePath);
    return true;
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    const files = filesFromArgv(argv);
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
    if (files.length) deliverFiles(files);
  });

  app.whenReady().then(() => {
    pendingOpenFiles = filesFromArgv(process.argv);
    app.setAppUserModelId(APP_ID);
    nativeTheme.themeSource = 'dark';
    registerIpc();
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
