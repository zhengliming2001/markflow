<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch
} from 'vue';
import {
  normalizeTableData,
  parseInlineTokens,
  parseMarkdownToDocument,
  serializeBlockToMarkdown
} from '../core/markdownParser';
import {
  insertOrWrapLink,
  toggleInlineWrap
} from '../core/markdownFormatter';
import { buildStandaloneHtmlDocument } from '../core/exportDocument';
import {
  buildInsertSnippet,
  type InsertCommandId
} from '../core/insertTemplates';
import katexInlineCss from 'katex/dist/katex.min.css?inline';
import { useAppStore } from '../stores/useAppStore';
import type {
  InlineToken,
  MarkdownBlock,
  MarkdownTableData,
  OutlineItem
} from '../types/markflow';
import markdownBlockView, {
  type BlockSplitPayload,
  type BlockTransformPayload
} from './markdownBlockView.vue';
import searchBar from './searchBar.vue';
import documentTabBar from './documentTabBar.vue';
import emptyDocumentState from './emptyDocumentState.vue';

/**
 * 源码模式查找匹配字符区间
 */
interface SourceMatchRange {
  /** 起始字符索引 */
  start: number;
  /** 结束字符索引 */
  end: number;
}

/**
 * 全局编辑区状态与核心操作方法
 */
const {
  blocks,
  outlineItems,
  rawContent,
  hasActiveDocument,
  currentFileName,
  currentFilePath,
  rootFolderPath,
  themeMode,
  baseThemeBeforeCustom,
  editorMode,
  activeBlockId,
  isFocusMode,
  isTypewriterMode,
  searchState,
  setActiveBlock,
  updateBlockInPlace,
  replaceDocumentBlocks,
  convertBlockHeading,
  toggleTaskItem,
  setSourceContent,
  toggleEditorMode,
  setSearchTotalMatches,
  setStatusNotice,
  setActiveOutlineId,
  registerEditorCommandHandler
} = useAppStore();

/**
 * 大纲滚动联动节流帧句柄
 */
let scrollSpyRafId: number | null = null;

/**
 * 监听编辑区滚动，自动高亮左侧大纲中当前所处章节（Scroll Spy）
 */
const handleScrollForOutlineSpy = (): void => {
  if (scrollSpyRafId !== null || editorMode.value !== 'wysiwyg') {
    return;
  }
  scrollSpyRafId = requestAnimationFrame(() => {
    scrollSpyRafId = null;
    const container = scrollRef.value;
    if (!container || outlineItems.value.length === 0) {
      return;
    }
    const containerTop = container.getBoundingClientRect().top;
    const threshold = containerTop + 88;
    let currentHit = outlineItems.value[0];

    for (const item of outlineItems.value) {
      const headingEl = document.getElementById(`mf_block_${item.blockId}`);
      if (!headingEl) {
        continue;
      }
      const rect = headingEl.getBoundingClientRect();
      if (rect.top <= threshold) {
        currentHit = item;
      } else {
        break;
      }
    }

    if (currentHit) {
      setActiveOutlineId(currentHit.id);
    }
  });
};

/**
 * 内层 `.scroll` 滚动容器引用
 */
const scrollRef = ref<HTMLDivElement | null>(null);

/**
 * 源码模式全文档 textarea 引用
 */
const sourceTextareaRef = ref<HTMLTextAreaElement | null>(null);

/**
 * 页内查找栏组件引用
 */
const searchBarRef = ref<InstanceType<typeof searchBar> | null>(null);

/**
 * 实时编辑拆块自增 ID 计数器
 */
let nextDynamicBlockSeed = 0;

/**
 * 取消编辑器命令注册函数
 */
let unregisterCommandHandler: (() => void) | null = null;

/**
 * 生成不与现存块冲突的新块 ID
 * @returns 唯一块 ID
 */
const createFreshBlockId = (): string => {
  const existing = new Set(blocks.value.map((item) => item.id));
  let candidate = '';
  do {
    nextDynamicBlockSeed += 1;
    candidate = `mf_edit_block_${nextDynamicBlockSeed}`;
  } while (existing.has(candidate));
  return candidate;
};

/**
 * 统计纯文本中匹配关键词的次数
 * @param text 源文本
 * @param query 查找关键词
 * @param caseSensitive 是否区分大小写
 * @returns 匹配数量
 */
const countMatchesInPlainText = (
  text: string,
  query: string,
  caseSensitive: boolean
): number => {
  if (!query || !text) {
    return 0;
  }
  const haystack = caseSensitive ? text : text.toLowerCase();
  const needle = caseSensitive ? query : query.toLowerCase();
  let count = 0;
  let pos = 0;
  while (pos <= haystack.length - needle.length) {
    const idx = haystack.indexOf(needle, pos);
    if (idx === -1) {
      break;
    }
    count += 1;
    pos = idx + needle.length;
  }
  return count;
};

/**
 * 统计行内 Token 树中的匹配次数（与块渲染保持完全一致）
 * @param tokens 行内 Token 列表
 * @param query 查找关键词
 * @param caseSensitive 是否区分大小写
 * @returns 匹配数量
 */
const countMatchesInInlineTokens = (
  tokens: InlineToken[],
  query: string,
  caseSensitive: boolean
): number => {
  let total = 0;
  for (const token of tokens) {
    if (
      token.type === 'text' ||
      token.type === 'code' ||
      token.type === 'inlineMath'
    ) {
      total += countMatchesInPlainText(token.content, query, caseSensitive);
    } else if (token.type === 'image') {
      total += countMatchesInPlainText(
        token.alt ?? token.content,
        query,
        caseSensitive
      );
    } else if (token.children && token.children.length > 0) {
      total += countMatchesInInlineTokens(token.children, query, caseSensitive);
    }
  }
  return total;
};

