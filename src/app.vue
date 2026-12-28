<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { matchShortcutEvent } from './core/shortcutManager';
import type { InsertCommandId } from './core/insertTemplates';
import { useAppStore } from './stores/useAppStore';
import type { OutlineItem, UnsubscribeFn } from './types/markflow';
import editorWorkspace from './components/editorWorkspace.vue';
import sideBar from './components/sideBar.vue';
import statusBar from './components/statusBar.vue';
import titleBar from './components/titleBar.vue';
import updateDialog from './components/updateDialog.vue';

/**
 * 全局应用状态与跨组件核心动作
 */
const {
  platform,
  themeMode,
  baseThemeBeforeCustom,
  typographyPrefs,
  editorMode,
  initializeApp,
  newDocument,
  openFileDialog,
  openFileByPath,
  openFolderDialog,
  saveCurrentFile,
  saveAsCurrentFile,
  toggleSidebar,
  toggleEditorMode,
  openSearchBar,
  undo,
  redo,
  toggleFocusMode,
  toggleTypewriterMode,
  setStatusNotice
} = useAppStore();

/**
 * 主编辑工作区组件实例引用
 */
const editorWorkspaceRef = ref<InstanceType<typeof editorWorkspace> | null>(null);

/**
 * 当前是否处于文件拖入悬停反馈态
 */
const isDragOver = ref<boolean>(false);

/**
 * 嵌套子元素拖拽进出计数，防止子级触发 dragleave 闪烁
 */
let dragEnterDepth = 0;

/**
 * 全局初始化返回的事件清理函数
 */
let cleanupAppStore: UnsubscribeFn | null = null;

/**
 * 根容器动态类名集合（包含平台类、主题回退类、编辑模式类与拖拽状态）
 */
const rootShellClasses = computed(() => {
  const themeClasses =
    themeMode.value === 'custom'
      ? [`theme_${baseThemeBeforeCustom.value}`, 'theme_custom']
      : [`theme_${themeMode.value}`];

  return [
    `platform_${platform.value}`,
    `mode_${editorMode.value}`,
    `typo_font_${typographyPrefs.value.fontSize}`,
    `typo_lh_${typographyPrefs.value.lineHeight}`,
    `typo_width_${typographyPrefs.value.paperWidth}`,
    `typo_family_${typographyPrefs.value.fontFamily}`,
    ...themeClasses,
    { is_drag_over: isDragOver.value }
  ];
});

/**
 * 判断拖拽事件是否携带本地文件
 * @param event 原生拖拽事件
 * @returns 是否为文件拖拽
 */
const isFileDragEvent = (event: DragEvent): boolean => {
  const types = event.dataTransfer?.types;
  if (!types) {
    return false;
  }
  return Array.from(types).includes('Files');
};

/**
 * 全局键盘快捷键拦截与动作分发
 * @param event 全局键盘按下事件
 */
const handleGlobalKeyDown = (event: KeyboardEvent): void => {
  const action = matchShortcutEvent(event, platform.value);
  if (!action) {
    return;
  }

  const isNativeInputFocused = event.target instanceof HTMLInputElement;
  if (
    isNativeInputFocused &&
    (action === 'undo' ||
      action === 'redo' ||
      action === 'formatBold' ||
      action === 'formatItalic' ||
      action === 'formatLink' ||
      action === 'formatInlineCode' ||
      action.startsWith('heading'))
  ) {
    return;
  }

  event.preventDefault();

  switch (action) {
    case 'newFile':
      void newDocument();
      break;
    case 'openFile':
      void openFileDialog();
      break;
    case 'openFolder':
      void openFolderDialog();
      break;
    case 'saveFile':
      void saveCurrentFile();
      break;
    case 'saveFileAs':
      void saveAsCurrentFile();
      break;
    case 'toggleSidebar':
      toggleSidebar();
      break;
    case 'toggleEditorMode':
      toggleEditorMode();
      break;
    case 'findInPage':
      openSearchBar();
      editorWorkspaceRef.value?.focusSearchBar();
      break;
    case 'findAndReplace':
      openSearchBar(undefined, true);
      editorWorkspaceRef.value?.focusSearchBar();
      break;
    case 'exportHtml':
      editorWorkspaceRef.value?.executeEditorCommand('exportHtml');
      break;
    case 'exportPdf':
      editorWorkspaceRef.value?.executeEditorCommand('exportPdf');
      break;
    case 'undo':
      undo();
      break;
    case 'redo':
      redo();
      break;
    case 'toggleFocusMode':
      toggleFocusMode();
      break;
    case 'toggleTypewriterMode':
      toggleTypewriterMode();
      break;
    case 'formatBold':
    case 'formatItalic':
    case 'formatLink':
    case 'formatInlineCode':
    case 'heading1':
    case 'heading2':
    case 'heading3':
    case 'heading4':
    case 'heading5':
    case 'heading6':
      editorWorkspaceRef.value?.executeEditorCommand(action);
      break;
    default:
      break;
  }
};

