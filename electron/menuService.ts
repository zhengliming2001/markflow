import {
  Menu,
  app,
  type BrowserWindow,
  type MenuItemConstructorOptions
} from 'electron';
import type {
  ContextMenuPayload,
  MenuActionPayload,
  TabContextMenuPayload
} from '../src/types/markflow';

/**
 * 向渲染进程派发菜单命令事件
 * @param mainWindow 目标主窗口
 * @param payload 菜单动作负载
 */
const emitMenuAction = (
  mainWindow: BrowserWindow,
  payload: MenuActionPayload
): void => {
  if (mainWindow.isDestroyed() || mainWindow.webContents.isDestroyed()) {
    return;
  }
  mainWindow.webContents.send('menu:action', payload);
};

/**
 * 构建并设置受控的应用级菜单，屏蔽 Chromium 默认 Ctrl+Shift+C 与 Ctrl/Cmd+N/O/S/F/R/W 拦截
 * @param getMainWindow 获取当前主窗口实例的访问器
 * @returns 构建完成的 Electron Menu 实例
 */
export const buildApplicationMenu = (
  getMainWindow: () => BrowserWindow | null
): Menu => {
  const isMac = process.platform === 'darwin';
  const template: MenuItemConstructorOptions[] = [];

  if (isMac) {
    template.push({
      label: app.name,
      submenu: [
        { role: 'about', label: '关于 Markflow' },
        { type: 'separator' },
        { role: 'hide', label: '隐藏 Markflow' },
        { role: 'hideOthers', label: '隐藏其他' },
        { role: 'unhide', label: '全部显示' },
        { type: 'separator' },
        { role: 'quit', label: '退出 Markflow' }
      ]
    });
  }

  template.push({
    label: '文件',
    submenu: [
      {
        label: '新建文档',
        click: () => {
          const win = getMainWindow();
          if (win && !win.isDestroyed()) {
            emitMenuAction(win, { action: 'newFile' });
          }
        }
      },
      {
        label: '打开文档...',
        click: () => {
          const win = getMainWindow();
          if (win && !win.isDestroyed()) {
            emitMenuAction(win, { action: 'openFile' });
          }
        }
      },
      {
        label: '打开文件夹...',
        click: () => {
          const win = getMainWindow();
          if (win && !win.isDestroyed()) {
            emitMenuAction(win, { action: 'openFolder' });
          }
        }
      },
      { type: 'separator' },
      {
        label: '保存',
        click: () => {
          const win = getMainWindow();
          if (win && !win.isDestroyed()) {
            emitMenuAction(win, { action: 'saveFile' });
          }
        }
      },
      {
        label: '另存为...',
        click: () => {
          const win = getMainWindow();
          if (win && !win.isDestroyed()) {
            emitMenuAction(win, { action: 'saveFileAs' });
          }
        }
      },
      { type: 'separator' },
      {
        label: '导出为 HTML...',
        click: () => {
          const win = getMainWindow();
          if (win && !win.isDestroyed()) {
            emitMenuAction(win, { action: 'exportHtml' });
          }
        }
      },
      {
        label: '导出为 PDF...',
        click: () => {
          const win = getMainWindow();
          if (win && !win.isDestroyed()) {
            emitMenuAction(win, { action: 'exportPdf' });
          }
        }
      }
    ]
  });

  template.push({
    label: '编辑',
    submenu: [
      { role: 'cut', label: '剪切' },
      { role: 'copy', label: '复制' },
      { role: 'paste', label: '粘贴' },
      { role: 'selectAll', label: '全选' }
    ]
  });

  template.push({
    label: '帮助',
    submenu: [
      {
        label: '检查更新...',
        click: () => {
          const win = getMainWindow();
          if (win && !win.isDestroyed()) {
            emitMenuAction(win, { action: 'checkForUpdates' });
          }
        }
      }
    ]
  });

  if (!app.isPackaged) {
    template.push({
      label: '开发调试',
      submenu: [
        {
          label: '切换开发者工具',
          accelerator: 'F12',
          click: () => {
            const win = getMainWindow();
            if (win && !win.isDestroyed()) {
              win.webContents.toggleDevTools();
            }
          }
        }
      ]
    });
  }

  return Menu.buildFromTemplate(template);
};