/**
 * 统计单个块级节点内的查找匹配总数
 * @param block 块级节点
 * @param query 查找关键词
 * @param caseSensitive 是否区分大小写
 * @returns 该块匹配数
 */
const countMatchesInBlock = (
  block: MarkdownBlock,
  query: string,
  caseSensitive: boolean
): number => {
  if (!query) {
    return 0;
  }
  switch (block.type) {
    case 'heading':
    case 'paragraph':
    case 'blockquote':
      return countMatchesInInlineTokens(
        parseInlineTokens(block.text ?? ''),
        query,
        caseSensitive
      );
    case 'unorderedList':
    case 'orderedList':
    case 'taskList': {
      let sum = 0;
      for (const item of block.items ?? []) {
        sum += countMatchesInInlineTokens(
          parseInlineTokens(item.text),
          query,
          caseSensitive
        );
      }
      return sum;
    }
    case 'codeBlock':
      return countMatchesInPlainText(block.code ?? '', query, caseSensitive);
    case 'mathBlock':
      return countMatchesInPlainText(block.formula ?? '', query, caseSensitive);
    case 'table': {
      const table = normalizeTableData(
        block.table ?? { headers: [], alignments: [], rows: [] }
      );
      let sum = 0;
      for (const header of table.headers) {
        sum += countMatchesInInlineTokens(
          parseInlineTokens(header),
          query,
          caseSensitive
        );
      }
      for (const row of table.rows) {
        for (const cell of row) {
          sum += countMatchesInInlineTokens(
            parseInlineTokens(cell),
            query,
            caseSensitive
          );
        }
      }
      return sum;
    }
    default:
      return 0;
  }
};

/**
 * 计算实时预览模式下每个块对应的起始全局匹配索引偏移
 */
const blockMatchOffsets = computed<number[]>(() => {
  const offsets: number[] = [];
  const query = searchState.value.isOpen ? searchState.value.query : '';
  const caseSensitive = searchState.value.caseSensitive;
  let running = 0;
  for (const block of blocks.value) {
    offsets.push(running);
    if (query) {
      running += countMatchesInBlock(block, query, caseSensitive);
    }
  }
  return offsets;
});

/**
 * 计算源码模式下的全部匹配区间列表
 */
const sourceMatchRanges = computed<SourceMatchRange[]>(() => {
  if (
    editorMode.value !== 'source' ||
    !searchState.value.isOpen ||
    !searchState.value.query
  ) {
    return [];
  }
  const query = searchState.value.query;
  const source = rawContent.value;
  const haystack = searchState.value.caseSensitive ? source : source.toLowerCase();
  const needle = searchState.value.caseSensitive ? query : query.toLowerCase();
  const ranges: SourceMatchRange[] = [];
  let pos = 0;
  while (pos <= haystack.length - needle.length) {
    const idx = haystack.indexOf(needle, pos);
    if (idx === -1) {
      break;
    }
    ranges.push({ start: idx, end: idx + needle.length });
    pos = idx + needle.length;
  }
  return ranges;
});

/**
 * 同步更新页内查找匹配总数并定位当前匹配项
 */
