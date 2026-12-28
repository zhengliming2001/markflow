/** 支持的桌面操作系统平台标识 */
export type PlatformType = 'win32' | 'darwin' | 'linux';

/** 编辑器视图模式 */
export type EditorMode = 'wysiwyg' | 'source';

/** 侧边栏当前激活面板 */
export type SidebarTab = 'files' | 'outline' | 'search';

/** 排版偏好设置结构 */
export interface TypographyPrefs {
  /** 字号档位 */
  fontSize: 'sm' | 'md' | 'lg' | 'xl';
  /** 行高档位 */
  lineHeight: 'tight' | 'normal' | 'loose';
  /** 纸张最大宽度档位 */
  paperWidth: 'narrow' | 'normal' | 'wide' | 'full';
  /** 正文字体风格 */
  fontFamily: 'sans' | 'serif';
}

/** 跨文件全文搜索单条命中结果 */
export interface WorkspaceSearchHit {
  /** 命中文件完整路径 */
  filePath: string;
  /** 命中文件名 */
  fileName: string;
  /** 命中行号（1-based） */
  line: number;
  /** 命中行摘要文本 */
  snippet: string;
}

/** 跨文件全文搜索参数 */
export interface WorkspaceSearchParams {
  /** 工作区根目录路径 */
  rootPath: string;
  /** 搜索关键词 */
  query: string;
  /** 是否区分大小写 */
  caseSensitive?: boolean;
}

/** 标签页原生右键菜单参数 */
export interface TabContextMenuPayload {
  /** 目标标签页 ID */
  tabId: string;
  /** 关联文件路径（若有） */
  filePath?: string | null;
  /** 当前总标签数 */
  tabCount: number;
  /** 是否存在右侧标签 */
  hasRightTabs: boolean;
}

/** 内置精品主题标识（4 浅色 + 3 深色） */
export type BuiltinThemeId =
  | 'pure'
  | 'paper'
  | 'sepia'
  | 'mist'
  | 'ink'
  | 'nord'
  | 'forest';

/** 内置与自定义主题标识 */
export type ThemeMode = BuiltinThemeId | 'custom';

/** Markdown 块级节点类型 */
export type MarkdownBlockType =
  | 'heading'
  | 'paragraph'
  | 'blockquote'
  | 'codeBlock'
  | 'mathBlock'
  | 'unorderedList'
  | 'orderedList'
  | 'taskList'
  | 'table'
  | 'hr';

/** 行内 Token 类型（用于纯正只读预览渲染） */
export type InlineTokenType =
  | 'text'
  | 'strong'
  | 'em'
  | 'del'
  | 'mark'
  | 'code'
  | 'link'
  | 'image'
  | 'inlineMath'
  | 'lineBreak';

/** 行内渲染节点 */
export interface InlineToken {
  /** 行内节点类型 */
  type: InlineTokenType;
  /** 文本、代码或公式内容 */
  content: string;
  /** 链接或图片目标地址 */
  href?: string;
  /** 图片替代文本 */
  alt?: string;
  /** 链接或图片可选标题 */
  title?: string;
  /** 嵌套行内子节点 */
  children?: InlineToken[];
}

/** 列表条目结构 */
export interface MarkdownListItem {
  /** 列表项稳定标识 */
  id: string;
  /** 列表项行内文本 */
  text: string;
  /** 保留原始列表标记（如 '-', '*', '+', '1.', '2.'）以保证无损往返 */
  marker: string;
  /** 任务列表勾选状态 */
  checked?: boolean;
  /** 前导缩进空格数（支持 2/4 空格嵌套列表往返） */
  indent: number;
}

/** 表格对齐方式 */
export type TableAlign = 'left' | 'center' | 'right' | 'none';

/** GFM 表格结构 */
export interface MarkdownTableData {
  /** 表头单元格数组 */
  headers: string[];
  /** 各列对齐方式 */
  alignments: TableAlign[];
  /** 数据行二维数组 */
  rows: string[][];
}

