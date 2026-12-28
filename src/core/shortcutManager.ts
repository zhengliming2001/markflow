import type { PlatformType, ShortcutAction } from '../types/markflow';

/**
 * 快捷键定义条目
 */
export interface ShortcutDefinition {
  /** 逻辑快捷键动作标识 */
  action: ShortcutAction;
  /** Windows / Linux 展示文案 */
  labelWin: string;
  /** macOS 展示文案 */
  labelMac: string;
  /** 功能描述 */
  description: string;
}

/**
 * 支持监听的键盘事件最小子集
 */
type ShortcutKeyEvent = Pick<
  KeyboardEvent,
  'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey' | 'key' | 'code'
>;

/**
 * 内部快捷键绑定规则描述
 */
interface ShortcutBindingRule {
  /** 逻辑动作 */
  action: ShortcutAction;
  /** 期望的字符键（小写） */
  key: string;
  /** 可选的物理按键 code */
  code: string;
  /** 是否要求按下 Shift */
  shift: boolean;
  /** 适用的平台列表（省略表示全平台） */
  platforms?: PlatformType[];
}

/**
 * 全量平台快捷键展示定义表
 */
const SHORTCUT_DEFINITIONS: ReadonlyArray<ShortcutDefinition> = [
  {
    action: 'newFile',
    labelWin: 'Ctrl + N',
    labelMac: 'Cmd + N',
    description: '新建未命名文档',
  },
  {
    action: 'openFile',
    labelWin: 'Ctrl + O',
    labelMac: 'Cmd + O',
    description: '打开本地 Markdown 文件',
  },
  {
    action: 'openFolder',
    labelWin: 'Ctrl + Shift + O',
    labelMac: 'Cmd + Shift + O',
    description: '打开本地文件夹',
  },
  {
    action: 'saveFile',
    labelWin: 'Ctrl + S',
    labelMac: 'Cmd + S',
    description: '保存当前文档',
  },
  {
    action: 'saveFileAs',
    labelWin: 'Ctrl + Shift + S',
    labelMac: 'Cmd + Shift + S',
    description: '另存为新文件',
  },
  {
    action: 'toggleSidebar',
    labelWin: 'Ctrl + Shift + L',
    labelMac: 'Cmd + Shift + L',
    description: '折叠或展开左侧边栏',
  },
  {
    action: 'toggleEditorMode',
    labelWin: 'Ctrl + /',
    labelMac: 'Cmd + /',
    description: '切换实时预览与源码模式',
  },
  {
    action: 'formatBold',
    labelWin: 'Ctrl + B',
    labelMac: 'Cmd + B',
    description: '加粗选中文本',
  },
  {
    action: 'formatItalic',
    labelWin: 'Ctrl + I',
    labelMac: 'Cmd + I',
    description: '斜体选中文本',
  },
  {
    action: 'formatLink',
    labelWin: 'Ctrl + K',
    labelMac: 'Cmd + K',
    description: '插入或包裹链接',
  },
  {
    action: 'formatInlineCode',
    labelWin: 'Ctrl + Shift + C',
    labelMac: 'Cmd + Shift + C',
    description: '包裹或取消行内代码',
  },
  {
    action: 'heading1',
    labelWin: 'Ctrl + 1',
    labelMac: 'Cmd + 1',
    description: '设为一级标题或还原正文',
  },
  {
    action: 'heading2',
    labelWin: 'Ctrl + 2',
    labelMac: 'Cmd + 2',
    description: '设为二级标题或还原正文',
  },
  {
    action: 'heading3',
    labelWin: 'Ctrl + 3',
    labelMac: 'Cmd + 3',
    description: '设为三级标题或还原正文',
  },
  {
    action: 'heading4',
    labelWin: 'Ctrl + 4',
    labelMac: 'Cmd + 4',
    description: '设为四级标题或还原正文',
  },
  {
    action: 'heading5',
    labelWin: 'Ctrl + 5',
    labelMac: 'Cmd + 5',
    description: '设为五级标题或还原正文',
  },
  {
    action: 'heading6',
    labelWin: 'Ctrl + 6',
    labelMac: 'Cmd + 6',
    description: '设为六级标题或还原正文',
  },
  {
    action: 'findInPage',
    labelWin: 'Ctrl + F',
    labelMac: 'Cmd + F',
    description: '打开页内查找栏',
  },
  {
    action: 'findAndReplace',
    labelWin: 'Ctrl + H',
    labelMac: 'Cmd + H',
    description: '打开查找与替换栏',
  },
  {
    action: 'exportHtml',
    labelWin: 'Ctrl + Shift + E',
    labelMac: 'Cmd + Shift + E',
    description: '导出为独立 HTML',
  },
  {
    action: 'undo',
    labelWin: 'Ctrl + Z',
    labelMac: 'Cmd + Z',
    description: '撤销上一步操作',
  },
  {
    action: 'redo',
    labelWin: 'Ctrl + Shift + Z',
    labelMac: 'Cmd + Shift + Z',
    description: '重做已撤销操作',
  },
  {
    action: 'toggleFocusMode',
    labelWin: 'Ctrl + Shift + F',
    labelMac: 'Cmd + Shift + F',
    description: '切换聚焦模式',
  },
  {
    action: 'toggleTypewriterMode',
    labelWin: 'Ctrl + Shift + T',
    labelMac: 'Cmd + Shift + T',
    description: '切换打字机模式',
  },
];