const syncSearchMatchesAndScroll = async (): Promise<void> => {
  if (!searchState.value.isOpen || !searchState.value.query) {
    setSearchTotalMatches(0);
    return;
  }

  if (editorMode.value === 'source') {
    const ranges = sourceMatchRanges.value;
    setSearchTotalMatches(ranges.length);
    if (ranges.length === 0) {
      return;
    }
    const target = ranges[searchState.value.currentIndex] ?? ranges[0];
    await nextTick();
    const textarea = sourceTextareaRef.value;
    const scrollEl = scrollRef.value;
    if (textarea && target) {
      textarea.setSelectionRange(target.start, target.end);
      if (scrollEl) {
        const textBefore = rawContent.value.slice(0, target.start);
        const lineNum = textBefore.split('\n').length - 1;
        const totalLines = Math.max(1, rawContent.value.split('\n').length);
        const targetTop = (lineNum / totalLines) * textarea.scrollHeight;
        scrollEl.scrollTop = Math.max(0, targetTop - scrollEl.clientHeight * 0.35);
      }
    }
    return;
  }

  const lastOffset = blockMatchOffsets.value[blockMatchOffsets.value.length - 1] ?? 0;
  const lastBlock = blocks.value[blocks.value.length - 1];
  const totalWysiwyg =
    lastBlock === undefined
      ? 0
      : lastOffset +
        countMatchesInBlock(
          lastBlock,
          searchState.value.query,
          searchState.value.caseSensitive
        );
  setSearchTotalMatches(totalWysiwyg);
  if (totalWysiwyg === 0) {
    return;
  }
  await nextTick();
  const markEl = scrollRef.value?.querySelector('.search_match_mark.is_current_match');
  if (markEl) {
    markEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
};

/**
 * 同步打字机模式使当前激活块保持在视口中央
 * @param targetBlockId 目标块 ID
 */
const syncTypewriterPosition = async (targetBlockId: string | null): Promise<void> => {
  if (!isTypewriterMode.value || !targetBlockId || editorMode.value !== 'wysiwyg') {
    return;
  }
  await nextTick();
  const el =
    document.getElementById(`mf_block_${targetBlockId}`) ??
    scrollRef.value?.querySelector(`[data-block-id="${targetBlockId}"]`);
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
};

/**
 * 聚焦指定块的内部编辑控件，并设置光标到开头或末尾
 * @param targetBlockId 目标块 ID
 * @param caretAt 光标放置位置
 */
const focusBlockEditorAt = async (
  targetBlockId: string,
  caretAt: 'start' | 'end' = 'start'
): Promise<void> => {
  await nextTick();
  const wrapper =
    document.getElementById(`mf_block_${targetBlockId}`) ??
    scrollRef.value?.querySelector(`[data-block-id="${targetBlockId}"]`);
  if (!wrapper) {
    return;
  }
  const textarea = wrapper.querySelector('textarea') as HTMLTextAreaElement | null;
  if (textarea) {
    textarea.focus();
    const pos = caretAt === 'start' ? 0 : textarea.value.length;
    textarea.setSelectionRange(pos, pos);
    return;
  }
  const input = wrapper.querySelector('input.md_table_cell_input') as HTMLInputElement | null;
  if (input) {
    input.focus();
  }
};

/**
 * 激活指定块级节点并执行打字机模式居中同步
 * @param blockId 目标块 ID
 */
const handleActivateBlock = (blockId: string): void => {
  setActiveBlock(blockId);
  void syncTypewriterPosition(blockId);
};

/**
 * 原地更新指定块级节点的原始 Markdown 文本
 * @param blockId 目标块 ID
 * @param newRawMarkdown 新 Markdown 片段
 */
const handleUpdateBlockRaw = (blockId: string, newRawMarkdown: string): void => {
  updateBlockInPlace(blockId, newRawMarkdown);
};

/**
 * 将原始 Markdown 片段解析为可插入文档的块节点列表
 * @param rawFragment 原始 Markdown 文本片段
 * @param fallbackId 首块复用标识（可选）
 * @returns 解析出的块级节点数组
 */
const parseFragmentToBlocks = (
  rawFragment: string,
  fallbackId?: string
): MarkdownBlock[] => {
  const parsed = parseMarkdownToDocument(rawFragment);
  if (parsed.blocks.length === 0) {
    return [
      {
        id: fallbackId ?? createFreshBlockId(),
        type: 'paragraph',
        rawMarkdown: rawFragment,
        separatorAfter: '\n\n',
        startLine: 0,
        endLine: 0,
        text: rawFragment
      }
    ];
  }
  return parsed.blocks.map((item, idx) => ({
    ...item,
    id: idx === 0 && fallbackId ? fallbackId : createFreshBlockId(),
    separatorAfter: '\n\n'
  }));
};

/**
 * 处理块内 Enter 拆块：用无损解析重建前段结构并保留后续拆出内容
 * @param blockId 原块 ID
 * @param payload 拆分参数
 */
const handleSplitBlock = (blockId: string, payload: BlockSplitPayload): void => {
  const index = blocks.value.findIndex((item) => item.id === blockId);
  if (index === -1) {
    return;
  }
  const current = blocks.value[index];
  const beforeBlocks = parseFragmentToBlocks(payload.beforeRaw, current.id);

  let insertedBlocks: MarkdownBlock[] = [];
  let targetFocusBlockId = current.id;

  if (payload.focusBefore) {
    insertedBlocks = parseFragmentToBlocks(payload.afterText);
    targetFocusBlockId = current.id;
  } else {
    const newBlockId = createFreshBlockId();
    const nextParagraph: MarkdownBlock = {
      id: newBlockId,
      type: 'paragraph',
      rawMarkdown: payload.afterText,
      separatorAfter: current.separatorAfter || '\n\n',
      startLine: current.endLine + 1,
      endLine: current.endLine + 1,
      text: payload.afterText
    };
    insertedBlocks = [nextParagraph];
    targetFocusBlockId = newBlockId;

    if (payload.trailingRaw && payload.trailingRaw.length > 0) {
      const trailingBlocks = parseFragmentToBlocks(payload.trailingRaw);
      insertedBlocks = [...insertedBlocks, ...trailingBlocks];
    }
  }

  const combinedMiddle = [...beforeBlocks, ...insertedBlocks];
  const lastInserted = combinedMiddle[combinedMiddle.length - 1];
  if (lastInserted) {
    lastInserted.separatorAfter = current.separatorAfter || '\n\n';
  }

  const nextBlocks = [
    ...blocks.value.slice(0, index),
    ...combinedMiddle,
    ...blocks.value.slice(index + 1)
  ];

  replaceDocumentBlocks(nextBlocks, targetFocusBlockId);
  void focusBlockEditorAt(targetFocusBlockId, 'start');
  void syncTypewriterPosition(targetFocusBlockId);
};

/**
 * 删除指定块级节点（支持撤销恢复；若删除的是唯一块则清空进入空写作提示）
 * @param blockId 待删除块 ID
 */
const handleDeleteBlock = (blockId: string): void => {
  const index = blocks.value.findIndex((item) => item.id === blockId);
  if (index === -1) {
    return;
  }
  const nextBlocks = [
    ...blocks.value.slice(0, index),
    ...blocks.value.slice(index + 1)
  ];
  const fallbackTarget = nextBlocks[Math.max(0, index - 1)] ?? nextBlocks[0] ?? null;
  replaceDocumentBlocks(nextBlocks, fallbackTarget ? fallbackTarget.id : null);
  setStatusNotice('已删除元素（可按 Ctrl/Cmd + Z 撤销）', 2200);
};

/**
 * 处理段首 Backspace 合并或删除空块（支持首块为空时直接清空）
 * @param blockId 当前块 ID
 */
const handleMergePrev = (blockId: string): void => {
  const index = blocks.value.findIndex((item) => item.id === blockId);
  if (index === -1) {
    return;
  }
  const current = blocks.value[index];
  const currentText = current.text ?? '';
  if (index === 0) {
    if (currentText.length === 0) {
      handleDeleteBlock(blockId);
    }
    return;
  }
  const prev = blocks.value[index - 1];

  if (currentText.length === 0) {
    const nextBlocks = [
      ...blocks.value.slice(0, index),
      ...blocks.value.slice(index + 1)
    ];
    replaceDocumentBlocks(nextBlocks, prev.id);
    void focusBlockEditorAt(prev.id, 'end');
    return;
  }

  if (prev.type === 'paragraph' || prev.type === 'heading') {
    const prevRaw = prev.rawMarkdown;
    const joinOffset = prevRaw.length;
    const mergedPrev: MarkdownBlock = {
      ...prev,
      rawMarkdown: prevRaw + currentText,
      text: (prev.text ?? '') + currentText,
      separatorAfter: current.separatorAfter
    };
    const nextBlocks = [
      ...blocks.value.slice(0, index - 1),
      mergedPrev,
      ...blocks.value.slice(index + 1)
    ];
    replaceDocumentBlocks(nextBlocks, prev.id);
    void nextTick(() => {
      const wrapper = document.getElementById(`mf_block_${prev.id}`);
      const textarea = wrapper?.querySelector('textarea') as HTMLTextAreaElement | null;
      if (textarea) {
        textarea.focus();
        textarea.setSelectionRange(joinOffset, joinOffset);
      }
    });
  }
};

/**
 * 处理智能输入触发或空块退回时的块类型转换
 * @param blockId 目标块 ID
 * @param payload 转换目标描述
 */
const handleTransformBlock = (
  blockId: string,
  payload: BlockTransformPayload
): void => {
  const index = blocks.value.findIndex((item) => item.id === blockId);
  if (index === -1) {
    return;
  }
  const current = blocks.value[index];

  if (payload.type === 'codeBlock') {
    const codeBlock: MarkdownBlock = {
      id: current.id,
      type: 'codeBlock',
      rawMarkdown: '',
      separatorAfter: current.separatorAfter,
      startLine: current.startLine,
      endLine: current.endLine,
      lang: payload.lang ?? '',
      fenceChar: '`',
      fenceLength: 3,
      code: ''
    };
    codeBlock.rawMarkdown = serializeBlockToMarkdown(codeBlock);
    const nextBlocks = [
      ...blocks.value.slice(0, index),
      codeBlock,
      ...blocks.value.slice(index + 1)
    ];
    replaceDocumentBlocks(nextBlocks, current.id);
    void focusBlockEditorAt(current.id, 'start');
    return;
  }

  if (payload.type === 'mathBlock') {
    const mathBlock: MarkdownBlock = {
      id: current.id,
      type: 'mathBlock',
      rawMarkdown: '$$\n\n$$',
      separatorAfter: current.separatorAfter,
      startLine: current.startLine,
      endLine: current.endLine,
      formula: ''
    };
    mathBlock.rawMarkdown = serializeBlockToMarkdown(mathBlock);
    const nextBlocks = [
      ...blocks.value.slice(0, index),
      mathBlock,
      ...blocks.value.slice(index + 1)
    ];
    replaceDocumentBlocks(nextBlocks, current.id);
    void focusBlockEditorAt(current.id, 'start');
    return;
  }

  if (payload.type === 'hr') {
    const hrBlock: MarkdownBlock = {
      id: current.id,
      type: 'hr',
      rawMarkdown: '---',
      separatorAfter: '\n\n',
      startLine: current.startLine,
      endLine: current.endLine
    };
    const nextId = createFreshBlockId();
    const trailingParagraph: MarkdownBlock = {
      id: nextId,
      type: 'paragraph',
      rawMarkdown: '',
      separatorAfter: current.separatorAfter || '\n\n',
      startLine: current.endLine + 1,
      endLine: current.endLine + 1,
      text: ''
    };
    const nextBlocks = [
      ...blocks.value.slice(0, index),
      hrBlock,
      trailingParagraph,
      ...blocks.value.slice(index + 1)
    ];
    replaceDocumentBlocks(nextBlocks, nextId);
    void focusBlockEditorAt(nextId, 'start');
    return;
  }

  const nextPara: MarkdownBlock = {
    id: current.id,
    type: 'paragraph',
    rawMarkdown: payload.text ?? '',
    separatorAfter: current.separatorAfter,
    startLine: current.startLine,
    endLine: current.endLine,
    text: payload.text ?? ''
  };
  const nextBlocks = [
    ...blocks.value.slice(0, index),
    nextPara,
    ...blocks.value.slice(index + 1)
  ];
  replaceDocumentBlocks(nextBlocks, current.id);
  void focusBlockEditorAt(current.id, 'end');
};

/**
 * 上下方向键在相邻块之间平滑移动光标
 * @param blockId 当前块 ID
 * @param direction 移动方向
 */
const handleNavigateBlock = (blockId: string, direction: 'prev' | 'next'): void => {
  const index = blocks.value.findIndex((item) => item.id === blockId);
  if (index === -1) {
    return;
  }
  const targetIndex = direction === 'prev' ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= blocks.value.length) {
    return;
  }
  const targetBlock = blocks.value[targetIndex];
  setActiveBlock(targetBlock.id);
  void focusBlockEditorAt(targetBlock.id, direction === 'prev' ? 'end' : 'start');
  void syncTypewriterPosition(targetBlock.id);
};

