import type {
  MarkdownBlock,
  MarkdownBlockType,
  MarkdownListItem,
} from '../types/markflow';
import { serializeBlockToMarkdown } from './markdownParser';

/**
 * 行内文本格式编辑结果，包含更新后的文本及新选区位置
 */
export interface TextSelectionResult {
  /** 更新后的完整文本 */
  text: string;
  /** 更新后的选区起始偏移量 */
  selectionStart: number;
  /** 更新后的选区结束偏移量 */
  selectionEnd: number;
}

/**
 * 智能输入触发规则匹配结果
 */
export interface SmartInputRuleResult {
  /** 是否成功命中某条块级转换规则 */
  matched: boolean;
  /** 目标块级节点类型 */
  blockType?: MarkdownBlockType;
  /** 标题级别（1-6） */
  level?: 1 | 2 | 3 | 4 | 5 | 6;
  /** 代码块语言标签 */
  lang?: string;
  /** 去除前缀标记后的正文内容 */
  text?: string;
  /** 任务列表项初始勾选状态 */
  checked?: boolean;
  /** 保留的列表标记（如 '-'、'*'、'1.'） */
  marker?: string;
}

/**
 * 统计字符串在指定索引之前连续出现某字符的次数
 * @param text 源文本
 * @param index 位置索引（不包含该位置）
 * @param targetChar 目标字符
 * @returns 连续出现次数
 */
const countLeadingRepeatBefore = (
  text: string,
  index: number,
  targetChar: string
): number => {
  let count = 0;
  for (let i = index - 1; i >= 0 && text[i] === targetChar; i -= 1) {
    count += 1;
  }
  return count;
};

/**
 * 统计字符串从指定索引开始连续出现某字符的次数
 * @param text 源文本
 * @param index 起始位置索引
 * @param targetChar 目标字符
 * @returns 连续出现次数
 */
const countTrailingRepeatFrom = (
  text: string,
  index: number,
  targetChar: string
): number => {
  let count = 0;
  for (let i = index; i < text.length && text[i] === targetChar; i += 1) {
    count += 1;
  }
  return count;
};

/**
 * 判断外层是否存在可安全剥离的行内定界符（防止 `*` 误剥离 `**`）
 * @param text 源文本
 * @param start 选区起止点
 * @param end 选区结束点
 * @param marker 行内定界符
 * @returns 是否被该定界符直接包裹
 */
const isWrappedOutside = (
  text: string,
  start: number,
  end: number,
  marker: '**' | '*' | '`' | '~~' | '=='
): boolean => {
  const mLen = marker.length;
  if (start < mLen || end + mLen > text.length) {
    return false;
  }
  if (text.slice(start - mLen, start) !== marker || text.slice(end, end + mLen) !== marker) {
    return false;
  }
  if (marker === '*') {
    const starsBefore = countLeadingRepeatBefore(text, start, '*');
    const starsAfter = countTrailingRepeatFrom(text, end, '*');
    if (starsBefore === 2 && starsAfter === 2) {
      return false;
    }
  }
  return true;
};

/**
 * 判断选区内部首尾是否已被指定定界符包裹
 * @param selected 选区文本
 * @param marker 行内定界符
 * @returns 是否首尾包裹
 */
const isWrappedInside = (selected: string, marker: '**' | '*' | '`' | '~~' | '=='): boolean => {
  const mLen = marker.length;
  if (selected.length < mLen * 2) {
    return false;
  }
  if (!selected.startsWith(marker) || !selected.endsWith(marker)) {
    return false;
  }
  if (marker === '*') {
    const leadingStars = countTrailingRepeatFrom(selected, 0, '*');
    const trailingStars = countLeadingRepeatBefore(selected, selected.length, '*');
    if (leadingStars === 2 && trailingStars === 2) {
      return false;
    }
  }
  return true;
};

/**
 * 为选区文本切换行内格式标记（支持加粗 `**`、斜体 `*`、行内代码 `` ` `` 的包裹与取消）
 * @param text 当前完整文本
 * @param selectionStart 选区起始位置
 * @param selectionEnd 选区结束位置
 * @param marker 目标行内格式标记
 * @returns 更新后的文本及新选区位置
 */
