import { computed, ref } from 'vue';
import type {
  BuiltinThemeId,
  DocumentHistoryEntry,
  DocumentStats,
  DocumentTab,
  EditorMode,
  ExternalFileChangedPayload,
  FileTreeNode,
  MarkdownBlock,
  MarkdownDocument,
  MenuActionPayload,
  OpenedFilePayload,
  OutlineItem,
  PlatformType,
  SidebarTab,
  ThemeMode,
  TreeInlineEditState,
  TypographyPrefs,
  UnsubscribeFn,
  UpdateStatusPayload
} from '../types/markflow';
import { BUILTIN_THEME_MAP, isBuiltinThemeId } from '../core/themeRegistry';
import {
  parseMarkdownToDocument,
  serializeBlockToMarkdown,
  serializeDocumentToMarkdown
} from '../core/markdownParser';
import {
  convertBlockToHeading,
  toggleTaskItemAt
} from '../core/markdownFormatter';
import {
  extractOutlineFromBlocks,
  extractOutlineFromMarkdown
} from '../core/outlineExtractor';
import { computeDocumentStats } from '../core/documentStats';

/** 页内查找与替换状态结构 */
export interface SearchState {
  /** 查找栏是否展开 */
  isOpen: boolean;
  /** 替换输入框是否展开 */
  isReplaceOpen: boolean;
  /** 当前查找关键词 */
  query: string;
  /** 当前替换目标文本 */
  replaceText: string;
  /** 是否区分大小写 */
  caseSensitive: boolean;
  /** 当前高亮匹配索引（0-based） */
  currentIndex: number;
  /** 总匹配次数 */
  totalMatches: number;
}

/** 编辑器级菜单命令回调签名 */
export type EditorCommandHandler = (action: string) => void;

/** 历史栈最大容量，避免长会话内存无限增长 */
const MAX_HISTORY_ENTRIES = 200;

/** 连续输入历史合并防抖时长（毫秒） */
const HISTORY_DEBOUNCE_MS = 400;

/** 默认状态提示自动消退时长（毫秒） */
const DEFAULT_NOTICE_DURATION_MS = 2600;

/** 自动保存防抖延迟时长（毫秒） */
const AUTO_SAVE_DEBOUNCE_MS = 2000;

/** 初始欢迎与排版展示文档 */
const DEFAULT_WELCOME_MARKDOWN = `# Markflow — 安静而专注的类纸写作空间

欢迎使用 **Markflow**。这是一份内置的初始演示文档，你可以在左侧切换目录或大纲，也可以直接点击任意段落体验 *所见即所得* 的实时排版编辑。

> 好的写作工具应当像一张温暖的纸：退居幕后，让文字与思考自然浮现。

## 核心交互一览

- [x] 支持 Paper 浅色与 Ink 深色双主题一键切换
- [x] 支持实时预览与源码模式双向无损切换（\`Ctrl/Cmd + /\`）
- [x] 支持代码语法高亮、数学公式、流程图与图片粘贴自动归档
- [ ] 点击下方任意内容，或按下 \`Ctrl/Cmd + F / H\` 体验查找与替换

### 代码语法高亮

\`\`\`typescript
const greetWriter = (name: string): string => {
  const hour = new Date().getHours();
  // 根据时段输出柔和问候
  return \`你好，\${name}（\${hour}:00）。祝今天写作顺利。\`;
};
\`\`\`

### 数学公式与流程图

行内公式示例：当质量为 $m$ 时，质能关系满足 $E = mc^2$。

$$
f(x) = \\int_{-\\infty}^{\\infty} e^{-x^2} \\, dx = \\sqrt{\\pi}
$$

\`\`\`mermaid
flowchart LR
  A["灵感记录"] --> B["实时排版"]
  B --> C["图表与公式"]
  C --> D["导出文档"]
\`\`\`

### 排版与快捷键

| 功能模块 | 快捷键（Win / Mac） | 说明 |
| :--- | :---: | ---: |
| 切换侧边栏 | \`Ctrl/Cmd + Shift + L\` | 文件树与大纲双面板 |
| 切换视图模式 | \`Ctrl/Cmd + /\` | 实时预览 / 源码互转 |
| 查找与替换 | \`Ctrl/Cmd + F / H\` | 高亮定位与批量替换 |
| 导出文档 | 标题栏「导出」 | 生成独立 HTML / PDF |

---

祝你在这里记录清晰而深邃的文字。
`;

/**
 * 构建空文档模型对象
 * @returns 初始化的 MarkdownDocument 结构
 */
const createEmptyDocument = (): MarkdownDocument => ({
  lineEnding: '\n',
  leadingBlank: '',
  trailingBlank: '',
  blocks: []
});

/**
 * 从路径中提取末尾文件或目录名称（兼容 Windows 与 POSIX 分隔符）
 * @param targetPath 文件或目录路径
 * @returns 末尾名称
 */
const getPathBaseName = (targetPath: string): string => {
  const normalized = targetPath.replace(/[\\/]+$/, '');
  const lastSlash = Math.max(normalized.lastIndexOf('/'), normalized.lastIndexOf('\\'));
  return lastSlash >= 0 ? normalized.slice(lastSlash + 1) : normalized;
};

/**
 * 从路径中提取父级目录路径（兼容 Windows 与 POSIX 分隔符）
 * @param targetPath 文件或目录路径
 * @returns 父目录路径
 */
const getPathParentDir = (targetPath: string): string => {
  const normalized = targetPath.replace(/[\\/]+$/, '');
  const lastSlash = Math.max(normalized.lastIndexOf('/'), normalized.lastIndexOf('\\'));
  return lastSlash > 0 ? normalized.slice(0, lastSlash) : normalized;
};

/**
 * 判断路径是否位于指定被删除节点自身或其子目录内
 * @param filePath 当前打开文件路径
 * @param deletedPath 被移入回收站的路径
 * @returns 是否受影响
 */
const isPathInsideTarget = (filePath: string, deletedPath: string): boolean => {
  const normalize = (value: string): string =>
    value.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  const normalizedFile = normalize(filePath);
  const normalizedTarget = normalize(deletedPath);
  return (
    normalizedFile === normalizedTarget ||
    normalizedFile.startsWith(`${normalizedTarget}/`)
  );
};

/**
 * 将路径中已重命名的父目录或自身前缀替换为新路径，精确匹配路径分隔符边界
 * @param filePath 当前文件完整路径
 * @param oldPrefix 原文件或目录路径
 * @param newPrefix 重命名后的新路径
 * @returns 更新后的完整路径
 */
const replacePathPrefix = (
  filePath: string,
  oldPrefix: string,
  newPrefix: string
): string => {
  const cleanOld = oldPrefix.replace(/[\\/]+$/, '');
  const cleanNew = newPrefix.replace(/[\\/]+$/, '');
  const remainder = filePath.slice(cleanOld.length);
  if (remainder.length === 0) {
    return cleanNew;
  }
  if (remainder.startsWith('/') || remainder.startsWith('\\')) {
    return `${cleanNew}${remainder}`;
  }
  return filePath;
};

/**
 * 在块序列重建后解析应恢复的激活块 ID，若原 ID 不可用则按原索引就近回退
 * @param parsedBlocks 新解析得到的块数组
 * @param prevBlocks 重建前的块数组
 * @param preferredBlockId 优先恢复的目标块 ID
 * @returns 最合适的激活块 ID 或 null
 */
const resolveRestoredActiveBlockId = (
  parsedBlocks: MarkdownBlock[],
  prevBlocks: MarkdownBlock[],
  preferredBlockId: string | null
): string | null => {
  if (parsedBlocks.length === 0) {
    return null;
  }
  if (
    preferredBlockId &&
    parsedBlocks.some((item) => item.id === preferredBlockId)
  ) {
    return preferredBlockId;
  }
  const prevIndex = preferredBlockId
    ? prevBlocks.findIndex((item) => item.id === preferredBlockId)
    : -1;
  if (prevIndex >= 0) {
    const clampedIndex = Math.min(prevIndex, parsedBlocks.length - 1);
    return parsedBlocks[clampedIndex].id;
  }
  return parsedBlocks[0].id;
};

/**
 * 获取安全的桌面桥接接口引用（兼容非 Electron 单测环境）
 * @returns MarkflowApi 或 null
 */
const getBridgeApi = () => {
  if (typeof window === 'undefined' || !window.markflowApi) {
    return null;
  }
  return window.markflowApi;
};

/* ==================== 全局响应式状态单例 ==================== */

/** 当前打开文件的磁盘完整路径 */
const currentFilePath = ref<string | null>(null);

/** 当前文档展示名称 */
const currentFileName = ref<string>('未命名文档.md');

/** 当前文档完整源码文本 */
const rawContent = ref<string>('');

/** 最近一次已保存或刚加载的文本基线，用于精确判定未保存状态 */
const savedContent = ref<string>('');

/** 文档是否包含未保存修改 */
const isDirty = computed<boolean>(() => rawContent.value !== savedContent.value);

/** 全部已打开的文档标签页集合 */
const tabs = ref<DocumentTab[]>([]);

/** 当前激活的文档标签页 ID（null 表示空文档状态） */
const activeTabId = ref<string | null>(null);

/** 当前是否存在正在打开的文档 */
const hasActiveDocument = computed<boolean>(
  () => activeTabId.value !== null && tabs.value.some((tab) => tab.id === activeTabId.value)
);

/** 自增标签页 ID 计数器 */
let nextTabSequence = 0;

/**
 * 生成运行时唯一的文档标签页标识
 * @returns 标签页 ID
 */
const createTabId = (): string => {
  nextTabSequence += 1;
  return `mf_tab_${nextTabSequence}`;
};

/**
 * 生成不与当前打开标签重名的新建未命名文档名
 * @returns 例如 `未命名文档.md` 或 `未命名文档 2.md`
 */
const createUntitledFileName = (): string => {
  const existingNames = new Set(tabs.value.map((tab) => tab.fileName));
  if (!existingNames.has('未命名文档.md')) {
    return '未命名文档.md';
  }
  let idx = 2;
  while (existingNames.has(`未命名文档 ${idx}.md`)) {
    idx += 1;
  }
  return `未命名文档 ${idx}.md`;
};