/**
 * 切换任务列表复选框勾选状态
 * @param blockId 任务列表块 ID
 * @param itemIndex 列表项索引
 */
const handleToggleTask = (blockId: string, itemIndex: number): void => {
  toggleTaskItem(blockId, itemIndex);
};

/**
 * 更新表格结构数据并同步回文档模型
 * @param blockId 表格块 ID
 * @param nextTable 最新表格数据
 */
const handleUpdateTable = (blockId: string, nextTable: MarkdownTableData): void => {
  const index = blocks.value.findIndex((item) => item.id === blockId);
  if (index === -1) {
    return;
  }
  const current = blocks.value[index];
  const updatedBlock: MarkdownBlock = {
    ...current,
    table: normalizeTableData(nextTable)
  };
  updatedBlock.rawMarkdown = serializeBlockToMarkdown(updatedBlock);
  updateBlockInPlace(blockId, updatedBlock.rawMarkdown);
};

/**
 * 安全调用主进程在系统默认浏览器中打开外部链接
 * @param href 目标链接地址
 */
const handleOpenExternalLink = (href: string): void => {
  if (!href) {
    return;
  }
  void window.markflowApi?.openExternal(href);
};

/**
 * 拦截不安全协议链接时在状态栏给出轻量提示
 */
const handleUnsafeLinkNotice = (): void => {
  setStatusNotice('已拦截不安全协议的链接跳转', 3000);
};

