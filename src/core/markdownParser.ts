import type {
  InlineToken,
  MarkdownBlock,
  MarkdownBlockType,
  MarkdownDocument,
  MarkdownListItem,
  MarkdownTableData,
  TableAlign,
} from '../types/markflow';

/**
 * 原始文本行及其原始换行符
 */
interface RawLine {
  /** 不含换行符的行文本 */
  text: string;
  /** 该行末尾原始换行符 */
  ending: string;
  /** 0-indexed 行号 */
  index: number;
}

/**
 * 内部单块解析辅助结果
 */
interface ParsedBlockResult {
  /** 解析生成的块级节点 */
  block: MarkdownBlock;
  /** 下一待解析行索引 */
  nextIndex: number;
}

/**
 * 自增块 ID 计数器，保证新创建块 ID 在运行时唯一
 */
let nextBlockSequence = 0;

/**
 * 自增列表项 ID 计数器
 */
let nextListItemSequence = 0;

/**
 * 匹配 ATX 标题的正则表达式（1-6 个 # 后接空白或行尾）
 */
const HEADING_PATTERN = /^\s{0,3}(#{1,6})(?:[ \t]+(.*)|)$/;

/**
 * 匹配水平分隔线的正则表达式
 */
const HR_PATTERN = /^\s{0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/;

/**
 * 匹配围栏代码块起始行的正则表达式
 */
const FENCE_OPEN_PATTERN = /^\s{0,3}(`{3,}|~{3,})(.*)$/;

/**
 * 匹配块级数学公式起始行（$$）的正则表达式
 */
const MATH_BLOCK_OPEN_PATTERN = /^\s{0,3}\$\$(.*)$/;

/**
 * 匹配任务列表项的正则表达式
 */
const TASK_ITEM_PATTERN = /^(\s*)([-*+])\s+\[([ xX])\](?:\s+(.*))?$/;

/**
 * 匹配无序列表项的正则表达式
 */
const UNORDERED_ITEM_PATTERN = /^(\s*)([-*+])\s+(.*)$/;

/**
 * 匹配有序列表项的正则表达式
 */
const ORDERED_ITEM_PATTERN = /^(\s*)(\d+\.)\s+(.*)$/;

/**
 * 匹配引用块行的正则表达式
 */
const BLOCKQUOTE_PATTERN = /^\s{0,3}>(.*)$/;

/**
 * 匹配表格分隔符单元格的正则表达式
 */
const TABLE_ALIGN_CELL_PATTERN = /^\s*:?-{1,}:?\s*$/;

/**
 * 可被反斜杠转义的 ASCII 标点字符集合
 */
const ESCAPABLE_PUNCTUATION = new Set<string>([
  '!', '"', '#', '$', '%', '&', "'", '(', ')', '*', '+', ',', '-', '.', '/',
  ':', ';', '<', '=', '>', '?', '@', '[', '\\', ']', '^', '_', '`', '{', '|', '}', '~',
]);

/**
 * 生成不与已用集合冲突的块级节点唯一标识
 * @param usedIds 已占用的块级标识集合
 * @returns 新的唯一块级标识
 */
const allocateBlockId = (usedIds: Set<string>): string => {
  let candidate = '';
  do {
    nextBlockSequence += 1;
    candidate = `mf_block_${nextBlockSequence}`;
  } while (usedIds.has(candidate));
  usedIds.add(candidate);
  return candidate;
};

/**
 * 生成不与已用集合冲突的列表项唯一标识
 * @param usedIds 已占用的列表项标识集合
 * @returns 新的唯一列表项标识
 */
const allocateListItemId = (usedIds: Set<string>): string => {
  let candidate = '';
  do {
    nextListItemSequence += 1;
    candidate = `mf_item_${nextListItemSequence}`;
  } while (usedIds.has(candidate));
  usedIds.add(candidate);
  return candidate;
};

/**
 * 按原始换行符切分文本，精确保留每行的换行符信息
 * @param input 原始 Markdown 文本
 * @returns 原始文本行数组
 */
const splitLinesWithEndings = (input: string): RawLine[] => {
  if (input.length === 0) {
    return [];
  }
  const lines: RawLine[] = [];
  let lineStart = 0;
  let lineIndex = 0;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (ch === '\r' && input[i + 1] === '\n') {
      lines.push({
        text: input.slice(lineStart, i),
        ending: '\r\n',
        index: lineIndex,
      });
      lineIndex += 1;
      i += 1;
      lineStart = i + 1;
    } else if (ch === '\n') {
      lines.push({
        text: input.slice(lineStart, i),
        ending: '\n',
        index: lineIndex,
      });
      lineIndex += 1;
      lineStart = i + 1;
    }
  }

  if (lineStart < input.length) {
    lines.push({
      text: input.slice(lineStart),
      ending: '',
      index: lineIndex,
    });
  }

  return lines;
};

/**
 * 判断某行是否为空白行
 * @param line 文本行内容
 * @returns 是否仅包含空白字符
 */
const isBlankLine = (line: string): boolean => line.trim().length === 0;

/**
 * 拼接指定行区间为块的原始 Markdown（不包含末行换行符）
 * @param lines 全量原始文本行数组
 * @param startLine 起始行索引
 * @param endLine 结束行索引（含）
 * @returns 块的原始 Markdown 片段
 */
const sliceBlockRawMarkdown = (lines: RawLine[], startLine: number, endLine: number): string => {
  let raw = '';
  for (let i = startLine; i <= endLine; i += 1) {
    raw += lines[i].text;
    if (i < endLine) {
      raw += lines[i].ending;
    }
  }
  return raw;
};

/**
 * 检测某行是否为合法的围栏代码块起始行
 * @param line 文本行内容
 * @returns 若匹配则返回围栏字符、长度与语言标签，否则返回 null
 */
const matchFenceOpen = (
  line: string
): { fenceChar: '`' | '~'; fenceLength: number; lang: string } | null => {
  const matched = FENCE_OPEN_PATTERN.exec(line);
  if (!matched) {
    return null;
  }
  const fence = matched[1];
  const fenceChar = fence[0] as '`' | '~';
  const infoString = matched[2] ?? '';
  if (fenceChar === '`' && infoString.includes('`')) {
    return null;
  }
  return {
    fenceChar,
    fenceLength: fence.length,
    lang: infoString.trim(),
  };
};

/**
 * 判断某行是否为围栏代码块闭合行
 * @param line 文本行内容
 * @param fenceChar 开启围栏字符
 * @param fenceLength 开启围栏长度
 * @returns 是否为合法闭合行
 */
const isFenceCloseLine = (
  line: string,
  fenceChar: '`' | '~',
  fenceLength: number
): boolean => {
  const trimmed = line.replace(/^\s{0,3}/, '').trimEnd();
  if (trimmed.length < fenceLength) {
    return false;
  }
  for (let i = 0; i < trimmed.length; i += 1) {
    if (trimmed[i] !== fenceChar) {
      return false;
    }
  }
  return true;
};

/**
 * 按未转义管道符切分 GFM 表格行单元格，正确区分反斜杠转义及行内代码 `` `...` `` 内部管道符
 * @param line 表格单行文本
 * @returns 清理首尾空白并反转义后的单元格文本数组
 */