/**
 * 归一化路径用于跨平台比较（忽略分隔符差异与大小写）
 * @param targetPath 待比较路径
 * @returns 归一化路径字符串
 */
const normalizeComparePath = (targetPath: string): string =>
  targetPath.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();

/**
 * 判断指定标签页是否存在未保存改动（当前激活标签实时取编辑器响应式状态）
 * @param tab 目标标签页
 * @returns 是否未保存
 */
const isTabDirty = (tab: DocumentTab): boolean => {
  if (tab.id === activeTabId.value) {
    return isDirty.value;
  }
  return tab.rawContent !== tab.savedContent;
};

/**
 * 将当前编辑器全部活跃状态写回当前激活的标签对象中
 */
const syncEditorStateToActiveTab = (): void => {
  if (!activeTabId.value) {
    return;
  }
  const activeTab = tabs.value.find((tab) => tab.id === activeTabId.value);
  if (!activeTab) {
    return;
  }
  activeTab.filePath = currentFilePath.value;
  activeTab.fileName = currentFileName.value;
  activeTab.rawContent = rawContent.value;
  activeTab.savedContent = savedContent.value;
  activeTab.editorMode = editorMode.value;
  activeTab.activeBlockId = activeBlockId.value;
  activeTab.undoStack = [...undoStack.value];
  activeTab.redoStack = [...redoStack.value];
};

/**
 * 将编辑器全部状态清空至“空文档状态”（无任何打开标签页）
 */
const enterEmptyDocumentState = (): void => {
  clearAutoSaveTimer();
  resetHistoryStacks();
  activeTabId.value = null;
  currentFilePath.value = null;
  currentFileName.value = 'Markflow';
  documentModel.value = createEmptyDocument();
  rawContent.value = '';
  savedContent.value = '';
  activeBlockId.value = null;
  activeOutlineId.value = null;
  outlineItems.value = [];
  stats.value = {
    wordCount: 0,
    charCountNoSpaces: 0,
    charCountWithSpaces: 0,
    readingMinutes: 0
  };
  if (noticeClearTimer !== null) {
    clearTimeout(noticeClearTimer);
    noticeClearTimer = null;
  }
  statusNotice.value = '';
  syncFileWatcher(null);
};

/**
 * 激活并切换至指定标签页，完整恢复该标签的文档、视图模式与历史栈
 * @param tabId 目标标签页 ID
 */
const activateTab = (tabId: string): void => {
  if (tabId === activeTabId.value) {
    return;
  }
  const targetTab = tabs.value.find((tab) => tab.id === tabId);
  if (!targetTab) {
    return;
  }

  flushPendingHistory();
  syncEditorStateToActiveTab();
  clearAutoSaveTimer();

  const parsed = parseMarkdownToDocument(targetTab.rawContent);
  activeTabId.value = targetTab.id;
  currentFilePath.value = targetTab.filePath;
  currentFileName.value = targetTab.fileName;
  rawContent.value = targetTab.rawContent;
  savedContent.value = targetTab.savedContent;
  editorMode.value = targetTab.editorMode;
  documentModel.value = parsed;
  activeBlockId.value = resolveRestoredActiveBlockId(
    parsed.blocks,
    [],
    targetTab.activeBlockId
  );
  activeOutlineId.value = null;
  undoStack.value = [...targetTab.undoStack];
  redoStack.value = [...targetTab.redoStack];
  syncOutlineAndStats(editorMode.value === 'source');
  syncFileWatcher(targetTab.filePath);
  persistOpenTabsState();
};

/** 当前文档的无损块级模型 */
const documentModel = ref<MarkdownDocument>(createEmptyDocument());

/** 当前文档块序列 */
const blocks = computed<MarkdownBlock[]>(() => documentModel.value.blocks);

/** 实时同步的文档大纲列表 */
const outlineItems = ref<OutlineItem[]>([]);

/** 实时同步的文档字数与阅读时长统计 */
const stats = ref<DocumentStats>({
  wordCount: 0,
  charCountNoSpaces: 0,
  charCountWithSpaces: 0,
  readingMinutes: 0
});

/** 当前编辑视图模式 */
const editorMode = ref<EditorMode>('wysiwyg');

/** 当前处于聚焦/编辑态的块 ID */
const activeBlockId = ref<string | null>(null);

/** 当前高亮的大纲项 ID */
const activeOutlineId = ref<string | null>(null);

/** 默认 GitHub Releases 发布页兜底地址 */
const DEFAULT_UPDATE_RELEASE_URL =
  'https://github.com/zhengliming2001/markflow/releases';

/** 当前运行的应用版本号 */
const appVersion = ref<string>('0.1.0');

/** 当前自动更新状态负载 */
const updateStatus = ref<UpdateStatusPayload>({
  phase: 'idle',
  currentVersion: '0.1.0',
  releasePageUrl: DEFAULT_UPDATE_RELEASE_URL
});

/** 更新提示弹窗是否处于打开状态 */
const isUpdateDialogOpen = ref<boolean>(false);

/** 运行平台标识 */
const platform = ref<PlatformType>('win32');

/** 窗口当前是否处于最大化状态 */
const isMaximized = ref<boolean>(false);

/** 当前界面主题模式 */
const themeMode = ref<ThemeMode>('paper');

/** 启用自定义主题前的基础回退主题 */
const baseThemeBeforeCustom = ref<BuiltinThemeId>('paper');

/** 持久化主题偏好使用的本地存储键 */
const THEME_STORAGE_KEY = 'markflow_builtin_theme';

/** 持久化排版偏好使用的本地存储键 */
const TYPO_STORAGE_KEY = 'markflow_typography_prefs';

/** 持久化最近工作区文件夹列表键 */
const RECENT_FOLDERS_STORAGE_KEY = 'markflow_recent_folders';

/** 持久化上次打开工作区路径键 */
const LAST_FOLDER_STORAGE_KEY = 'markflow_last_folder';

/** 持久化上次打开标签页集合键 */
const OPEN_TABS_STORAGE_KEY = 'markflow_open_tabs';

/** 默认排版偏好配置 */
const DEFAULT_TYPOGRAPHY_PREFS: TypographyPrefs = {
  fontSize: 'md',
  lineHeight: 'normal',
  paperWidth: 'normal',
  fontFamily: 'sans'
};

/** 排版偏好状态 */
const typographyPrefs = ref<TypographyPrefs>({ ...DEFAULT_TYPOGRAPHY_PREFS });

/** 最近打开的文件夹路径列表（最多 6 个） */
const recentFolders = ref<string[]>([]);

/**
 * 安全读取 localStorage 中的 JSON 对象
 * @param key 存储键名
 * @returns 解析后的值或 null
 */
const readStoredJson = <T>(key: string): T | null => {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};

/**
 * 安全将 JSON 值写入 localStorage
 * @param key 存储键名
 * @param value 待保存数据
 */
const writeStoredJson = (key: string, value: unknown): void => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // 忽略存储不可用场景
  }
};

/**
 * 持久化当前所有已打开的本地磁盘标签页路径与当前激活路径
 */
const persistOpenTabsState = (): void => {
  const filePaths = tabs.value
    .map((tab) => tab.filePath)
    .filter((p): p is string => Boolean(p));
  const activeTab = tabs.value.find((tab) => tab.id === activeTabId.value);
  writeStoredJson(OPEN_TABS_STORAGE_KEY, {
    filePaths,
    activeFilePath: activeTab?.filePath ?? null
  });
};

/**
 * 将文件夹路径记录至最近打开列表头部（去重并最多保留 6 条）
 * @param folderPath 工作区文件夹路径
 */
const recordRecentFolder = (folderPath: string): void => {
  if (!folderPath) {
    return;
  }
  const normalizedTarget = normalizeComparePath(folderPath);
  const next = [
    folderPath,
    ...recentFolders.value.filter((item) => normalizeComparePath(item) !== normalizedTarget)
  ].slice(0, 6);
  recentFolders.value = next;
  writeStoredJson(RECENT_FOLDERS_STORAGE_KEY, next);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LAST_FOLDER_STORAGE_KEY, folderPath);
    }
  } catch {
    // 忽略存储异常
  }
};

/**
 * 更新并持久化排版偏好设置（部分字段增量合并）
 * @param patch 待修改的排版偏好字段
 */
const updateTypographyPrefs = (patch: Partial<TypographyPrefs>): void => {
  const next: TypographyPrefs = {
    ...typographyPrefs.value,
    ...patch
  };
  typographyPrefs.value = next;
  writeStoredJson(TYPO_STORAGE_KEY, next);
};

/**
 * 重置排版偏好设置至默认档位
 */
const resetTypographyPrefs = (): void => {
  typographyPrefs.value = { ...DEFAULT_TYPOGRAPHY_PREFS };
  writeStoredJson(TYPO_STORAGE_KEY, typographyPrefs.value);
  setStatusNotice('已恢复默认排版设置');
};

/**
 * 读取本地记忆的内置主题 ID
 * @returns 已保存的合法主题 ID 或默认 paper
 */
const readStoredThemeId = (): BuiltinThemeId => {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return 'paper';
    }
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isBuiltinThemeId(stored) ? stored : 'paper';
  } catch {
    return 'paper';
  }
};

/**
 * 将用户选定的内置主题持久化至本地存储
 * @param mode 目标内置主题
 */
const persistThemeId = (mode: BuiltinThemeId): void => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(THEME_STORAGE_KEY, mode);
    }
  } catch {
    // 忽略存储不可用场景
  }
};

/** 已加载的自定义 CSS 主题文件名 */
const customThemeFileName = ref<string | null>(null);

/** 左侧边栏是否处于折叠状态 */
const isSidebarCollapsed = ref<boolean>(false);

/** 左侧边栏当前激活面板 */
const sidebarTab = ref<SidebarTab>('files');