/**
 * 创建初始空白段落块并聚焦编辑
 */
const createInitialEmptyBlock = (): void => {
  const newId = createFreshBlockId();
  const emptyPara: MarkdownBlock = {
    id: newId,
    type: 'paragraph',
    rawMarkdown: '',
    separatorAfter: '',
    startLine: 0,
    endLine: 0,
    text: ''
  };
  replaceDocumentBlocks([emptyPara], newId);
  void focusBlockEditorAt(newId, 'start');
};

/**
 * 点击纸张空白处时自动激活末尾空段落或初始化首段落
 * @param event 鼠标点击事件
 */
const handleScrollAreaClick = (event: MouseEvent): void => {
  const target = event.target as HTMLElement | null;
  if (!target) {
    return;
  }
  if (
    target !== scrollRef.value &&
    !target.classList.contains('editor_paper_sheet')
  ) {
    return;
  }
  if (editorMode.value !== 'wysiwyg') {
    sourceTextareaRef.value?.focus();
    return;
  }
  if (blocks.value.length === 0) {
    createInitialEmptyBlock();
    return;
  }
  const lastBlock = blocks.value[blocks.value.length - 1];
  setActiveBlock(lastBlock.id);
  void focusBlockEditorAt(lastBlock.id, 'end');
};

/**
 * 源码模式输入变化同步
 * @param event 原生输入事件
 */
const handleSourceInput = (event: Event): void => {
  const target = event.target as HTMLTextAreaElement;
  setSourceContent(target.value);
};

/**
 * 源码模式支持 Tab 插入两空格缩进
 * @param event 键盘事件
 */
const handleSourceKeyDown = (event: KeyboardEvent): void => {
  if (event.key !== 'Tab') {
    return;
  }
  event.preventDefault();
  const textarea = event.target as HTMLTextAreaElement;
  const start = textarea.selectionStart ?? 0;
  const end = textarea.selectionEnd ?? 0;
  const nextVal = `${textarea.value.slice(0, start)}  ${textarea.value.slice(end)}`;
  setSourceContent(nextVal);
  void nextTick(() => {
    textarea.focus();
    textarea.setSelectionRange(start + 2, start + 2);
  });
};

/**
 * 在编辑区右键弹出原生上下文菜单
 */
const handleEditorContextMenu = (): void => {
  const activeEl = document.activeElement;
  let hasSelection = false;
  if (
    activeEl instanceof HTMLTextAreaElement ||
    activeEl instanceof HTMLInputElement
  ) {
    hasSelection =
      (activeEl.selectionEnd ?? 0) > (activeEl.selectionStart ?? 0);
  } else {
    hasSelection = (window.getSelection()?.toString().length ?? 0) > 0;
  }

  void window.markflowApi?.popupContextMenu({
    target: 'editor',
    hasSelection,
    mode: editorMode.value,
    isFocusMode: isFocusMode.value,
    isTypewriterMode: isTypewriterMode.value
  });
};

/**
 * 读取 File 对象为不含前缀的 Base64 字符串
 * @param file 本地或剪贴板图片文件
 * @returns Base64 字符串
 */
const readFileAsBase64 = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIndex = result.indexOf(',');
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () => reject(new Error('读取图片数据失败'));
    reader.readAsDataURL(file);
  });

/**
 * 将粘贴或拖入的图片文件归档至本地 assets 目录并在当前位置插入 Markdown 图片语法
 * @param file 图片 File 对象
 */
const insertImageFile = async (file: File): Promise<void> => {
  if (!window.markflowApi?.saveImageAsset) {
    setStatusNotice('当前环境不支持本地图片归档保存');
    return;
  }
  try {
    const base64Data = await readFileAsBase64(file);
    const saveResult = await window.markflowApi.saveImageAsset({
      currentFilePath: currentFilePath.value,
      rootFolderPath: rootFolderPath.value,
      fileName: file.name || 'image.png',
      mimeType: file.type || 'image/png',
      base64Data
    });
    if (!saveResult.success || !saveResult.markdownPath) {
      setStatusNotice(saveResult.error ?? '保存图片失败', 3400);
      return;
    }

    const altLabel = (file.name || '图片').replace(/\.[^.]+$/, '').replace(/[\[\]]/g, '') || '图片';
    const snippet = `![${altLabel}](${saveResult.markdownPath})`;

    if (editorMode.value === 'source') {
      const ta = sourceTextareaRef.value;
      const pos = ta?.selectionStart ?? rawContent.value.length;
      const end = ta?.selectionEnd ?? pos;
      const nextVal = rawContent.value.slice(0, pos) + snippet + rawContent.value.slice(end);
      setSourceContent(nextVal);
      setStatusNotice(`图片已归档保存：${saveResult.markdownPath}`, 3000);
      return;
    }

    const newBlockId = createFreshBlockId();
    const imgBlock: MarkdownBlock = {
      id: newBlockId,
      type: 'paragraph',
      rawMarkdown: snippet,
      separatorAfter: '\n\n',
      startLine: 0,
      endLine: 0,
      text: snippet
    };
    const activeIdx = activeBlockId.value
      ? blocks.value.findIndex((b) => b.id === activeBlockId.value)
      : -1;
    const insertAt = activeIdx >= 0 ? activeIdx + 1 : blocks.value.length;
    const nextBlocks = [
      ...blocks.value.slice(0, insertAt),
      imgBlock,
      ...blocks.value.slice(insertAt)
    ];
    replaceDocumentBlocks(nextBlocks, null);
    setStatusNotice(`图片已归档并插入：${saveResult.markdownPath}`, 3000);
  } catch (error) {
    setStatusNotice(
      error instanceof Error ? error.message : '插入图片失败',
      3400
    );
  }
};