/**
 * 构建编辑区原生右键上下文菜单模板
 * @param mainWindow 当前主窗口
 * @param payload 菜单上下文参数
 * @returns 菜单项配置数组
 */
const buildEditorContextMenuTemplate = (
  mainWindow: BrowserWindow,
  payload: ContextMenuPayload
): MenuItemConstructorOptions[] => {
  const hasSelection = Boolean(payload.hasSelection);

  return [
    {
      label: '加粗',
      click: () => emitMenuAction(mainWindow, { action: 'formatBold' })
    },
    {
      label: '斜体',
      click: () => emitMenuAction(mainWindow, { action: 'formatItalic' })
    },
    {
      label: '行内代码',
      click: () => emitMenuAction(mainWindow, { action: 'formatInlineCode' })
    },
    {
      label: '插入链接',
      click: () => emitMenuAction(mainWindow, { action: 'formatLink' })
    },
    { type: 'separator' },
    {
      label: '插入表格',
      click: () => emitMenuAction(mainWindow, { action: 'insertTable' })
    },
    {
      label: '插入图片...',
      click: () => emitMenuAction(mainWindow, { action: 'insertImage' })
    },
    {
      label: '插入数学公式块',
      click: () => emitMenuAction(mainWindow, { action: 'insertMathBlock' })
    },
    {
      label: '插入流程图',
      click: () => emitMenuAction(mainWindow, { action: 'insertMermaidBlock' })
    },
    { type: 'separator' },
    {
      label: '剪切',
      role: 'cut',
      enabled: hasSelection
    },
    {
      label: '复制',
      role: 'copy',
      enabled: hasSelection
    },
    {
      label: '粘贴',
      role: 'paste'
    },
    {
      label: '全选',
      role: 'selectAll'
    },
    { type: 'separator' },
    {
      label: payload.mode === 'source' ? '切换为实时预览模式' : '切换为源码模式',
      click: () => emitMenuAction(mainWindow, { action: 'toggleEditorMode' })
    },
    {
      label: '聚焦模式',
      type: 'checkbox',
      checked: Boolean(payload.isFocusMode),
      click: () => emitMenuAction(mainWindow, { action: 'toggleFocusMode' })
    },
    {
      label: '打字机模式',
      type: 'checkbox',
      checked: Boolean(payload.isTypewriterMode),
      click: () => emitMenuAction(mainWindow, { action: 'toggleTypewriterMode' })
    },
    { type: 'separator' },
    {
      label: '页内查找',
      click: () => emitMenuAction(mainWindow, { action: 'findInPage' })
    },
    {
      label: '查找与替换',
      click: () => emitMenuAction(mainWindow, { action: 'findAndReplace' })
    },
    { type: 'separator' },
    {
      label: '导出为 HTML...',
      click: () => emitMenuAction(mainWindow, { action: 'exportHtml' })
    },
    {
      label: '导出为 PDF...',
      click: () => emitMenuAction(mainWindow, { action: 'exportPdf' })
    }
  ];
};

/**
 * 构建文件树原生右键上下文菜单模板
 * @param mainWindow 当前主窗口
 * @param payload 菜单上下文参数
 * @returns 菜单项配置数组
 */
