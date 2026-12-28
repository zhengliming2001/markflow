import { describe, expect, it } from 'vitest';
import {
  parseInlineTokens,
  parseMarkdownToDocument,
  serializeDocumentToMarkdown
} from '../../src/core/markdownParser';
import { matchShortcutEvent } from '../../src/core/shortcutManager';
import { useAppStore } from '../../src/stores/useAppStore';
import { validateEntryName } from '../../electron/fileService';

describe('Challenger 实证对抗回归测试集（Gate 2）', () => {
  it('未闭合围栏代码块且末尾含空行时，往返序列化与 toggleEditorMode 不得篡改原文或误触发 isDirty', () => {
    const docWithUnclosedFence = '# Notes\n\n```ts\nconst a = 1;\n\n';
    const parsed = parseMarkdownToDocument(docWithUnclosedFence);

    expect(serializeDocumentToMarkdown(parsed)).toBe(docWithUnclosedFence);

    const store = useAppStore();
    store.savedContent.value = docWithUnclosedFence;
    store.rawContent.value = docWithUnclosedFence;
    store.documentModel.value = parsed;
    store.editorMode.value = 'wysiwyg';

    expect(store.isDirty.value).toBe(false);
    store.toggleEditorMode();
    expect(store.rawContent.value).toBe(docWithUnclosedFence);
    expect(store.isDirty.value).toBe(false);
  });

  it('updateBlockInPlace 输入包含多块内容（如标题+正文）时，大纲应同步更新', () => {
    const store = useAppStore();
    const initial = 'Initial paragraph';
    store.savedContent.value = initial;
    store.rawContent.value = initial;
    store.documentModel.value = parseMarkdownToDocument(initial);
    store.editorMode.value = 'wysiwyg';

    const blockId = store.blocks.value[0].id;
    store.updateBlockInPlace(blockId, '# Pasted Heading\n\nPasted body');

    expect(store.outlineItems.value.map((item) => item.text)).toContain(
      'Pasted Heading'
    );
  });

  it('表格单元格末尾出现转义反斜杠紧邻分隔符 \\\\| 时，应正确切分为两个单元格', () => {
    const tableMarkdown = '| A | B |\n| --- | --- |\n| foo\\\\|bar |';
    const doc = parseMarkdownToDocument(tableMarkdown);
    const tableBlock = doc.blocks.find((block) => block.type === 'table');

    expect(tableBlock?.table?.rows[0]).toEqual(['foo\\', 'bar']);
  });

  it('parseInlineTokens 应正确解析 ***bold italic*** 且在大量未闭合标记下避免 O(N^2) 退化', () => {
    const tokens = parseInlineTokens('***bold italic***');
    const hasTrailingStarText = tokens.some(
      (token) => token.type === 'text' && token.content === '*'
    );
    expect(hasTrailingStarText).toBe(false);

    const unclosedBold = '**a '.repeat(4000);
    const startMs = performance.now();
    parseInlineTokens(unclosedBold);
    const elapsedMs = performance.now() - startMs;
    expect(elapsedMs).toBeLessThan(200);
  });

  it('非美式键盘布局（如德语 QWERTZ 下 Ctrl+Z 对应 key=z, code=KeyY）应优先匹配 undo 而非 redo', () => {
    const matched = matchShortcutEvent(
      {
        key: 'z',
        code: 'KeyY',
        ctrlKey: true,
        metaKey: false,
        shiftKey: false,
        altKey: false
      },
      'win32'
    );

    expect(matched).toBe('undo');
  });

  it('validateEntryName 应拦截 Windows 保留设备名（CON/PRN/AUX/NUL/COM1/LPT1 及带扩展名变体）', () => {
    const reservedNames = ['CON', 'PRN', 'AUX', 'NUL', 'COM1', 'LPT1', 'con.md', 'nul.md'];
    for (const name of reservedNames) {
      expect(validateEntryName(name), `${name} 应被判定为非法保留名称`).not.toBeNull();
    }
  });
});