/** 块级节点核心模型 */
export interface MarkdownBlock {
  /** 块级节点稳定唯一标识 */
  id: string;
  /** 块级节点类型 */
  type: MarkdownBlockType;
  /** 对应的原始 Markdown 文本片段（保证未编辑块无损往返） */
  rawMarkdown: string;
  /** 该块之后紧随的原始空白分隔符（如 '\n\n' 或 '\n'），用于字节级无损序列化 */
  separatorAfter: string;
  /** 源码起始行号（0-indexed） */
  startLine: number;
  /** 源码结束行号（0-indexed，含） */
  endLine: number;
  /** 标题级别 1-6（仅 heading 有效） */
  level?: 1 | 2 | 3 | 4 | 5 | 6;
  /** 标题或段落/引用的纯文本或行内文本 */
  text?: string;
  /** 代码块语言标签（仅 codeBlock 有效） */
  lang?: string;
  /** 代码块围栏字符（仅 codeBlock 有效） */
  fenceChar?: '`' | '~';
  /** 代码块围栏长度（>= 3，仅 codeBlock 有效） */
  fenceLength?: number;
  /** 代码块正文内容（仅 codeBlock 有效） */
  code?: string;
  /** 块级数学公式源码（仅 mathBlock 有效） */
  formula?: string;
  /** 列表项集合（仅 list 类有效） */
  items?: MarkdownListItem[];
  /** 表格结构数据（仅 table 有效） */
  table?: MarkdownTableData;
}

/** 文档级无损解析容器 */
export interface MarkdownDocument {
  /** 文档原始换行符风格 */
  lineEnding: '\n' | '\r\n';
  /** 文档开头的原始空白行 */
  leadingBlank: string;
  /** 文档末尾的原始空白行 */
  trailingBlank: string;
  /** 块级节点列表 */
  blocks: MarkdownBlock[];
}

/** 大纲条目结构 */
export interface OutlineItem {
  /** 大纲项稳定标识 */
  id: string;
  /** 关联的块级节点标识 */
  blockId: string;
  /** 标题级别 1-6 */
  level: 1 | 2 | 3 | 4 | 5 | 6;
  /** 标题文本 */
  text: string;
  /** 源码起始行号 */
  line: number;
}

/** 文档统计结果 */
export interface DocumentStats {
  /** 综合字数（中文按字计 + 英文按词计） */
  wordCount: number;
  /** 字符数（不含空白字符） */
  charCountNoSpaces: number;
  /** 总字符数（含空格） */
  charCountWithSpaces: number;
  /** 预计阅读时间（分钟：空文档 wordCount === 0 时为 0，非空最小为 1） */
  readingMinutes: number;
}

/** 文件树节点 */
export interface FileTreeNode {
  /** 文件或目录名称 */
  name: string;
  /** 完整本地路径 */
  path: string;
  /** 是否为目录 */
  isDirectory: boolean;
  /** 子节点列表 */
  children?: FileTreeNode[];
}

/** 文件读取结果 */
export interface OpenedFilePayload {
  /** 文件完整路径 */
  filePath: string;
  /** 文件名称 */
  fileName: string;
  /** UTF-8 文本内容 */
  content: string;
}

/** 通用文件操作结果 */
export interface FileActionResult {
  /** 操作是否成功 */
  success: boolean;
  /** 用户是否主动取消 */
  canceled?: boolean;
  /** 目标文件路径 */
  filePath?: string;
  /** 目标文件名称 */
  fileName?: string;
  /** 错误信息 */
  error?: string;
}

/** 未保存确认操作返回值 */
export type UnsavedConfirmChoice = 'save' | 'discard' | 'cancel';

/** 原生右键菜单请求参数 */
export interface ContextMenuPayload {
  /** 菜单触发目标区域 */
  target: 'editor' | 'fileTree';
  /** 目标文件或目录路径 */
  filePath?: string;
  /** 目标节点是否为目录 */
  isDirectory?: boolean;
  /** 编辑区是否存在选中文本 */
  hasSelection?: boolean;
  /** 当前编辑模式 */
  mode?: EditorMode;
  /** 当前是否处于聚焦模式 */
  isFocusMode?: boolean;
  /** 当前是否处于打字机模式 */
  isTypewriterMode?: boolean;
}

/** 文件树内联命名编辑状态（替代被 Electron 禁用的 window.prompt） */
export interface TreeInlineEditState {
  /** 内联编辑操作类型 */
  mode: 'createFile' | 'createFolder' | 'rename';
  /** 所属父目录路径 */
  parentDirPath: string;
  /** 待重命名节点路径 */
  targetPath?: string;
  /** 输入框草稿名称 */
  draftName: string;
}

