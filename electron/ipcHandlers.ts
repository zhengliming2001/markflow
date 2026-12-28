import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type {
  ContextMenuPayload,
  CreateFileParams,
  CreateFolderParams,
  CustomThemeCssResult,
  ExportDocumentParams,
  ExportResult,
  FileActionResult,
  FileTreeNode,
  FolderOpenResult,
  OpenedFilePayload,
  PickImageParams,
  PlatformType,
  ReadAssetParams,
  RenamePathParams,
  SaveFileAsParams,
  SaveFileParams,
  SaveImageParams,
  SaveImageResult,
  TabContextMenuPayload,
  UnsavedConfirmChoice,
  UpdateStatusPayload,
  WorkspaceSearchHit,
  WorkspaceSearchParams
} from '../src/types/markflow';
import {
  copyLocalImageToAssets,
  readLocalAssetAsDataUrl,
  saveImageAssetToDisk
} from './assetService';
import {
  createDirectory,
  createMarkdownFile,
  readCustomCssFile,
  readDirectoryTree,
  readMarkdownFile,
  renameTarget,
  revealTargetInExplorer,
  searchMarkdownWorkspace,
  trashTarget,
  writeMarkdownFile
} from './fileService';
import {
  markFileSelfWritten,
  watchActiveMarkdownFile
} from './fileWatchService';
import {
  popupNativeContextMenu,
  popupNativeExportMenu,
  popupNativeTabContextMenu
} from './menuService';
import {
  checkForUpdates,
  installDownloadedUpdate,
  startUpdateDownload
} from './updateService';

/** 允许外部打开的安全 URL 协议集合 */
const ALLOWED_EXTERNAL_PROTOCOLS = new Set(['http:', 'https:']);

/** 标记 IPC 通道是否已完成一次性注册 */
let handlersRegistered = false;

/** 记录当前通过 webContents.insertCSS 注入的自定义主题样式键 */
let insertedCustomCssKey: string | null = null;

/**
 * 重置主进程记录的自定义 CSS 注入键（窗口销毁后调用）
 */
export const resetInsertedCustomCssKey = (): void => {
  insertedCustomCssKey = null;
};

/**
 * 注册 Markflow 全部主进程 IPC 处理器（幂等，仅注册一次）
 * @param getMainWindow 获取当前活跃主窗口的访问器
 * @param onConfirmCloseAllowed 渲染进程确认窗口是否允许关闭时的回调
 */