/** 全局浮层面板互斥标识（确保同一时刻只展开一个下拉/浮层面板，绝不重叠打架） */
export type ActivePopoverId = 'none' | 'typo' | 'insert' | 'theme' | 'inlineTable';

/** 当前激活的浮层面板 ID */
const activePopover = ref<ActivePopoverId>('none');

/**
 * 切换全局唯一活跃浮层面板
 * @param target 目标浮层标识
 */
const setActivePopover = (target: ActivePopoverId): void => {
  activePopover.value = target;
};

/** 是否开启聚焦模式 */
const isFocusMode = ref<boolean>(false);

/** 是否开启打字机模式 */
const isTypewriterMode = ref<boolean>(false);

/** 是否开启自动保存（仅对已有磁盘路径文档生效） */
const isAutoSaveEnabled = ref<boolean>(false);

/** 当前打开的工作区根目录路径 */
const rootFolderPath = ref<string | null>(null);

/** 当前工作区目录树节点集合 */
const fileTree = ref<FileTreeNode[]>([]);

/** 文件树内联新建/重命名状态 */
const editingNodeState = ref<TreeInlineEditState | null>(null);

/** 底部轻量非阻塞状态提示文本 */
const statusNotice = ref<string>('');

/** 页内查找与替换状态 */
const searchState = ref<SearchState>({
  isOpen: false,
  isReplaceOpen: false,
  query: '',
  replaceText: '',
  caseSensitive: false,
  currentIndex: 0,
  totalMatches: 0
});

/** 文档级撤销历史栈 */
const undoStack = ref<DocumentHistoryEntry[]>([]);

/** 文档级重做历史栈 */
const redoStack = ref<DocumentHistoryEntry[]>([]);

/** 连续输入防抖暂存的起始快照 */
let pendingTypingBaseSnapshot: DocumentHistoryEntry | null = null;

/** 连续输入防抖定时器引用 */
let historyDebounceTimer: ReturnType<typeof setTimeout> | null = null;

/** 状态提示自动清除定时器引用 */
let noticeClearTimer: ReturnType<typeof setTimeout> | null = null;

/** 自动保存防抖定时器引用 */
let autoSaveTimer: ReturnType<typeof setTimeout> | null = null;

/** 已注册的编辑器命令处理器（用于转发格式化等菜单指令） */
let editorCommandHandler: EditorCommandHandler | null = null;

/** 标记全局应用是否已完成初始化 */
let isAppInitialized = false;

/* ==================== 内部同步与历史辅助函数 ==================== */

/**
 * 同步更新文档大纲与字数/阅读时长统计
 * @param sourceMode 是否以纯源码模式文本计算大纲
 */
const syncOutlineAndStats = (sourceMode: boolean): void => {
  outlineItems.value = sourceMode
    ? extractOutlineFromMarkdown(rawContent.value)
    : extractOutlineFromBlocks(documentModel.value.blocks);
  stats.value = computeDocumentStats(rawContent.value);
};

/**
 * 捕获当前文档状态快照
 * @param cursorOffset 可选光标偏移量
 * @returns 文档历史快照条目
 */
const captureSnapshot = (cursorOffset = 0): DocumentHistoryEntry => ({
  rawContent: rawContent.value,
  activeBlockId: activeBlockId.value,
  cursorOffset
});

/**
 * 向撤销栈压入一条历史记录并控制栈上限
 * @param entry 待压入的历史快照
 */
const pushHistoryEntry = (entry: DocumentHistoryEntry): void => {
  const stack = undoStack.value;
  const lastEntry = stack[stack.length - 1];
  if (lastEntry && lastEntry.rawContent === entry.rawContent) {
    return;
  }
  const nextStack = [...stack, entry];
  if (nextStack.length > MAX_HISTORY_ENTRIES) {
    nextStack.shift();
  }
  undoStack.value = nextStack;
};

/**
 * 立即冲刷待合并的防抖输入历史快照
 */
const flushPendingHistory = (): void => {
  if (historyDebounceTimer !== null) {
    clearTimeout(historyDebounceTimer);
    historyDebounceTimer = null;
  }
  if (pendingTypingBaseSnapshot !== null) {
    pushHistoryEntry(pendingTypingBaseSnapshot);
    pendingTypingBaseSnapshot = null;
  }
};

/**
 * 清空全部撤销/重做历史与防抖暂存
 */
const resetHistoryStacks = (): void => {
  if (historyDebounceTimer !== null) {
    clearTimeout(historyDebounceTimer);
    historyDebounceTimer = null;
  }
  pendingTypingBaseSnapshot = null;
  undoStack.value = [];
  redoStack.value = [];
};

/**
 * 记录连续文本编辑的历史防抖起点
 */
const scheduleDebouncedHistory = (): void => {
  if (pendingTypingBaseSnapshot === null) {
    pendingTypingBaseSnapshot = captureSnapshot();
  }
  redoStack.value = [];
  if (historyDebounceTimer !== null) {
    clearTimeout(historyDebounceTimer);
  }
  historyDebounceTimer = setTimeout(() => {
    historyDebounceTimer = null;
    if (pendingTypingBaseSnapshot !== null) {
      pushHistoryEntry(pendingTypingBaseSnapshot);
      pendingTypingBaseSnapshot = null;
    }
  }, HISTORY_DEBOUNCE_MS);
};

/**
 * 立即记录一条结构性或命令级变更历史
 * @param cursorOffset 可选光标偏移量
 */
const recordImmediateHistory = (cursorOffset = 0): void => {
  flushPendingHistory();
  pushHistoryEntry(captureSnapshot(cursorOffset));
  redoStack.value = [];
};

/**
 * 通知主进程切换对当前活动文件的外部变更监听
 * @param targetFilePath 当前文档路径
 */
const syncFileWatcher = (targetFilePath: string | null): void => {
  const api = getBridgeApi();
  if (!api) {
    return;
  }
  void api.watchActiveFile(targetFilePath);
};

/**
 * 清除待触发的自动保存定时器
 */
const clearAutoSaveTimer = (): void => {
  if (autoSaveTimer !== null) {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = null;
  }
};

/**
 * 将给定 Markdown 文本完整加载为当前活动文档
 * @param content 文档全文
 * @param filePath 文件路径（新建时为 null）
 * @param fileName 展示文件名
 */
const applyDocumentContent = (
  content: string,
  filePath: string | null,
  fileName: string
): void => {
  clearAutoSaveTimer();
  resetHistoryStacks();

  if (filePath) {
    const existingByPath = tabs.value.find(
      (tab) =>
        tab.filePath !== null &&
        normalizeComparePath(tab.filePath) === normalizeComparePath(filePath)
    );
    if (existingByPath) {
      existingByPath.rawContent = content;
      existingByPath.savedContent = content;
      existingByPath.fileName = fileName;
      existingByPath.filePath = filePath;
      existingByPath.undoStack = [];
      existingByPath.redoStack = [];
      if (activeTabId.value !== existingByPath.id) {
        activeTabId.value = existingByPath.id;
      }
      const reparsed = parseMarkdownToDocument(content);
      currentFilePath.value = filePath;
      currentFileName.value = fileName;
      documentModel.value = reparsed;
      rawContent.value = content;
      savedContent.value = content;
      activeBlockId.value = reparsed.blocks[0]?.id ?? null;
      activeOutlineId.value = null;
      syncOutlineAndStats(editorMode.value === 'source');
      syncFileWatcher(filePath);
      return;
    }
  }

  syncEditorStateToActiveTab();

  const parsed = parseMarkdownToDocument(content);
  const newTab: DocumentTab = {
    id: createTabId(),
    filePath,
    fileName,
    rawContent: content,
    savedContent: content,
    editorMode: editorMode.value,
    activeBlockId: parsed.blocks[0]?.id ?? null,
    undoStack: [],
    redoStack: []
  };

  tabs.value = [...tabs.value, newTab];
  activeTabId.value = newTab.id;
  currentFilePath.value = filePath;
  currentFileName.value = fileName;
  documentModel.value = parsed;
  rawContent.value = content;
  savedContent.value = content;
  activeBlockId.value = parsed.blocks[0]?.id ?? null;
  activeOutlineId.value = null;
  syncOutlineAndStats(editorMode.value === 'source');
  syncFileWatcher(filePath);
  persistOpenTabsState();
};

/**
 * 重新计算并同步文档块行号区间
 * @param targetBlocks 块级节点集合
 */
const updateBlockLineNumbers = (targetBlocks: MarkdownBlock[]): void => {
  let cursorLine = 0;
  for (let i = 0; i < targetBlocks.length; i += 1) {
    const block = targetBlocks[i];
    const lineCount = block.rawMarkdown.split(/\r?\n/).length;
    block.startLine = cursorLine;
    block.endLine = cursorLine + Math.max(0, lineCount - 1);
    const sepLines = block.separatorAfter.split(/\r?\n/).length - 1;
    cursorLine = block.endLine + Math.max(1, sepLines);
  }
};

/* ==================== 公开状态操作方法 ==================== */

/**
 * 设置底部非阻塞状态提示，并在指定时长后自动清除
 * @param message 提示文案
 * @param durationMs 展示毫秒数
 */
const setStatusNotice = (
  message: string,
  durationMs = DEFAULT_NOTICE_DURATION_MS
): void => {
  if (noticeClearTimer !== null) {
    clearTimeout(noticeClearTimer);
    noticeClearTimer = null;
  }
  statusNotice.value = message;
  if (message && durationMs > 0) {
    noticeClearTimer = setTimeout(() => {
      statusNotice.value = '';
      noticeClearTimer = null;
    }, durationMs);
  }
};

/**
 * 设置当前激活编辑块 ID
 * @param blockId 目标块 ID 或 null
 */
const setActiveBlock = (blockId: string | null): void => {
  activeBlockId.value = blockId;
};

/**
 * 原地更新单个文档块文本（严格保留原块对象与 blockId，避免输入焦点丢失）
 * @param blockId 目标块唯一标识
 * @param newRawMarkdown 编辑后的块级 Markdown 文本
 */