/**
 * 监听编辑区粘贴事件，捕获剪贴板图片并自动归档插入
 * @param event 原生剪贴板事件
 */
const handleEditorPaste = (event: ClipboardEvent): void => {
  const items = event.clipboardData?.items;
  if (!items) {
    return;
  }
  for (const item of Array.from(items)) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const imageFile = item.getAsFile();
      if (imageFile) {
        event.preventDefault();
        void insertImageFile(imageFile);
        return;
      }
    }
  }
};

/**
 * 弹出系统文件选择框选取本地图片并自动归档至 assets 目录后插入文档
 * @param replaceBlockId 可选待原地替换的空块 ID
 */
const pickAndInsertImage = async (replaceBlockId?: string): Promise<void> => {
  if (!window.markflowApi?.pickAndSaveImage) {
    setStatusNotice('当前环境不支持弹窗选择图片');
    return;
  }
  const result = await window.markflowApi.pickAndSaveImage({
    currentFilePath: currentFilePath.value,
    rootFolderPath: rootFolderPath.value
  });
  if (result.canceled || !result.success || !result.markdownPath) {
    if (result.error) {
      setStatusNotice(result.error, 3400);
    }
    return;
  }

  const altLabel = (result.fileName || '图片')
    .replace(/\.[^.]+$/, '')
    .replace(/[\[\]]/g, '') || '图片';
  const snippet = `![${altLabel}](${result.markdownPath})`;

  if (editorMode.value === 'source') {
    const ta = sourceTextareaRef.value;
    const pos = ta?.selectionStart ?? rawContent.value.length;
    const end = ta?.selectionEnd ?? pos;
    const nextVal = rawContent.value.slice(0, pos) + snippet + rawContent.value.slice(end);
    setSourceContent(nextVal);
    setStatusNotice(`图片已归档插入：${result.markdownPath}`, 3000);
    return;
  }

  const created = parseFragmentToBlocks(snippet);
  if (replaceBlockId) {
    const rIdx = blocks.value.findIndex((b) => b.id === replaceBlockId);
    if (rIdx >= 0) {
      const nextBlocks = [
        ...blocks.value.slice(0, rIdx),
        ...created,
        ...blocks.value.slice(rIdx + 1)
      ];
      replaceDocumentBlocks(nextBlocks, null);
      setStatusNotice(`图片已归档插入：${result.markdownPath}`, 3000);
      return;
    }
  }

  const activeIdx = activeBlockId.value
    ? blocks.value.findIndex((b) => b.id === activeBlockId.value)
    : -1;
  const insertAt = activeIdx >= 0 ? activeIdx + 1 : blocks.value.length;
  const nextBlocks = [
    ...blocks.value.slice(0, insertAt),
    ...created,
    ...blocks.value.slice(insertAt)
  ];
  replaceDocumentBlocks(nextBlocks, null);
  setStatusNotice(`图片已归档插入：${result.markdownPath}`, 3000);
};

/**
 * 响应斜杠命令面板或标题栏“+ 插入”面板，插入指定类型内容块或自定义尺寸表格
 * @param commandId 快捷插入命令标识
 * @param tableRows 可选表格数据行数
 * @param tableCols 可选表格列数
 * @param replaceBlockId 可选待原地替换的斜杠触发块 ID
 */
const insertByCommand = (
  commandId: InsertCommandId,
  tableRows = 3,
  tableCols = 3,
  replaceBlockId?: string
): void => {
  if (commandId === 'image') {
    void pickAndInsertImage(replaceBlockId);
    return;
  }
  const snippet = buildInsertSnippet(commandId, tableRows, tableCols);
  if (!snippet) {
    return;
  }

  if (editorMode.value === 'source') {
    const ta = sourceTextareaRef.value;
    const pos = ta?.selectionStart ?? rawContent.value.length;
    const end = ta?.selectionEnd ?? pos;
    const prefix = pos > 0 && rawContent.value[pos - 1] !== '\n' ? '\n\n' : '';
    const nextVal =
      rawContent.value.slice(0, pos) +
      prefix +
      snippet +
      rawContent.value.slice(end);
    setSourceContent(nextVal);
    return;
  }

  const created = parseFragmentToBlocks(snippet);
  const firstId = created[0]?.id ?? null;

  if (replaceBlockId) {
    const replaceIdx = blocks.value.findIndex((item) => item.id === replaceBlockId);
    if (replaceIdx >= 0) {
      const nextBlocks = [
        ...blocks.value.slice(0, replaceIdx),
        ...created,
        ...blocks.value.slice(replaceIdx + 1)
      ];
      replaceDocumentBlocks(nextBlocks, firstId);
      if (firstId) {
        void focusBlockEditorAt(firstId, 'end');
        void syncTypewriterPosition(firstId);
      }
      return;
    }
  }

  const activeIdx = activeBlockId.value
    ? blocks.value.findIndex((item) => item.id === activeBlockId.value)
    : -1;
  const insertAt = activeIdx >= 0 ? activeIdx + 1 : blocks.value.length;
  const nextBlocks = [
    ...blocks.value.slice(0, insertAt),
    ...created,
    ...blocks.value.slice(insertAt)
  ];
  replaceDocumentBlocks(nextBlocks, firstId);
  if (firstId) {
    void focusBlockEditorAt(firstId, commandId === 'table' ? 'start' : 'end');
    void syncTypewriterPosition(firstId);
  }
};

/**
 * 处理块内斜杠命令面板的选择事件
 * @param blockId 触发斜杠命令的段落块 ID
 * @param commandId 命令标识
 * @param tableRows 可选表格数据行数
 * @param tableCols 可选表格列数
 */
const handleSlashInsert = (
  blockId: string,
  commandId: InsertCommandId,
  tableRows?: number,
  tableCols?: number
): void => {
  insertByCommand(commandId, tableRows, tableCols, blockId);
};