export const registerIpcHandlers = (
  getMainWindow: () => BrowserWindow | null,
  onConfirmCloseAllowed: (allowClose: boolean) => void
): void => {
  if (handlersRegistered) {
    return;
  }
  handlersRegistered = true;

  ipcMain.handle('app:getPlatform', (): PlatformType => {
    if (process.platform === 'darwin' || process.platform === 'linux') {
      return process.platform;
    }
    return 'win32';
  });

  ipcMain.handle('app:getVersion', (): string => app.getVersion());

  ipcMain.handle(
    'update:check',
    async (_event, isManual = true): Promise<UpdateStatusPayload> =>
      await checkForUpdates(Boolean(isManual))
  );

  ipcMain.handle('update:download', async (): Promise<void> => {
    await startUpdateDownload();
  });

  ipcMain.handle('update:installNow', (): void => {
    installDownloadedUpdate();
  });

  ipcMain.handle('window:minimize', (): void => {
    const win = getMainWindow();
    if (win && !win.isDestroyed()) {
      win.minimize();
    }
  });

  ipcMain.handle('window:toggleMaximize', (): boolean => {
    const win = getMainWindow();
    if (!win || win.isDestroyed()) {
      return false;
    }
    if (win.isMaximized()) {
      win.unmaximize();
    } else {
      win.maximize();
    }
    return win.isMaximized();
  });

  ipcMain.handle('window:close', (): void => {
    const win = getMainWindow();
    if (win && !win.isDestroyed()) {
      win.close();
    }
  });

  ipcMain.handle('window:isMaximized', (): boolean => {
    const win = getMainWindow();
    return Boolean(win && !win.isDestroyed() && win.isMaximized());
  });

  ipcMain.handle(
    'file:openDialog',
    async (): Promise<OpenedFilePayload | null> => {
      const win = getMainWindow();
      if (!win || win.isDestroyed()) {
        return null;
      }
      const result = await dialog.showOpenDialog(win, {
        title: '打开 Markdown 文档',
        properties: ['openFile'],
        filters: [{ name: 'Markdown 文档', extensions: ['md', 'markdown'] }]
      });
      if (result.canceled || result.filePaths.length === 0) {
        return null;
      }
      return await readMarkdownFile(result.filePaths[0]);
    }
  );

  ipcMain.handle(
    'file:openByPath',
    async (_event, filePath: string): Promise<OpenedFilePayload | null> =>
      await readMarkdownFile(filePath)
  );

  ipcMain.handle(
    'file:save',
    async (_event, params: SaveFileParams): Promise<FileActionResult> => {
      markFileSelfWritten(params.filePath);
      return await writeMarkdownFile(params.filePath, params.content);
    }
  );

  ipcMain.handle(
    'file:saveAs',
    async (_event, params: SaveFileAsParams): Promise<FileActionResult> => {
      const win = getMainWindow();
      if (!win || win.isDestroyed()) {
        return { success: false, canceled: true };
      }
      const result = await dialog.showSaveDialog(win, {
        title: '另存为 Markdown 文档',
        defaultPath: params.defaultName || '未命名.md',
        filters: [{ name: 'Markdown 文档', extensions: ['md', 'markdown'] }]
      });
      if (result.canceled || !result.filePath) {
        return { success: false, canceled: true };
      }
      markFileSelfWritten(result.filePath);
      return await writeMarkdownFile(result.filePath, params.content);
    }
  );

  ipcMain.handle(
    'file:confirmUnsaved',
    async (_event, fileName: string): Promise<UnsavedConfirmChoice> => {
      const win = getMainWindow();
      if (!win || win.isDestroyed()) {
        return 'cancel';
      }
      const safeName = fileName || '未命名文档';
      const result = await dialog.showMessageBox(win, {
        type: 'question',
        title: '未保存的更改',
        message: `文档“${safeName}”有尚未保存的更改`,
        detail: '是否在关闭或切换前保存您的编辑内容？',
        buttons: ['保存', '不保存', '取消'],
        defaultId: 0,
        cancelId: 2,
        noLink: true
      });
      if (result.response === 0) {
        return 'save';
      }
      if (result.response === 1) {
        return 'discard';
      }
      return 'cancel';
    }
  );

  ipcMain.handle(
    'folder:openDialog',
    async (): Promise<FolderOpenResult | null> => {
      const win = getMainWindow();
      if (!win || win.isDestroyed()) {
        return null;
      }
      const result = await dialog.showOpenDialog(win, {
        title: '打开本地文件夹',
        properties: ['openDirectory']
      });
      if (result.canceled || result.filePaths.length === 0) {
        return null;
      }
      const rootPath = result.filePaths[0];
      const tree = await readDirectoryTree(rootPath);
      return { rootPath, tree };
    }
  );

  ipcMain.handle(
    'folder:readTree',
    async (_event, rootPath: string): Promise<FileTreeNode[]> =>
      await readDirectoryTree(rootPath)
  );

  ipcMain.handle(
    'fs:createFile',
    async (_event, params: CreateFileParams): Promise<FileActionResult> =>
      await createMarkdownFile(params.dirPath, params.fileName)
  );

  ipcMain.handle(
    'fs:createFolder',
    async (_event, params: CreateFolderParams): Promise<FileActionResult> =>
      await createDirectory(params.dirPath, params.folderName)
  );

  ipcMain.handle(
    'fs:rename',
    async (_event, params: RenamePathParams): Promise<FileActionResult> =>
      await renameTarget(params.targetPath, params.newName)
  );

  ipcMain.handle(
    'fs:trash',
    async (_event, targetPath: string): Promise<FileActionResult> =>
      await trashTarget(targetPath)
  );

  ipcMain.handle(
    'fs:revealInExplorer',
    async (_event, targetPath: string): Promise<void> => {
      await revealTargetInExplorer(targetPath);
    }
  );

  ipcMain.handle(
    'theme:selectCustomCss',
    async (): Promise<CustomThemeCssResult | null> => {
      const win = getMainWindow();
      if (!win || win.isDestroyed()) {
        return null;
      }
      const result = await dialog.showOpenDialog(win, {
        title: '选择自定义 CSS 主题文件',
        properties: ['openFile'],
        filters: [{ name: 'CSS 样式文件', extensions: ['css'] }]
      });
      if (result.canceled || result.filePaths.length === 0) {
        return null;
      }
      return await readCustomCssFile(result.filePaths[0]);
    }
  );

  ipcMain.handle(
    'theme:applyCustomCss',
    async (_event, cssText: string | null): Promise<void> => {
      const win = getMainWindow();
      if (!win || win.isDestroyed() || win.webContents.isDestroyed()) {
        insertedCustomCssKey = null;
        return;
      }
      if (insertedCustomCssKey !== null) {
        try {
          await win.webContents.removeInsertedCSS(insertedCustomCssKey);
        } catch {
          // 忽略已失效样式键移除异常
        }
        insertedCustomCssKey = null;
      }
      if (cssText && cssText.trim().length > 0) {
        insertedCustomCssKey = await win.webContents.insertCSS(cssText);
      }
    }
  );

  ipcMain.handle(
    'shell:openExternal',
    async (_event, url: string): Promise<void> => {
      try {
        const parsed = new URL(url);
        if (!ALLOWED_EXTERNAL_PROTOCOLS.has(parsed.protocol)) {
          return;
        }
        await shell.openExternal(parsed.toString());
      } catch {
        // 非法 URL 静默拒绝
      }
    }
  );

  ipcMain.handle(
    'contextMenu:popup',
    (_event, payload: ContextMenuPayload): void => {
      const win = getMainWindow();
      if (win && !win.isDestroyed()) {
        popupNativeContextMenu(win, payload);
      }
    }
  );

  ipcMain.handle(
    'window:confirmCloseAllowed',
    (_event, allowClose: boolean): void => {
      onConfirmCloseAllowed(Boolean(allowClose));
    }
  );

  ipcMain.handle(
    'asset:saveImage',
    async (_event, params: SaveImageParams): Promise<SaveImageResult> =>
      await saveImageAssetToDisk(params)
  );

  ipcMain.handle(
    'asset:pickAndSaveImage',
    async (_event, params: PickImageParams): Promise<SaveImageResult> => {
      const win = getMainWindow();
      if (!win || win.isDestroyed()) {
        return { success: false, canceled: true };
      }
      const picked = await dialog.showOpenDialog(win, {
        title: '选择要插入的图片',
        properties: ['openFile'],
        filters: [
          {
            name: '图片文件',
            extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp']
          }
        ]
      });
      if (picked.canceled || picked.filePaths.length === 0) {
        return { success: false, canceled: true };
      }
      return await copyLocalImageToAssets(
        picked.filePaths[0],
        params.currentFilePath,
        params.rootFolderPath
      );
    }
  );

  ipcMain.handle(
    'asset:readDataUrl',
    async (_event, params: ReadAssetParams): Promise<string | null> =>
      await readLocalAssetAsDataUrl(params)
  );

  ipcMain.handle(
    'export:popupMenu',
    (): void => {
      const win = getMainWindow();
      if (win && !win.isDestroyed()) {
        popupNativeExportMenu(win);
      }
    }
  );

  ipcMain.handle(
    'tab:popupContextMenu',
    (_event, payload: TabContextMenuPayload): void => {
      const win = getMainWindow();
      if (win && !win.isDestroyed()) {
        popupNativeTabContextMenu(win, payload);
      }
    }
  );

  ipcMain.handle(
    'folder:searchText',
    async (_event, params: WorkspaceSearchParams): Promise<WorkspaceSearchHit[]> =>
      await searchMarkdownWorkspace(
        params.rootPath,
        params.query,
        Boolean(params.caseSensitive)
      )
  );

  ipcMain.handle(
    'export:html',
    async (_event, params: ExportDocumentParams): Promise<ExportResult> => {
      const win = getMainWindow();
      if (!win || win.isDestroyed()) {
        return { success: false, canceled: true };
      }
      const baseName = params.defaultName.replace(/\.(md|markdown)$/i, '') || 'Markflow导出';
      const saveResult = await dialog.showSaveDialog(win, {
        title: '导出为独立 HTML',
        defaultPath: `${baseName}.html`,
        filters: [{ name: 'HTML 文档', extensions: ['html'] }]
      });
      if (saveResult.canceled || !saveResult.filePath) {
        return { success: false, canceled: true };
      }
      try {
        await fs.writeFile(saveResult.filePath, params.htmlContent, 'utf-8');
        return { success: true, outputPath: saveResult.filePath };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : '写入 HTML 失败'
        };
      }
    }
  );

  ipcMain.handle(
    'export:pdf',
    async (_event, params: ExportDocumentParams): Promise<ExportResult> => {
      const win = getMainWindow();
      if (!win || win.isDestroyed()) {
        return { success: false, canceled: true };
      }
      const baseName = params.defaultName.replace(/\.(md|markdown)$/i, '') || 'Markflow导出';
      const saveResult = await dialog.showSaveDialog(win, {
        title: '导出为 PDF 文档',
        defaultPath: `${baseName}.pdf`,
        filters: [{ name: 'PDF 文档', extensions: ['pdf'] }]
      });
      if (saveResult.canceled || !saveResult.filePath) {
        return { success: false, canceled: true };
      }

      const tempHtmlPath = path.join(
        os.tmpdir(),
        `markflow_export_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.html`
      );
      let printWindow: BrowserWindow | null = null;
      try {
        await fs.writeFile(tempHtmlPath, params.htmlContent, 'utf-8');
        printWindow = new BrowserWindow({
          width: 960,
          height: 1200,
          show: false,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true
          }
        });
        await printWindow.loadFile(tempHtmlPath);
        const pdfBuffer = await printWindow.webContents.printToPDF({
          printBackground: true,
          pageSize: 'A4',
          margins: {
            marginType: 'default'
          }
        });
        await fs.writeFile(saveResult.filePath, pdfBuffer);
        return { success: true, outputPath: saveResult.filePath };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : '导出 PDF 失败'
        };
      } finally {
        if (printWindow && !printWindow.isDestroyed()) {
          printWindow.destroy();
        }
        try {
          await fs.unlink(tempHtmlPath);
        } catch {
          // 忽略临时文件清理异常
        }
      }
    }
  );

  ipcMain.handle(
    'file:watchActive',
    (_event, filePath: string | null): void => {
      watchActiveMarkdownFile(filePath, (payload) => {
        const win = getMainWindow();
        if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) {
          win.webContents.send('file:externalChanged', payload);
        }
      });
    }
  );

  ipcMain.handle(
    'file:confirmExternalReload',
    async (_event, fileName: string): Promise<boolean> => {
      const win = getMainWindow();
      if (!win || win.isDestroyed()) {
        return false;
      }
      const safeName = fileName || '当前文档';
      const result = await dialog.showMessageBox(win, {
        type: 'warning',
        title: '外部文件已变更',
        message: `磁盘上的“${safeName}”已被其他程序修改`,
        detail: '当前窗口存在未保存的编辑内容。是否放弃当前修改并重新加载磁盘版本？',
        buttons: ['重新加载', '保留当前编辑'],
        defaultId: 1,
        cancelId: 1,
        noLink: true
      });
      return result.response === 0;
    }
  );
};