const updateBlockInPlace = (blockId: string, newRawMarkdown: string): void => {
  const blockIndex = documentModel.value.blocks.findIndex(
    (item) => item.id === blockId
  );
  if (blockIndex === -1) {
    return;
  }

  const targetBlock = documentModel.value.blocks[blockIndex];
  if (targetBlock.rawMarkdown === newRawMarkdown) {
    return;
  }

  scheduleDebouncedHistory();

  const parsedFragment = parseMarkdownToDocument(newRawMarkdown);

  if (parsedFragment.blocks.length > 1) {
    const oldBlocks = documentModel.value.blocks;
    const isLastOriginal = blockIndex === oldBlocks.length - 1;
    const expandedBlocks: MarkdownBlock[] = parsedFragment.blocks.map(
      (block, idx) => {
        const isFirstExpanded = idx === 0;
        const isLastExpanded = idx === parsedFragment.blocks.length - 1;
        const separatorAfter = isLastExpanded
          ? !isLastOriginal && !targetBlock.separatorAfter
            ? '\n\n'
            : targetBlock.separatorAfter
          : block.separatorAfter || '\n\n';
        return {
          ...block,
          id: isFirstExpanded ? blockId : block.id,
          separatorAfter
        };
      }
    );

    const nextBlocks = [
      ...oldBlocks.slice(0, blockIndex),
      ...expandedBlocks,
      ...oldBlocks.slice(blockIndex + 1)
    ];

    updateBlockLineNumbers(nextBlocks);
    documentModel.value = {
      ...documentModel.value,
      blocks: nextBlocks
    };
    rawContent.value = serializeDocumentToMarkdown(documentModel.value);
    syncOutlineAndStats(false);
    return;
  }

  const parsedFirst =
    parsedFragment.blocks.length === 1 ? parsedFragment.blocks[0] : undefined;

  if (!parsedFirst) {
    targetBlock.type = 'paragraph';
    targetBlock.rawMarkdown = newRawMarkdown;
    targetBlock.text = newRawMarkdown;
    targetBlock.level = undefined;
    targetBlock.lang = undefined;
    targetBlock.fenceChar = undefined;
    targetBlock.fenceLength = undefined;
    targetBlock.code = undefined;
    targetBlock.formula = undefined;
    targetBlock.items = undefined;
    targetBlock.table = undefined;
  } else {
    targetBlock.type = parsedFirst.type;
    targetBlock.rawMarkdown = newRawMarkdown;
    targetBlock.level = parsedFirst.level;
    targetBlock.text = parsedFirst.text;
    targetBlock.lang = parsedFirst.lang;
    targetBlock.fenceChar = parsedFirst.fenceChar;
    targetBlock.fenceLength = parsedFirst.fenceLength;
    targetBlock.code = parsedFirst.code;
    targetBlock.formula = parsedFirst.formula;
    targetBlock.items = parsedFirst.items;
    targetBlock.table = parsedFirst.table;
  }

  if (
    blockIndex < documentModel.value.blocks.length - 1 &&
    !targetBlock.separatorAfter
  ) {
    targetBlock.separatorAfter = '\n\n';
  }

  updateBlockLineNumbers(documentModel.value.blocks);
  rawContent.value = serializeDocumentToMarkdown(documentModel.value);
  syncOutlineAndStats(false);
  scheduleAutoSaveIfNeeded();
};

/**
 * 替换整个文档块列表（用于回车拆块、退格合并、列表/标题结构转换等场景）
 * @param nextBlocks 更新后的块数组
 * @param nextActiveBlockId 可选的下一个激活块 ID
 * @param cursorOffset 可选历史光标偏移
 */
const replaceDocumentBlocks = (
  nextBlocks: MarkdownBlock[],
  nextActiveBlockId?: string | null,
  cursorOffset = 0
): void => {
  recordImmediateHistory(cursorOffset);

  const normalizedBlocks = nextBlocks.map((block, index) => {
    const isLast = index === nextBlocks.length - 1;
    const separatorAfter = isLast
      ? block.separatorAfter
      : block.separatorAfter || '\n\n';
    const rawMarkdown = serializeBlockToMarkdown(
      block,
      documentModel.value.lineEnding
    );
    return {
      ...block,
      rawMarkdown,
      separatorAfter
    };
  });

  updateBlockLineNumbers(normalizedBlocks);
  documentModel.value = {
    ...documentModel.value,
    blocks: normalizedBlocks
  };

  rawContent.value = serializeDocumentToMarkdown(documentModel.value);
  syncOutlineAndStats(false);

  if (nextActiveBlockId !== undefined) {
    activeBlockId.value = nextActiveBlockId;
  }
  scheduleAutoSaveIfNeeded();
};

/**
 * 将指定块转换为指定级标题，若已是同级标题则还原为正文段落
 * @param blockId 目标块 ID
 * @param level 目标标题级别 1-6
 */
const convertBlockHeading = (
  blockId: string,
  level: 1 | 2 | 3 | 4 | 5 | 6
): void => {
  const index = documentModel.value.blocks.findIndex(
    (item) => item.id === blockId
  );
  if (index === -1) {
    return;
  }
  const sourceBlock = documentModel.value.blocks[index];
  const converted = convertBlockToHeading(sourceBlock, level);
  const nextBlocks = [...documentModel.value.blocks];
  nextBlocks[index] = {
    ...converted,
    id: sourceBlock.id,
    separatorAfter: sourceBlock.separatorAfter
  };
  replaceDocumentBlocks(nextBlocks, sourceBlock.id);
};

/**
 * 切换任务列表块中指定条目的勾选状态
 * @param blockId 任务列表块 ID
 * @param itemIndex 列表条目索引
 */
const toggleTaskItem = (blockId: string, itemIndex: number): void => {
  const index = documentModel.value.blocks.findIndex(
    (item) => item.id === blockId
  );
  if (index === -1) {
    return;
  }
  const sourceBlock = documentModel.value.blocks[index];
  const updated = toggleTaskItemAt(sourceBlock, itemIndex);
  const nextBlocks = [...documentModel.value.blocks];
  nextBlocks[index] = {
    ...updated,
    id: sourceBlock.id,
    separatorAfter: sourceBlock.separatorAfter
  };
  replaceDocumentBlocks(nextBlocks, sourceBlock.id);
};

/**
 * 在源码模式下更新完整 Markdown 源码文本
 * @param text 最新源码全文
 */
const setSourceContent = (text: string): void => {
  if (rawContent.value === text) {
    return;
  }
  scheduleDebouncedHistory();
  rawContent.value = text;
  syncOutlineAndStats(true);
  scheduleAutoSaveIfNeeded();
};

/**
 * 双向切换「实时预览 / 源码」编辑模式并保持内容无损同步
 */
const toggleEditorMode = (): void => {
  flushPendingHistory();
  if (editorMode.value === 'wysiwyg') {
    rawContent.value = serializeDocumentToMarkdown(documentModel.value);
    editorMode.value = 'source';
    syncOutlineAndStats(true);
    setStatusNotice('已切换为源码模式');
    return;
  }

  const prevBlocks = documentModel.value.blocks;
  const parsed = parseMarkdownToDocument(rawContent.value, prevBlocks);
  documentModel.value = parsed;
  editorMode.value = 'wysiwyg';
  activeBlockId.value = resolveRestoredActiveBlockId(
    parsed.blocks,
    prevBlocks,
    activeBlockId.value
  );
  syncOutlineAndStats(false);
  setStatusNotice('已切换为实时预览模式');
};

/**
 * 执行文档级撤销操作，回退到基线内容时 isDirty 自动恢复 false
 * @returns 是否成功撤销
 */
const undo = (): boolean => {
  flushPendingHistory();
  if (undoStack.value.length === 0) {
    return false;
  }
  const prevEntry = undoStack.value[undoStack.value.length - 1];
  undoStack.value = undoStack.value.slice(0, -1);
  redoStack.value = [...redoStack.value, captureSnapshot()];

  const prevBlocks = documentModel.value.blocks;
  rawContent.value = prevEntry.rawContent;
  const parsed = parseMarkdownToDocument(prevEntry.rawContent, prevBlocks);
  documentModel.value = parsed;

  activeBlockId.value = resolveRestoredActiveBlockId(
    parsed.blocks,
    prevBlocks,
    prevEntry.activeBlockId ?? activeBlockId.value
  );

  syncOutlineAndStats(editorMode.value === 'source');
  return true;
};

/**
 * 执行文档级重做操作
 * @returns 是否成功重做
 */
const redo = (): boolean => {
  flushPendingHistory();
  if (redoStack.value.length === 0) {
    return false;
  }
  const nextEntry = redoStack.value[redoStack.value.length - 1];
  redoStack.value = redoStack.value.slice(0, -1);
  undoStack.value = [...undoStack.value, captureSnapshot()];

  const prevBlocks = documentModel.value.blocks;
  rawContent.value = nextEntry.rawContent;
  const parsed = parseMarkdownToDocument(nextEntry.rawContent, prevBlocks);
  documentModel.value = parsed;

  activeBlockId.value = resolveRestoredActiveBlockId(
    parsed.blocks,
    prevBlocks,
    nextEntry.activeBlockId ?? activeBlockId.value
  );

  syncOutlineAndStats(editorMode.value === 'source');
  return true;
};

/* ==================== 主题与界面控制 ==================== */

/**
 * 切换内置主题（Paper <-> Ink 明暗轮换），若当前为自定义主题则先移除注入样式并切换
 */
const toggleThemeMode = async (): Promise<void> => {
  const api = getBridgeApi();
  const effectiveCurrent: BuiltinThemeId =
    themeMode.value === 'custom' ? baseThemeBeforeCustom.value : themeMode.value;
  const currentPolarity = BUILTIN_THEME_MAP[effectiveCurrent].polarity;
  const nextTheme: BuiltinThemeId = currentPolarity === 'light' ? 'ink' : 'paper';

  if (themeMode.value === 'custom') {
    await api?.applyCustomCss(null);
    customThemeFileName.value = null;
  }

  themeMode.value = nextTheme;
  baseThemeBeforeCustom.value = nextTheme;
  persistThemeId(nextTheme);
  setStatusNotice(`已切换至 ${BUILTIN_THEME_MAP[nextTheme].nameZh}主题`);
};