/**
 * 响应文件拖入窗口，激活高亮遮罩
 * @param event 拖拽进入事件
 */
const handleWindowDragEnter = (event: DragEvent): void => {
  if (!isFileDragEvent(event)) {
    return;
  }
  event.preventDefault();
  dragEnterDepth += 1;
  isDragOver.value = true;
};

/**
 * 阻止默认拖拽打开页面行为，保持复制放置态
 * @param event 拖拽悬停事件
 */
const handleWindowDragOver = (event: DragEvent): void => {
  if (!isFileDragEvent(event)) {
    return;
  }
  event.preventDefault();
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = 'copy';
  }
  isDragOver.value = true;
};

/**
 * 拖拽离开窗口时递减计数并按需关闭遮罩
 * @param event 拖拽离开事件
 */
const handleWindowDragLeave = (event: DragEvent): void => {
  if (!isFileDragEvent(event)) {
    return;
  }
  event.preventDefault();
  dragEnterDepth = Math.max(0, dragEnterDepth - 1);
  if (dragEnterDepth === 0) {
    isDragOver.value = false;
  }
};

/**
 * 接收释放的本地文件并校验扩展名后打开 Markdown 文档
 * @param event 拖拽释放事件
 */
const handleWindowDrop = (event: DragEvent): void => {
  event.preventDefault();
  dragEnterDepth = 0;
  isDragOver.value = false;

  const droppedFile = event.dataTransfer?.files?.[0];
  if (!droppedFile) {
    return;
  }

  const fallbackFile = droppedFile as File & { path?: string };
  const resolvedPath =
    window.markflowApi?.getFilePathFromDrop(droppedFile) ||
    fallbackFile.path ||
    '';
  const checkTarget = resolvedPath || droppedFile.name;

  if (/\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(checkTarget)) {
    void editorWorkspaceRef.value?.insertImageFile(droppedFile);
    return;
  }

  if (!/\.(md|markdown)$/i.test(checkTarget)) {
    setStatusNotice('仅支持拖入 .md / .markdown 文档或常见图片文件', 3200);
    return;
  }

  if (!resolvedPath) {
    setStatusNotice('无法读取该文件的本地路径', 3200);
    return;
  }

  void openFileByPath(resolvedPath);
};

/**
 * 响应侧边栏大纲点击并滚动编辑区至对应位置
 * @param item 被选中的大纲条目
 */
const handleNavigateOutline = (item: OutlineItem): void => {
  void editorWorkspaceRef.value?.scrollToOutlineItem(item);
};

/**
 * 响应标题栏快捷插入菜单选择的模板命令
 * @param commandId 快捷插入命令标识
 * @param tableRows 可选表格数据行数
 * @param tableCols 可选表格列数
 */
const handleInsertFromTitleBar = (
  commandId: InsertCommandId,
  tableRows?: number,
  tableCols?: number
): void => {
  editorWorkspaceRef.value?.insertByCommand(commandId, tableRows, tableCols);
};

onMounted(async () => {
  cleanupAppStore = await initializeApp();
  window.addEventListener('keydown', handleGlobalKeyDown);
  window.addEventListener('dragenter', handleWindowDragEnter);
  window.addEventListener('dragover', handleWindowDragOver);
  window.addEventListener('dragleave', handleWindowDragLeave);
  window.addEventListener('drop', handleWindowDrop);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleGlobalKeyDown);
  window.removeEventListener('dragenter', handleWindowDragEnter);
  window.removeEventListener('dragover', handleWindowDragOver);
  window.removeEventListener('dragleave', handleWindowDragLeave);
  window.removeEventListener('drop', handleWindowDrop);
  cleanupAppStore?.();
  cleanupAppStore = null;
});
</script>

<template>
  <div class="app_root_shell" :class="rootShellClasses">
    <titleBar @insert-command="handleInsertFromTitleBar" />

    <div class="workspace_body_container">
      <sideBar @navigate-outline="handleNavigateOutline" />
      <editorWorkspace ref="editorWorkspaceRef" />
    </div>

    <statusBar />

    <div class="editor_drag_overlay">
      <div class="editor_drag_card">释放以打开 Markdown 文档或自动归档插入图片</div>
    </div>

    <updateDialog />
  </div>
</template>