const splitTableRowCells = (line: string): string[] => {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) {
    trimmed = trimmed.slice(1);
  }
  if (trimmed.endsWith('|')) {
    let backslashCount = 0;
    for (let i = trimmed.length - 2; i >= 0 && trimmed[i] === '\\'; i -= 1) {
      backslashCount += 1;
    }
    if (backslashCount % 2 === 0) {
      trimmed = trimmed.slice(0, -1);
    }
  }

  const cells: string[] = [];
  let current = '';
  let inCodeTickCount = 0;

  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === '\\' && i + 1 < trimmed.length) {
      const nextCh = trimmed[i + 1];
      if (nextCh === '|' && inCodeTickCount > 0) {
        current += '|';
        i += 1;
        continue;
      }
      if (inCodeTickCount === 0) {
        if (nextCh === '\\') {
          current += '\\';
          i += 1;
          continue;
        }
        if (nextCh === '|') {
          current += '|';
          i += 1;
          continue;
        }
      }
    }
    if (ch === '`') {
      let tickRun = 0;
      while (i + tickRun < trimmed.length && trimmed[i + tickRun] === '`') {
        tickRun += 1;
      }
      current += trimmed.slice(i, i + tickRun);
      if (inCodeTickCount === 0) {
        inCodeTickCount = tickRun;
      } else if (inCodeTickCount === tickRun) {
        inCodeTickCount = 0;
      }
      i += tickRun - 1;
      continue;
    }
    if (ch === '|' && inCodeTickCount === 0) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
};

/**
 * 解析表格分隔行，提取各列对齐方式（容错前导缩进、单短横线与缺失外框管道符）
 * @param line 潜在的表格分隔行
 * @param expectedColumns 期望列数
 * @returns 对齐方式数组，若非合法分隔行则返回 null
 */
const parseTableAlignments = (line: string, expectedColumns: number): TableAlign[] | null => {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) {
    return null;
  }
  const rawCells = splitTableRowCells(trimmed);
  if (rawCells.length !== expectedColumns || rawCells.length === 0) {
    return null;
  }
  const alignments: TableAlign[] = [];
  for (const cell of rawCells) {
    if (!TABLE_ALIGN_CELL_PATTERN.test(cell)) {
      return null;
    }
    const clean = cell.trim();
    const startsColon = clean.startsWith(':');
    const endsColon = clean.endsWith(':');
    if (startsColon && endsColon) {
      alignments.push('center');
    } else if (startsColon) {
      alignments.push('left');
    } else if (endsColon) {
      alignments.push('right');
    } else {
      alignments.push('none');
    }
  }
  return alignments;
};

/**
 * 检测某行是否为合法的块级数学公式（`$$`）起始行
 * @param line 文本行内容
 * @returns 单行闭合公式或跨行起始标记；不匹配返回 null
 */
const matchMathBlockOpen = (
  line: string
): { singleLine: boolean; formula: string } | null => {
  const matched = MATH_BLOCK_OPEN_PATTERN.exec(line);
  if (!matched) {
    return null;
  }
  const rest = matched[1] ?? '';
  const trimmedRest = rest.trim();
  if (trimmedRest.length >= 2 && trimmedRest.endsWith('$$')) {
    return {
      singleLine: true,
      formula: trimmedRest.slice(0, -2).trim()
    };
  }
  if (trimmedRest.length === 0) {
    return { singleLine: false, formula: '' };
  }
  return { singleLine: false, formula: rest };
};

/**
 * 判断某行是否为块级数学公式闭合行（`$$`）
 * @param line 文本行内容
 * @returns 是否为合法闭合行
 */
const isMathBlockCloseLine = (line: string): boolean => /^\s{0,3}\$\$\s*$/.test(line);

/**
 * 识别当前行是否可作为非段落块起始，用于中止段落合并
 * @param lines 全量原始文本行数组
 * @param index 当前行索引
 * @returns 是否应当中断段落
 */
const canInterruptParagraph = (lines: RawLine[], index: number): boolean => {
  const line = lines[index].text;
  if (isBlankLine(line)) {
    return true;
  }
  if (matchFenceOpen(line) !== null) {
    return true;
  }
  if (matchMathBlockOpen(line) !== null) {
    return true;
  }
  if (HEADING_PATTERN.test(line)) {
    return true;
  }
  if (HR_PATTERN.test(line)) {
    return true;
  }
  if (BLOCKQUOTE_PATTERN.test(line)) {
    return true;
  }
  if (
    TASK_ITEM_PATTERN.test(line) ||
    UNORDERED_ITEM_PATTERN.test(line) ||
    ORDERED_ITEM_PATTERN.test(line)
  ) {
    return true;
  }
  if (line.includes('|') && index + 1 < lines.length) {
    const headerCells = splitTableRowCells(line);
    if (parseTableAlignments(lines[index + 1].text, headerCells.length) !== null) {
      return true;
    }
  }
  return false;
};

/**
 * 判定文本行所属的列表类型及其结构属性
 * @param line 文本行内容
 * @returns 列表类型与条目详情，若非列表项则返回 null
 */
const matchListLine = (
  line: string
): {
  listType: 'taskList' | 'unorderedList' | 'orderedList';
  indent: number;
  marker: string;
  text: string;
  checked?: boolean;
} | null => {
  const taskMatch = TASK_ITEM_PATTERN.exec(line);
  if (taskMatch) {
    return {
      listType: 'taskList',
      indent: taskMatch[1].length,
      marker: taskMatch[2],
      checked: taskMatch[3].toLowerCase() === 'x',
      text: taskMatch[4] ?? '',
    };
  }
  const unorderedMatch = UNORDERED_ITEM_PATTERN.exec(line);
  if (unorderedMatch) {
    return {
      listType: 'unorderedList',
      indent: unorderedMatch[1].length,
      marker: unorderedMatch[2],
      text: unorderedMatch[3] ?? '',
    };
  }
  const orderedMatch = ORDERED_ITEM_PATTERN.exec(line);
  if (orderedMatch) {
    return {
      listType: 'orderedList',
      indent: orderedMatch[1].length,
      marker: orderedMatch[2],
      text: orderedMatch[3] ?? '',
    };
  }
  return null;
};

/**
 * 清理 ATX 标题行尾可选的闭合 # 号序列
 * @param rawHeadingText 标题井号后的原始文本
 * @returns 清理后的标题文本
 */