/**
 * 显式设置任意一套内置主题并移除外部自定义样式
 * @param mode 目标内置主题
 */
const setBuiltinThemeMode = async (mode: BuiltinThemeId): Promise<void> => {
  const api = getBridgeApi();
  if (themeMode.value === 'custom') {
    await api?.applyCustomCss(null);
    customThemeFileName.value = null;
  }
  themeMode.value = mode;
  baseThemeBeforeCustom.value = mode;
  persistThemeId(mode);
  const def = BUILTIN_THEME_MAP[mode];
  setStatusNotice(`已切换至 ${def.nameZh}（${def.label}）主题`);
};

/**
 * 选择并应用外部自定义 CSS 主题文件
 */
const importCustomTheme = async (): Promise<void> => {
  const api = getBridgeApi();
  if (!api) {
    setStatusNotice('当前环境不支持导入外部主题文件');
    return;
  }
  const result = await api.selectCustomCss();
  if (!result) {
    return;
  }
  if (themeMode.value !== 'custom') {
    baseThemeBeforeCustom.value = themeMode.value;
  }
  await api.applyCustomCss(result.cssText);
  customThemeFileName.value = result.fileName;
  themeMode.value = 'custom';
  setStatusNotice(`已应用自定义主题：${result.fileName}`);
};

/**
 * 折叠或展开左侧边栏
 */
const toggleSidebar = (): void => {
  isSidebarCollapsed.value = !isSidebarCollapsed.value;
};

/**
 * 切换左侧边栏活动标签页
 * @param tab 目标面板标识
 */
const setSidebarTab = (tab: SidebarTab): void => {
  sidebarTab.value = tab;
  if (isSidebarCollapsed.value) {
    isSidebarCollapsed.value = false;
  }
};

/**
 * 切换聚焦模式
 */
const toggleFocusMode = (): void => {
  isFocusMode.value = !isFocusMode.value;
  setStatusNotice(isFocusMode.value ? '已开启聚焦模式' : '已关闭聚焦模式');
};

/**
 * 切换打字机模式
 */
const toggleTypewriterMode = (): void => {
  isTypewriterMode.value = !isTypewriterMode.value;
  setStatusNotice(isTypewriterMode.value ? '已开启打字机模式' : '已关闭打字机模式');
};

/**
 * 切换自动保存开关
 */
const toggleAutoSave = (): void => {
  isAutoSaveEnabled.value = !isAutoSaveEnabled.value;
  if (!isAutoSaveEnabled.value) {
    clearAutoSaveTimer();
    setStatusNotice('已关闭自动保存');
    return;
  }
  setStatusNotice('已开启自动保存（仅对已保存文件生效）');
  scheduleAutoSaveIfNeeded();
};

/**
 * 在开启自动保存且当前文档具有磁盘路径并存在未保存修改时，调度静默保存
 */
const scheduleAutoSaveIfNeeded = (): void => {
  if (!isAutoSaveEnabled.value || !currentFilePath.value || !isDirty.value) {
    return;
  }
  if (!getBridgeApi()) {
    return;
  }
  clearAutoSaveTimer();
  autoSaveTimer = setTimeout(() => {
    autoSaveTimer = null;
    if (isAutoSaveEnabled.value && currentFilePath.value && isDirty.value) {
      void saveCurrentFileSilent();
    }
  }, AUTO_SAVE_DEBOUNCE_MS);
};

/**
 * 静默自动保存当前文档，不打断用户输入焦点
 */
const saveCurrentFileSilent = async (): Promise<void> => {
  const api = getBridgeApi();
  if (!api || !currentFilePath.value || !isDirty.value) {
    return;
  }
  const contentSnapshot = rawContent.value;
  const result = await api.saveFile({
    filePath: currentFilePath.value,
    content: contentSnapshot
  });
  if (result.success) {
    savedContent.value = contentSnapshot;
    setStatusNotice('已自动保存', 1800);
  }
};

/* ==================== 本地文件与目录树闭环 ==================== */

/**
 * 另存当前文档为新文件
 * @returns 是否保存成功
 */
const saveAsCurrentFile = async (): Promise<boolean> => {
  const api = getBridgeApi();
  if (!api) {
    setStatusNotice('当前环境不支持本地文件写入');
    return false;
  }

  flushPendingHistory();
  const result = await api.saveFileAs({
    defaultName: currentFileName.value || '未命名文档.md',
    content: rawContent.value
  });

  if (result.canceled || !result.success) {
    if (result.error) {
      setStatusNotice(`另存为失败：${result.error}`);
    }
    return false;
  }

  currentFilePath.value = result.filePath ?? currentFilePath.value;
  currentFileName.value = result.fileName ?? currentFileName.value;
  savedContent.value = rawContent.value;
  syncEditorStateToActiveTab();
  clearAutoSaveTimer();
  syncFileWatcher(currentFilePath.value);
  if (rootFolderPath.value) {
    await refreshFileTree();
  }
  setStatusNotice(`已保存：${currentFileName.value}`);
  return true;
};

/**
 * 保存当前文档至原路径，无路径时自动转入另存为流程
 * @returns 是否保存成功
 */
const saveCurrentFile = async (): Promise<boolean> => {
  const api = getBridgeApi();
  if (!api) {
    setStatusNotice('当前环境不支持本地文件写入');
    return false;
  }

  if (!currentFilePath.value) {
    return await saveAsCurrentFile();
  }

  flushPendingHistory();
  const result = await api.saveFile({
    filePath: currentFilePath.value,
    content: rawContent.value
  });

  if (!result.success) {
    setStatusNotice(`保存失败：${result.error ?? '未知错误'}`);
    return false;
  }

  savedContent.value = rawContent.value;
  syncEditorStateToActiveTab();
  clearAutoSaveTimer();
  if (result.fileName) {
    currentFileName.value = result.fileName;
    syncEditorStateToActiveTab();
  }
  setStatusNotice('已保存');
  return true;
};

/**
 * 在执行破坏性文档切换或关闭前校验未保存状态
 * @returns 是否允许继续执行后续操作
 */
const confirmProceedIfDirty = async (): Promise<boolean> => {
  flushPendingHistory();
  syncEditorStateToActiveTab();

  const dirtyTabs = tabs.value.filter((tab) => tab.rawContent !== tab.savedContent);
  if (dirtyTabs.length === 0) {
    return true;
  }
  const api = getBridgeApi();
  if (!api) {
    return true;
  }

  for (const dirtyTab of dirtyTabs) {
    activateTab(dirtyTab.id);
    const choice = await api.confirmUnsaved(dirtyTab.fileName);
    if (choice === 'save') {
      const saved = await saveCurrentFile();
      if (!saved) {
        return false;
      }
    } else if (choice === 'cancel') {
      return false;
    }
  }
  return true;
};

/**
 * 关闭指定文档标签页（若有未保存改动则弹出确认，全关后进入空文档状态）
 * @param tabId 待关闭标签页 ID
 * @returns 是否成功关闭
 */
const closeTab = async (tabId: string): Promise<boolean> => {
  const tabIndex = tabs.value.findIndex((tab) => tab.id === tabId);
  if (tabIndex === -1) {
    return false;
  }

  flushPendingHistory();
  syncEditorStateToActiveTab();
  const targetTab = tabs.value[tabIndex];

  if (targetTab.rawContent !== targetTab.savedContent) {
    const api = getBridgeApi();
    if (api) {
      if (activeTabId.value !== targetTab.id) {
        activateTab(targetTab.id);
      }
      const choice = await api.confirmUnsaved(targetTab.fileName);
      if (choice === 'cancel') {
        return false;
      }
      if (choice === 'save') {
        const saved = await saveCurrentFile();
        if (!saved) {
          return false;
        }
      }
    }
  }

  const remaining = tabs.value.filter((tab) => tab.id !== tabId);
  tabs.value = remaining;

  if (activeTabId.value === tabId) {
    if (remaining.length === 0) {
      enterEmptyDocumentState();
    } else {
      const nextIndex = Math.min(tabIndex, remaining.length - 1);
      const nextTab = remaining[nextIndex];
      activeTabId.value = null;
      activateTab(nextTab.id);
    }
  }

  persistOpenTabsState();
  return true;
};

/**
 * 关闭指定标签页右侧的全部标签页
 * @param anchorTabId 基准标签页 ID
 */
const closeRightTabs = async (anchorTabId: string): Promise<void> => {
  const anchorIdx = tabs.value.findIndex((tab) => tab.id === anchorTabId);
  if (anchorIdx === -1) {
    return;
  }
  const rightIds = tabs.value.slice(anchorIdx + 1).map((tab) => tab.id);
  for (const id of rightIds) {
    const closed = await closeTab(id);
    if (!closed) {
      return;
    }
  }
};

/**
 * 关闭全部已打开的文档标签页并进入空文档状态
 */
const closeAllTabs = async (): Promise<void> => {
  const allIds = tabs.value.map((tab) => tab.id);
  for (const id of allIds) {
    const closed = await closeTab(id);
    if (!closed) {
      return;
    }
  }
};

/**
 * 拖拽重排文档标签页顺序
 * @param fromIndex 起始标签索引
 * @param toIndex 目标插入索引
 */
const reorderTabs = (fromIndex: number, toIndex: number): void => {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= tabs.value.length ||
    toIndex >= tabs.value.length
  ) {
    return;
  }
  const next = [...tabs.value];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  tabs.value = next;
  persistOpenTabsState();
};

/**
 * 按路径直接打开本地工作文件夹（供最近打开列表与自动恢复使用）
 * @param folderPath 文件夹完整路径
 */
const openFolderByPath = async (folderPath: string): Promise<void> => {
  const api = getBridgeApi();
  if (!api || !folderPath) {
    return;
  }
  const tree = await api.readFolderTree(folderPath);
  rootFolderPath.value = folderPath;
  fileTree.value = tree;
  recordRecentFolder(folderPath);
  sidebarTab.value = 'files';
  isSidebarCollapsed.value = false;
  setStatusNotice(`已打开文件夹：${getPathBaseName(folderPath)}`);
};

