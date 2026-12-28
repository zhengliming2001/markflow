import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  parseInlineTokens,
  parseMarkdownToDocument,
  serializeDocumentToMarkdown
} from '../../src/core/markdownParser';
import {
  applySmartInputRule,
  convertBlockToHeading,
  insertOrWrapLink,
  toggleInlineWrap,
  toggleTaskItemAt
} from '../../src/core/markdownFormatter';
import type { InlineToken, MarkdownBlock } from '../../src/types/markflow';

/** 读取测试样例文件的绝对路径辅助函数 */
const readFixture = (fileName: string): string =>
  fs.readFileSync(path.resolve(process.cwd(), 'tests/fixtures', fileName), 'utf-8');

/** 扁平化提取 InlineToken 中的纯文本以便断言 */
const flattenTokenTypes = (tokens: InlineToken[]): string[] =>
  tokens.map((token) => token.type);

describe('Markdown 解析与无损往返引擎', () => {
  it('能够完整解析 sampleFull.md 中的全部块级元素并实现字节级无损往返', () => {
    const sampleRaw = readFixture('sampleFull.md');
    const doc = parseMarkdownToDocument(sampleRaw);

    expect(doc.blocks.length).toBeGreaterThanOrEqual(15);
    expect(serializeDocumentToMarkdown(doc)).toBe(sampleRaw);

    const blockTypes = new Set(doc.blocks.map((block) => block.type));
    expect(blockTypes.has('heading')).toBe(true);
    expect(blockTypes.has('paragraph')).toBe(true);
    expect(blockTypes.has('blockquote')).toBe(true);
    expect(blockTypes.has('unorderedList')).toBe(true);
    expect(blockTypes.has('orderedList')).toBe(true);
    expect(blockTypes.has('taskList')).toBe(true);
    expect(blockTypes.has('table')).toBe(true);
    expect(blockTypes.has('codeBlock')).toBe(true);
    expect(blockTypes.has('hr')).toBe(true);

    const headings = doc.blocks.filter((block) => block.type === 'heading');
    expect(headings.map((h) => h.level)).toEqual([1, 2, 3, 4, 5, 6]);

    const codeBlocks = doc.blocks.filter((block) => block.type === 'codeBlock');
    expect(codeBlocks.length).toBeGreaterThanOrEqual(2);
    expect(codeBlocks.map((b) => b.lang)).toEqual(
      expect.arrayContaining(['typescript', 'bash'])
    );

    const tableBlock = doc.blocks.find((block) => block.type === 'table');
    expect(tableBlock?.table?.alignments).toEqual([
      'left',
      'center',
      'right',
      'center'
    ]);
    expect(tableBlock?.table?.rows.length).toBeGreaterThanOrEqual(4);
  });

  it('能够无损往返 edgeCases.md 并处理嵌套缩进列表、多反引号、波浪线与未闭合代码块', () => {
    const edgeRaw = readFixture('edgeCases.md');
    const doc = parseMarkdownToDocument(edgeRaw);

    expect(serializeDocumentToMarkdown(doc)).toBe(edgeRaw);

    const listBlocks = doc.blocks.filter(
      (block) =>
        block.type === 'unorderedList' || block.type === 'orderedList'
    );
    const allListItems = listBlocks.flatMap((block) => block.items ?? []);
    expect(allListItems.some((item) => item.indent === 2)).toBe(true);
    expect(allListItems.some((item) => item.indent === 4)).toBe(true);
    expect(allListItems.some((item) => item.marker === '*')).toBe(true);

    const codeBlocks = doc.blocks.filter((block) => block.type === 'codeBlock');
    expect(codeBlocks.length).toBe(3);
    expect(codeBlocks[0]?.fenceChar).toBe('`');
    expect(codeBlocks[0]?.fenceLength).toBe(4);
    expect(codeBlocks[0]?.code).toContain('```ts');

    expect(codeBlocks[1]?.fenceChar).toBe('~');
    expect(codeBlocks[1]?.fenceLength).toBe(3);
    expect(codeBlocks[1]?.lang).toBe('bash');

    expect(codeBlocks[2]?.lang).toBe('typescript');
    expect(codeBlocks[2]?.code).toContain('unclosedBlock = true');
  });

  it('能够完整保留 CRLF 换行风格及文档首尾空行实现严格往返', () => {
    const crlfMarkdown =
      '\r\n# CRLF Title\r\n\r\nFirst line.\r\nSecond line.\r\n\r\n';
    const doc = parseMarkdownToDocument(crlfMarkdown);

    expect(doc.lineEnding).toBe('\r\n');
    expect(serializeDocumentToMarkdown(doc)).toBe(crlfMarkdown);
  });

  it('能够处理空文档与纯空白文档的解析与往返', () => {
    const emptyDoc = parseMarkdownToDocument('');
    expect(emptyDoc.blocks).toEqual([]);
    expect(serializeDocumentToMarkdown(emptyDoc)).toBe('');

    const blankDoc = parseMarkdownToDocument('\n\n   \n');
    expect(serializeDocumentToMarkdown(blankDoc)).toBe('\n\n   \n');
  });

  it('能够正确切分含转义管道符 \\| 与不等长列的 GFM 表格', () => {
    const tableMarkdown = [
      '| 字段名 | 说明 | 值 |',
      '| :--- | :---: | ---: |',
      '| col_a | 支持 `a \\| b` 表达式 | 100 |',
      '| col_b | 短行补齐 |',
      '| col_c | 多余列截断 | 200 | extra_ignored |'
    ].join('\n');

    const doc = parseMarkdownToDocument(tableMarkdown);
    const tableBlock = doc.blocks.find((block) => block.type === 'table');

    expect(tableBlock).toBeDefined();
    expect(tableBlock?.table?.headers).toEqual(['字段名', '说明', '值']);
    expect(tableBlock?.table?.rows[0]).toEqual([
      'col_a',
      '支持 `a | b` 表达式',
      '100'
    ]);
    expect(tableBlock?.table?.rows[1]?.length).toBe(3);
    expect(tableBlock?.table?.rows[1]?.[2]).toBe('');
    expect(tableBlock?.table?.rows[2]?.length).toBe(3);
    expect(tableBlock?.table?.rows[2]?.[2]).toBe('200');
  });
});