export const toggleInlineWrap = (
  text: string,
  selectionStart: number,
  selectionEnd: number,
  marker: '**' | '*' | '`' | '~~' | '=='
): TextSelectionResult => {
  const start = Math.max(0, Math.min(selectionStart, selectionEnd, text.length));
  const end = Math.max(start, Math.min(Math.max(selectionStart, selectionEnd), text.length));
  const selected = text.slice(start, end);
  const mLen = marker.length;

  // 情况 1：选区紧邻外侧已有对应标记 -> 剥离外侧标记
  if (isWrappedOutside(text, start, end, marker)) {
    const nextText = text.slice(0, start - mLen) + selected + text.slice(end + mLen);
    return {
      text: nextText,
      selectionStart: start - mLen,
      selectionEnd: end - mLen,
    };
  }

  // 情况 2：选区本身已包含首尾标记 -> 剥离选区首尾标记
  if (isWrappedInside(selected, marker)) {
    const inner = selected.slice(mLen, selected.length - mLen);
    const nextText = text.slice(0, start) + inner + text.slice(end);
    return {
      text: nextText,
      selectionStart: start,
      selectionEnd: start + inner.length,
    };
  }

  // 情况 3：无选区（光标折叠） -> 插入成对空标记并将光标置于中间
  if (start === end) {
    const nextText = text.slice(0, start) + marker + marker + text.slice(end);
    return {
      text: nextText,
      selectionStart: start + mLen,
      selectionEnd: start + mLen,
    };
  }

  // 情况 4：普通选区 -> 在选区两侧添加标记并保持选区包裹内容
  const nextText = text.slice(0, start) + marker + selected + marker + text.slice(end);
  return {
    text: nextText,
    selectionStart: start + mLen,
    selectionEnd: end + mLen,
  };
};

/**
 * 在当前选区插入或包裹 Markdown 链接 `[text](url)`
 * @param text 当前完整文本
 * @param selectionStart 选区起始位置
 * @param selectionEnd 选区结束位置
 * @param defaultUrl 默认填充的链接地址
 * @returns 更新后的文本及聚焦到占位处的选区位置
 */
export const insertOrWrapLink = (
  text: string,
  selectionStart: number,
  selectionEnd: number,
  defaultUrl = 'https://'
): TextSelectionResult => {
  const start = Math.max(0, Math.min(selectionStart, selectionEnd, text.length));
  const end = Math.max(start, Math.min(Math.max(selectionStart, selectionEnd), text.length));
  const selected = text.slice(start, end);
  const url = defaultUrl;

  if (selected.length === 0) {
    const snippet = `[](${url})`;
    const nextText = text.slice(0, start) + snippet + text.slice(end);
    return {
      text: nextText,
      selectionStart: start + 1,
      selectionEnd: start + 1,
    };
  }

  const snippet = `[${selected}](${url})`;
  const nextText = text.slice(0, start) + snippet + text.slice(end);
  const urlStart = start + selected.length + 3;
  return {
    text: nextText,
    selectionStart: urlStart,
    selectionEnd: urlStart + url.length,
  };
};

/**
 * 从任意块级节点提取用于转为标题/正文时的纯文本
 * @param block 源块级节点
 * @returns 合并后的单行文本
 */
const extractPlainLineFromBlock = (block: MarkdownBlock): string => {
  if (block.text !== undefined) {
    return block.text.replace(/\r?\n/g, ' ').trim();
  }
  if (block.items && block.items.length > 0) {
    return block.items.map((item) => item.text).join(' ').trim();
  }
  if (block.code !== undefined) {
    return block.code.replace(/\r?\n/g, ' ').trim();
  }
  return '';
};

/**
 * 将当前块转换为指定级别标题；若当前已是同级标题则还原为普通正文段落
 * @param block 目标块级节点
 * @param level 目标标题级别（1-6）
 * @returns 转换后的新块级节点
 */
export const convertBlockToHeading = (
  block: MarkdownBlock,
  level: 1 | 2 | 3 | 4 | 5 | 6
): MarkdownBlock => {
  const plainText = extractPlainLineFromBlock(block);

  if (block.type === 'heading' && block.level === level) {
    const nextParagraph: MarkdownBlock = {
      id: block.id,
      type: 'paragraph',
      rawMarkdown: plainText,
      separatorAfter: block.separatorAfter,
      startLine: block.startLine,
      endLine: block.endLine,
      text: plainText,
    };
    return nextParagraph;
  }

  const hashes = '#'.repeat(level);
  const rawMarkdown = plainText.length > 0 ? `${hashes} ${plainText}` : `${hashes} `;
  const nextHeading: MarkdownBlock = {
    id: block.id,
    type: 'heading',
    rawMarkdown,
    separatorAfter: block.separatorAfter,
    startLine: block.startLine,
    endLine: block.endLine,
    level,
    text: plainText,
  };
  return nextHeading;
};

