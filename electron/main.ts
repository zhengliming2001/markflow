import { app, BrowserWindow, Menu, type BrowserWindowConstructorOptions } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  registerIpcHandlers,
  resetInsertedCustomCssKey
} from './ipcHandlers';
import { stopWatchingActiveFile } from './fileWatchService';
import { buildApplicationMenu } from './menuService';
import {
  clearStartupUpdateTimer,
  initializeUpdateService,
  scheduleStartupUpdateCheck
} from './updateService';

/** 当前模块文件绝对路径 */
const currentFilePath = fileURLToPath(import.meta.url);

/** 当前模块所在目录绝对路径 */
const currentDirPath = path.dirname(currentFilePath);

/** 当前主窗口实例引用 */
let mainWindow: BrowserWindow | null = null;

/** 窗口关闭未保存检查放行标志位 */
let allowForceClose = false;

/**
 * 构建符合当前操作系统规范的窗口参数对象
 * @returns Electron BrowserWindow 构造选项
 */
const buildWindowOptions = (): BrowserWindowConstructorOptions => {
  const isMac = process.platform === 'darwin';

  const baseOptions: BrowserWindowConstructorOptions = {
    width: 1280,
    height: 820,
    minWidth: 880,
    minHeight: 600,
    show: false,
    icon: path.join(currentDirPath, '../build/icon.png'),
    backgroundColor: '#F3F0E9',
    webPreferences: {
      preload: path.join(currentDirPath, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  };

  if (isMac) {
    return {
      ...baseOptions,
      titleBarStyle: 'hiddenInset',
      trafficLightPosition: { x: 14, y: 12 }
    };
  }

  return {
    ...baseOptions,
    frame: false
  };
};

/**
 * 创建并初始化 Markflow 主编辑窗口
 */
const createMainWindow = (): void => {
  const win = new BrowserWindow(buildWindowOptions());
  mainWindow = win;
  allowForceClose = false;

  Menu.setApplicationMenu(buildApplicationMenu(() => mainWindow));

  win.once('ready-to-show', () => {
    if (!win.isDestroyed()) {
      win.show();
    }
  });

  win.on('maximize', () => {
    if (!win.isDestroyed() && !win.webContents.isDestroyed()) {
      win.webContents.send('window:maximizedChanged', true);
    }
  });

  win.on('unmaximize', () => {
    if (!win.isDestroyed() && !win.webContents.isDestroyed()) {
      win.webContents.send('window:maximizedChanged', false);
    }
  });

  win.on('close', (event) => {
    if (allowForceClose) {
      return;
    }
    event.preventDefault();
    if (win.isDestroyed() || win.webContents.isDestroyed()) {
      allowForceClose = true;
      win.close();
      return;
    }
    win.webContents.send('window:beforeCloseRequest');
  });

  win.on('closed', () => {
    clearStartupUpdateTimer();
    stopWatchingActiveFile();
    resetInsertedCustomCssKey();
    if (mainWindow === win) {
      mainWindow = null;
    }
    allowForceClose = false;
  });

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  win.webContents.on('will-navigate', (event, targetUrl) => {
    const devServerUrl = process.env.VITE_DEV_SERVER_URL;
    if (devServerUrl && targetUrl.startsWith(devServerUrl)) {
      return;
    }
    if (targetUrl.startsWith('file://') && targetUrl.endsWith('index.html')) {
      return;
    }
    event.preventDefault();
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    void win.loadURL(devServerUrl);
  } else {
    const indexHtmlPath = path.join(currentDirPath, '../dist/index.html');
    void win.loadFile(indexHtmlPath);
  }
};

/**
 * 响应渲染进程对窗口关闭的放行或取消决定
 * @param allowClose 是否允许继续关闭窗口
 */
const handleConfirmCloseAllowed = (allowClose: boolean): void => {
  if (!allowClose) {
    allowForceClose = false;
    return;
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    allowForceClose = true;
    mainWindow.close();
  }
};

void app.whenReady().then(() => {
  registerIpcHandlers(() => mainWindow, handleConfirmCloseAllowed);
  initializeUpdateService(
    () => mainWindow,
    () => {
      allowForceClose = true;
    }
  );
  createMainWindow();
  scheduleStartupUpdateCheck();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