describe('行内 Token 解析与词内下划线保护', () => {
  it('能够解析加粗、斜体、行内代码与链接且不将代码内部语法二次解析', () => {
    const tokens = parseInlineTokens(
      '前缀 **加粗** 与 *斜体* 和 `**not_bold**` 以及 [文档](https://example.com "示例")'
    );
    const types = flattenTokenTypes(tokens);

    expect(types).toContain('strong');
    expect(types).toContain('em');
    expect(types).toContain('code');
    expect(types).toContain('link');

    const codeToken = tokens.find((t) => t.type === 'code');
    expect(codeToken?.content).toBe('**not_bold**');

    const linkToken = tokens.find((t) => t.type === 'link');
    expect(linkToken?.content).toBe('文档');
    expect(linkToken?.href).toBe('https://example.com');
    expect(linkToken?.title).toBe('示例');
  });

  it('能够保护词内下划线不被误解析为斜体，同时保留独立 _斜体_ 解析', () => {
    const tokens = parseInlineTokens(
      '变量 header_wrap_container 与 user_profile_id 保持原样，而 _italic_text_ 正常解析'
    );

    const emTokens = tokens.filter((t) => t.type === 'em');
    expect(emTokens.length).toBe(1);
    expect(emTokens[0]?.content).toBe('italic_text');

    const combinedText = tokens
      .filter((t) => t.type === 'text')
      .map((t) => t.content)
      .join('');
    expect(combinedText).toContain('header_wrap_container');
    expect(combinedText).toContain('user_profile_id');
  });
});