/**
 * 匹配单行输入智能转换规则（如 `# `、`> `、`- `、`1. `、`- [ ] `、```` ```js ````、`---`）
 * @param lineText 当前行文本
 * @returns 智能规则匹配结果
 */
export const applySmartInputRule = (lineText: string): SmartInputRuleResult => {
  // 1. 标题 # .. ###### + 空格
  const headingMatch = /^(#{1,6})\s(.*)$/.exec(lineText);
  if (headingMatch) {
    return {
      matched: true,
      blockType: 'heading',
      level: headingMatch[1].length as 1 | 2 | 3 | 4 | 5 | 6,
      text: headingMatch[2] ?? '',
    };
  }

  // 2. 任务列表 - [ ] / - [x]
  const taskMatch = /^([-*+])\s+\[([ xX])\]\s(.*)$/.exec(lineText);
  if (taskMatch) {
    return {
      matched: true,
      blockType: 'taskList',
      marker: taskMatch[1],
      checked: taskMatch[2].toLowerCase() === 'x',
      text: taskMatch[3] ?? '',
    };
  }

  // 3. 无序列表 - / * / +
  const unorderedMatch = /^([-*+])\s(.*)$/.exec(lineText);
  if (unorderedMatch) {
    return {
      matched: true,
      blockType: 'unorderedList',
      marker: unorderedMatch[1],
      text: unorderedMatch[2] ?? '',
    };
  }

  // 4. 有序列表 1.
  const orderedMatch = /^(\d+\.)\s(.*)$/.exec(lineText);
  if (orderedMatch) {
    return {
      matched: true,
      blockType: 'orderedList',
      marker: orderedMatch[1],
      text: orderedMatch[2] ?? '',
    };
  }

  // 5. 引用块 >
  const quoteMatch = /^>\s(.*)$/.exec(lineText);
  if (quoteMatch) {
    return {
      matched: true,
      blockType: 'blockquote',
      text: quoteMatch[1] ?? '',
    };
  }

  // 6. 围栏代码块 ```lang 或 ~~~lang
  const codeMatch = /^(`{3,}|~{3,})([^\s`]*)$/.exec(lineText);
  if (codeMatch) {
    const fence = codeMatch[1];
    const lang = (codeMatch[2] ?? '').trim();
    if (!(fence.startsWith('`') && lang.includes('`'))) {
      return {
        matched: true,
        blockType: 'codeBlock',
        lang,
        text: '',
      };
    }
  }

  // 7. 块级数学公式 $$
  if (/^\$\$\s*$/.test(lineText)) {
    return {
      matched: true,
      blockType: 'mathBlock',
      text: '',
    };
  }

  // 8. 水平分隔线 --- / *** / ___
  if (/^(\*{3,}|-{3,}|_{3,})\s*$/.test(lineText)) {
    return {
      matched: true,
      blockType: 'hr',
      text: '',
    };
  }

  return { matched: false };
};

/**
 * 切换任务列表中指定索引条目的勾选状态，并同步更新其 rawMarkdown
 * @param block 任务列表块级节点
 * @param itemIndex 目标任务项索引
 * @returns 更新后的新任务列表块级节点
 */
export const toggleTaskItemAt = (
  block: MarkdownBlock,
  itemIndex: number
): MarkdownBlock => {
  if (
    block.type !== 'taskList' ||
    !block.items ||
    itemIndex < 0 ||
    itemIndex >= block.items.length
  ) {
    return block;
  }

  const nextItems: MarkdownListItem[] = block.items.map((item, idx) =>
    idx === itemIndex
      ? {
          ...item,
          checked: !item.checked,
        }
      : { ...item }
  );

  const draftBlock: MarkdownBlock = {
    ...block,
    items: nextItems,
  };
  return {
    ...draftBlock,
    rawMarkdown: serializeBlockToMarkdown(draftBlock),
  };
};
