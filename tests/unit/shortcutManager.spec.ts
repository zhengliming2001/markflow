import { describe, expect, it } from 'vitest';
import {
  formatShortcutLabel,
  getAllShortcutDefinitions,
  matchShortcutEvent
} from '../../src/core/shortcutManager';
import type { PlatformType, ShortcutAction } from '../../src/types/markflow';

/** 构造用于纯函数测试的键盘事件模拟对象 */
interface MockKeyEvent {
  /** 按键字符值 */
  key: string;
  /** 物理按键编码 */
  code: string;
  /** 是否按下 Ctrl 键 */
  ctrlKey: boolean;
  /** 是否按下 Meta/Cmd 键 */
  metaKey: boolean;
  /** 是否按下 Shift 键 */
  shiftKey: boolean;
  /** 是否按下 Alt 键 */
  altKey: boolean;
}

/** 创建平台主键（Win 为 Ctrl，Mac 为 Meta）按下的模拟事件 */
const createPlatformKeyEvent = (
  platform: PlatformType,
  key: string,
  code: string,
  shiftKey = false,
  altKey = false
): MockKeyEvent => ({
  key,
  code,
  ctrlKey: platform !== 'darwin',
  metaKey: platform === 'darwin',
  shiftKey,
  altKey
});

/** 核心快捷键全集映射测试表 */
const CORE_SHORTCUT_CASES: Array<{
  action: ShortcutAction;
  key: string;
  code: string;
  shiftKey: boolean;
}> = [
  { action: 'newFile', key: 'n', code: 'KeyN', shiftKey: false },
  { action: 'openFile', key: 'o', code: 'KeyO', shiftKey: false },
  { action: 'openFolder', key: 'O', code: 'KeyO', shiftKey: true },
  { action: 'saveFile', key: 's', code: 'KeyS', shiftKey: false },
  { action: 'saveFileAs', key: 'S', code: 'KeyS', shiftKey: true },
  { action: 'toggleSidebar', key: 'L', code: 'KeyL', shiftKey: true },
  { action: 'toggleEditorMode', key: '/', code: 'Slash', shiftKey: false },
  { action: 'formatBold', key: 'b', code: 'KeyB', shiftKey: false },
  { action: 'formatItalic', key: 'i', code: 'KeyI', shiftKey: false },
  { action: 'formatLink', key: 'k', code: 'KeyK', shiftKey: false },
  { action: 'heading1', key: '1', code: 'Digit1', shiftKey: false },
  { action: 'heading2', key: '2', code: 'Digit2', shiftKey: false },
  { action: 'heading3', key: '3', code: 'Digit3', shiftKey: false },
  { action: 'heading4', key: '4', code: 'Digit4', shiftKey: false },
  { action: 'heading5', key: '5', code: 'Digit5', shiftKey: false },
  { action: 'heading6', key: '6', code: 'Digit6', shiftKey: false },
  { action: 'formatInlineCode', key: 'C', code: 'KeyC', shiftKey: true },
  { action: 'findInPage', key: 'f', code: 'KeyF', shiftKey: false },
  { action: 'undo', key: 'z', code: 'KeyZ', shiftKey: false },
  { action: 'redo', key: 'Z', code: 'KeyZ', shiftKey: true }
];

describe('双平台快捷键映射管理器', () => {
  it('Windows 平台下能够正确匹配全套核心快捷键及 Ctrl+Y 重做', () => {
    for (const item of CORE_SHORTCUT_CASES) {
      const event = createPlatformKeyEvent(
        'win32',
        item.key,
        item.code,
        item.shiftKey
      );
      expect(matchShortcutEvent(event, 'win32')).toBe(item.action);
    }

    const winRedoY = createPlatformKeyEvent('win32', 'y', 'KeyY', false);
    expect(matchShortcutEvent(winRedoY, 'win32')).toBe('redo');
  });

  it('macOS 平台下能够正确匹配全套核心快捷键并屏蔽错误修饰键', () => {
    for (const item of CORE_SHORTCUT_CASES) {
      const event = createPlatformKeyEvent(
        'darwin',
        item.key,
        item.code,
        item.shiftKey
      );
      expect(matchShortcutEvent(event, 'darwin')).toBe(item.action);
    }

    // macOS 下仅按 Ctrl+S 不应触发 Cmd+S
    const ctrlOnlyOnMac: MockKeyEvent = {
      key: 's',
      code: 'KeyS',
      ctrlKey: true,
      metaKey: false,
      shiftKey: false,
      altKey: false
    };
    expect(matchShortcutEvent(ctrlOnlyOnMac, 'darwin')).toBeNull();

    // Windows 下仅按 Meta+S 不应触发 Ctrl+S
    const metaOnlyOnWin: MockKeyEvent = {
      key: 's',
      code: 'KeyS',
      ctrlKey: false,
      metaKey: true,
      shiftKey: false,
      altKey: false
    };
    expect(matchShortcutEvent(metaOnlyOnWin, 'win32')).toBeNull();

    // 额外按下 Alt 键不应误匹配
    const altSave = createPlatformKeyEvent('win32', 's', 'KeyS', false, true);
    expect(matchShortcutEvent(altSave, 'win32')).toBeNull();
  });

  it('formatShortcutLabel 能够按平台返回清晰的快捷键展示文案', () => {
    const winSave = formatShortcutLabel('saveFile', 'win32');
    const macSave = formatShortcutLabel('saveFile', 'darwin');
    const winToggleMode = formatShortcutLabel('toggleEditorMode', 'win32');
    const macInlineCode = formatShortcutLabel('formatInlineCode', 'darwin');

    expect(winSave).toContain('Ctrl');
    expect(winSave.toUpperCase()).toContain('S');

    expect(macSave).toMatch(/Cmd|⌘/);
    expect(macSave.toUpperCase()).toContain('S');

    expect(winToggleMode).toContain('Ctrl');
    expect(winToggleMode).toContain('/');

    expect(macInlineCode).toMatch(/Cmd|⌘/);
    expect(macInlineCode).toMatch(/Shift|⇧/);
    expect(macInlineCode.toUpperCase()).toContain('C');
  });

  it('getAllShortcutDefinitions 能够列出所有已注册动作且不包含重复冲突', () => {
    const definitions = getAllShortcutDefinitions();

    expect(definitions.length).toBeGreaterThanOrEqual(CORE_SHORTCUT_CASES.length);

    const registeredActions = new Set(definitions.map((def) => def.action));
    for (const item of CORE_SHORTCUT_CASES) {
      expect(registeredActions.has(item.action)).toBe(true);
    }

    for (const def of definitions) {
      expect(def.labelWin.length).toBeGreaterThan(0);
      expect(def.labelMac.length).toBeGreaterThan(0);
      expect(def.labelWin).toBe(formatShortcutLabel(def.action, 'win32'));
      expect(def.labelMac).toBe(formatShortcutLabel(def.action, 'darwin'));
    }
  });
});
