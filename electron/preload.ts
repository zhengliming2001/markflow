import {
  contextBridge,
  ipcRenderer,
  webUtils,
  type IpcRendererEvent
} from 'electron';
import type {
  ContextMenuPayload,
  CreateFileParams,
  CreateFolderParams,
  CustomThemeCssResult,
  ExportDocumentParams,
  ExportResult,
  ExternalFileChangedPayload,
  FileActionResult,
  FileTreeNode,
  FolderOpenResult,
  MarkflowApi,
  MenuActionPayload,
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
  UnsubscribeFn,
  UpdateStatusPayload,
  WorkspaceSearchHit,
  WorkspaceSearchParams
} from '../src/types/markflow';

/**
 * 暴露给渲染进程的受控桌面端安全桥接对象
 */
const markflowApi: MarkflowApi = {
  getPlatform: (): Promise<PlatformType> => ipcRenderer.invoke('app:getPlatform'),

  getAppVersion: (): Promise<string> => ipcRenderer.invoke('app:getVersion'),

  checkForUpdates: (isManual = true): Promise<UpdateStatusPayload> =>
    ipcRenderer.invoke('update:check', isManual),

  downloadUpdate: (): Promise<void> => ipcRenderer.invoke('update:download'),

  installUpdateNow: (): Promise<void> => ipcRenderer.invoke('update:installNow'),

  minimizeWindow: (): Promise<void> => ipcRenderer.invoke('window:minimize'),

  toggleMaximizeWindow: (): Promise<boolean> =>
    ipcRenderer.invoke('window:toggleMaximize'),

  closeWindow: (): Promise<void> => ipcRenderer.invoke('window:close'),

  isWindowMaximized: (): Promise<boolean> =>
    ipcRenderer.invoke('window:isMaximized'),

  openFileDialog: (): Promise<OpenedFilePayload | null> =>
    ipcRenderer.invoke('file:openDialog'),

  openFileByPath: (filePath: string): Promise<OpenedFilePayload | null> =>
    ipcRenderer.invoke('file:openByPath', filePath),

  saveFile: (params: SaveFileParams): Promise<FileActionResult> =>
    ipcRenderer.invoke('file:save', params),

  saveFileAs: (params: SaveFileAsParams): Promise<FileActionResult> =>
    ipcRenderer.invoke('file:saveAs', params),

  confirmUnsaved: (fileName: string): Promise<UnsavedConfirmChoice> =>
    ipcRenderer.invoke('file:confirmUnsaved', fileName),

  openFolderDialog: (): Promise<FolderOpenResult | null> =>
    ipcRenderer.invoke('folder:openDialog'),

  readFolderTree: (rootPath: string): Promise<FileTreeNode[]> =>
    ipcRenderer.invoke('folder:readTree', rootPath),

  createFile: (params: CreateFileParams): Promise<FileActionResult> =>
    ipcRenderer.invoke('fs:createFile', params),

  createFolder: (params: CreateFolderParams): Promise<FileActionResult> =>
    ipcRenderer.invoke('fs:createFolder', params),

  renamePath: (params: RenamePathParams): Promise<FileActionResult> =>
    ipcRenderer.invoke('fs:rename', params),

  trashPath: (targetPath: string): Promise<FileActionResult> =>
    ipcRenderer.invoke('fs:trash', targetPath),

  revealInExplorer: (targetPath: string): Promise<void> =>
    ipcRenderer.invoke('fs:revealInExplorer', targetPath),

  selectCustomCss: (): Promise<CustomThemeCssResult | null> =>
    ipcRenderer.invoke('theme:selectCustomCss'),

  applyCustomCss: (cssText: string | null): Promise<void> =>
    ipcRenderer.invoke('theme:applyCustomCss', cssText),

  openExternal: (url: string): Promise<void> =>
    ipcRenderer.invoke('shell:openExternal', url),

  popupContextMenu: (payload: ContextMenuPayload): Promise<void> =>
    ipcRenderer.invoke('contextMenu:popup', payload),

  confirmCloseAllowed: (allowClose: boolean): Promise<void> =>
    ipcRenderer.invoke('window:confirmCloseAllowed', allowClose),

  saveImageAsset: (params: SaveImageParams): Promise<SaveImageResult> =>
    ipcRenderer.invoke('asset:saveImage', params),

  pickAndSaveImage: (params: PickImageParams): Promise<SaveImageResult> =>
    ipcRenderer.invoke('asset:pickAndSaveImage', params),

  readAssetDataUrl: (params: ReadAssetParams): Promise<string | null> =>
    ipcRenderer.invoke('asset:readDataUrl', params),

  exportHtml: (params: ExportDocumentParams): Promise<ExportResult> =>
    ipcRenderer.invoke('export:html', params),

  exportPdf: (params: ExportDocumentParams): Promise<ExportResult> =>
    ipcRenderer.invoke('export:pdf', params),

  popupExportMenu: (): Promise<void> => ipcRenderer.invoke('export:popupMenu'),

  popupTabContextMenu: (payload: TabContextMenuPayload): Promise<void> =>
    ipcRenderer.invoke('tab:popupContextMenu', payload),

  searchWorkspaceText: (
    params: WorkspaceSearchParams
  ): Promise<WorkspaceSearchHit[]> =>
    ipcRenderer.invoke('folder:searchText', params),

  watchActiveFile: (filePath: string | null): Promise<void> =>
    ipcRenderer.invoke('file:watchActive', filePath),

  confirmExternalReload: (fileName: string): Promise<boolean> =>
    ipcRenderer.invoke('file:confirmExternalReload', fileName),

  onExternalFileChanged: (
    callback: (payload: ExternalFileChangedPayload) => void
  ): UnsubscribeFn => {
    const listener = (
      _event: IpcRendererEvent,
      payload: ExternalFileChangedPayload
    ): void => {
      callback(payload);
    };
    ipcRenderer.on('file:externalChanged', listener);
    return () => {
      ipcRenderer.removeListener('file:externalChanged', listener);
    };
  },

  onMenuAction: (
    callback: (payload: MenuActionPayload) => void
  ): UnsubscribeFn => {
    const listener = (
      _event: IpcRendererEvent,
      payload: MenuActionPayload
    ): void => {
      callback(payload);
    };
    ipcRenderer.on('menu:action', listener);
    return () => {
      ipcRenderer.removeListener('menu:action', listener);
    };
  },

  onMaximizedChanged: (
    callback: (isMaximized: boolean) => void
  ): UnsubscribeFn => {
    const listener = (
      _event: IpcRendererEvent,
      isMaximized: boolean
    ): void => {
      callback(isMaximized);
    };
    ipcRenderer.on('window:maximizedChanged', listener);
    return () => {
      ipcRenderer.removeListener('window:maximizedChanged', listener);
    };
  },

  onBeforeCloseRequest: (callback: () => void): UnsubscribeFn => {
    const listener = (): void => {
      callback();
    };
    ipcRenderer.on('window:beforeCloseRequest', listener);
    return () => {
      ipcRenderer.removeListener('window:beforeCloseRequest', listener);
    };
  },

  onUpdateStatusChanged: (
    callback: (payload: UpdateStatusPayload) => void
  ): UnsubscribeFn => {
    const listener = (
      _event: IpcRendererEvent,
      payload: UpdateStatusPayload
    ): void => {
      callback(payload);
    };
    ipcRenderer.on('update:statusChanged', listener);
    return () => {
      ipcRenderer.removeListener('update:statusChanged', listener);
    };
  },

  getFilePathFromDrop: (file: File): string => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return '';
    }
  }
};

contextBridge.exposeInMainWorld('markflowApi', markflowApi);
