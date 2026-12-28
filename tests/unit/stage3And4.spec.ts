import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  parseInlineTokens,
  parseMarkdownToDocument,
  serializeDocumentToMarkdown
} from '../../src/core/markdownParser';
import { applySmartInputRule } from '../../src/core/markdownFormatter';
import { highlightCodeTokens } from '../../src/core/syntaxHighlighter';
import { buildStandaloneHtmlDocument } from '../../src/core/exportDocument';
import { matchShortcutEvent } from '../../src/core/shortcutManager';
import { useAppStore } from '../../src/stores/useAppStore';
import {
  BUILTIN_THEME_LIST,
  isBuiltinThemeId
} from '../../src/core/themeRegistry';
import {
  buildInsertSnippet,
  buildMarkdownTableTemplate,
  filterInsertCommands
} from '../../src/core/insertTemplates';
import {
  readLocalAssetAsDataUrl,
  saveImageAssetToDisk
} from '../../electron/assetService';
import { searchMarkdownWorkspace } from '../../electron/fileService';

/** 待清理的测试临时目录列表 */
const createdTempDirs: string[] = [];

afterEach(async () => {
  while (createdTempDirs.length > 0) {
    const dir = createdTempDirs.pop();
    if (dir) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }
});

describe('第三与第四阶段核心能力测试', () => {
  it('语法高亮器正确识别 TS/JS、Python、SQL、JSON 与 HTML 关键 Token', () => {
    const tsTokens = highlightCodeTokens('const count = 42; // 注释', 'typescript');
    expect(tsTokens.some((t) => t.type === 'keyword' && t.value === 'const')).toBe(true);
    expect(tsTokens.some((t) => t.type === 'number' && t.value === '42')).toBe(true);
    expect(tsTokens.some((t) => t.type === 'comment' && t.value.includes('注释'))).toBe(true);

    const pyTokens = highlightCodeTokens('def greet(name):\n  return "hi"', 'py');
    expect(pyTokens.some((t) => t.type === 'keyword' && t.value === 'def')).toBe(true);
    expect(pyTokens.some((t) => t.type === 'function' && t.value === 'greet')).toBe(true);
    expect(pyTokens.some((t) => t.type === 'string' && t.value === '"hi"')).toBe(true);

    const sqlTokens = highlightCodeTokens('SELECT name FROM users WHERE id = 1;', 'sql');
    expect(sqlTokens.some((t) => t.type === 'keyword' && t.value === 'SELECT')).toBe(true);
    expect(sqlTokens.some((t) => t.type === 'keyword' && t.value === 'FROM')).toBe(true);

    const jsonTokens = highlightCodeTokens('{"title": "Markflow", "ok": true}', 'json');
    expect(jsonTokens.some((t) => t.type === 'property' && t.value === '"title"')).toBe(true);
    expect(jsonTokens.some((t) => t.type === 'keyword' && t.value === 'true')).toBe(true);

    const htmlTokens = highlightCodeTokens('<div class="box">你好</div>', 'html');
    expect(htmlTokens.some((t) => t.type === 'tag' && t.value === 'div')).toBe(true);
    expect(htmlTokens.some((t) => t.type === 'attr' && t.value === 'class')).toBe(true);
    expect(htmlTokens.some((t) => t.type === 'string' && t.value === '"box"')).toBe(true);
  });

  it('块级与行内 LaTeX 数学公式支持无损解析往返，且不误判货币金额', () => {
    const sample = [
      '当价格是 $100 或 $200 时，公式 $E = mc^2$ 依然成立。',
      '',
      '$$',
      'f(x) = \\int_{-\\infty}^{\\infty} e^{-x^2} \\, dx',
      '$$',
      '',
      '$$a^2 + b^2 = c^2$$'
    ].join('\n');

    const doc = parseMarkdownToDocument(sample);
    expect(doc.blocks.length).toBe(3);
    expect(doc.blocks[0].type).toBe('paragraph');
    expect(doc.blocks[1].type).toBe('mathBlock');
    expect(doc.blocks[1].formula).toContain('\\int');
    expect(doc.blocks[2].type).toBe('mathBlock');
    expect(doc.blocks[2].formula).toBe('a^2 + b^2 = c^2');

    expect(serializeDocumentToMarkdown(doc)).toBe(sample);

    const inlineTokens = parseInlineTokens(doc.blocks[0].text ?? '');
    const mathTokens = inlineTokens.filter((t) => t.type === 'inlineMath');
    expect(mathTokens.length).toBe(1);
    expect(mathTokens[0].content).toBe('E = mc^2');

    const smartRule = applySmartInputRule('$$');
    expect(smartRule.matched).toBe(true);
    expect(smartRule.blockType).toBe('mathBlock');
  });

  it('行内图片语法支持 alt/src/title 解析，并与普通链接互不干扰', () => {
    const tokens = parseInlineTokens(
      '查看 ![示例图](assets/demo.png "图题") 与 [官网](https://example.com)'
    );
    const img = tokens.find((t) => t.type === 'image');
    const link = tokens.find((t) => t.type === 'link');
    expect(img?.alt).toBe('示例图');
    expect(img?.href).toBe('assets/demo.png');
    expect(img?.title).toBe('图题');
    expect(link?.href).toBe('https://example.com');
  });

  it('双端快捷键新增查找替换（Ctrl/Cmd + H）与导出（Ctrl/Cmd + Shift + E）映射', () => {
    expect(
      matchShortcutEvent(
        { ctrlKey: true, metaKey: false, shiftKey: false, altKey: false, key: 'h', code: 'KeyH' },
        'win32'
      )
    ).toBe('findAndReplace');
    expect(
      matchShortcutEvent(
        { ctrlKey: false, metaKey: true, shiftKey: false, altKey: false, key: 'h', code: 'KeyH' },
        'darwin'
      )
    ).toBe('findAndReplace');
    expect(
      matchShortcutEvent(
        { ctrlKey: true, metaKey: false, shiftKey: true, altKey: false, key: 'E', code: 'KeyE' },
        'win32'
      )
    ).toBe('exportHtml');
  });

  it('独立 HTML 导出生成完整自包含结构并转义危险标题字符', () => {
    const html = buildStandaloneHtmlDocument({
      title: '测试<script>alert(1)</script>.md',
      bodyHtml: '<h1>标题</h1><p>正文</p>',
      theme: 'paper',
      forPrint: false
    });
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('<title>测试&lt;script&gt;alert(1)&lt;/script&gt;</title>');
    expect(html).toContain('<h1>标题</h1>');
    expect(html).toContain('@media print');
    expect(html).not.toContain('<script>alert(1)</script>');
  });

  it('全局查找替换支持单个替换、全部替换以及单次撤销恢复', () => {
    const store = useAppStore();
    store.setSourceContent('苹果 很好吃，苹果 也很甜，再买两个苹果。');
    store.openSearchBar('苹果', true);
    store.setReplaceText('雪梨');

    expect(store.replaceCurrentMatch()).toBe(true);
    expect(store.rawContent.value).toBe('雪梨 很好吃，苹果 也很甜，再买两个苹果。');

    expect(store.replaceAllMatches()).toBe(2);
    expect(store.rawContent.value).toBe('雪梨 很好吃，雪梨 也很甜，再买两个雪梨。');

    expect(store.undo()).toBe(true);
    expect(store.rawContent.value).toBe('雪梨 很好吃，苹果 也很甜，再买两个苹果。');
  });

  it('本地图片资源服务可将 Base64 图片归档至 assets/ 并安全回读 Data URL，拦截路径穿越', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'markflow_asset_test_'));
    createdTempDirs.push(tempDir);
    const docPath = path.join(tempDir, 'note.md');
    await fs.writeFile(docPath, '# 测试', 'utf-8');

    // 1x1 透明 PNG
    const onePxPngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

    const saved = await saveImageAssetToDisk({
      currentFilePath: docPath,
      rootFolderPath: tempDir,
      fileName: 'shot.png',
      mimeType: 'image/png',
      base64Data: onePxPngBase64
    });

    expect(saved.success).toBe(true);
    expect(saved.markdownPath).toMatch(/^assets\/markflow_img_.*\.png$/);

    const dataUrl = await readLocalAssetAsDataUrl({
      currentFilePath: docPath,
      rootFolderPath: tempDir,
      assetPath: saved.markdownPath ?? ''
    });
    expect(dataUrl).toMatch(/^data:image\/png;base64,/);

    const blockedTraversal = await readLocalAssetAsDataUrl({
      currentFilePath: docPath,
      rootFolderPath: tempDir,
      assetPath: '../../secret.png'
    });
    expect(blockedTraversal).toBeNull();
  });

  it('快捷插入命令过滤与动态行列表格模板生成符合预期', () => {
    const filteredTable = filterInsertCommands('biaoge');
    expect(filteredTable.some((item) => item.id === 'table')).toBe(true);

    const filteredMath = filterInsertCommands('公式');
    expect(filteredMath.some((item) => item.id === 'mathBlock')).toBe(true);

    const tableMd = buildMarkdownTableTemplate(3, 4);
    const parsedTable = parseMarkdownToDocument(tableMd);
    expect(parsedTable.blocks.length).toBe(1);
    expect(parsedTable.blocks[0].type).toBe('table');
    expect(parsedTable.blocks[0].table?.headers.length).toBe(4);
    expect(parsedTable.blocks[0].table?.rows.length).toBe(3);

    expect(buildInsertSnippet('hr')).toBe('---');
    expect(buildInsertSnippet('taskList')).toBe('- [ ] ');
  });

  it('七套内置主题元数据完整且支持独立 HTML 导出配色联动', () => {
    expect(BUILTIN_THEME_LIST.length).toBe(7);
    expect(BUILTIN_THEME_LIST.filter((t) => t.polarity === 'light').length).toBe(4);
    expect(BUILTIN_THEME_LIST.filter((t) => t.polarity === 'dark').length).toBe(3);

    for (const def of BUILTIN_THEME_LIST) {
      expect(isBuiltinThemeId(def.id)).toBe(true);
      const html = buildStandaloneHtmlDocument({
        title: `${def.label}.md`,
        bodyHtml: '<p>主题导出校验</p>',
        theme: def.id
      });
      expect(html).toContain(def.exportPalette.bgPaper);
      expect(html).toContain(def.exportPalette.accent);
    }
    expect(isBuiltinThemeId('unknown_theme')).toBe(false);
  });

  it('多文档标签页支持独立新建、切换隔离、未保存状态追踪与全关后进入空文档态', async () => {
    const store = useAppStore();
    // 先清理已有标签状态
    for (const tab of [...store.tabs.value]) {
      await store.closeTab(tab.id);
    }
    expect(store.hasActiveDocument.value).toBe(false);
    expect(store.tabs.value.length).toBe(0);

    // 新建两个独立标签
    await store.newDocument();
    const firstId = store.activeTabId.value as string;
    store.setSourceContent('# 第一份文档');

    await store.newDocument();
    const secondId = store.activeTabId.value as string;
    expect(secondId).not.toBe(firstId);
    store.setSourceContent('# 第二份文档');

    // 切换回第一份并验证内容互不覆盖且均保留未保存状态
    store.activateTab(firstId);
    expect(store.rawContent.value).toBe('# 第一份文档');
    expect(store.tabs.value.filter((t) => store.isTabDirty(t)).length).toBe(2);

    // 依次关闭全部标签，验证进入空文档状态
    await store.closeTab(firstId);
    expect(store.activeTabId.value).toBe(secondId);
    expect(store.rawContent.value).toBe('# 第二份文档');

    await store.closeTab(secondId);
    expect(store.tabs.value.length).toBe(0);
    expect(store.hasActiveDocument.value).toBe(false);
  });

  it('表格容错保护行内代码管道符并支持无外框竖线写法', () => {
    const tableMd = [
      '方法 | 作用 | 示例',
      '--- | :---: | ---:',
      'start() | 启动流程 | `a | b`',
      'stop() | 停止流程 | `c | d`'
    ].join('\n');

    const doc = parseMarkdownToDocument(tableMd);
    expect(doc.blocks.length).toBe(1);
    expect(doc.blocks[0].type).toBe('table');
    expect(doc.blocks[0].table?.headers).toEqual(['方法', '作用', '示例']);
    expect(doc.blocks[0].table?.rows[0]).toEqual(['start()', '启动流程', '`a | b`']);
  });

  it('扩展行内删除线与高亮语法解析正确', () => {
    const tokens = parseInlineTokens('保留 ~~旧内容~~ 与 ==重点内容== 文本');
    expect(tokens.some((t) => t.type === 'del' && t.content === '旧内容')).toBe(true);
    expect(tokens.some((t) => t.type === 'mark' && t.content === '重点内容')).toBe(true);
  });

  it('标签拖拽重排、关闭右侧、排版偏好及工作区跨文件搜索全部生效', async () => {
    const store = useAppStore();
    await store.closeAllTabs();

    await store.newDocument();
    const id1 = store.activeTabId.value as string;
    await store.newDocument();
    const id2 = store.activeTabId.value as string;
    await store.newDocument();
    const id3 = store.activeTabId.value as string;

    store.reorderTabs(2, 0);
    expect(store.tabs.value.map((t) => t.id)).toEqual([id3, id1, id2]);

    await store.closeRightTabs(id3);
    expect(store.tabs.value.map((t) => t.id)).toEqual([id3]);
    await store.closeAllTabs();

    store.updateTypographyPrefs({ fontSize: 'lg', paperWidth: 'wide', fontFamily: 'serif' });
    expect(store.typographyPrefs.value.fontSize).toBe('lg');
    expect(store.typographyPrefs.value.paperWidth).toBe('wide');
    expect(store.typographyPrefs.value.fontFamily).toBe('serif');
    store.resetTypographyPrefs();
    expect(store.typographyPrefs.value.fontSize).toBe('md');

    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'markflow_search_test_'));
    createdTempDirs.push(tempDir);
    await fs.writeFile(path.join(tempDir, 'alpha.md'), '# 标题\n这里包含 目标关键词 示例', 'utf-8');
    await fs.writeFile(path.join(tempDir, 'beta.md'), '另一篇无关内容', 'utf-8');

    const hits = await searchMarkdownWorkspace(tempDir, '目标关键词', false);
    expect(hits.length).toBe(1);
    expect(hits[0].fileName).toBe('alpha.md');
    expect(hits[0].line).toBe(2);
  });
});