/**
 * 在当前块后插入结构化模板块（表格 / 公式块 / 流程图块）
 * @param templateType 模板类型
 */
const insertTemplateBlock = (
  templateType: 'insertTable' | 'insertMathBlock' | 'insertMermaidBlock'
): void => {
  if (templateType === 'insertTable') {
    insertByCommand('table', 3, 3);
  } else if (templateType === 'insertMathBlock') {
    insertByCommand('mathBlock');
  } else {
    insertByCommand('mermaidBlock');
  }
};

/**
 * 将当前实时排版视图导出为独立 HTML 或 PDF 文件
 * @param format 导出目标格式
 */
const exportDocumentAs = async (format: 'html' | 'pdf'): Promise<void> => {
  if (!window.markflowApi) {
    setStatusNotice('当前环境不支持文档导出');
    return;
  }

  const wasSourceMode = editorMode.value === 'source';
  const prevActiveId = activeBlockId.value;
  if (wasSourceMode) {
    toggleEditorMode();
  }
  setActiveBlock(null);
  await nextTick();
  await new Promise((resolve) => setTimeout(resolve, 120));

  const paperEl = scrollRef.value?.querySelector('.editor_paper_sheet');
  let bodyHtml = '';
  if (paperEl) {
    const clone = paperEl.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('.md_table_toolbar').forEach((el) => el.remove());
    clone.querySelectorAll('.md_mermaid_loading').forEach((el) => el.remove());
    bodyHtml = clone.innerHTML;
  }

  if (prevActiveId) {
    setActiveBlock(prevActiveId);
  }
  if (wasSourceMode) {
    toggleEditorMode();
  }

  const htmlContent = buildStandaloneHtmlDocument({
    title: currentFileName.value,
    bodyHtml,
    theme: themeMode.value,
    baseTheme: baseThemeBeforeCustom.value,
    extraCss: katexInlineCss,
    forPrint: format === 'pdf'
  });

  setStatusNotice(format === 'pdf' ? '正在生成 PDF...' : '正在导出 HTML...', 4000);
  const result =
    format === 'pdf'
      ? await window.markflowApi.exportPdf({
          defaultName: currentFileName.value,
          htmlContent
        })
      : await window.markflowApi.exportHtml({
          defaultName: currentFileName.value,
          htmlContent
        });

  if (result.canceled) {
    setStatusNotice('');
    return;
  }
  if (result.success) {
    setStatusNotice(
      format === 'pdf' ? 'PDF 导出成功' : 'HTML 导出成功',
      3000
    );
  } else {
    setStatusNotice(result.error ?? '导出失败', 3600);
  }
};

/**
 * 对当前激活文本块或源码编辑器执行格式包裹、模板插入、导出或标题级别切换命令
 * @param action 命令动作名称
 */