/** 文档快照历史条目（支持跨块与跨模式 Undo/Redo） */
export interface DocumentHistoryEntry {
  /** 完整文档源码快照 */
  rawContent: string;
  /** 当前激活块标识 */
  activeBlockId: string | null;
  /** 光标偏移量 */
  cursorOffset: number;
}

/** 单个已打开文档标签页状态模型 */
export interface DocumentTab {
  /** 标签页唯一标识 */
  id: string;
  /** 关联本地磁盘完整路径（未保存新文档为 null） */
  filePath: string | null;
  /** 标签展示文件名 */
  fileName: string;
  /** 标签内当前完整源码 */
  rawContent: string;
  /** 最近一次保存或加载的基线文本 */
  savedContent: string;
  /** 该标签独立的编辑视图模式 */
  editorMode: EditorMode;
  /** 该标签当前激活块标识 */
  activeBlockId: string | null;
  /** 该标签独立的撤销历史栈 */
  undoStack: DocumentHistoryEntry[];
  /** 该标签独立的重做历史栈 */
  redoStack: DocumentHistoryEntry[];
}

/** 支持的逻辑快捷键动作 */
export type ShortcutAction =
  | 'newFile'
  | 'openFile'
  | 'openFolder'
  | 'saveFile'
  | 'saveFileAs'
  | 'toggleSidebar'
  | 'toggleEditorMode'
  | 'formatBold'
  | 'formatItalic'
  | 'formatLink'
  | 'formatInlineCode'
  | 'heading1'
  | 'heading2'
  | 'heading3'
  | 'heading4'
  | 'heading5'
  | 'heading6'
  | 'findInPage'
  | 'findAndReplace'
  | 'exportHtml'
  | 'exportPdf'
  | 'undo'
  | 'redo'
  | 'toggleFocusMode'
  | 'toggleTypewriterMode';

/** 文件夹打开返回结果 */
export interface FolderOpenResult {
  /** 根目录完整路径 */
  rootPath: string;
  /** 根目录下的文件树 */
  tree: FileTreeNode[];
}

/** 自定义主题 CSS 文件读取结果 */
export interface CustomThemeCssResult {
  /** 读取到的 CSS 文本内容 */
  cssText: string;
  /** 主题文件名 */
  fileName: string;
}

/** 主进程原生菜单触发事件负载 */
export interface MenuActionPayload {
  /** 菜单动作标识 */
  action: string;
  /** 关联的目标路径 */
  targetPath?: string;
}

/** 保存文件参数 */
export interface SaveFileParams {
  /** 目标文件路径 */
  filePath: string;
  /** 待保存文本内容 */
  content: string;
}

/** 另存为参数 */
export interface SaveFileAsParams {
  /** 默认建议文件名 */
  defaultName: string;
  /** 待保存文本内容 */
  content: string;
}

/** 创建文件参数 */
export interface CreateFileParams {
  /** 父目录路径 */
  dirPath: string;
  /** 新建文件名 */
  fileName: string;
}

/** 创建目录参数 */
export interface CreateFolderParams {
  /** 父目录路径 */
  dirPath: string;
  /** 新建文件夹名称 */
  folderName: string;
}

/** 重命名路径参数 */
export interface RenamePathParams {
  /** 原目标路径 */
  targetPath: string;
  /** 新名称 */
  newName: string;
}

/** 保存粘贴/拖入图片资源的参数 */
export interface SaveImageParams {
  /** 当前文档路径（若已保存） */
  currentFilePath: string | null;
  /** 当前工作区根目录路径（若已打开文件夹） */
  rootFolderPath: string | null;
  /** 图片原始文件名 */
  fileName: string;
  /** 图片 MIME 类型 */
  mimeType: string;
  /** 图片 Base64 数据（不含 data: 前缀） */
  base64Data: string;
}

/** 弹窗选择并归档保存图片的参数 */
export interface PickImageParams {
  /** 当前文档路径（若已保存） */
  currentFilePath: string | null;
  /** 当前工作区根目录路径（若已打开文件夹） */
  rootFolderPath: string | null;
}