const stripTrailingHeadingHashes = (rawHeadingText: string): string => {
  const trimmed = rawHeadingText.trimEnd();
  if (trimmed.length === 0) {
    return '';
  }
  if (/^#+$/.test(trimmed)) {
    return '';
  }
  return trimmed.replace(/[ \t]+#+$/, '').trimEnd();
};

/**
 * 从指定行索引开始解析单个块级节点
 * @param lines 全量原始文本行数组
 * @param startIndex 当前起始行索引
 * @param usedBlockIds 已占用块 ID 集合
 * @param usedItemIds 已占用列表项 ID 集合
 * @returns 单块解析结果与下一行索引
 */
const parseNextBlock = (
  lines: RawLine[],
  startIndex: number,
  usedBlockIds: Set<string>,
  usedItemIds: Set<string>
): ParsedBlockResult => {
  const currentLine = lines[startIndex].text;

  // 1. 围栏代码块
  const fenceOpen = matchFenceOpen(currentLine);
  if (fenceOpen) {
    let endLine = lines.length - 1;
    let foundClose = false;
    for (let i = startIndex + 1; i < lines.length; i += 1) {
      if (isFenceCloseLine(lines[i].text, fenceOpen.fenceChar, fenceOpen.fenceLength)) {
        endLine = i;
        foundClose = true;
        break;
      }
    }
    const contentEndLine = foundClose ? endLine - 1 : endLine;
    const codeLines: string[] = [];
    for (let i = startIndex + 1; i <= contentEndLine; i += 1) {
      codeLines.push(lines[i].text);
    }
    const block: MarkdownBlock = {
      id: allocateBlockId(usedBlockIds),
      type: 'codeBlock',
      rawMarkdown: sliceBlockRawMarkdown(lines, startIndex, endLine),
      separatorAfter: '',
      startLine: startLineOf(lines, startIndex),
      endLine: lines[endLine].index,
      lang: fenceOpen.lang,
      fenceChar: fenceOpen.fenceChar,
      fenceLength: fenceOpen.fenceLength,
      code: codeLines.join('\n'),
    };
    return { block, nextIndex: endLine + 1 };
  }

  // 1b. 块级数学公式（$$ ... $$）
  const mathOpen = matchMathBlockOpen(currentLine);
  if (mathOpen) {
    if (mathOpen.singleLine) {
      const block: MarkdownBlock = {
        id: allocateBlockId(usedBlockIds),
        type: 'mathBlock',
        rawMarkdown: sliceBlockRawMarkdown(lines, startIndex, startIndex),
        separatorAfter: '',
        startLine: startLineOf(lines, startIndex),
        endLine: lines[startIndex].index,
        formula: mathOpen.formula,
      };
      return { block, nextIndex: startIndex + 1 };
    }

    let endLine = lines.length - 1;
    let foundClose = false;
    let trailingSameLineFormula = '';
    for (let i = startIndex + 1; i < lines.length; i += 1) {
      const curText = lines[i].text;
      if (isMathBlockCloseLine(curText)) {
        endLine = i;
        foundClose = true;
        break;
      }
      const closeSuffixMatch = /^(.*?)\$\$\s*$/.exec(curText);
      if (closeSuffixMatch) {
        trailingSameLineFormula = closeSuffixMatch[1];
        endLine = i;
        foundClose = true;
        break;
      }
    }

    const formulaLines: string[] = [];
    if (mathOpen.formula.trim().length > 0) {
      formulaLines.push(mathOpen.formula);
    }
    const bodyEnd = foundClose ? endLine - 1 : endLine;
    for (let i = startIndex + 1; i <= bodyEnd; i += 1) {
      formulaLines.push(lines[i].text);
    }
    if (trailingSameLineFormula.trim().length > 0) {
      formulaLines.push(trailingSameLineFormula);
    }

    const block: MarkdownBlock = {
      id: allocateBlockId(usedBlockIds),
      type: 'mathBlock',
      rawMarkdown: sliceBlockRawMarkdown(lines, startIndex, endLine),
      separatorAfter: '',
      startLine: startLineOf(lines, startIndex),
      endLine: lines[endLine].index,
      formula: formulaLines.join('\n'),
    };
    return { block, nextIndex: endLine + 1 };
  }

  // 2. ATX 标题
  const headingMatch = HEADING_PATTERN.exec(currentLine);
  if (headingMatch) {
    const level = headingMatch[1].length as 1 | 2 | 3 | 4 | 5 | 6;
    const text = stripTrailingHeadingHashes(headingMatch[2] ?? '');
    const block: MarkdownBlock = {
      id: allocateBlockId(usedBlockIds),
      type: 'heading',
      rawMarkdown: sliceBlockRawMarkdown(lines, startIndex, startIndex),
      separatorAfter: '',
      startLine: lines[startIndex].index,
      endLine: lines[startIndex].index,
      level,
      text,
    };
    return { block, nextIndex: startIndex + 1 };
  }

  // 3. 水平分隔线（需在列表前检测，避免 --- 被误判；且无管道符，不冲突表格）
  if (HR_PATTERN.test(currentLine)) {
    const block: MarkdownBlock = {
      id: allocateBlockId(usedBlockIds),
      type: 'hr',
      rawMarkdown: sliceBlockRawMarkdown(lines, startIndex, startIndex),
      separatorAfter: '',
      startLine: lines[startIndex].index,
      endLine: lines[startIndex].index,
    };
    return { block, nextIndex: startIndex + 1 };
  }

  // 4. GFM 表格
  if (currentLine.includes('|') && startIndex + 1 < lines.length) {
    const headers = splitTableRowCells(currentLine);
    const alignments = parseTableAlignments(lines[startIndex + 1].text, headers.length);
    if (alignments !== null) {
      let endLine = startIndex + 1;
      const rows: string[][] = [];
      for (let i = startIndex + 2; i < lines.length; i += 1) {
        const rowLine = lines[i].text;
        if (isBlankLine(rowLine) || !rowLine.includes('|')) {
          break;
        }
        if (
          matchFenceOpen(rowLine) !== null ||
          HEADING_PATTERN.test(rowLine) ||
          HR_PATTERN.test(rowLine) ||
          BLOCKQUOTE_PATTERN.test(rowLine) ||
          matchListLine(rowLine) !== null
        ) {
          break;
        }
        rows.push(splitTableRowCells(rowLine));
        endLine = i;
      }
      const normalizedTable = normalizeTableData({
        headers,
        alignments,
        rows,
      });
      const block: MarkdownBlock = {
        id: allocateBlockId(usedBlockIds),
        type: 'table',
        rawMarkdown: sliceBlockRawMarkdown(lines, startIndex, endLine),
        separatorAfter: '',
        startLine: lines[startIndex].index,
        endLine: lines[endLine].index,
        table: normalizedTable,
      };
      return { block, nextIndex: endLine + 1 };
    }
  }

  // 5. 引用块
  if (BLOCKQUOTE_PATTERN.test(currentLine)) {
    let endLine = startIndex;
    const quoteLines: string[] = [];
    for (let i = startIndex; i < lines.length; i += 1) {
      const qMatch = BLOCKQUOTE_PATTERN.exec(lines[i].text);
      if (!qMatch) {
        break;
      }
      const afterArrow = qMatch[1] ?? '';
      quoteLines.push(afterArrow.startsWith(' ') ? afterArrow.slice(1) : afterArrow);
      endLine = i;
    }
    const block: MarkdownBlock = {
      id: allocateBlockId(usedBlockIds),
      type: 'blockquote',
      rawMarkdown: sliceBlockRawMarkdown(lines, startIndex, endLine),
      separatorAfter: '',
      startLine: lines[startIndex].index,
      endLine: lines[endLine].index,
      text: quoteLines.join('\n'),
    };
    return { block, nextIndex: endLine + 1 };
  }

  // 6. 任务列表 / 无序列表 / 有序列表
  const firstListItem = matchListLine(currentLine);
  if (firstListItem) {
    const items: MarkdownListItem[] = [];
    let endLine = startIndex;
    for (let i = startIndex; i < lines.length; i += 1) {
      const nextItem = matchListLine(lines[i].text);
      if (!nextItem || nextItem.listType !== firstListItem.listType) {
        break;
      }
      const item: MarkdownListItem = {
        id: allocateListItemId(usedItemIds),
        text: nextItem.text,
        marker: nextItem.marker,
        indent: nextItem.indent,
      };
      if (nextItem.listType === 'taskList') {
        item.checked = Boolean(nextItem.checked);
      }
      items.push(item);
      endLine = i;
    }
    const block: MarkdownBlock = {
      id: allocateBlockId(usedBlockIds),
      type: firstListItem.listType,
      rawMarkdown: sliceBlockRawMarkdown(lines, startIndex, endLine),
      separatorAfter: '',
      startLine: lines[startIndex].index,
      endLine: lines[endLine].index,
      items,
    };
    return { block, nextIndex: endLine + 1 };
  }

  // 7. 普通段落
  let endLine = startIndex;
  const paraLines: string[] = [currentLine];
  for (let i = startIndex + 1; i < lines.length; i += 1) {
    if (canInterruptParagraph(lines, i)) {
      break;
    }
    paraLines.push(lines[i].text);
    endLine = i;
  }
  const block: MarkdownBlock = {
    id: allocateBlockId(usedBlockIds),
    type: 'paragraph',
    rawMarkdown: sliceBlockRawMarkdown(lines, startIndex, endLine),
    separatorAfter: '',
    startLine: lines[startIndex].index,
    endLine: lines[endLine].index,
    text: paraLines.join('\n'),
  };
  return { block, nextIndex: endLine + 1 };
};

/**
 * 读取指定行索引的源码行号
 * @param lines 全量原始文本行数组
 * @param idx 数组索引
 * @returns 行号
 */
const startLineOf = (lines: RawLine[], idx: number): number => lines[idx].index;

/**
 * 判断两个块的内容结构是否等价（用于保留已有稳定块 ID）
 * @param prev 旧块节点
 * @param next 新块节点
 * @returns 是否视为同一未变块
 */
const isBlockContentSame = (prev: MarkdownBlock, next: MarkdownBlock): boolean =>
  prev.type === next.type && prev.rawMarkdown === next.rawMarkdown;

/**
 * 在复用块 ID 时尽量复用匹配列表项的稳定 ID
 * @param prevItems 旧列表项数组
 * @param nextItems 新列表项数组
 */
const reuseListItemIds = (
  prevItems: MarkdownListItem[] | undefined,
  nextItems: MarkdownListItem[] | undefined
): void => {
  if (!prevItems || !nextItems) {
    return;
  }
  const usedIds = new Set<string>();
  for (let i = 0; i < nextItems.length; i += 1) {
    const candidate = prevItems[i];
    if (candidate && !usedIds.has(candidate.id)) {
      nextItems[i].id = candidate.id;
      usedIds.add(candidate.id);
    }
  }
};

/**
 * 为新解析的块序列尽量复用旧块序列中的稳定 ID
 * @param newBlocks 新解析的块列表
 * @param existingBlocks 已有的块列表
 */
const reconcileBlockIds = (
  newBlocks: MarkdownBlock[],
  existingBlocks: MarkdownBlock[]
): void => {
  const assignedIds = new Set<string>();
  const matchedIndices = new Set<number>();

  // 第一轮：同索引且类型、内容完全一致时直接复用
  for (let i = 0; i < newBlocks.length; i += 1) {
    const prev = existingBlocks[i];
    if (prev && !assignedIds.has(prev.id) && isBlockContentSame(prev, newBlocks[i])) {
      newBlocks[i].id = prev.id;
      assignedIds.add(prev.id);
      matchedIndices.add(i);
      reuseListItemIds(prev.items, newBlocks[i].items);
    }
  }

  // 第二轮：跨索引查找类型与内容完全一致的块
  for (let i = 0; i < newBlocks.length; i += 1) {
    if (matchedIndices.has(i)) {
      continue;
    }
    const found = existingBlocks.find(
      (prev) => !assignedIds.has(prev.id) && isBlockContentSame(prev, newBlocks[i])
    );
    if (found) {
      newBlocks[i].id = found.id;
      assignedIds.add(found.id);
      matchedIndices.add(i);
      reuseListItemIds(found.items, newBlocks[i].items);
    }
  }

  // 第三轮：同索引且同类型（用户原地微调文本）时保留其 ID
  for (let i = 0; i < newBlocks.length; i += 1) {
    if (matchedIndices.has(i)) {
      continue;
    }
    const prev = existingBlocks[i];
    if (prev && !assignedIds.has(prev.id) && prev.type === newBlocks[i].type) {
      newBlocks[i].id = prev.id;
      assignedIds.add(prev.id);
      matchedIndices.add(i);
      reuseListItemIds(prev.items, newBlocks[i].items);
    }
  }
};

/**
 * 判断两个表格结构是否一致
 * @param a 表格 A
 * @param b 表格 B
 * @returns 是否完全一致
 */
const areTablesEqual = (
  a: MarkdownTableData | undefined,
  b: MarkdownTableData | undefined
): boolean => {
  if (!a || !b) {
    return a === b;
  }
  if (a.headers.length !== b.headers.length || a.rows.length !== b.rows.length) {
    return false;
  }
  for (let i = 0; i < a.headers.length; i += 1) {
    if (a.headers[i] !== b.headers[i] || a.alignments[i] !== b.alignments[i]) {
      return false;
    }
  }
  for (let r = 0; r < a.rows.length; r += 1) {
    if (a.rows[r].length !== b.rows[r].length) {
      return false;
    }
    for (let c = 0; c < a.rows[r].length; c += 1) {
      if (a.rows[r][c] !== b.rows[r][c]) {
        return false;
      }
    }
  }
  return true;
};

/**
 * 判断两个列表项数组是否结构一致
 * @param a 列表项数组 A
 * @param b 列表项数组 B
 * @returns 是否完全一致
 */
const areListItemsEqual = (
  a: MarkdownListItem[] | undefined,
  b: MarkdownListItem[] | undefined
): boolean => {
  if (!a || !b) {
    return a === b;
  }
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i += 1) {
    if (
      a[i].text !== b[i].text ||
      a[i].marker !== b[i].marker ||
      a[i].indent !== b[i].indent ||
      Boolean(a[i].checked) !== Boolean(b[i].checked)
    ) {
      return false;
    }
  }
  return true;
};