/**
 * 关闭除指定标签页以外的其余全部标签页
 * @param keepTabId 保留的标签页 ID
 */
const closeOtherTabs = async (keepTabId: string): Promise<void> => {
  const others = tabs.value
    .filter((tab) => tab.id !== keepTabId)
    .map((tab) => tab.id);
  for (const id of others) {
    const closed = await closeTab(id);
    if (!closed) {
      return;
    }
  }
  if (tabs.value.some((tab) => tab.id === keepTabId)) {
    activateTab(keepTabId);
  }
};

/**
 * 载入从磁盘读取成功的文档负载（若已打开则直接切到对应标签）
 * @param payload 打开的文件负载
 */
const loadOpenedFilePayload = (payload: OpenedFilePayload): void => {
  applyDocumentContent(payload.content, payload.filePath, payload.fileName);
  setStatusNotice(`已打开：${payload.fileName}`);
};

/**
 * 新建空白 Markdown 文档标签页（保留当前已打开的其它标签）
 */
const newDocument = async (): Promise<void> => {
  flushPendingHistory();
  syncEditorStateToActiveTab();
  const untitledName = createUntitledFileName();
  applyDocumentContent('', null, untitledName);
  setStatusNotice(`已新建标签：${untitledName}`);
};

/**
 * 弹出系统文件对话框打开本地 Markdown 文档（新开标签或激活已有标签）
 */
const openFileDialog = async (): Promise<void> => {
  const api = getBridgeApi();
  if (!api) {
    return;
  }
  const payload = await api.openFileDialog();
  if (!payload) {
    return;
  }
  loadOpenedFilePayload(payload);
};

/**
 * 根据完整本地路径打开 Markdown 文件（若已打开则秒切至对应标签页）
 * @param filePath 本地文件绝对路径
 */
const openFileByPath = async (filePath: string): Promise<void> => {
  const api = getBridgeApi();
  if (!api || !filePath) {
    return;
  }
  const existingTab = tabs.value.find(
    (tab) =>
      tab.filePath !== null &&
      normalizeComparePath(tab.filePath) === normalizeComparePath(filePath)
  );
  if (existingTab) {
    activateTab(existingTab.id);
    return;
  }
  const payload = await api.openFileByPath(filePath);
  if (!payload) {
    setStatusNotice('无法打开文件，请确认文件存在且具有读取权限', 3400);
    return;
  }
  loadOpenedFilePayload(payload);
};

/**
 * 刷新当前打开的工作区目录树
 */
const refreshFileTree = async (): Promise<void> => {
  const api = getBridgeApi();
  if (!api || !rootFolderPath.value) {
    return;
  }
  fileTree.value = await api.readFolderTree(rootFolderPath.value);
};

/**
 * 弹出系统文件夹对话框打开工作区并加载目录树
 */
const openFolderDialog = async (): Promise<void> => {
  const api = getBridgeApi();
  if (!api) {
    return;
  }
  const result = await api.openFolderDialog();
  if (!result) {
    return;
  }
  rootFolderPath.value = result.rootPath;
  fileTree.value = result.tree;
  recordRecentFolder(result.rootPath);
  sidebarTab.value = 'files';
  isSidebarCollapsed.value = false;
  setStatusNotice(`已打开文件夹：${getPathBaseName(result.rootPath)}`);
};

/**
 * 开启文件树内联输入态（用于新建文件、新建文件夹、重命名）
 * @param state 内联编辑配置
 */
const startInlineEdit = (state: TreeInlineEditState): void => {
  editingNodeState.value = { ...state };
  sidebarTab.value = 'files';
  isSidebarCollapsed.value = false;
};

/**
 * 取消文件树内联输入态
 */
const cancelInlineEdit = (): void => {
  editingNodeState.value = null;
};

/**
 * 提交文件树内联输入并执行对应的磁盘文件操作
 * @param overrideName 可选覆盖名称
 * @returns 操作是否成功
 */
const commitInlineEdit = async (overrideName?: string): Promise<boolean> => {
  const currentEdit = editingNodeState.value;
  if (!currentEdit) {
    return false;
  }

  const trimmedName = (overrideName ?? currentEdit.draftName).trim();
  if (!trimmedName) {
    cancelInlineEdit();
    return false;
  }

  const api = getBridgeApi();
  if (!api) {
    cancelInlineEdit();
    return false;
  }

  if (currentEdit.mode === 'createFile') {
    const result = await api.createFile({
      dirPath: currentEdit.parentDirPath,
      fileName: trimmedName
    });
    if (!result.success) {
      setStatusNotice(result.error ?? '创建文件失败', 3400);
      return false;
    }
    editingNodeState.value = null;
    await refreshFileTree();
    if (result.filePath) {
      await openFileByPath(result.filePath);
    }
    return true;
  }

  if (currentEdit.mode === 'createFolder') {
    const result = await api.createFolder({
      dirPath: currentEdit.parentDirPath,
      folderName: trimmedName
    });
    if (!result.success) {
      setStatusNotice(result.error ?? '创建文件夹失败', 3400);
      return false;
    }
    editingNodeState.value = null;
    await refreshFileTree();
    setStatusNotice(`已创建文件夹：${trimmedName}`);
    return true;
  }

  if (currentEdit.mode === 'rename' && currentEdit.targetPath) {
    const oldTargetPath = currentEdit.targetPath;
    const result = await api.renamePath({
      targetPath: oldTargetPath,
      newName: trimmedName
    });
    if (!result.success) {
      setStatusNotice(result.error ?? '重命名失败', 3400);
      return false;
    }
    editingNodeState.value = null;
    if (result.filePath) {
      for (const tab of tabs.value) {
        if (tab.filePath && isPathInsideTarget(tab.filePath, oldTargetPath)) {
          const isExactSame =
            normalizeComparePath(tab.filePath) === normalizeComparePath(oldTargetPath);
          const updated = replacePathPrefix(tab.filePath, oldTargetPath, result.filePath);
          tab.filePath = updated;
          if (isExactSame) {
            tab.fileName = result.fileName ?? getPathBaseName(updated);
          }
        }
      }
    }
    if (
      currentFilePath.value &&
      result.filePath &&
      isPathInsideTarget(currentFilePath.value, oldTargetPath)
    ) {
      const isExactSameFile =
        currentFilePath.value.replace(/[\\/]+$/, '').toLowerCase() ===
        oldTargetPath.replace(/[\\/]+$/, '').toLowerCase();
      const updatedFilePath = replacePathPrefix(
        currentFilePath.value,
        oldTargetPath,
        result.filePath
      );
      currentFilePath.value = updatedFilePath;
      if (isExactSameFile) {
        currentFileName.value =
          result.fileName ?? getPathBaseName(updatedFilePath);
      }
      syncFileWatcher(currentFilePath.value);
    }
    await refreshFileTree();
    setStatusNotice(`已重命名为：${result.fileName ?? trimmedName}`);
    return true;
  }

  editingNodeState.value = null;
  return false;
};

/**
 * 将文件树目标文件或文件夹移入系统回收站
 * @param targetPath 目标路径
 * @returns 是否成功移入回收站
 */
const trashNode = async (targetPath: string): Promise<boolean> => {
  const api = getBridgeApi();
  if (!api || !targetPath) {
    return false;
  }
  const result = await api.trashPath(targetPath);
  if (!result.success) {
    setStatusNotice(result.error ?? '删除失败', 3400);
    return false;
  }

  for (const tab of tabs.value) {
    if (tab.filePath && isPathInsideTarget(tab.filePath, targetPath)) {
      tab.filePath = null;
    }
  }
  if (currentFilePath.value && isPathInsideTarget(currentFilePath.value, targetPath)) {
    currentFilePath.value = null;
    clearAutoSaveTimer();
    syncFileWatcher(null);
  }

  await refreshFileTree();
  setStatusNotice('已移入回收站');
  return true;
};

/* ==================== 页内查找与大纲导航 ==================== */

/**
 * 打开页内查找栏，可选同时展开替换栏
 * @param initialQuery 可选初始搜索文本
 * @param openReplace 是否同时展开替换栏
 */
const openSearchBar = (initialQuery?: string, openReplace = false): void => {
  searchState.value.isOpen = true;
  if (openReplace) {
    searchState.value.isReplaceOpen = true;
  }
  if (typeof initialQuery === 'string' && initialQuery.length > 0) {
    searchState.value.query = initialQuery;
    searchState.value.currentIndex = 0;
  }
};

/**
 * 关闭页内查找与替换栏
 */
const closeSearchBar = (): void => {
  searchState.value.isOpen = false;
  searchState.value.isReplaceOpen = false;
  searchState.value.currentIndex = 0;
  searchState.value.totalMatches = 0;
};

/**
 * 切换替换输入栏展开/收起状态
 */
const toggleReplaceBar = (): void => {
  searchState.value.isReplaceOpen = !searchState.value.isReplaceOpen;
};

/**
 * 更新替换目标文本
 * @param text 替换文本
 */
const setReplaceText = (text: string): void => {
  searchState.value.replaceText = text;
};

/**
 * 在源码文本中按选项查找全部匹配字符区间
 * @param source 源文本
 * @param query 查找关键词
 * @param caseSensitive 是否区分大小写
 * @returns 字符区间数组
 */
const findRawMatchRanges = (
  source: string,
  query: string,
  caseSensitive: boolean
): Array<{ start: number; end: number }> => {
  if (!query || !source) {
    return [];
  }
  const haystack = caseSensitive ? source : source.toLowerCase();
  const needle = caseSensitive ? query : query.toLowerCase();
  const ranges: Array<{ start: number; end: number }> = [];
  let pos = 0;
  while (pos <= haystack.length - needle.length) {
    const foundAt = haystack.indexOf(needle, pos);
    if (foundAt === -1) {
      break;
    }
    ranges.push({ start: foundAt, end: foundAt + needle.length });
    pos = foundAt + needle.length;
  }
  return ranges;
};