const buildFileTreeContextMenuTemplate = (
  mainWindow: BrowserWindow,
  payload: ContextMenuPayload
): MenuItemConstructorOptions[] => {
  const items: MenuItemConstructorOptions[] = [];
  const targetPath = payload.filePath;

  if (payload.isDirectory && targetPath) {
    items.push(
      {
        label: '新建 Markdown 文件',
        click: () =>
          emitMenuAction(mainWindow, {
            action: 'treeCreateFile',
            targetPath
          })
      },
      {
        label: '新建文件夹',
        click: () =>
          emitMenuAction(mainWindow, {
            action: 'treeCreateFolder',
            targetPath
          })
      },
      { type: 'separator' }
    );
  }

  if (targetPath) {
    items.push(
      {
        label: '重命名',
        click: () =>
          emitMenuAction(mainWindow, {
            action: 'treeRename',
            targetPath
          })
      },
      {
        label:
          process.platform === 'darwin'
            ? '在访达中显示'
            : '在文件资源管理器中显示',
        click: () =>
          emitMenuAction(mainWindow, {
            action: 'treeReveal',
            targetPath
          })
      },
      { type: 'separator' },
      {
        label: '移入回收站',
        click: () =>
          emitMenuAction(mainWindow, {
            action: 'treeTrash',
            targetPath
          })
      }
    );
  }

  return items;
};

/**
 * 在主窗口光标处弹出原生 Electron 上下文菜单
 * @param mainWindow 当前主窗口
 * @param payload 右键菜单触发上下文
 */
export const popupNativeContextMenu = (
  mainWindow: BrowserWindow,
  payload: ContextMenuPayload
): void => {
  if (mainWindow.isDestroyed()) {
    return;
  }

  const template =
    payload.target === 'fileTree'
      ? buildFileTreeContextMenuTemplate(mainWindow, payload)
      : buildEditorContextMenuTemplate(mainWindow, payload);

  if (template.length === 0) {
    return;
  }

  const menu = Menu.buildFromTemplate(template);
  menu.popup({ window: mainWindow });
};

/**
 * 弹出原生导出格式选择菜单（导出 HTML / 导出 PDF）
 * @param mainWindow 当前主窗口
 */
export const popupNativeExportMenu = (mainWindow: BrowserWindow): void => {
  if (mainWindow.isDestroyed()) {
    return;
  }
  const menu = Menu.buildFromTemplate([
    {
      label: '导出为独立 HTML...',
      click: () => emitMenuAction(mainWindow, { action: 'exportHtml' })
    },
    {
      label: '导出为 PDF 文档...',
      click: () => emitMenuAction(mainWindow, { action: 'exportPdf' })
    }
  ]);
  menu.popup({ window: mainWindow });
};

/**
 * 弹出多文档标签页原生右键菜单（关闭 / 关闭其他 / 关闭右侧 / 关闭全部 / 定位文件）
 * @param mainWindow 当前主窗口
 * @param payload 标签上下文信息
 */
export const popupNativeTabContextMenu = (
  mainWindow: BrowserWindow,
  payload: TabContextMenuPayload
): void => {
  if (mainWindow.isDestroyed()) {
    return;
  }
  const template: MenuItemConstructorOptions[] = [
    {
      label: '关闭标签',
      click: () =>
        emitMenuAction(mainWindow, {
          action: 'tabClose',
          targetPath: payload.tabId
        })
    },
    {
      label: '关闭其他标签',
      enabled: payload.tabCount > 1,
      click: () =>
        emitMenuAction(mainWindow, {
          action: 'tabCloseOthers',
          targetPath: payload.tabId
        })
    },
    {
      label: '关闭右侧标签',
      enabled: payload.hasRightTabs,
      click: () =>
        emitMenuAction(mainWindow, {
          action: 'tabCloseRight',
          targetPath: payload.tabId
        })
    },
    {
      label: '关闭全部标签',
      click: () =>
        emitMenuAction(mainWindow, {
          action: 'tabCloseAll'
        })
    }
  ];

  if (payload.filePath) {
    template.push(
      { type: 'separator' },
      {
        label:
          process.platform === 'darwin'
            ? '在访达中显示'
            : '在文件资源管理器中显示',
        click: () =>
          emitMenuAction(mainWindow, {
            action: 'treeReveal',
            targetPath: payload.filePath ?? undefined
          })
      }
    );
  }

  const menu = Menu.buildFromTemplate(template);
  menu.popup({ window: mainWindow });
};