/**
 * 校验未闭合围栏代码块当前字段是否与 rawMarkdown 完全一致
 * @param block 待校验的代码块节点
 * @returns 若为未闭合围栏且字段与 rawMarkdown 一致则返回 true，否则返回 false
 */
const matchesUnclosedCodeFenceRaw = (block: MarkdownBlock): boolean => {
  const rawLines = splitLinesWithEndings(block.rawMarkdown);
  if (rawLines.length === 0) {
    return false;
  }
  const open = matchFenceOpen(rawLines[0].text);
  if (!open) {
    return false;
  }
  for (let i = 1; i < rawLines.length; i += 1) {
    if (isFenceCloseLine(rawLines[i].text, open.fenceChar, open.fenceLength)) {
      return false;
    }
  }
  const firstBreakIdx = block.rawMarkdown.indexOf('\n');
  const rawBody =
    firstBreakIdx === -1
      ? ''
      : block.rawMarkdown.slice(firstBreakIdx + 1).replace(/\r\n/g, '\n');
  return (
    open.lang === (block.lang ?? '') &&
    open.fenceChar === (block.fenceChar ?? '`') &&
    open.fenceLength === (block.fenceLength ?? 3) &&
    rawBody === (block.code ?? '').replace(/\r\n/g, '\n')
  );
};

/**
 * 判断块级节点当前的结构化字段是否仍与 rawMarkdown 解析结果一致
 * @param block 待校验的块级节点
 * @returns 一致则返回 true，表明可安全无损输出 rawMarkdown
 */
const doesBlockMatchRawMarkdown = (block: MarkdownBlock): boolean => {
  if (!block.rawMarkdown) {
    return false;
  }
  if (block.type === 'codeBlock' && matchesUnclosedCodeFenceRaw(block)) {
    return true;
  }
  const reparsed = parseMarkdownToDocument(block.rawMarkdown);
  if (reparsed.leadingBlank !== '' || reparsed.trailingBlank !== '' || reparsed.blocks.length !== 1) {
    return false;
  }
  const parsed = reparsed.blocks[0];
  if (parsed.type !== block.type) {
    return false;
  }

  switch (block.type) {
    case 'heading':
      return parsed.level === block.level && (parsed.text ?? '') === (block.text ?? '');
    case 'paragraph':
    case 'blockquote':
      return (parsed.text ?? '') === (block.text ?? '');
    case 'codeBlock':
      return (
        (parsed.lang ?? '') === (block.lang ?? '') &&
        (parsed.fenceChar ?? '`') === (block.fenceChar ?? '`') &&
        (parsed.fenceLength ?? 3) === (block.fenceLength ?? 3) &&
        (parsed.code ?? '') === (block.code ?? '')
      );
    case 'mathBlock':
      return (parsed.formula ?? '') === (block.formula ?? '');
    case 'unorderedList':
    case 'orderedList':
    case 'taskList':
      return areListItemsEqual(parsed.items, block.items);
    case 'table':
      return areTablesEqual(parsed.table, block.table);
    case 'hr':
      return true;
    default:
      return false;
  }
};