/**
 * 应用替换后的新文档全文并同步双模式状态与撤销历史
 * @param nextContent 替换后的完整文本
 */
const applyReplacedContent = (nextContent: string): void => {
  recordImmediateHistory();
  const prevBlocks = documentModel.value.blocks;
  rawContent.value = nextContent;
  const parsed = parseMarkdownToDocument(nextContent, prevBlocks);
  documentModel.value = parsed;
  activeBlockId.value = resolveRestoredActiveBlockId(
    parsed.blocks,
    prevBlocks,
    activeBlockId.value
  );
  syncOutlineAndStats(editorMode.value === 'source');
  scheduleAutoSaveIfNeeded();
};

/**
 * 替换当前索引命中的单个匹配项
 * @returns 是否实际完成了一次替换
 */
const replaceCurrentMatch = (): boolean => {
  const query = searchState.value.query;
  if (!query) {
    return false;
  }
  const ranges = findRawMatchRanges(
    rawContent.value,
    query,
    searchState.value.caseSensitive
  );
  if (ranges.length === 0) {
    setStatusNotice('未找到可替换的匹配项');
    return false;
  }
  const safeIndex = Math.min(searchState.value.currentIndex, ranges.length - 1);
  const target = ranges[safeIndex];
  const nextContent =
    rawContent.value.slice(0, target.start) +
    searchState.value.replaceText +
    rawContent.value.slice(target.end);
  applyReplacedContent(nextContent);
  setStatusNotice('已替换 1 处内容');
  return true;
};

/**
 * 一次性替换全文全部匹配项（支持单次撤销恢复）
 * @returns 实际替换次数
 */
const replaceAllMatches = (): number => {
  const query = searchState.value.query;
  if (!query) {
    return 0;
  }
  const ranges = findRawMatchRanges(
    rawContent.value,
    query,
    searchState.value.caseSensitive
  );
  if (ranges.length === 0) {
    setStatusNotice('未找到可替换的匹配项');
    return 0;
  }
  let nextContent = '';
  let cursor = 0;
  for (const range of ranges) {
    nextContent += rawContent.value.slice(cursor, range.start);
    nextContent += searchState.value.replaceText;
    cursor = range.end;
  }
  nextContent += rawContent.value.slice(cursor);
  applyReplacedContent(nextContent);
  searchState.value.currentIndex = 0;
  setStatusNotice(`已全部替换 ${ranges.length} 处内容`);
  return ranges.length;
};

/**
 * 更新查找关键词并重置当前命中索引
 * @param query 查找关键词
 */
const setSearchQuery = (query: string): void => {
  searchState.value.query = query;
  searchState.value.currentIndex = 0;
};

/**
 * 切换查找区分大小写开关
 */
const toggleSearchCaseSensitive = (): void => {
  searchState.value.caseSensitive = !searchState.value.caseSensitive;
  searchState.value.currentIndex = 0;
};

/**
 * 同步当前匹配总条数并修正当前索引边界
 * @param total 匹配总数
 */
const setSearchTotalMatches = (total: number): void => {
  const safeTotal = Math.max(0, total);
  searchState.value.totalMatches = safeTotal;
  if (safeTotal === 0) {
    searchState.value.currentIndex = 0;
  } else if (searchState.value.currentIndex >= safeTotal) {
    searchState.value.currentIndex = 0;
  }
};

/**
 * 跳转至下一处查找命中项
 */
const nextSearchMatch = (): void => {
  const total = searchState.value.totalMatches;
  if (total <= 0) {
    return;
  }
  searchState.value.currentIndex = (searchState.value.currentIndex + 1) % total;
};

/**
 * 跳转至上一处查找命中项
 */
const prevSearchMatch = (): void => {
  const total = searchState.value.totalMatches;
  if (total <= 0) {
    return;
  }
  searchState.value.currentIndex =
    (searchState.value.currentIndex - 1 + total) % total;
};

/**
 * 选中并记录目标大纲条目（供编辑器滚动定位联动）
 * @param item 大纲条目对象
 */
const selectOutlineItem = (item: OutlineItem): void => {
  activeOutlineId.value = item.id;
  if (item.blockId) {
    activeBlockId.value = item.blockId;
  }
};

/**
 * 仅更新侧边栏大纲当前高亮项（供滚动联动 Scroll Spy 使用，不改变当前编辑焦点）
 * @param outlineId 大纲条目 ID 或 null
 */
const setActiveOutlineId = (outlineId: string | null): void => {
  activeOutlineId.value = outlineId;
};

/* ==================== 菜单回传与应用生命周期 ==================== */

/**
 * 注册编辑器组件级命令处理器，用于承接右键菜单格式化等交互动作
 * @param handler 命令回调函数
 * @returns 取消注册函数
 */
const registerEditorCommandHandler = (
  handler: EditorCommandHandler
): UnsubscribeFn => {
  editorCommandHandler = handler;
  return () => {
    if (editorCommandHandler === handler) {
      editorCommandHandler = null;
    }
  };
};

/**
 * 分发来自主进程原生上下文菜单的命令动作
 * @param payload 菜单动作负载
 */
const handleMenuAction = (payload: MenuActionPayload): void => {
  const api = getBridgeApi();
  switch (payload.action) {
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
    case 'toggleEditorMode':
      toggleEditorMode();
      break;
    case 'toggleFocusMode':
      toggleFocusMode();
      break;
    case 'toggleTypewriterMode':
      toggleTypewriterMode();
      break;
    case 'findInPage':
      openSearchBar();
      break;
    case 'findAndReplace':
      openSearchBar(undefined, true);
      break;
    case 'formatBold':
    case 'formatItalic':
    case 'formatInlineCode':
    case 'formatLink':
    case 'insertTable':
    case 'insertImage':
    case 'insertMathBlock':
    case 'insertMermaidBlock':
    case 'exportHtml':
    case 'exportPdf':
      editorCommandHandler?.(payload.action);
      break;
    case 'treeCreateFile':
      if (payload.targetPath) {
        startInlineEdit({
          mode: 'createFile',
          parentDirPath: payload.targetPath,
          draftName: '新建文档.md'
        });
      }
      break;
    case 'treeCreateFolder':
      if (payload.targetPath) {
        startInlineEdit({
          mode: 'createFolder',
          parentDirPath: payload.targetPath,
          draftName: '新建文件夹'
        });
      }
      break;
    case 'treeRename':
      if (payload.targetPath) {
        startInlineEdit({
          mode: 'rename',
          parentDirPath: getPathParentDir(payload.targetPath),
          targetPath: payload.targetPath,
          draftName: getPathBaseName(payload.targetPath)
        });
      }
      break;
    case 'treeReveal':
      if (payload.targetPath && api) {
        void api.revealInExplorer(payload.targetPath);
      }
      break;
    case 'treeTrash':
      if (payload.targetPath) {
        void trashNode(payload.targetPath);
      }
      break;
    case 'tabClose':
      if (payload.targetPath) {
        void closeTab(payload.targetPath);
      }
      break;
    case 'tabCloseOthers':
      if (payload.targetPath) {
        void closeOtherTabs(payload.targetPath);
      }
      break;
    case 'tabCloseRight':
      if (payload.targetPath) {
        void closeRightTabs(payload.targetPath);
      }
      break;
    case 'tabCloseAll':
      void closeAllTabs();
      break;
    case 'checkForUpdates':
      void checkForUpdatesAction(true);
      break;
    default:
      break;
  }
};

/**
 * 响应主进程文件监听器报告的外部文件变更
 * @param payload 外部变更通知负载
 */
const handleExternalFileChanged = async (
  payload: ExternalFileChangedPayload
): Promise<void> => {
  if (!currentFilePath.value) {
    return;
  }
  const normalize = (value: string): string =>
    value.replace(/\\/g, '/').toLowerCase();
  if (normalize(payload.filePath) !== normalize(currentFilePath.value)) {
    return;
  }

  if (!payload.exists) {
    setStatusNotice('磁盘上的原文件已被移动或删除，请及时另存备份', 4200);
    return;
  }

  if (payload.content === undefined || payload.content === rawContent.value) {
    return;
  }

  if (!isDirty.value) {
    applyDocumentContent(payload.content, currentFilePath.value, currentFileName.value);
    setStatusNotice('检测到外部修改，已自动刷新内容', 3200);
    return;
  }

  const api = getBridgeApi();
  if (!api) {
    return;
  }
  const shouldReload = await api.confirmExternalReload(currentFileName.value);
  if (shouldReload) {
    applyDocumentContent(payload.content, currentFilePath.value, currentFileName.value);
    setStatusNotice('已重新加载磁盘版本');
  } else {
    setStatusNotice('已保留当前编辑内容');
  }
};

/**
 * 接收主进程推送的自动更新状态，并按“不打扰写作”原则决定是否弹出提示框
 * @param payload 最新更新状态负载
 */
const handleUpdateStatusChanged = (payload: UpdateStatusPayload): void => {
  updateStatus.value = payload;
  if (payload.currentVersion) {
    appVersion.value = payload.currentVersion;
  }

  if (payload.phase === 'available' || payload.phase === 'downloaded') {
    isUpdateDialogOpen.value = true;
    return;
  }

  if (payload.isManualCheck) {
    isUpdateDialogOpen.value = true;
    if (payload.phase === 'upToDate') {
      setStatusNotice(`当前已是最新版本（v${payload.currentVersion}）`);
    }
  }
};

/**
 * 打开更新弹窗并触发检查更新（若已有待安装/下载中状态则直接展开弹窗）
 * @param isManual 是否由用户手动点击触发
 */
