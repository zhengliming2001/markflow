import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseMarkdownToDocument } from '../../src/core/markdownParser';
import {
  extractOutlineFromBlocks,
  extractOutlineFromMarkdown
} from '../../src/core/outlineExtractor';
import { computeDocumentStats } from '../../src/core/documentStats';

/** 读取测试样例文件的辅助函数 */
const readFixture = (fileName: string): string =>
  fs.readFileSync(path.resolve(process.cwd(), 'tests/fixtures', fileName), 'utf-8');

describe('大纲提取与文档实时同步', () => {
  it('能够从块列表与原始 Markdown 同步提取 H1–H6 层级大纲', () => {
    const sampleRaw = readFixture('sampleFull.md');
    const doc = parseMarkdownToDocument(sampleRaw);

    const fromBlocks = extractOutlineFromBlocks(doc.blocks);
    const fromMarkdown = extractOutlineFromMarkdown(sampleRaw);

    expect(fromBlocks.length).toBe(6);
    expect(fromMarkdown.length).toBe(6);
    expect(fromBlocks.map((item) => item.level)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(fromMarkdown.map((item) => item.level)).toEqual([1, 2, 3, 4, 5, 6]);

    expect(fromBlocks[0]?.text).toContain('Markflow');
    expect(fromBlocks[0]?.line).toBe(0);
    expect(fromBlocks[0]?.blockId).toBeTruthy();

    const uniqueIds = new Set(fromBlocks.map((item) => item.id));
    expect(uniqueIds.size).toBe(fromBlocks.length);
  });

  it('能够忽略围栏代码块内部的井号注释，不误识别为标题大纲', () => {
    const edgeRaw = readFixture('edgeCases.md');
    const outline = extractOutlineFromMarkdown(edgeRaw);

    expect(outline.length).toBe(1);
    expect(outline[0]?.level).toBe(1);
    expect(outline[0]?.text).toContain('边界用例测试集合');
  });

  it('在标题文本或层级修改后能够实时反映最新大纲', () => {
    const initial = '# 一级标题\n\n正文段落\n\n## 二级标题';
    const updated = '# 一级标题\n\n正文段落\n\n### 降级后的三级标题\n\n## 新增二级';

    const initialOutline = extractOutlineFromMarkdown(initial);
    const updatedOutline = extractOutlineFromMarkdown(updated);

    expect(initialOutline.map((i) => i.level)).toEqual([1, 2]);
    expect(updatedOutline.map((i) => i.level)).toEqual([1, 3, 2]);
    expect(updatedOutline[1]?.text).toBe('降级后的三级标题');
  });
});

describe('中英混排字数、字符数与阅读时长统计', () => {
  it('空文档与纯空白文档的字数为 0 且阅读时长严格为 0 分钟', () => {
    const emptyStats = computeDocumentStats('');
    expect(emptyStats).toEqual({
      wordCount: 0,
      charCountNoSpaces: 0,
      charCountWithSpaces: 0,
      readingMinutes: 0
    });

    const whitespaceStats = computeDocumentStats('   \n\t \n  ');
    expect(whitespaceStats.wordCount).toBe(0);
    expect(whitespaceStats.charCountNoSpaces).toBe(0);
    expect(whitespaceStats.readingMinutes).toBe(0);
  });

  it('非空短文档即使只有几个词也返回最小 1 分钟阅读时长', () => {
    const shortStats = computeDocumentStats('Hello 世界');
    expect(shortStats.wordCount).toBe(3);
    expect(shortStats.charCountNoSpaces).toBe(7);
    expect(shortStats.charCountWithSpaces).toBe(8);
    expect(shortStats.readingMinutes).toBe(1);
  });

  it('能够准确统计中英混排字数、含/不含空格字符数，并按篇幅增长阅读时间', () => {
    const mixedText = 'Markflow 支持 Markdown 实时预览与双主题切换';
    const mixedStats = computeDocumentStats(mixedText);

    // 英文单词: Markflow, Markdown (2) + 中文汉字: 支持实时预览与双主题切换 (12) = 14
    expect(mixedStats.wordCount).toBe(14);
    expect(mixedStats.charCountWithSpaces).toBe(mixedText.length);
    expect(mixedStats.charCountNoSpaces).toBe(mixedText.replace(/\s+/g, '').length);
    expect(mixedStats.readingMinutes).toBe(1);

    const longText = Array.from({ length: 700 }, () => '文字').join('');
    const longStats = computeDocumentStats(longText);
    expect(longStats.wordCount).toBe(1400);
    expect(longStats.readingMinutes).toBeGreaterThan(1);
  });
});