/**
 * 转义表格单元格文本中的管道符与紧邻管道符/行尾的反斜杠
 * @param value 原始单元格文本
 * @returns 转义后的单元格文本
 */
const escapeTableCellText = (value: string): string =>
  value.replace(/\\(?=[\\|]|$)/g, '\\\\').replace(/\|/g, '\\|');

/**
 * 将单个块级节点由结构化字段重新生成标准 Markdown 文本
 * @param block 块级节点
 * @param lineEnding 目标换行符
 * @returns 序列化后的 Markdown 文本
 */
const serializeStructuredBlock = (
  block: MarkdownBlock,
  lineEnding: '\n' | '\r\n'
): string => {
  switch (block.type) {
    case 'heading': {
      const level = block.level ?? 1;
      const prefix = '#'.repeat(Math.min(6, Math.max(1, level)));
      const text = block.text ?? '';
      return text.length > 0 ? `${prefix} ${text}` : `${prefix} `;
    }
    case 'paragraph': {
      return (block.text ?? '').replace(/\r?\n/g, lineEnding);
    }
    case 'blockquote': {
      const lines = (block.text ?? '').split(/\r?\n/);
      return lines.map((line) => (line.length > 0 ? `> ${line}` : '>')).join(lineEnding);
    }
    case 'codeBlock': {
      const fenceChar = block.fenceChar ?? '`';
      const fenceLength = Math.max(3, block.fenceLength ?? 3);
      const fence = fenceChar.repeat(fenceLength);
      const lang = (block.lang ?? '').trim();
      const body = (block.code ?? '').replace(/\r?\n/g, lineEnding);
      if (body.length === 0) {
        return `${fence}${lang}${lineEnding}${fence}`;
      }
      return `${fence}${lang}${lineEnding}${body}${lineEnding}${fence}`;
    }
    case 'mathBlock': {
      const formula = (block.formula ?? '').replace(/\r?\n/g, lineEnding);
      if (formula.length === 0) {
        return `$$${lineEnding}$$`;
      }
      return `$$${lineEnding}${formula}${lineEnding}$$`;
    }
    case 'unorderedList': {
      const items = block.items ?? [];
      return items
        .map((item) => `${' '.repeat(Math.max(0, item.indent))}${item.marker || '-'} ${item.text}`)
        .join(lineEnding);
    }
    case 'orderedList': {
      const items = block.items ?? [];
      return items
        .map((item, idx) => {
          const marker = /^\d+\.$/.test(item.marker) ? item.marker : `${idx + 1}.`;
          return `${' '.repeat(Math.max(0, item.indent))}${marker} ${item.text}`;
        })
        .join(lineEnding);
    }
    case 'taskList': {
      const items = block.items ?? [];
      return items
        .map((item) => {
          const box = item.checked ? '[x]' : '[ ]';
          return `${' '.repeat(Math.max(0, item.indent))}${item.marker || '-'} ${box} ${item.text}`;
        })
        .join(lineEnding);
    }
    case 'table': {
      const table = normalizeTableData(
        block.table ?? { headers: [''], alignments: ['none'], rows: [] }
      );
      const headerLine = `| ${table.headers.map(escapeTableCellText).join(' | ')} |`;
      const alignLine = `| ${table.alignments
        .map((align) => {
          if (align === 'left') return ':---';
          if (align === 'center') return ':---:';
          if (align === 'right') return '---:';
          return '---';
        })
        .join(' | ')} |`;
      const rowLines = table.rows.map(
        (row) => `| ${row.map(escapeTableCellText).join(' | ')} |`
      );
      return [headerLine, alignLine, ...rowLines].join(lineEnding);
    }
    case 'hr':
      return '---';
    default:
      return block.rawMarkdown ?? '';
  }
};

/**
 * 规范化 GFM 表格数据结构，保证表头、对齐数组及所有数据行列数严格一致
 * @param table 原始表格数据
 * @returns 规范化后的新表格数据对象
 */
export const normalizeTableData = (table: MarkdownTableData): MarkdownTableData => {
  const columnCount = Math.max(1, table.headers.length);
  const headers =
    table.headers.length > 0
      ? table.headers.slice(0, columnCount)
      : [''];
  while (headers.length < columnCount) {
    headers.push('');
  }

  const alignments: TableAlign[] = [];
  for (let i = 0; i < columnCount; i += 1) {
    alignments.push(table.alignments[i] ?? 'none');
  }

  const rows: string[][] = table.rows.map((row) => {
    const normalizedRow = row.slice(0, columnCount);
    while (normalizedRow.length < columnCount) {
      normalizedRow.push('');
    }
    return normalizedRow;
  });

  return {
    headers,
    alignments,
    rows,
  };
};

/**
 * 将原始 Markdown 文本无损解析为文档模型，支持在更新时复用既有稳定块 ID
 * @param rawContent 完整 Markdown 原始字符串
 * @param existingBlocks 可选的旧块级节点数组，用于尽量保持块 ID 稳定
 * @returns 无损文档模型对象
 */
export const parseMarkdownToDocument = (
  rawContent: string,
  existingBlocks?: MarkdownBlock[]
): MarkdownDocument => {
  const lineEnding: '\n' | '\r\n' = rawContent.includes('\r\n') ? '\r\n' : '\n';
  if (rawContent.length === 0) {
    return {
      lineEnding,
      leadingBlank: '',
      trailingBlank: '',
      blocks: [],
    };
  }

  const lines = splitLinesWithEndings(rawContent);
  let cursor = 0;
  let leadingBlank = '';

  while (cursor < lines.length && isBlankLine(lines[cursor].text)) {
    leadingBlank += lines[cursor].text + lines[cursor].ending;
    cursor += 1;
  }

  if (cursor >= lines.length) {
    return {
      lineEnding,
      leadingBlank,
      trailingBlank: '',
      blocks: [],
    };
  }

  const blocks: MarkdownBlock[] = [];
  const usedBlockIds = new Set<string>();
  const usedItemIds = new Set<string>();

  while (cursor < lines.length) {
    const parsed = parseNextBlock(lines, cursor, usedBlockIds, usedItemIds);
    const blockEndLine = parsed.block.endLine;
    cursor = parsed.nextIndex;

    let separator = lines[blockEndLine].ending;
    while (cursor < lines.length && isBlankLine(lines[cursor].text)) {
      separator += lines[cursor].text + lines[cursor].ending;
      cursor += 1;
    }

    if (cursor < lines.length) {
      parsed.block.separatorAfter = separator;
      blocks.push(parsed.block);
    } else {
      parsed.block.separatorAfter = '';
      blocks.push(parsed.block);
      if (existingBlocks && existingBlocks.length > 0) {
        reconcileBlockIds(blocks, existingBlocks);
      }
      return {
        lineEnding,
        leadingBlank,
        trailingBlank: separator,
        blocks,
      };
    }
  }

  if (existingBlocks && existingBlocks.length > 0) {
    reconcileBlockIds(blocks, existingBlocks);
  }

  return {
    lineEnding,
    leadingBlank,
    trailingBlank: '',
    blocks,
  };
};

/**
 * 将单个块级节点序列化为 Markdown 字符串（未修改块优先无损返回 rawMarkdown）
 * @param block 待序列化的块级节点
 * @param lineEnding 可选目标换行符风格
 * @returns 序列化后的块级 Markdown 文本
 */