const checkForUpdatesAction = async (isManual = true): Promise<void> => {
  const api = getBridgeApi();
  if (!api) {
    if (isManual) {
      updateStatus.value = {
        phase: 'unsupported',
        currentVersion: appVersion.value,
        errorMessage: '当前环境不支持检查更新。',
        isManualCheck: true,
        releasePageUrl: DEFAULT_UPDATE_RELEASE_URL
      };
      isUpdateDialogOpen.value = true;
    }
    return;
  }

  if (
    isManual &&
    (updateStatus.value.phase === 'available' ||
      updateStatus.value.phase === 'downloading' ||
      updateStatus.value.phase === 'downloaded')
  ) {
    isUpdateDialogOpen.value = true;
    return;
  }

  if (isManual) {
    updateStatus.value = {
      ...updateStatus.value,
      phase: 'checking',
      currentVersion: appVersion.value,
      isManualCheck: true,
      releasePageUrl: updateStatus.value.releasePageUrl || DEFAULT_UPDATE_RELEASE_URL
    };
    isUpdateDialogOpen.value = true;
  }

  try {
    const result = await api.checkForUpdates(isManual);
    handleUpdateStatusChanged(result);
  } catch {
    if (isManual) {
      updateStatus.value = {
        ...updateStatus.value,
        phase: 'error',
        currentVersion: appVersion.value,
        errorMessage: '检查更新时发生异常，请稍后重试或前往发布页下载。',
        isManualCheck: true,
        releasePageUrl: DEFAULT_UPDATE_RELEASE_URL
      };
      isUpdateDialogOpen.value = true;
    }
  }
};

/**
 * 用户确认后开始后台下载新版本安装包
 */
const startDownloadUpdate = async (): Promise<void> => {
  const api = getBridgeApi();
  if (!api) {
    return;
  }
  await api.downloadUpdate();
};

/**
 * 安装已下载的新版本前先执行未保存文档确认，确认后退出并拉起安装器
 */
const installUpdateNowAction = async (): Promise<void> => {
  const api = getBridgeApi();
  if (!api) {
    return;
  }
  const canProceed = await confirmProceedIfDirty();
  if (!canProceed) {
    setStatusNotice('已取消重启安装，请先处理未保存文档');
    return;
  }
  await api.installUpdateNow();
};

/**
 * 在默认浏览器中打开 GitHub Releases 发布页（下载失败时的兜底入口）
 */
const openUpdateReleasePage = async (): Promise<void> => {
  const api = getBridgeApi();
  if (!api) {
    return;
  }
  await api.openExternal(
    updateStatus.value.releasePageUrl || DEFAULT_UPDATE_RELEASE_URL
  );
};

/**
 * 关闭更新提示弹窗（若正在下载则保持后台继续下载）
 */
const dismissUpdateDialog = (): void => {
  isUpdateDialogOpen.value = false;
};

/**
 * 初始化应用运行环境：加载初始文档、检测平台、订阅窗口与菜单 IPC 事件
 * @returns 用于组件卸载时清理事件监听与定时器的函数
 */
const initializeApp = async (): Promise<UnsubscribeFn> => {
  const storedTheme = readStoredThemeId();
  themeMode.value = storedTheme;
  baseThemeBeforeCustom.value = storedTheme;

  const storedTypo = readStoredJson<Partial<TypographyPrefs>>(TYPO_STORAGE_KEY);
  if (storedTypo) {
    typographyPrefs.value = {
      fontSize: storedTypo.fontSize ?? DEFAULT_TYPOGRAPHY_PREFS.fontSize,
      lineHeight: storedTypo.lineHeight ?? DEFAULT_TYPOGRAPHY_PREFS.lineHeight,
      paperWidth: storedTypo.paperWidth ?? DEFAULT_TYPOGRAPHY_PREFS.paperWidth,
      fontFamily: storedTypo.fontFamily ?? DEFAULT_TYPOGRAPHY_PREFS.fontFamily
    };
  }

  const storedRecent = readStoredJson<string[]>(RECENT_FOLDERS_STORAGE_KEY);
  if (Array.isArray(storedRecent)) {
    recentFolders.value = storedRecent.filter((item) => typeof item === 'string').slice(0, 6);
  }

  const api = getBridgeApi();
  let restoredAnyDoc = false;

  if (api && !isAppInitialized) {
    try {
      const lastFolder =
        typeof window !== 'undefined' && window.localStorage
          ? window.localStorage.getItem(LAST_FOLDER_STORAGE_KEY)
          : null;
      if (lastFolder) {
        const tree = await api.readFolderTree(lastFolder);
        if (tree.length > 0) {
          rootFolderPath.value = lastFolder;
          fileTree.value = tree;
        }
      }

      const savedTabs = readStoredJson<{
        filePaths?: string[];
        activeFilePath?: string | null;
      }>(OPEN_TABS_STORAGE_KEY);
      if (savedTabs && Array.isArray(savedTabs.filePaths) && savedTabs.filePaths.length > 0) {
        let targetActiveTabId: string | null = null;
        for (const fp of savedTabs.filePaths) {
          if (typeof fp !== 'string') {
            continue;
          }
          const opened = await api.openFileByPath(fp);
          if (opened) {
            applyDocumentContent(opened.content, opened.filePath, opened.fileName);
            restoredAnyDoc = true;
            if (
              savedTabs.activeFilePath &&
              normalizeComparePath(fp) === normalizeComparePath(savedTabs.activeFilePath)
            ) {
              targetActiveTabId = activeTabId.value;
            }
          }
        }
        if (targetActiveTabId) {
          activateTab(targetActiveTabId);
        }
      }
    } catch {
      // 恢复失败时回退到默认欢迎页
    }
  }

  if (!restoredAnyDoc && !isAppInitialized && rawContent.value === '' && !currentFilePath.value) {
    applyDocumentContent(DEFAULT_WELCOME_MARKDOWN, null, '欢迎使用 Markflow.md');
  }
  isAppInitialized = true;

  if (!api) {
    return () => {
      flushPendingHistory();
    };
  }

  const unsubscribers: UnsubscribeFn[] = [];

  try {
    platform.value = await api.getPlatform();
    isMaximized.value = await api.isWindowMaximized();
    const version = await api.getAppVersion();
    if (version) {
      appVersion.value = version;
      updateStatus.value = {
        ...updateStatus.value,
        currentVersion: version
      };
    }
  } catch {
    // 忽略启动阶段平台探测异常并维持默认值
  }

  unsubscribers.push(
    api.onMaximizedChanged((maximized) => {
      isMaximized.value = maximized;
    })
  );

  unsubscribers.push(
    api.onMenuAction((payload) => {
      handleMenuAction(payload);
    })
  );

  unsubscribers.push(
    api.onBeforeCloseRequest(() => {
      void (async () => {
        const allowClose = await confirmProceedIfDirty();
        await api.confirmCloseAllowed(allowClose);
      })();
    })
  );

  unsubscribers.push(
    api.onExternalFileChanged((payload) => {
      void handleExternalFileChanged(payload);
    })
  );

  unsubscribers.push(
    api.onUpdateStatusChanged((payload) => {
      handleUpdateStatusChanged(payload);
    })
  );

  return () => {
    for (const unsubscribe of unsubscribers) {
      unsubscribe();
    }
    syncFileWatcher(null);
    clearAutoSaveTimer();
    if (historyDebounceTimer !== null) {
      clearTimeout(historyDebounceTimer);
      historyDebounceTimer = null;
    }
    if (noticeClearTimer !== null) {
      clearTimeout(noticeClearTimer);
      noticeClearTimer = null;
    }
  };
};

/**
 * 获取 Markflow 全局响应式状态中心实例
 * @returns 响应式状态只读/可读写引用及全量业务动作方法
 */
export const useAppStore = () => ({
  // 文档状态与多标签页状态
  currentFilePath,
  currentFileName,
  rawContent,
  savedContent,
  isDirty,
  tabs,
  activeTabId,
  hasActiveDocument,
  documentModel,
  blocks,
  outlineItems,
  stats,
  editorMode,
  activeBlockId,
  activeOutlineId,

  // 界面与主题状态
  platform,
  isMaximized,
  themeMode,
  baseThemeBeforeCustom,
  customThemeFileName,
  isSidebarCollapsed,
  sidebarTab,
  activePopover,
  isFocusMode,
  isTypewriterMode,
  isAutoSaveEnabled,
  typographyPrefs,
  recentFolders,
  rootFolderPath,
  fileTree,
  editingNodeState,
  statusNotice,
  searchState,

  // 历史栈状态
  undoStack,
  redoStack,

  // 编辑与历史动作
  setActiveBlock,
  updateBlockInPlace,
  replaceDocumentBlocks,
  convertBlockHeading,
  toggleTaskItem,
  setSourceContent,
  toggleEditorMode,
  undo,
  redo,

  // 主题与布局动作
  toggleThemeMode,
  setBuiltinThemeMode,
  importCustomTheme,
  toggleSidebar,
  setSidebarTab,
  setActivePopover,
  toggleFocusMode,
  toggleTypewriterMode,
  toggleAutoSave,
  updateTypographyPrefs,
  resetTypographyPrefs,
  setStatusNotice,

  // 文件、文件夹与多标签闭环动作
  confirmProceedIfDirty,
  activateTab,
  closeTab,
  closeOtherTabs,
  closeRightTabs,
  closeAllTabs,
  reorderTabs,
  isTabDirty,
  newDocument,
  openFileDialog,
  openFileByPath,
  openFolderDialog,
  openFolderByPath,
  refreshFileTree,
  saveCurrentFile,
  saveAsCurrentFile,
  startInlineEdit,
  cancelInlineEdit,
  commitInlineEdit,
  trashNode,

  // 查找替换与大纲导航
  openSearchBar,
  closeSearchBar,
  toggleReplaceBar,
  setSearchQuery,
  setReplaceText,
  toggleSearchCaseSensitive,
  setSearchTotalMatches,
  nextSearchMatch,
  prevSearchMatch,
  replaceCurrentMatch,
  replaceAllMatches,
  selectOutlineItem,
  setActiveOutlineId,

  // 菜单分发与生命周期
  registerEditorCommandHandler,
  handleMenuAction,
  initializeApp,

  // 自动更新状态与操作
  appVersion,
  updateStatus,
  isUpdateDialogOpen,
  checkForUpdatesAction,
  startDownloadUpdate,
  installUpdateNowAction,
  openUpdateReleasePage,
  dismissUpdateDialog
});