describe('行内格式化与块级编辑转换', () => {
  it('toggleInlineWrap 能够对选区进行加粗/斜体/行内代码的包裹与取消', () => {
    const boldAdded = toggleInlineWrap('hello world', 6, 11, '**');
    expect(boldAdded.text).toBe('hello **world**');

    const boldRemoved = toggleInlineWrap(
      boldAdded.text,
      boldAdded.selectionStart,
      boldAdded.selectionEnd,
      '**'
    );
    expect(boldRemoved.text).toBe('hello world');

    const codeAdded = toggleInlineWrap('run cmd now', 4, 7, '`');
    expect(codeAdded.text).toBe('run `cmd` now');

    const italicAdded = toggleInlineWrap('key point', 0, 3, '*');
    expect(italicAdded.text).toBe('*key* point');
  });

  it('insertOrWrapLink 能够将选中文本包裹为 Markdown 链接或插入空链接模板', () => {
    const wrapped = insertOrWrapLink(
      '参考 Markflow 指南',
      3,
      11,
      'https://example.com'
    );
    expect(wrapped.text).toBe('参考 [Markflow](https://example.com) 指南');

    const inserted = insertOrWrapLink('点击此处', 4, 4, 'https://example.com');
    expect(inserted.text).toContain('](https://example.com)');
  });

  it('convertBlockToHeading 能够将段落转为指定级标题并在同级再按时还原为正文', () => {
    const paragraphBlock: MarkdownBlock = {
      id: 'b1',
      type: 'paragraph',
      rawMarkdown: '标题文本',
      separatorAfter: '\n\n',
      startLine: 0,
      endLine: 0,
      text: '标题文本'
    };

    const h2Block = convertBlockToHeading(paragraphBlock, 2);
    expect(h2Block.type).toBe('heading');
    expect(h2Block.level).toBe(2);
    expect(h2Block.rawMarkdown).toBe('## 标题文本');

    const h4Block = convertBlockToHeading(h2Block, 4);
    expect(h4Block.type).toBe('heading');
    expect(h4Block.level).toBe(4);
    expect(h4Block.rawMarkdown).toBe('#### 标题文本');

    const revertedBlock = convertBlockToHeading(h4Block, 4);
    expect(revertedBlock.type).toBe('paragraph');
    expect(revertedBlock.level).toBeUndefined();
    expect(revertedBlock.rawMarkdown).toBe('标题文本');
  });

  it('applySmartInputRule 能够识别标题、引用、列表、任务项、代码块与分隔线输入规则', () => {
    const ruleCases = [
      { input: '### 小节标题', expectedType: 'heading', expectedLevel: 3 },
      { input: '> 引用一句', expectedType: 'blockquote' },
      { input: '- 无序条目', expectedType: 'unorderedList' },
      { input: '1. 有序条目', expectedType: 'orderedList' },
      { input: '- [ ] 待办事项', expectedType: 'taskList' },
      { input: '```typescript', expectedType: 'codeBlock', expectedLang: 'typescript' },
      { input: '---', expectedType: 'hr' }
    ] as const;

    for (const ruleCase of ruleCases) {
      const result = applySmartInputRule(ruleCase.input);
      expect(result.matched).toBe(true);
      expect(result.blockType).toBe(ruleCase.expectedType);
      if ('expectedLevel' in ruleCase) {
        expect(result.level).toBe(ruleCase.expectedLevel);
      }
      if ('expectedLang' in ruleCase) {
        expect(result.lang).toBe(ruleCase.expectedLang);
      }
    }

    expect(applySmartInputRule('普通正文内容').matched).toBe(false);
  });

  it('toggleTaskItemAt 能够切换指定索引任务项的勾选状态并同步 rawMarkdown', () => {
    const doc = parseMarkdownToDocument('- [ ] 任务一\n- [x] 任务二');
    const taskBlock = doc.blocks[0];
    expect(taskBlock?.type).toBe('taskList');

    const checkedBlock = toggleTaskItemAt(taskBlock!, 0);
    expect(checkedBlock.items?.[0]?.checked).toBe(true);
    expect(checkedBlock.items?.[1]?.checked).toBe(true);
    expect(checkedBlock.rawMarkdown).toContain('- [x] 任务一');

    const uncheckedBlock = toggleTaskItemAt(checkedBlock, 1);
    expect(uncheckedBlock.items?.[1]?.checked).toBe(false);
    expect(uncheckedBlock.rawMarkdown).toContain('- [ ] 任务二');
  });
});