export const serializeBlockToMarkdown = (
  block: MarkdownBlock,
  lineEnding?: '\n' | '\r\n'
): string => {
  if (doesBlockMatchRawMarkdown(block)) {
    if (!lineEnding) {
      return block.rawMarkdown;
    }
    return block.rawMarkdown.replace(/\r?\n/g, lineEnding);
  }
  return serializeStructuredBlock(block, lineEnding ?? '\n');
};

/**
 * 将完整文档模型序列化回 Markdown 文本（保证未修改文档字节级无损往返）
 * @param doc 文档级无损解析容器
 * @returns 完整 Markdown 字符串
 */
export const serializeDocumentToMarkdown = (doc: MarkdownDocument): string => {
  if (doc.blocks.length === 0) {
    return doc.leadingBlank + doc.trailingBlank;
  }

  let output = doc.leadingBlank;
  const defaultSeparator = doc.lineEnding + doc.lineEnding;

  for (let i = 0; i < doc.blocks.length; i += 1) {
    const block = doc.blocks[i];
    const isLast = i === doc.blocks.length - 1;
    output += serializeBlockToMarkdown(block, doc.lineEnding);
    if (!isLast) {
      output += block.separatorAfter.length > 0 ? block.separatorAfter : defaultSeparator;
    } else if (block.separatorAfter.length > 0) {
      output += block.separatorAfter;
    }
  }

  output += doc.trailingBlank;
  return output;
};

/**
 * 匹配 Unicode 标点与符号字符的正则表达式（用于强调定界符左右侧边界判定）
 */
const PUNCTUATION_CHAR_PATTERN = /[\p{P}\p{S}]/u;

/**
 * 单次行内解析的失败边界缓存，消除未闭合定界符导致的 O(N^2) 回溯扫描
 */
interface InlineScanCache {
  /** 已确认无闭合匹配的反引号长度集合 */
  failedCodeTickCounts: Set<number>;
  /** 已确认无闭合 `]` 的起始 `[` 索引集合 */
  failedBracketStarts: Set<number>;
  /** 已确认无闭合 `)` 的起始 `(` 索引集合 */
  failedParenStarts: Set<number>;
}

/**
 * 双向链表节点，用于在线性时间内构建与包裹行内强调结构
 */
interface InlineListNode {
  /** 前驱节点 */
  prev: InlineListNode | null;
  /** 后继节点 */
  next: InlineListNode | null;
  /** 携带的行内 Token（普通节点） */
  token: InlineToken | null;
  /** 携带的强调定界符信息（定界符节点） */
  delim: DelimiterEntry | null;
}

/**
 * 强调/加粗定界符链表条目
 */
interface DelimiterEntry {
  /** 定界符字符 */
  char: '*' | '_';
  /** 剩余可用定界符长度 */
  length: number;
  /** 原始定界符连续长度 */
  originalLength: number;
  /** 是否允许作为开启定界符 */
  canOpen: boolean;
  /** 是否允许作为闭合定界符 */
  canClose: boolean;
  /** 在双向链表中对应的节点 */
  node: InlineListNode;
  /** 上一个定界符条目 */
  prevDelim: DelimiterEntry | null;
  /** 下一个定界符条目 */
  nextDelim: DelimiterEntry | null;
}

/**
 * 判断字符是否为 ASCII 字母、数字或下划线（用于词内下划线保护）
 * @param ch 单个字符
 * @returns 是否为词内字母数字或下划线
 */
const isAsciiWordChar = (ch: string | undefined): boolean =>
  ch !== undefined && /[A-Za-z0-9_]/.test(ch);

/**
 * 判断字符是否为空白字符或文本边界
 * @param ch 单个字符或 undefined
 * @returns 是否为空白或边界
 */
const isWhitespaceOrEdge = (ch: string | undefined): boolean =>
  ch === undefined || /\s/.test(ch);

/**
 * 判断字符是否为标点或符号字符
 * @param ch 单个字符或 undefined
 * @returns 是否为标点或符号
 */
const isPunctuationChar = (ch: string | undefined): boolean =>
  ch !== undefined && PUNCTUATION_CHAR_PATTERN.test(ch);

/**
 * 向 Token 列表中追加文本内容，自动合并相邻的纯文本节点
 * @param tokens 目标行内 Token 数组
 * @param text 待追加的文本片段
 */
const pushTextToken = (tokens: InlineToken[], text: string): void => {
  if (text.length === 0) {
    return;
  }
  const last = tokens[tokens.length - 1];
  if (last && last.type === 'text') {
    last.content += text;
  } else {
    tokens.push({ type: 'text', content: text });
  }
};

/**
 * 尝试在指定位置解析行内代码片段 `` `...` ``，并利用缓存避免重复线性扫描
 * @param text 源文本
 * @param startIndex 起始反引号位置
 * @param failedCodeTickCounts 失败长度缓存集合
 * @returns 解析出的代码内容及闭合后索引，未匹配则返回 null
 */
const tryParseInlineCode = (
  text: string,
  startIndex: number,
  failedCodeTickCounts: Set<number>
): { content: string; nextIndex: number } | null => {
  let tickCount = 0;
  while (startIndex + tickCount < text.length && text[startIndex + tickCount] === '`') {
    tickCount += 1;
  }
  if (failedCodeTickCounts.has(tickCount)) {
    return null;
  }
  let pos = startIndex + tickCount;
  while (pos < text.length) {
    if (text[pos] === '`') {
      let closeCount = 0;
      while (pos + closeCount < text.length && text[pos + closeCount] === '`') {
        closeCount += 1;
      }
      if (closeCount === tickCount) {
        let codeContent = text.slice(startIndex + tickCount, pos);
        if (
          codeContent.length >= 2 &&
          codeContent.startsWith(' ') &&
          codeContent.endsWith(' ') &&
          codeContent.trim().length > 0
        ) {
          codeContent = codeContent.slice(1, -1);
        }
        return {
          content: codeContent,
          nextIndex: pos + closeCount,
        };
      }
      pos += closeCount;
    } else {
      pos += 1;
    }
  }
  failedCodeTickCounts.add(tickCount);
  return null;
};

/**
 * 尝试在指定位置解析 Markdown 行内链接 `[label](url "title")`，并缓存未闭合边界
 * @param text 源文本
 * @param startIndex `[` 字符位置
 * @param cache 行内扫描失败边界缓存
 * @returns 链接字段及闭合后索引，未匹配则返回 null
 */