/**
 * 快捷键事件匹配规则表
 */
const SHORTCUT_BINDING_RULES: ReadonlyArray<ShortcutBindingRule> = [
  { action: 'newFile', key: 'n', code: 'KeyN', shift: false },
  { action: 'openFolder', key: 'o', code: 'KeyO', shift: true },
  { action: 'openFile', key: 'o', code: 'KeyO', shift: false },
  { action: 'saveFileAs', key: 's', code: 'KeyS', shift: true },
  { action: 'saveFile', key: 's', code: 'KeyS', shift: false },
  { action: 'toggleSidebar', key: 'l', code: 'KeyL', shift: true },
  { action: 'toggleEditorMode', key: '/', code: 'Slash', shift: false },
  { action: 'formatBold', key: 'b', code: 'KeyB', shift: false },
  { action: 'formatItalic', key: 'i', code: 'KeyI', shift: false },
  { action: 'formatLink', key: 'k', code: 'KeyK', shift: false },
  { action: 'formatInlineCode', key: 'c', code: 'KeyC', shift: true },
  { action: 'heading1', key: '1', code: 'Digit1', shift: false },
  { action: 'heading2', key: '2', code: 'Digit2', shift: false },
  { action: 'heading3', key: '3', code: 'Digit3', shift: false },
  { action: 'heading4', key: '4', code: 'Digit4', shift: false },
  { action: 'heading5', key: '5', code: 'Digit5', shift: false },
  { action: 'heading6', key: '6', code: 'Digit6', shift: false },
  { action: 'toggleFocusMode', key: 'f', code: 'KeyF', shift: true },
  { action: 'findInPage', key: 'f', code: 'KeyF', shift: false },
  { action: 'findAndReplace', key: 'h', code: 'KeyH', shift: false },
  { action: 'exportHtml', key: 'e', code: 'KeyE', shift: true },
  { action: 'toggleTypewriterMode', key: 't', code: 'KeyT', shift: true },
  { action: 'redo', key: 'z', code: 'KeyZ', shift: true },
  { action: 'redo', key: 'y', code: 'KeyY', shift: false, platforms: ['win32', 'linux'] },
  { action: 'undo', key: 'z', code: 'KeyZ', shift: false },
];

/**
 * 按动作标识快速索引展示定义
 */
const DEFINITION_BY_ACTION = new Map<ShortcutAction, ShortcutDefinition>(
  SHORTCUT_DEFINITIONS.map((def) => [def.action, def])
);

/**
 * 校验当前键盘事件是否精确命中目标平台主修饰键（Mac 为 Cmd，Win/Linux 为 Ctrl）
 * @param event 键盘事件对象
 * @param platform 当前操作系统平台
 * @returns 是否满足主修饰键约束
 */
const hasPrimaryPlatformModifier = (
  event: ShortcutKeyEvent,
  platform: PlatformType
): boolean => {
  if (event.altKey) {
    return false;
  }
  if (platform === 'darwin') {
    return Boolean(event.metaKey) && !event.ctrlKey;
  }
  return Boolean(event.ctrlKey) && !event.metaKey;
};

/**
 * 根据当前操作系统平台匹配键盘事件对应的逻辑快捷键动作
 * @param event 键盘事件关键字段子集
 * @param platform 当前操作系统平台
 * @returns 命中的逻辑动作枚举；未命中则返回 null
 */
export const matchShortcutEvent = (
  event: ShortcutKeyEvent,
  platform: PlatformType
): ShortcutAction | null => {
  if (!hasPrimaryPlatformModifier(event, platform)) {
    return null;
  }

  const normalizedKey = (event.key ?? '').toLowerCase();
  const eventCode = event.code ?? '';
  const hasShift = Boolean(event.shiftKey);

  // 第一阶段：优先按逻辑字符 event.key 全量遍历规则表匹配，兼容 QWERTZ 等跨键盘布局
  if (normalizedKey !== '') {
    for (const rule of SHORTCUT_BINDING_RULES) {
      if (rule.platforms && !rule.platforms.includes(platform)) {
        continue;
      }
      if (rule.shift !== hasShift) {
        continue;
      }
      if (normalizedKey === rule.key) {
        return rule.action;
      }
    }
  }

  // 第二阶段：当所有规则的 key 均未命中时，回退使用物理按键 event.code（如输入法拦截场景）
  if (eventCode !== '') {
    for (const rule of SHORTCUT_BINDING_RULES) {
      if (rule.platforms && !rule.platforms.includes(platform)) {
        continue;
      }
      if (rule.shift !== hasShift) {
        continue;
      }
      if (eventCode === rule.code) {
        return rule.action;
      }
    }
  }

  return null;
};

/**
 * 按目标平台格式化并返回指定快捷键动作的展示文案
 * @param action 逻辑快捷键动作
 * @param platform 当前操作系统平台
 * @returns 平台对应的可读快捷键标签
 */
export const formatShortcutLabel = (
  action: ShortcutAction,
  platform: PlatformType
): string => {
  const definition = DEFINITION_BY_ACTION.get(action);
  if (!definition) {
    return '';
  }
  return platform === 'darwin' ? definition.labelMac : definition.labelWin;
};

/**
 * 获取全量支持的跨平台快捷键定义列表
 * @returns 只读快捷键定义数组
 */
export const getAllShortcutDefinitions = (): ReadonlyArray<ShortcutDefinition> =>
  SHORTCUT_DEFINITIONS;