const executeEditorCommand = (action: string): void => {
  if (
    action === 'insertTable' ||
    action === 'insertMathBlock' ||
    action === 'insertMermaidBlock'
  ) {
    insertTemplateBlock(action);
    return;
  }
  if (action === 'insertImage') {
    void pickAndInsertImage();
    return;
  }
  if (action === 'exportHtml') {
    void exportDocumentAs('html');
    return;
  }
  if (action === 'exportPdf') {
    void exportDocumentAs('pdf');
    return;
  }
  if (action.startsWith('heading')) {
    const level = Number(action.replace('heading', '')) as 1 | 2 | 3 | 4 | 5 | 6;
    if (level < 1 || level > 6) {
      return;
    }
    if (editorMode.value === 'wysiwyg') {
      const targetId = activeBlockId.value ?? blocks.value[0]?.id;
      if (targetId) {
        convertBlockHeading(targetId, level);
        void focusBlockEditorAt(targetId, 'end');
      }
      return;
    }
    const sourceTa = sourceTextareaRef.value;
    if (!sourceTa) {
      return;
    }
    const val = sourceTa.value;
    const pos = sourceTa.selectionStart ?? 0;
    const lineStart = val.lastIndexOf('\n', Math.max(0, pos - 1)) + 1;
    const lineEndIdx = val.indexOf('\n', pos);
    const lineEnd = lineEndIdx === -1 ? val.length : lineEndIdx;
    const lineText = val.slice(lineStart, lineEnd);
    const headingMatch = /^(#{1,6})\s+(.*)$/.exec(lineText);
    const hashes = '#'.repeat(level);
    const replacement =
      headingMatch && headingMatch[1].length === level
        ? headingMatch[2]
        : `${hashes} ${headingMatch ? headingMatch[2] : lineText}`;
    const nextVal = val.slice(0, lineStart) + replacement + val.slice(lineEnd);
    const delta = replacement.length - lineText.length;
    setSourceContent(nextVal);
    void nextTick(() => {
      sourceTa.focus();
      const nextPos = Math.max(lineStart, pos + delta);
      sourceTa.setSelectionRange(nextPos, nextPos);
    });
    return;
  }

  let targetTextarea: HTMLTextAreaElement | null = null;
  if (editorMode.value === 'source') {
    targetTextarea = sourceTextareaRef.value;
  } else if (activeBlockId.value) {
    const activeBlock = blocks.value.find(
      (item) => item.id === activeBlockId.value
    );
    if (
      !activeBlock ||
      activeBlock.type === 'codeBlock' ||
      activeBlock.type === 'mathBlock' ||
      activeBlock.type === 'table' ||
      activeBlock.type === 'hr'
    ) {
      setStatusNotice('当前块不支持行内格式快捷包裹');
      return;
    }
    const wrapper = document.getElementById(`mf_block_${activeBlockId.value}`);
    targetTextarea = wrapper?.querySelector('textarea') ?? null;
  }

  if (!targetTextarea) {
    return;
  }

  const start = targetTextarea.selectionStart ?? 0;
  const end = targetTextarea.selectionEnd ?? 0;
  const currentText = targetTextarea.value;
  let formatted = null;

  if (action === 'formatBold') {
    formatted = toggleInlineWrap(currentText, start, end, '**');
  } else if (action === 'formatItalic') {
    formatted = toggleInlineWrap(currentText, start, end, '*');
  } else if (action === 'formatInlineCode') {
    formatted = toggleInlineWrap(currentText, start, end, '`');
  } else if (action === 'formatLink') {
    formatted = insertOrWrapLink(currentText, start, end);
  }

  if (!formatted) {
    return;
  }

  if (editorMode.value === 'source') {
    setSourceContent(formatted.text);
  } else if (activeBlockId.value) {
    updateBlockInPlace(activeBlockId.value, formatted.text);
  }

  const nextStart = formatted.selectionStart;
  const nextEnd = formatted.selectionEnd;
  void nextTick(() => {
    targetTextarea?.focus();
    targetTextarea?.setSelectionRange(nextStart, nextEnd);
  });
};

/**
 * 响应侧边栏大纲点击，平滑滚动并定位至目标标题块或源码对应行
 * @param item 被点击的大纲条目
 */
const scrollToOutlineItem = async (item: OutlineItem): Promise<void> => {
  if (editorMode.value === 'source') {
    await nextTick();
    const textarea = sourceTextareaRef.value;
    const scrollEl = scrollRef.value;
    if (!textarea) {
      return;
    }
    const lines = rawContent.value.split('\n');
    const clampedLine = Math.max(0, Math.min(item.line, lines.length - 1));
    let charOffset = 0;
    for (let i = 0; i < clampedLine; i += 1) {
      charOffset += lines[i].length + 1;
    }
    textarea.focus();
    textarea.setSelectionRange(charOffset, charOffset);
    if (scrollEl) {
      const ratio = clampedLine / Math.max(1, lines.length);
      scrollEl.scrollTop = Math.max(0, ratio * textarea.scrollHeight - 40);
    }
    return;
  }

  await nextTick();
  const targetEl =
    document.getElementById(`mf_block_${item.blockId}`) ??
    scrollRef.value?.querySelector(`[data-block-id="${item.blockId}"]`);
  if (targetEl) {
    targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
};

/**
 * 聚焦页内查找输入框
 */
const focusSearchBar = (): void => {
  void searchBarRef.value?.focusSearchInput();
};

watch(
  () => [
    searchState.value.isOpen,
    searchState.value.query,
    searchState.value.caseSensitive,
    searchState.value.currentIndex,
    editorMode.value,
    rawContent.value
  ],
  () => {
    void syncSearchMatchesAndScroll();
  }
);

watch(
  () => isTypewriterMode.value,
  (enabled) => {
    if (enabled && activeBlockId.value) {
      void syncTypewriterPosition(activeBlockId.value);
    }
  }
);

onMounted(() => {
  unregisterCommandHandler = registerEditorCommandHandler(executeEditorCommand);
});

onBeforeUnmount(() => {
  if (scrollSpyRafId !== null) {
    cancelAnimationFrame(scrollSpyRafId);
    scrollSpyRafId = null;
  }
  unregisterCommandHandler?.();
  unregisterCommandHandler = null;
});

defineExpose({
  executeEditorCommand,
  scrollToOutlineItem,
  focusSearchBar,
  insertImageFile,
  insertByCommand
});
</script>

<template>
  <section class="editor_main_column">
    <documentTabBar />
    <searchBar ref="searchBarRef" />
    <div
      class="page"
      :class="{
        is_focus_mode: isFocusMode && hasActiveDocument,
        is_typewriter_mode: isTypewriterMode && hasActiveDocument
      }"
    >
      <div
        v-if="hasActiveDocument"
        ref="scrollRef"
        class="scroll"
        @scroll="handleScrollForOutlineSpy"
        @click="handleScrollAreaClick"
        @paste="handleEditorPaste"
        @contextmenu.prevent="handleEditorContextMenu"
      >
        <div class="editor_paper_sheet">
          <template v-if="editorMode === 'wysiwyg'">
            <markdownBlockView
              v-for="(block, index) in blocks"
              :key="block.id"
              :block="block"
              :block-index="index"
              :is-active="activeBlockId === block.id"
              :search-query="searchState.isOpen ? searchState.query : ''"
              :search-case-sensitive="searchState.caseSensitive"
              :search-match-offset="blockMatchOffsets[index] ?? 0"
              :current-match-index="searchState.currentIndex"
              @activate="handleActivateBlock"
              @update-raw="handleUpdateBlockRaw"
              @split-block="handleSplitBlock"
              @merge-prev="handleMergePrev"
              @transform-block="handleTransformBlock"
              @navigate-block="handleNavigateBlock"
              @toggle-task="handleToggleTask"
              @update-table="handleUpdateTable"
              @open-link="handleOpenExternalLink"
              @unsafe-link="handleUnsafeLinkNotice"
              @typewriter-sync="syncTypewriterPosition"
              @slash-insert="handleSlashInsert"
              @delete-block="handleDeleteBlock"
            />
            <div
              v-if="blocks.length === 0"
              class="md_block_wrapper is_active_block"
              @click="createInitialEmptyBlock"
            >
              <p class="md_paragraph md_paragraph_placeholder">
                点击此处开始写作，或键入 / 呼出快捷插入菜单...
              </p>
            </div>
          </template>

          <div v-else class="source_editor_container">
            <div
              class="auto_grow_grid"
              :data-replicated-value="rawContent"
            >
              <textarea
                ref="sourceTextareaRef"
                class="source_editor_textarea"
                :value="rawContent"
                placeholder="在此输入 Markdown 源码..."
                spellcheck="false"
                @input="handleSourceInput"
                @keydown="handleSourceKeyDown"
              />
            </div>
          </div>
        </div>
      </div>

      <div v-else class="scroll is_empty_scroll">
        <emptyDocumentState />
      </div>
    </div>
  </section>
</template>