const tryParseInlineLink = (
  text: string,
  startIndex: number,
  cache: InlineScanCache
): { label: string; href: string; title?: string; nextIndex: number } | null => {
  if (text[startIndex] !== '[' || cache.failedBracketStarts.has(startIndex)) {
    return null;
  }
  let labelEnd = -1;
  const openBrackets: number[] = [startIndex];
  for (let i = startIndex + 1; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '\\' && i + 1 < text.length) {
      i += 1;
      continue;
    }
    if (ch === '`') {
      const codeAttempt = tryParseInlineCode(text, i, cache.failedCodeTickCounts);
      if (codeAttempt) {
        i = codeAttempt.nextIndex - 1;
        continue;
      }
      while (i + 1 < text.length && text[i + 1] === '`') {
        i += 1;
      }
      continue;
    }
    if (ch === '[') {
      openBrackets.push(i);
    } else if (ch === ']') {
      openBrackets.pop();
      if (openBrackets.length === 0) {
        labelEnd = i;
        break;
      }
    }
  }

  if (labelEnd === -1) {
    for (const bracketPos of openBrackets) {
      cache.failedBracketStarts.add(bracketPos);
    }
    return null;
  }

  if (text[labelEnd + 1] !== '(') {
    return null;
  }

  const parenOpenPos = labelEnd + 1;
  if (cache.failedParenStarts.has(parenOpenPos)) {
    return null;
  }

  const label = text.slice(startIndex + 1, labelEnd);
  const openParens: number[] = [parenOpenPos];
  let destEnd = -1;
  let inQuotes: '"' | "'" | null = null;

  for (let i = labelEnd + 2; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '\\' && i + 1 < text.length) {
      i += 1;
      continue;
    }
    if (inQuotes) {
      if (ch === inQuotes) {
        inQuotes = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      inQuotes = ch;
    } else if (ch === '(') {
      openParens.push(i);
    } else if (ch === ')') {
      openParens.pop();
      if (openParens.length === 0) {
        destEnd = i;
        break;
      }
    }
  }

  if (destEnd === -1) {
    for (const parenPos of openParens) {
      cache.failedParenStarts.add(parenPos);
    }
    return null;
  }

  const insideParen = text.slice(labelEnd + 2, destEnd).trim();
  const titleMatch = /^(<[^>]+>|[^\s]+)(?:\s+(?:"((?:\\.|[^"])*)"|'((?:\\.|[^'])*)'))?\s*$/.exec(
    insideParen
  );

  let href = insideParen;
  let title: string | undefined;
  if (titleMatch) {
    href = titleMatch[1];
    if (href.startsWith('<') && href.endsWith('>')) {
      href = href.slice(1, -1);
    }
    const rawTitle = titleMatch[2] ?? titleMatch[3];
    if (rawTitle !== undefined) {
      title = rawTitle.replace(/\\(.)/g, '$1');
    }
  } else if (insideParen === '') {
    href = '';
  }

  return {
    label,
    href,
    title,
    nextIndex: destEnd + 1,
  };
};

/**
 * 尝试在指定位置解析行内 LaTeX 数学公式 `$...$`（避免货币金额 `$100` 误判）
 * @param text 源文本
 * @param startIndex 起始 `$` 索引
 * @returns 公式内容与闭合后索引，不匹配返回 null
 */
const tryParseInlineMath = (
  text: string,
  startIndex: number
): { content: string; nextIndex: number } | null => {
  if (text[startIndex] !== '$' || text[startIndex + 1] === '$') {
    return null;
  }
  const firstInner = text[startIndex + 1];
  if (!firstInner || /\s/.test(firstInner)) {
    return null;
  }

  for (let i = startIndex + 1; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '\n' || ch === '\r') {
      return null;
    }
    if (ch === '\\' && i + 1 < text.length) {
      i += 1;
      continue;
    }
    if (ch === '$') {
      const prevCh = text[i - 1];
      const afterCh = text[i + 1];
      if (!prevCh || /\s/.test(prevCh)) {
        return null;
      }
      if (afterCh !== undefined && /[0-9]/.test(afterCh)) {
        return null;
      }
      const formula = text.slice(startIndex + 1, i);
      if (formula.trim().length === 0) {
        return null;
      }
      return {
        content: formula,
        nextIndex: i + 1
      };
    }
  }
  return null;
};

/**
 * 从双向链表中摘除单个节点
 * @param node 待摘除节点
 * @param headRef 头节点引用容器
 * @param tailRef 尾节点引用容器
 */
const unlinkListNode = (
  node: InlineListNode,
  headRef: { value: InlineListNode | null },
  tailRef: { value: InlineListNode | null }
): void => {
  if (node.prev) {
    node.prev.next = node.next;
  } else {
    headRef.value = node.next;
  }
  if (node.next) {
    node.next.prev = node.prev;
  } else {
    tailRef.value = node.prev;
  }
  node.prev = null;
  node.next = null;
};

/**
 * 从定界符链表中摘除单个条目
 * @param delim 待摘除定界符条目
 * @param delimHeadRef 定界符头引用容器
 */
const unlinkDelimiter = (
  delim: DelimiterEntry,
  delimHeadRef: { value: DelimiterEntry | null }
): void => {
  if (delim.prevDelim) {
    delim.prevDelim.nextDelim = delim.nextDelim;
  } else {
    delimHeadRef.value = delim.nextDelim;
  }
  if (delim.nextDelim) {
    delim.nextDelim.prevDelim = delim.prevDelim;
  }
  delim.prevDelim = null;
  delim.nextDelim = null;
};

/**
 * 基于 CommonMark 定界符栈算法在线性时间内配对强调与加粗（完整支持 `***...***` 与 `___...___`）
 * @param headRef 节点链表头引用
 * @param tailRef 节点链表尾引用
 * @param delimHeadRef 定界符链表头引用
 */
const processEmphasisDelimiters = (
  headRef: { value: InlineListNode | null },
  tailRef: { value: InlineListNode | null },
  delimHeadRef: { value: DelimiterEntry | null }
): void => {
  const openersBottom = new Map<string, DelimiterEntry | null>();
  let closer = delimHeadRef.value;

  while (closer !== null) {
    if (!closer.canClose || closer.length === 0) {
      closer = closer.nextDelim;
      continue;
    }

    const bottomKey = `${closer.char}_${closer.originalLength % 3}_${closer.canOpen ? 1 : 0}`;
    const bottom = openersBottom.get(bottomKey) ?? null;

    let opener = closer.prevDelim;
    let openerFound = false;

    while (opener !== null && opener !== bottom) {
      if (opener.canOpen && opener.char === closer.char && opener.length > 0) {
        const failsRuleOfThree =
          (opener.canClose || closer.canOpen) &&
          (opener.originalLength + closer.originalLength) % 3 === 0 &&
          (opener.originalLength % 3 !== 0 || closer.originalLength % 3 !== 0);
        if (!failsRuleOfThree) {
          openerFound = true;
          break;
        }
      }
      opener = opener.prevDelim;
    }

    if (!openerFound || opener === null) {
      openersBottom.set(bottomKey, closer.prevDelim);
      const nextCloser = closer.nextDelim;
      if (!closer.canOpen) {
        unlinkDelimiter(closer, delimHeadRef);
      }
      closer = nextCloser;
      continue;
    }

    const useCount = opener.length >= 2 && closer.length >= 2 ? 2 : 1;
    const children: InlineToken[] = [];
    let curNode = opener.node.next;

    while (curNode !== null && curNode !== closer.node) {
      if (curNode.token) {
        if (curNode.token.type === 'text') {
          pushTextToken(children, curNode.token.content);
        } else {
          children.push(curNode.token);
        }
      } else if (curNode.delim && curNode.delim.length > 0) {
        pushTextToken(children, curNode.delim.char.repeat(curNode.delim.length));
      }
      curNode = curNode.next;
    }

    const wrapperToken: InlineToken = {
      type: useCount === 2 ? 'strong' : 'em',
      content: children.map((child) => child.content).join(''),
      children,
    };

    const wrapperNode: InlineListNode = {
      prev: opener.node,
      next: closer.node,
      token: wrapperToken,
      delim: null,
    };
    opener.node.next = wrapperNode;
    closer.node.prev = wrapperNode;

    // 移除已被外层强调吞并的内部未配对定界符
    opener.nextDelim = closer;
    closer.prevDelim = opener;

    opener.length -= useCount;
    closer.length -= useCount;

    if (opener.length === 0) {
      unlinkListNode(opener.node, headRef, tailRef);
      unlinkDelimiter(opener, delimHeadRef);
    }

    if (closer.length === 0) {
      const nextAfterCloser = closer.nextDelim;
      unlinkListNode(closer.node, headRef, tailRef);
      unlinkDelimiter(closer, delimHeadRef);
      closer = nextAfterCloser;
    }
  }
};

/**
 * 将行内 Markdown 文本解析为结构化行内 Token 数组
 * @param text 块内原始行内文本
 * @returns 行内渲染节点数组
 */