/** 图片资源保存结果 */
export interface SaveImageResult {
  /** 是否保存成功 */
  success: boolean;
  /** 用户是否主动取消 */
  canceled?: boolean;
  /** 原始图片文件名（不含路径） */
  fileName?: string;
  /** 用于写入 Markdown 的相对路径或绝对路径 */
  markdownPath?: string;
  /** 实际落盘绝对路径 */
  savedPath?: string;
  /** 失败原因说明 */
  error?: string;
}

/** 读取本地图片资产预览的参数 */
export interface ReadAssetParams {
  /** 当前文档路径（用于解析相对路径） */
  currentFilePath: string | null;
  /** 当前工作区根目录路径 */
  rootFolderPath: string | null;
  /** Markdown 中引用的图片路径 */
  assetPath: string;
}

/** 导出独立 HTML / PDF 的参数 */
export interface ExportDocumentParams {
  /** 建议默认导出文件名（不含扩展名或带 .md） */
  defaultName: string;
  /** 完整独立的 HTML 文档内容 */
  htmlContent: string;
}

/** 文档导出结果 */
export interface ExportResult {
  /** 是否导出成功 */
  success: boolean;
  /** 是否为用户主动取消 */
  canceled?: boolean;
  /** 输出文件绝对路径 */
  outputPath?: string;
  /** 错误描述 */
  error?: string;
}

/** 外部文件变更通知负载 */
export interface ExternalFileChangedPayload {
  /** 变更的本地文件绝对路径 */
  filePath: string;
  /** 文件是否仍存在于磁盘上 */
  exists: boolean;
  /** 变更后的最新磁盘内容（exists 为 true 时提供） */
  content?: string;
}

/** 自动更新状态阶段 */
export type UpdatePhase =
  | 'idle'
  | 'checking'
  | 'available'
  | 'upToDate'
  | 'downloading'
  | 'downloaded'
  | 'error'
  | 'unsupported';

/** 渲染进程展示用的更新状态负载 */
export interface UpdateStatusPayload {
  /** 当前更新阶段 */
  phase: UpdatePhase;
  /** 当前运行版本号 */
  currentVersion: string;
  /** 最新可用版本号（若已发现） */
  latestVersion?: string;
  /** 更新说明纯文本摘要 */
  releaseNotes?: string;
  /** 下载进度百分比（0-100） */
  progressPercent?: number;
  /** 已下载字节数 */
  transferredBytes?: number;
  /** 总字节数 */
  totalBytes?: number;
  /** 下载速率（字节/秒） */
  bytesPerSecond?: number;
  /** 错误提示文案 */
  errorMessage?: string;
  /** 本次检查是否由用户手动触发 */
  isManualCheck?: boolean;
  /** GitHub Release 页面兜底下载链接 */
  releasePageUrl?: string;
}

/** IPC 事件取消订阅函数 */
export type UnsubscribeFn = () => void;

/** 暴露给渲染进程的 Markflow 安全桥接 API 契约 */
export interface MarkflowApi {
  /** 获取运行平台标识 */
  getPlatform: () => Promise<PlatformType>;
  /** 最小化当前窗口 */
  minimizeWindow: () => Promise<void>;
  /** 最大化或还原当前窗口 */
  toggleMaximizeWindow: () => Promise<boolean>;
  /** 请求关闭当前窗口 */
  closeWindow: () => Promise<void>;
  /** 查询当前窗口是否处于最大化状态 */
  isWindowMaximized: () => Promise<boolean>;
  /** 弹出文件选择框打开本地 Markdown 文件 */
  openFileDialog: () => Promise<OpenedFilePayload | null>;
  /** 按完整路径读取本地 Markdown 文件 */
  openFileByPath: (filePath: string) => Promise<OpenedFilePayload | null>;
  /** 保存内容到已有路径 */
  saveFile: (params: SaveFileParams) => Promise<FileActionResult>;
  /** 弹出保存对话框并写入新文件 */
  saveFileAs: (params: SaveFileAsParams) => Promise<FileActionResult>;
  /** 弹出原生未保存确认对话框 */
  confirmUnsaved: (fileName: string) => Promise<UnsavedConfirmChoice>;
  /** 选择本地工作文件夹并扫描目录树 */
  openFolderDialog: () => Promise<FolderOpenResult | null>;
  /** 刷新读取指定目录树 */
  readFolderTree: (rootPath: string) => Promise<FileTreeNode[]>;
  /** 在指定目录创建空白 Markdown 文件 */
  createFile: (params: CreateFileParams) => Promise<FileActionResult>;
  /** 在指定目录创建子文件夹 */
  createFolder: (params: CreateFolderParams) => Promise<FileActionResult>;
  /** 重命名本地文件或文件夹 */
  renamePath: (params: RenamePathParams) => Promise<FileActionResult>;
  /** 将本地文件或文件夹移入系统回收站 */
  trashPath: (targetPath: string) => Promise<FileActionResult>;
  /** 在系统文件管理器中定位显示目标路径 */
  revealInExplorer: (targetPath: string) => Promise<void>;
  /** 选择外部自定义 CSS 主题文件 */
  selectCustomCss: () => Promise<CustomThemeCssResult | null>;
  /** 注入或移除自定义 CSS 主题样式 */
  applyCustomCss: (cssText: string | null) => Promise<void>;
  /** 在系统默认浏览器中安全打开外部链接 */
  openExternal: (url: string) => Promise<void>;
  /** 弹出原生上下文右键菜单 */
  popupContextMenu: (payload: ContextMenuPayload) => Promise<void>;
  /** 通知主进程是否允许继续关闭窗口 */
  confirmCloseAllowed: (allowClose: boolean) => Promise<void>;
  /** 将粘贴或拖入的图片保存至本地资源目录 */
  saveImageAsset: (params: SaveImageParams) => Promise<SaveImageResult>;
  /** 弹出系统文件选择框选取图片并归档保存至本地资源目录 */
  pickAndSaveImage: (params: PickImageParams) => Promise<SaveImageResult>;
  /** 安全读取本地图片资源为可预览的 Data URL */
  readAssetDataUrl: (params: ReadAssetParams) => Promise<string | null>;
  /** 导出独立 HTML 文档 */
  exportHtml: (params: ExportDocumentParams) => Promise<ExportResult>;
  /** 通过离屏打印引擎导出 PDF 文档 */
  exportPdf: (params: ExportDocumentParams) => Promise<ExportResult>;
  /** 弹出原生导出下拉菜单（HTML / PDF） */
  popupExportMenu: () => Promise<void>;
  /** 弹出多文档标签页原生右键菜单 */
  popupTabContextMenu: (payload: TabContextMenuPayload) => Promise<void>;
  /** 在当前工作区所有 Markdown 文件中执行跨文件全文搜索 */
  searchWorkspaceText: (params: WorkspaceSearchParams) => Promise<WorkspaceSearchHit[]>;
  /** 切换主进程对当前打开文件的外部变更监听 */
  watchActiveFile: (filePath: string | null) => Promise<void>;
  /** 当磁盘文件发生外部修改且本地存在未保存改动时弹窗确认 */
  confirmExternalReload: (fileName: string) => Promise<boolean>;
  /** 监听主进程原生菜单动作回传 */
  onMenuAction: (callback: (payload: MenuActionPayload) => void) => UnsubscribeFn;
  /** 监听窗口最大化状态变更 */
  onMaximizedChanged: (callback: (isMaximized: boolean) => void) => UnsubscribeFn;
  /** 监听主进程窗口关闭前未保存校验请求 */
  onBeforeCloseRequest: (callback: () => void) => UnsubscribeFn;
  /** 监听当前打开文件的外部变更事件 */
  onExternalFileChanged: (
    callback: (payload: ExternalFileChangedPayload) => void
  ) => UnsubscribeFn;
  /** 获取当前应用版本号 */
  getAppVersion: () => Promise<string>;
  /** 触发一次软件更新检查 */
  checkForUpdates: (isManual?: boolean) => Promise<UpdateStatusPayload>;
  /** 开始下载已发现的新版本安装包 */
  downloadUpdate: () => Promise<void>;
  /** 退出当前应用并安装已下载的新版本 */
  installUpdateNow: () => Promise<void>;
  /** 监听主进程推送的自动更新状态变更 */
  onUpdateStatusChanged: (
    callback: (payload: UpdateStatusPayload) => void
  ) => UnsubscribeFn;
  /** 从拖拽的 File 对象获取真实磁盘路径 */
  getFilePathFromDrop: (file: File) => string;
}

declare global {
  /** 扩展浏览器全局 Window 对象的桌面端桥接接口 */
  interface Window {
    /** Markflow 桌面端预加载安全接口 */
    markflowApi: MarkflowApi;
  }
}