export const parseInlineTokens = (text: string): InlineToken[] => {
  if (text.length === 0) {
    return [];
  }

  const cache: InlineScanCache = {
    failedCodeTickCounts: new Set<number>(),
    failedBracketStarts: new Set<number>(),
    failedParenStarts: new Set<number>(),
  };

  const headRef: { value: InlineListNode | null } = { value: null };
  const tailRef: { value: InlineListNode | null } = { value: null };
  const delimHeadRef: { value: DelimiterEntry | null } = { value: null };
  let delimTail: DelimiterEntry | null = null;

  /**
   * 向双向链表末尾追加一个节点
   * @param token 行内 Token
   * @param delim 定界符条目
   * @returns 新创建的链表节点
   */
  const appendListNode = (
    token: InlineToken | null,
    delim: DelimiterEntry | null
  ): InlineListNode => {
    const node: InlineListNode = {
      prev: tailRef.value,
      next: null,
      token,
      delim,
    };
    if (tailRef.value) {
      tailRef.value.next = node;
    } else {
      headRef.value = node;
    }
    tailRef.value = node;
    return node;
  };

  /**
   * 向链表末尾追加普通文本（若尾节点也是纯文本则直接合并以减少节点数）
   * @param value 文本片段
   */
  const appendPlainText = (value: string): void => {
    if (value.length === 0) {
      return;
    }
    const tail = tailRef.value;
    if (tail && tail.token && tail.token.type === 'text') {
      tail.token.content += value;
    } else {
      appendListNode({ type: 'text', content: value }, null);
    }
  };

  let i = 0;
  while (i < text.length) {
    const ch = text[i];

    // 1. 换行符处理
    if (ch === '\r' && text[i + 1] === '\n') {
      appendListNode({ type: 'lineBreak', content: '\n' }, null);
      i += 2;
      continue;
    }
    if (ch === '\n') {
      appendListNode({ type: 'lineBreak', content: '\n' }, null);
      i += 1;
      continue;
    }

    // 2. 反斜杠转义
    if (ch === '\\' && i + 1 < text.length) {
      const nextCh = text[i + 1];
      if (nextCh === '\n') {
        appendListNode({ type: 'lineBreak', content: '\n' }, null);
        i += 2;
        continue;
      }
      if (ESCAPABLE_PUNCTUATION.has(nextCh)) {
        appendPlainText(nextCh);
        i += 2;
        continue;
      }
    }

    // 3. 行内代码（内部不二次解析）
    if (ch === '`') {
      const codeAttempt = tryParseInlineCode(text, i, cache.failedCodeTickCounts);
      if (codeAttempt) {
        appendListNode({ type: 'code', content: codeAttempt.content }, null);
        i = codeAttempt.nextIndex;
        continue;
      }
      let tickRun = 0;
      while (i + tickRun < text.length && text[i + tickRun] === '`') {
        tickRun += 1;
      }
      appendPlainText(text.slice(i, i + tickRun));
      i += tickRun;
      continue;
    }

    // 3b. 行内图片 ![alt](src "title")
    if (ch === '!' && text[i + 1] === '[') {
      const imgAttempt = tryParseInlineLink(text, i + 1, cache);
      if (imgAttempt) {
        const imgToken: InlineToken = {
          type: 'image',
          content: imgAttempt.label,
          alt: imgAttempt.label,
          href: imgAttempt.href,
        };
        if (imgAttempt.title !== undefined) {
          imgToken.title = imgAttempt.title;
        }
        appendListNode(imgToken, null);
        i = imgAttempt.nextIndex;
        continue;
      }
    }

    // 3c. 行内数学公式 $...$
    if (ch === '$') {
      const mathAttempt = tryParseInlineMath(text, i);
      if (mathAttempt) {
        appendListNode({ type: 'inlineMath', content: mathAttempt.content }, null);
        i = mathAttempt.nextIndex;
        continue;
      }
    }

    // 3d. 扩展行内删除线 ~~text~~ 与高亮 ==text==
    if (
      (ch === '~' && text[i + 1] === '~') ||
      (ch === '=' && text[i + 1] === '=')
    ) {
      const marker = `${ch}${ch}`;
      const closeIdx = text.indexOf(marker, i + 2);
      if (closeIdx > i + 2) {
        const innerRaw = text.slice(i + 2, closeIdx);
        if (!innerRaw.startsWith(' ') && !innerRaw.endsWith(' ') && !innerRaw.includes('\n')) {
          const tokenType = ch === '~' ? 'del' : 'mark';
          appendListNode(
            {
              type: tokenType,
              content: innerRaw,
              children: parseInlineTokens(innerRaw)
            },
            null
          );
          i = closeIdx + 2;
          continue;
        }
      }
    }

    // 4. 链接 [text](url "title")
    if (ch === '[') {
      const linkAttempt = tryParseInlineLink(text, i, cache);
      if (linkAttempt) {
        const linkToken: InlineToken = {
          type: 'link',
          content: linkAttempt.label,
          href: linkAttempt.href,
          children: parseInlineTokens(linkAttempt.label),
        };
        if (linkAttempt.title !== undefined) {
          linkToken.title = linkAttempt.title;
        }
        appendListNode(linkToken, null);
        i = linkAttempt.nextIndex;
        continue;
      }
    }

    // 5. 强调与加粗定界符序列（* 或 _，支持 *** / ___ 嵌套及词内下划线保护）
    if (ch === '*' || ch === '_') {
      let runLen = 0;
      while (i + runLen < text.length && text[i + runLen] === ch) {
        runLen += 1;
      }
      const prevCh = text[i - 1];
      const nextCh = text[i + runLen];
      const prevIsWs = isWhitespaceOrEdge(prevCh);
      const nextIsWs = isWhitespaceOrEdge(nextCh);
      const prevIsPunct = isPunctuationChar(prevCh);
      const nextIsPunct = isPunctuationChar(nextCh);

      const isLeftFlanking =
        !nextIsWs && (!nextIsPunct || prevIsWs || prevIsPunct);
      const isRightFlanking =
        !prevIsWs && (!prevIsPunct || nextIsWs || nextIsPunct);

      const canOpen =
        ch === '*' ? isLeftFlanking : isLeftFlanking && !isAsciiWordChar(prevCh);
      const canClose =
        ch === '*' ? isRightFlanking : isRightFlanking && !isAsciiWordChar(nextCh);

      if (canOpen || canClose) {
        const delim: DelimiterEntry = {
          char: ch,
          length: runLen,
          originalLength: runLen,
          canOpen,
          canClose,
          node: null as unknown as InlineListNode,
          prevDelim: delimTail,
          nextDelim: null,
        };
        const node = appendListNode(null, delim);
        delim.node = node;
        if (delimTail) {
          delimTail.nextDelim = delim;
        } else {
          delimHeadRef.value = delim;
        }
        delimTail = delim;
      } else {
        appendPlainText(text.slice(i, i + runLen));
      }
      i += runLen;
      continue;
    }

    appendPlainText(ch);
    i += 1;
  }

  if (delimHeadRef.value !== null) {
    processEmphasisDelimiters(headRef, tailRef, delimHeadRef);
  }

  const tokens: InlineToken[] = [];
  let cursorNode = headRef.value;
  while (cursorNode !== null) {
    if (cursorNode.token) {
      if (cursorNode.token.type === 'text') {
        pushTextToken(tokens, cursorNode.token.content);
      } else {
        tokens.push(cursorNode.token);
      }
    } else if (cursorNode.delim && cursorNode.delim.length > 0) {
      pushTextToken(tokens, cursorNode.delim.char.repeat(cursorNode.delim.length));
    }
    cursorNode = cursorNode.next;
  }

  return tokens;
};
