<script setup lang="ts">
import {
  computed,
  h,
  nextTick,
  onBeforeUnmount,
  ref,
  watch,
  type FunctionalComponent,
  type VNodeChild
} from 'vue';
import {
  normalizeTableData,
  parseInlineTokens
} from '../core/markdownParser';
import {
  applySmartInputRule,
  insertOrWrapLink,
  toggleInlineWrap
} from '../core/markdownFormatter';
import { highlightCodeTokens } from '../core/syntaxHighlighter';
import {
  COMMON_CODE_LANGUAGES,
  filterInsertCommands,
  type InsertCommandId
} from '../core/insertTemplates';
import {
  Bold,
  CheckSquare,
  Code,
  Code2,
  GitBranch,
  Highlighter,
  ImagePlus,
  Italic,
  Link2,
  List,
  Minus,
  Quote,
  Sigma,
  Strikethrough,
  Table2,
  Trash2,
  X
} from 'lucide-vue-next';
import { useAppStore } from '../stores/useAppStore';
import type {
  InlineToken,
  MarkdownBlock,
  MarkdownTableData,
  TableAlign
} from '../types/markflow';
import safeFormulaView from './safeFormulaView.vue';
import mermaidDiagramView from './mermaidDiagramView.vue';
import markdownImageView from './markdownImageView.vue';
import slashCommandMenu from './slashCommandMenu.vue';
import tableGridPicker from './tableGridPicker.vue';

/**
 * 块级转换请求负载
 */
export interface BlockTransformPayload {
  /** 目标块级节点类型 */
  type: 'paragraph' | 'codeBlock' | 'mathBlock' | 'hr';
  /** 可选语言标签 */
  lang?: string;
  /** 可选文本内容 */
  text?: string;
}

/**
 * 块级拆分请求负载
 */
export interface BlockSplitPayload {
  /** 当前块保留文本 */
  beforeRaw: string;
  /** 新建段落或后续块文本 */
  afterText: string;
  /** 新块初始光标偏移 */
  afterCursorOffset: number;
  /** 中间退出列表或引用时保留的后续原始块文本 */
  trailingRaw?: string;
  /** 是否将焦点保留在前段（用于首行退出列表或引用） */
  focusBefore?: boolean;
}

/**
 * 单块视图组件输入属性
 */
interface MarkdownBlockViewProps {
  /** 当前块级节点数据 */
  block: MarkdownBlock;
  /** 块在文档中的索引 */
  blockIndex: number;
  /** 当前块是否处于激活编辑态 */
  isActive: boolean;
  /** 页内查找关键词（未开启或为空时传空串） */
  searchQuery: string;
  /** 页内查找是否区分大小写 */
  searchCaseSensitive: boolean;
  /** 本块在全文档查找匹配中的起始全局索引偏移 */
  searchMatchOffset: number;
  /** 当前全局高亮的匹配项索引 */
  currentMatchIndex: number;
}

/**
 * 行内富文本渲染子组件属性
 */
interface InlineContentProps {
  /** 行内文本 */
  text: string;
  /** 当前文本槽位对应的起始全局匹配索引 */
  matchOffset: number;
}

/**
 * 校验链接地址是否为安全协议（仅允许 http/https/mailto、锚点或无冒号相对路径）
 * @param rawHref 原始链接地址
 * @returns 是否属于安全允许范围
 */
const isSafeLinkHref = (rawHref: string): boolean => {
  const trimmed = rawHref.trim();
  if (!trimmed) {
    return false;
  }
  const controlStripped = trimmed.replace(/[\u0000-\u001F\u007F\s]+/g, '');
  if (
    controlStripped.startsWith('#') ||
    controlStripped.startsWith('/') ||
    controlStripped.startsWith('./') ||
    controlStripped.startsWith('../')
  ) {
    return true;
  }
  const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(controlStripped);
  if (!schemeMatch) {
    return true;
  }
  const protocol = schemeMatch[1].toLowerCase();
  return protocol === 'http' || protocol === 'https' || protocol === 'mailto';
};

/**
 * 归类块级节点对应的激活编辑控件形态，防止同类文本转换时重置光标
 * @param blockType 块级节点类型
 * @returns 控件形态分类标识
 */
const getEditorControlCategory = (blockType: MarkdownBlock['type']): string => {
  if (
    blockType === 'codeBlock' ||
    blockType === 'mathBlock' ||
    blockType === 'table' ||
    blockType === 'hr'
  ) {
    return blockType;
  }
  return 'text';
};

/**
 * 单块视图对外派发的编辑与交互事件
 */
const emit = defineEmits<{
  /** 点击或聚焦激活当前块 */
  (eventName: 'activate', blockId: string): void;
  /** 原地更新当前块 Markdown 源码 */
  (eventName: 'updateRaw', blockId: string, newRawMarkdown: string): void;
  /** 回车拆分当前块并生成新块 */
  (eventName: 'splitBlock', blockId: string, payload: BlockSplitPayload): void;
  /** 在段落首按退格键尝试与前块合并或删除空块 */
  (eventName: 'mergePrev', blockId: string): void;
  /** 触发块类型转换（代码块、分隔线或退回段落） */
  (eventName: 'transformBlock', blockId: string, payload: BlockTransformPayload): void;
  /** 上下方向键跨块导航 */
  (eventName: 'navigateBlock', blockId: string, direction: 'prev' | 'next'): void;
  /** 切换任务列表复选框状态 */
  (eventName: 'toggleTask', blockId: string, itemIndex: number): void;
  /** 更新 GFM 表格结构数据 */
  (eventName: 'updateTable', blockId: string, nextTable: MarkdownTableData): void;
  /** 安全打开外部链接 */
  (eventName: 'openLink', href: string): void;
  /** 拦截到不安全链接协议时通知外层提示 */
  (eventName: 'unsafeLink', rawHref: string): void;
  /** 通知外层执行打字机模式居中同步 */
  (eventName: 'typewriterSync', blockId: string): void;
  /** 从块内斜杠命令菜单选中快捷插入指令 */
  (
    eventName: 'slashInsert',
    blockId: string,
    commandId: InsertCommandId,
    tableRows?: number,
    tableCols?: number
  ): void;
  /** 请求删除当前整个块级元素（支持 Undo 撤销） */
  (eventName: 'deleteBlock', blockId: string): void;
}>();

/**
 * 接收单块视图属性
 */
const props = defineProps<MarkdownBlockViewProps>();

/**
 * 文本类编辑区 textarea DOM 引用
 */
const blockTextareaRef = ref<HTMLTextAreaElement | null>(null);

/**
 * 代码块正文 textarea DOM 引用
 */
const codeTextareaRef = ref<HTMLTextAreaElement | null>(null);

/**
 * 数学公式块源码 textarea DOM 引用
 */
const mathTextareaRef = ref<HTMLTextAreaElement | null>(null);

/**
 * 表格首个单元格输入控件引用
 */
const tableFirstInputRef = ref<HTMLInputElement | null>(null);

/**
 * 当前表格聚焦编辑的列索引（用于列对齐一键切换）
 */
const activeTableColIndex = ref<number>(0);

/**
 * 分隔线激活态焦点容器引用
 */
const hrFocusRef = ref<HTMLDivElement | null>(null);

/**
 * 表格编辑区容器引用（用于 Tab / Shift+Tab 单元格焦点导航）
 */
const tableWrapperRef = ref<HTMLDivElement | null>(null);

/**
 * 块内斜杠命令锚点容器引用（用于弹出时自动滚入可视区域）
 */
const slashAnchorRef = ref<HTMLDivElement | null>(null);

/**
 * 快捷便捷栏下方的表格滑选浮层引用
 */
const inlinePickerRef = ref<HTMLDivElement | null>(null);

/**
 * 全局浮层互斥状态（确保标题栏下拉与块内表格滑选器绝不同时弹出重叠）
 */
const { activePopover, setActivePopover } = useAppStore();

/**
 * 是否在当前激活块快捷便捷栏中展开可视化表格滑选器
 */
const isInlineTablePickerOpen = computed<boolean>(
  () => props.isActive && activePopover.value === 'inlineTable'
);

/**
 * 判断当前是否显示贴近输入位置的快捷便捷栏（激活文本块且斜杠菜单未展开）
 */
const showInlineQuickToolbar = computed<boolean>(
  () =>
    props.isActive &&
    isTextEditableBlock.value &&
    slashCommandQuery.value === null
);

/**
 * 当前激活文本框是否存在非空选中文本（用于高亮显示选区格式快捷条）
 */
const hasTextSelection = ref<boolean>(false);

/**
 * 同步当前文本框选区状态
 * @param event 鼠标/键盘/选区变化事件
 */
const syncSelectionFlag = (event?: Event): void => {
  const target = (event?.target as HTMLTextAreaElement | undefined) ?? blockTextareaRef.value;
  if (!target) {
    hasTextSelection.value = false;
    return;
  }
  hasTextSelection.value = (target.selectionEnd ?? 0) > (target.selectionStart ?? 0);
};

/**
 * Callout 提示框元信息解析（识别 GitHub / Typora 风格 `[!NOTE]` 等语法）
 */
const CALLOUT_LABELS: Record<string, string> = {
  note: '说明',
  tip: '提示',
  important: '重要',
  warning: '注意',
  caution: '警示'
};

/**
 * 解析当前引用块是否为 Callout 提示框及其正文
 */
const calloutMeta = computed<{ kind: string; label: string; bodyText: string } | null>(() => {
  if (props.block.type !== 'blockquote') {
    return null;
  }
  const rawText = props.block.text ?? '';
  const match = /^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*(?:\r?\n([\s\S]*)|)$/i.exec(
    rawText
  );
  if (!match) {
    return null;
  }
  const kind = match[1].toLowerCase();
  return {
    kind,
    label: CALLOUT_LABELS[kind] ?? kind.toUpperCase(),
    bodyText: (match[2] ?? '').trim()
  };
});

/**
 * 对当前激活文本块应用行内快捷格式（加粗 / 斜体 / 删除线 / 高亮 / 行内代码 / 链接）并恢复光标选区
 * @param formatType 目标格式类型
 */
const handleInlineQuickFormat = (
  formatType: 'bold' | 'italic' | 'del' | 'mark' | 'code' | 'link'
): void => {
  const textarea = blockTextareaRef.value;
  if (!textarea) {
    return;
  }
  const start = textarea.selectionStart ?? 0;
  const end = textarea.selectionEnd ?? 0;
  const val = textarea.value;

  const formatted =
    formatType === 'bold'
      ? toggleInlineWrap(val, start, end, '**')
      : formatType === 'italic'
        ? toggleInlineWrap(val, start, end, '*')
        : formatType === 'del'
          ? toggleInlineWrap(val, start, end, '~~')
          : formatType === 'mark'
            ? toggleInlineWrap(val, start, end, '==')
            : formatType === 'code'
              ? toggleInlineWrap(val, start, end, '`')
              : insertOrWrapLink(val, start, end);

  emit('updateRaw', props.block.id, formatted.text);
  void nextTick(() => {
    textarea.focus();
    textarea.setSelectionRange(formatted.selectionStart, formatted.selectionEnd);
    hasTextSelection.value = formatted.selectionEnd > formatted.selectionStart;
  });
};

/**
 * 切换快捷便捷栏中的可视化表格选格器（并与标题栏浮层互斥）
 */
const toggleInlineTablePicker = (): void => {
  const nextOpen = activePopover.value !== 'inlineTable';
  setActivePopover(nextOpen ? 'inlineTable' : 'none');
  if (nextOpen) {
    void nextTick(() => {
      inlinePickerRef.value?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest'
      });
    });
  }
};

/**
 * 在快捷便捷栏中选择表格尺寸并原地替换空块或插入表格
 * @param rows 数据行数
 * @param cols 列数
 */
const handleInlineTablePick = (rows: number, cols: number): void => {
  setActivePopover('none');
  emit('slashInsert', props.block.id, 'table', rows, cols);
};

/**
 * 在快捷便捷栏中一键插入常用块模板（空块原地替换，非空块在下方插入或切换前缀）
 * @param commandId 插入命令标识
 */
const handleInlineQuickInsert = (commandId: InsertCommandId): void => {
  if (activePopover.value === 'inlineTable') {
    setActivePopover('none');
  }
  const currentText = props.block.rawMarkdown.trim();

  // 对标题与段落类快捷操作，当前块若是文本块则直接切换前缀保持流畅
  if (
    (commandId === 'heading1' ||
      commandId === 'heading2' ||
      commandId === 'heading3' ||
      commandId === 'blockquote' ||
      commandId === 'taskList' ||
      commandId === 'unorderedList') &&
    currentText.length > 0
  ) {
    const cleanText = currentText.replace(/^(#{1,6}\s+|>\s+|-\s+\[[ xX]\]\s+|[-*+]\s+|\d+\.\s+)/, '');
    const prefixMap: Record<string, string> = {
      heading1: '# ',
      heading2: '## ',
      heading3: '### ',
      blockquote: '> ',
      taskList: '- [ ] ',
      unorderedList: '- '
    };
    const nextVal = `${prefixMap[commandId]}${cleanText}`;
    emit('updateRaw', props.block.id, nextVal);
    void nextTick(() => {
      const ta = blockTextareaRef.value;
      if (ta) {
        ta.focus();
        ta.setSelectionRange(nextVal.length, nextVal.length);
      }
    });
    return;
  }

  emit('slashInsert', props.block.id, commandId);
};

/**
 * 斜杠命令面板当前高亮索引
 */
const slashActiveIndex = ref<number>(0);

/**
 * 是否临时通过 Esc 关闭当前斜杠面板
 */
const slashDismissed = ref<boolean>(false);

/**
 * 代码块复制成功临时反馈态
 */
const isCodeCopied = ref<boolean>(false);

/**
 * 代码复制反馈重置定时器
 */
let copyFeedbackTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * 计算当前段落是否满足斜杠 `/` 快捷菜单触发条件，返回去除前导 `/` 的关键词
 */
const slashCommandQuery = computed<string | null>(() => {
  if (!props.isActive || props.block.type !== 'paragraph' || slashDismissed.value) {
    return null;
  }
  const raw = props.block.rawMarkdown;
  if (raw.includes('\n')) {
    return null;
  }
  const match = /^\/([a-zA-Z0-9\u4e00-\u9fa5]*)$/.exec(raw);
  return match ? match[1] : null;
});

/**
 * 当前斜杠面板过滤后的可用命令列表
 */
const slashFilteredItems = computed(() =>
  slashCommandQuery.value === null ? [] : filterInsertCommands(slashCommandQuery.value)
);

/**
 * 复制代码块内容到系统剪贴板并展示轻反馈
 */
const handleCopyCodeBlock = async (): Promise<void> => {
  const codeText = props.block.code ?? '';
  try {
    await navigator.clipboard.writeText(codeText);
    isCodeCopied.value = true;
    if (copyFeedbackTimer !== null) {
      clearTimeout(copyFeedbackTimer);
    }
    copyFeedbackTimer = setTimeout(() => {
      isCodeCopied.value = false;
      copyFeedbackTimer = null;
    }, 1800);
  } catch {
    // 剪贴板不可用时静默忽略
  }
};

/**
 * 从块内斜杠菜单确认选择快捷插入命令
 * @param commandId 命令标识
 * @param tableRows 可选表格数据行数
 * @param tableCols 可选表格列数
 */
const handleSlashMenuSelect = (
  commandId: InsertCommandId,
  tableRows?: number,
  tableCols?: number
): void => {
  slashDismissed.value = false;
  emit('slashInsert', props.block.id, commandId, tableRows, tableCols);
};

/**
 * 判断当前代码块是否为 Mermaid 图表块
 */
const isMermaidBlock = computed<boolean>(
  () =>
    props.block.type === 'codeBlock' &&
    (props.block.lang ?? '').trim().toLowerCase() === 'mermaid'
);

/**
 * 判断当前块是否为统一文本类编辑块（标题/段落/引用/三类列表）
 */
const isTextEditableBlock = computed<boolean>(() =>
  props.block.type === 'heading' ||
  props.block.type === 'paragraph' ||
  props.block.type === 'blockquote' ||
  props.block.type === 'unorderedList' ||
  props.block.type === 'orderedList' ||
  props.block.type === 'taskList'
);

/**
 * 计算激活态文本编辑容器对应的样式类（严格匹配 markdown.scss）
 */
const editWrapClass = computed<string>(() => {
  switch (props.block.type) {
    case 'heading':
      return `is_heading_level_${props.block.level ?? 1}`;
    case 'paragraph':
      return 'is_paragraph_edit';
    case 'blockquote':
      return 'is_blockquote_edit';
    case 'unorderedList':
    case 'orderedList':
    case 'taskList':
      return 'is_list_edit';
    default:
      return '';
  }
});

/**
 * 规范化后的表格数据（防止空表格或不等长行越界）
 */
const normalizedTable = computed<MarkdownTableData>(() =>
  normalizeTableData(
    props.block.table ?? {
      headers: ['列 1', '列 2'],
      alignments: ['none', 'none'],
      rows: [['', '']]
    }
  )
);

/**
 * 计算字符串内包含指定查找词的次数（用于多槽位精确累加偏移）
 * @param source 源文本
 * @returns 匹配次数
 */
const countPlainMatches = (source: string): number => {
  const query = props.searchQuery;
  if (!query || !source) {
    return 0;
  }
  const haystack = props.searchCaseSensitive ? source : source.toLowerCase();
  const needle = props.searchCaseSensitive ? query : query.toLowerCase();
  let count = 0;
  let pos = 0;
  while (pos <= haystack.length - needle.length) {
    const foundAt = haystack.indexOf(needle, pos);
    if (foundAt === -1) {
      break;
    }
    count += 1;
    pos = foundAt + needle.length;
  }
  return count;
};

/**
 * 递归统计行内 Token 树中的查找匹配次数
 * @param tokens 行内 Token 数组
 * @returns 匹配总数
 */
const countTokenMatches = (tokens: InlineToken[]): number => {
  let total = 0;
  for (const token of tokens) {
    if (
      token.type === 'text' ||
      token.type === 'code' ||
      token.type === 'inlineMath'
    ) {
      total += countPlainMatches(token.content);
    } else if (token.type === 'image') {
      total += countPlainMatches(token.alt ?? token.content);
    } else if (token.children && token.children.length > 0) {
      total += countTokenMatches(token.children);
    }
  }
  return total;
};

/**
 * 列表中每个条目对应的起始全局匹配偏移数组
 */
const listItemMatchOffsets = computed<number[]>(() => {
  const items = props.block.items ?? [];
  const offsets: number[] = [];
  let running = props.searchMatchOffset;
  for (const item of items) {
    offsets.push(running);
    if (props.searchQuery) {
      running += countTokenMatches(parseInlineTokens(item.text));
    }
  }
  return offsets;
});

/**
 * 表格表头各列对应的起始全局匹配偏移数组
 */
const tableHeaderMatchOffsets = computed<number[]>(() => {
  const offsets: number[] = [];
  let running = props.searchMatchOffset;
  for (const header of normalizedTable.value.headers) {
    offsets.push(running);
    if (props.searchQuery) {
      running += countTokenMatches(parseInlineTokens(header));
    }
  }
  return offsets;
});

/**
 * 表格数据区各单元格对应的起始全局匹配偏移二维数组
 */
const tableRowMatchOffsets = computed<number[][]>(() => {
  const rowOffsets: number[][] = [];
  let running = props.searchMatchOffset;
  if (props.searchQuery) {
    for (const header of normalizedTable.value.headers) {
      running += countTokenMatches(parseInlineTokens(header));
    }
  }
  for (const row of normalizedTable.value.rows) {
    const cellOffsets: number[] = [];
    for (const cell of row) {
      cellOffsets.push(running);
      if (props.searchQuery) {
        running += countTokenMatches(parseInlineTokens(cell));
      }
    }
    rowOffsets.push(cellOffsets);
  }
  return rowOffsets;
});

/**
 * 将纯文本按查找关键词切分为普通字符串与 <mark> VNode 片段
 * @param text 待高亮文本
 * @param cursor 可变全局匹配计数游标
 * @returns VNode 子节点列表
 */
const splitTextWithHighlights = (
  text: string,
  cursor: { index: number }
): VNodeChild[] => {
  const query = props.searchQuery;
  if (!query || !text) {
    return [text];
  }
  const haystack = props.searchCaseSensitive ? text : text.toLowerCase();
  const needle = props.searchCaseSensitive ? query : query.toLowerCase();
  const parts: VNodeChild[] = [];
  let pos = 0;

  while (pos < text.length) {
    const foundAt = haystack.indexOf(needle, pos);
    if (foundAt === -1) {
      parts.push(text.slice(pos));
      break;
    }
    if (foundAt > pos) {
      parts.push(text.slice(pos, foundAt));
    }
    const matchedText = text.slice(foundAt, foundAt + needle.length);
    const isCurrent = cursor.index === props.currentMatchIndex;
    cursor.index += 1;
    parts.push(
      h(
        'mark',
        {
          class: isCurrent ? 'search_match_mark is_current_match' : 'search_match_mark'
        },
        matchedText
      )
    );
    pos = foundAt + needle.length;
  }

  return parts;
};

/**
 * 递归将行内 Token 数组渲染为安全 Vue VNode（零内联样式且不直接注入原始 HTML）
 * @param tokens 行内 Token 数组
 * @param cursor 可变全局匹配计数游标
 * @returns VNode 子节点列表
 */
const renderTokensToVNodes = (
  tokens: InlineToken[],
  cursor: { index: number }
): VNodeChild[] => {
  const nodes: VNodeChild[] = [];
  for (const token of tokens) {
    if (token.type === 'lineBreak') {
      nodes.push(h('br'));
    } else if (token.type === 'text') {
      nodes.push(...splitTextWithHighlights(token.content, cursor));
    } else if (token.type === 'code') {
      nodes.push(
        h('code', { class: 'md_inline_code' }, splitTextWithHighlights(token.content, cursor))
      );
    } else if (token.type === 'inlineMath') {
      nodes.push(
        h(safeFormulaView, {
          formula: token.content,
          displayMode: false
        })
      );
    } else if (token.type === 'image') {
      nodes.push(
        h(markdownImageView, {
          src: token.href ?? '',
          alt: token.alt ?? token.content,
          title: token.title
        })
      );
    } else if (token.type === 'strong') {
      const inner =
        token.children && token.children.length > 0
          ? renderTokensToVNodes(token.children, cursor)
          : splitTextWithHighlights(token.content, cursor);
      nodes.push(h('strong', { class: 'md_inline_strong' }, inner));
    } else if (token.type === 'em') {
      const inner =
        token.children && token.children.length > 0
          ? renderTokensToVNodes(token.children, cursor)
          : splitTextWithHighlights(token.content, cursor);
      nodes.push(h('em', { class: 'md_inline_em' }, inner));
    } else if (token.type === 'del') {
      const inner =
        token.children && token.children.length > 0
          ? renderTokensToVNodes(token.children, cursor)
          : splitTextWithHighlights(token.content, cursor);
      nodes.push(h('del', { class: 'md_inline_del' }, inner));
    } else if (token.type === 'mark') {
      const inner =
        token.children && token.children.length > 0
          ? renderTokensToVNodes(token.children, cursor)
          : splitTextWithHighlights(token.content, cursor);
      nodes.push(h('mark', { class: 'md_inline_mark' }, inner));
    } else if (token.type === 'link') {
      const inner =
        token.children && token.children.length > 0
          ? renderTokensToVNodes(token.children, cursor)
          : splitTextWithHighlights(token.content, cursor);
      const rawHref = token.href ?? '';
      const safe = isSafeLinkHref(rawHref);
      const safeHref = safe ? rawHref.trim() : undefined;
      nodes.push(
        h(
          'a',
          {
            class: 'md_inline_link',
            ...(safeHref ? { href: safeHref } : {}),
            title: token.title,
            onClick: (event: MouseEvent) => {
              event.preventDefault();
              event.stopPropagation();
              if (!safe) {
                emit('unsafeLink', rawHref);
                return;
              }
              emit('openLink', safeHref ?? '');
            }
          },
          inner
        )
      );
    }
  }
  return nodes;
};

/**
 * 局部无状态行内渲染组件（供模板安全渲染富文本与搜索高亮）
 * @param inlineProps 行内文本与偏移参数
 * @returns VNode 节点数组
 */
const inlineContent: FunctionalComponent<InlineContentProps> = (inlineProps) => {
  const tokens = parseInlineTokens(inlineProps.text);
  const cursor = { index: inlineProps.matchOffset };
  return renderTokensToVNodes(tokens, cursor);
};

/**
 * 代码块只读态高亮渲染片段列表（支持多语言语法着色与查找高亮叠加）
 */
const codeHighlightNodes = computed<VNodeChild[]>(() => {
  const code = props.block.code ?? '';
  if (!code) {
    return [];
  }
  const syntaxTokens = highlightCodeTokens(code, props.block.lang ?? '');
  if (!props.searchQuery) {
    return syntaxTokens.map((token) =>
      token.type === 'plain'
        ? token.value
        : h('span', { class: `hl_${token.type}` }, token.value)
    );
  }

  const cursor = { index: props.searchMatchOffset };
  const result: VNodeChild[] = [];
  for (const token of syntaxTokens) {
    const inner = splitTextWithHighlights(token.value, cursor);
    if (token.type === 'plain') {
      result.push(...inner);
    } else {
      result.push(h('span', { class: `hl_${token.type}` }, inner));
    }
  }
  return result;
});

/**
 * 计算列表项前导缩进对应的样式类
 * @param indent 前导空格数
 * @returns 缩进样式类名
 */
const getListIndentClass = (indent: number): string => {
  const level = Math.min(4, Math.floor(Math.max(0, indent) / 2));
  return level > 0 ? `md_list_indent_${level}` : '';
};

/**
 * 计算表格列对齐方式对应的样式类
 * @param align 对齐方式
 * @returns 对齐样式类名
 */
const getTableAlignClass = (align: TableAlign | undefined): string => {
  if (align === 'left') return 'md_align_left';
  if (align === 'center') return 'md_align_center';
  if (align === 'right') return 'md_align_right';
  return '';
};

/**
 * 激活当前块进入编辑模式
 */
const handleActivate = (): void => {
  if (!props.isActive) {
    emit('activate', props.block.id);
  }
};

/**
 * 在下次 DOM 更新后把焦点设置到当前块内部输入控件
 * @param caretPosition 可选光标目标位置（'start' | 'end'）
 */
const focusCurrentBlockControl = async (
  caretPosition: 'start' | 'end' = 'end'
): Promise<void> => {
  await nextTick();
  if (isTextEditableBlock.value && blockTextareaRef.value) {
    const el = blockTextareaRef.value;
    el.focus();
    const pos = caretPosition === 'start' ? 0 : el.value.length;
    el.setSelectionRange(pos, pos);
    return;
  }
  if (props.block.type === 'codeBlock' && codeTextareaRef.value) {
    const el = codeTextareaRef.value;
    el.focus();
    const pos = caretPosition === 'start' ? 0 : el.value.length;
    el.setSelectionRange(pos, pos);
    return;
  }
  if (props.block.type === 'mathBlock' && mathTextareaRef.value) {
    const el = mathTextareaRef.value;
    el.focus();
    const pos = caretPosition === 'start' ? 0 : el.value.length;
    el.setSelectionRange(pos, pos);
    return;
  }
  if (props.block.type === 'table' && tableFirstInputRef.value) {
    tableFirstInputRef.value.focus();
    return;
  }
  if (props.block.type === 'hr' && hrFocusRef.value) {
    hrFocusRef.value.focus();
  }
};

/**
 * 文本编辑块输入事件：同步更新 rawMarkdown 并保留原块 ID 与光标
 * @param event 原生输入事件
 */
const handleTextBlockInput = (event: Event): void => {
  const target = event.target as HTMLTextAreaElement;
  if (!target.value.startsWith('/')) {
    slashDismissed.value = false;
  }
  slashActiveIndex.value = 0;
  emit('updateRaw', props.block.id, target.value);
};

/**
 * 在文本编辑框光标处插入列表续行或引用续行前缀并恢复光标
 * @param textarea 目标 textarea 元素
 * @param nextValue 更新后的文本
 * @param nextCaret 期望光标索引
 */
const applyTextWithCaret = async (
  textarea: HTMLTextAreaElement,
  nextValue: string,
  nextCaret: number
): Promise<void> => {
  emit('updateRaw', props.block.id, nextValue);
  await nextTick();
  textarea.focus();
  textarea.setSelectionRange(nextCaret, nextCaret);
  emit('typewriterSync', props.block.id);
};

/**
 * 处理文本类块激活态的 Enter、Backspace、ArrowUp、ArrowDown 键盘交互
 * @param event 键盘事件
 */
const handleTextBlockKeyDown = (event: KeyboardEvent): void => {
  const textarea = event.target as HTMLTextAreaElement;
  const val = textarea.value;
  const start = textarea.selectionStart ?? 0;
  const end = textarea.selectionEnd ?? 0;

  if (event.key === 'Escape' && isInlineTablePickerOpen.value) {
    event.preventDefault();
    setActivePopover('none');
    return;
  }

  // 0. 斜杠快捷插入面板开启时优先接管导航与确认键
  if (slashCommandQuery.value !== null && slashFilteredItems.value.length > 0) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      slashActiveIndex.value =
        (slashActiveIndex.value + 1) % slashFilteredItems.value.length;
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      slashActiveIndex.value =
        (slashActiveIndex.value - 1 + slashFilteredItems.value.length) %
        slashFilteredItems.value.length;
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      slashDismissed.value = true;
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      const chosen = slashFilteredItems.value[slashActiveIndex.value] ?? slashFilteredItems.value[0];
      if (chosen) {
        handleSlashMenuSelect(chosen.id, 3, 3);
      }
      return;
    }
  }

  // 1. 方向键上下：在首行或末行时平滑切换至相邻块
  if (event.key === 'ArrowUp' && !event.shiftKey) {
    if (!val.slice(0, start).includes('\n')) {
      event.preventDefault();
      emit('navigateBlock', props.block.id, 'prev');
    }
    return;
  }
  if (event.key === 'ArrowDown' && !event.shiftKey) {
    if (!val.slice(end).includes('\n')) {
      event.preventDefault();
      emit('navigateBlock', props.block.id, 'next');
    }
    return;
  }

  // 2. Backspace：在段首触发与前块合并或清理空块（兼容空列表项/空引用/空标题）
  if (event.key === 'Backspace' && start === 0 && end === 0) {
    if (props.block.type === 'paragraph') {
      event.preventDefault();
      emit('mergePrev', props.block.id);
      return;
    }
    if (props.block.type === 'heading' && (props.block.text ?? '') === '') {
      event.preventDefault();
      emit('transformBlock', props.block.id, { type: 'paragraph', text: '' });
      return;
    }
    if (
      props.block.type === 'unorderedList' ||
      props.block.type === 'orderedList' ||
      props.block.type === 'taskList'
    ) {
      const stripped = val.replace(/^(\s*)(?:[-*+]|\d+\.)(?:\s+\[[ xX]\])?\s*$/, '').trim();
      if (stripped.length === 0) {
        event.preventDefault();
        emit('deleteBlock', props.block.id);
        return;
      }
    }
    if (props.block.type === 'blockquote' && /^\s{0,3}>\s*$/.test(val)) {
      event.preventDefault();
      emit('deleteBlock', props.block.id);
      return;
    }
  }

  // 3. Enter：智能转换、列表/引用续写或拆块
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    // 3a. 段落单行触发代码块与水平分隔线规则
    if (props.block.type === 'paragraph' && !val.includes('\n')) {
      const rule = applySmartInputRule(val);
      if (rule.matched && rule.blockType === 'codeBlock') {
        event.preventDefault();
        emit('transformBlock', props.block.id, {
          type: 'codeBlock',
          lang: rule.lang ?? ''
        });
        return;
      }
      if (rule.matched && rule.blockType === 'mathBlock') {
        event.preventDefault();
        emit('transformBlock', props.block.id, {
          type: 'mathBlock'
        });
        return;
      }
      if (rule.matched && rule.blockType === 'hr') {
        event.preventDefault();
        emit('transformBlock', props.block.id, { type: 'hr' });
        return;
      }
    }

    // 3b. 引用块回车：空引用行退出引用，非空引用行自动续写 `> `
    if (props.block.type === 'blockquote') {
      event.preventDefault();
      const lineStart = val.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
      const lineEndIndex = val.indexOf('\n', start);
      const lineEnd = lineEndIndex === -1 ? val.length : lineEndIndex;
      const currentLine = val.slice(lineStart, lineEnd);

      if (/^\s{0,3}>\s*$/.test(currentLine)) {
        const beforeLines = lineStart > 0 ? val.slice(0, lineStart - 1) : '';
        const afterLines = lineEnd < val.length ? val.slice(lineEnd + 1) : '';
        if (beforeLines.length === 0 && afterLines.length === 0) {
          emit('transformBlock', props.block.id, { type: 'paragraph', text: '' });
          return;
        }
        if (beforeLines.length === 0) {
          emit('splitBlock', props.block.id, {
            beforeRaw: '',
            afterText: afterLines,
            afterCursorOffset: 0,
            focusBefore: true
          });
          return;
        }
        emit('splitBlock', props.block.id, {
          beforeRaw: beforeLines,
          afterText: '',
          afterCursorOffset: 0,
          trailingRaw: afterLines || undefined
        });
        return;
      }

      const nextVal = `${val.slice(0, start)}\n> ${val.slice(end)}`;
      void applyTextWithCaret(textarea, nextVal, start + 3);
      return;
    }

    // 3c. 列表块回车：空列表项退出列表，非空项自动生成下一条列表前缀
    if (
      props.block.type === 'unorderedList' ||
      props.block.type === 'orderedList' ||
      props.block.type === 'taskList'
    ) {
      event.preventDefault();
      const lineStart = val.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
      const lineEndIndex = val.indexOf('\n', start);
      const lineEnd = lineEndIndex === -1 ? val.length : lineEndIndex;
      const currentLine = val.slice(lineStart, lineEnd);

      let nextPrefix = '- ';
      let isEmptyItem = false;

      if (props.block.type === 'taskList') {
        const m = /^(\s*)([-*+])\s+\[([ xX])\](?:\s+(.*))?$/.exec(currentLine);
        const indent = m?.[1] ?? '';
        const marker = m?.[2] ?? '-';
        const body = (m?.[4] ?? '').trim();
        isEmptyItem = body.length === 0;
        nextPrefix = `${indent}${marker} [ ] `;
      } else if (props.block.type === 'orderedList') {
        const m = /^(\s*)(\d+)\.\s*(.*)$/.exec(currentLine);
        const indent = m?.[1] ?? '';
        const num = Number(m?.[2] ?? '1');
        const body = (m?.[3] ?? '').trim();
        isEmptyItem = body.length === 0;
        nextPrefix = `${indent}${num + 1}. `;
      } else {
        const m = /^(\s*)([-*+])\s*(.*)$/.exec(currentLine);
        const indent = m?.[1] ?? '';
        const marker = m?.[2] ?? '-';
        const body = (m?.[3] ?? '').trim();
        isEmptyItem = body.length === 0;
        nextPrefix = `${indent}${marker} `;
      }

      if (isEmptyItem) {
        const beforeLines = lineStart > 0 ? val.slice(0, lineStart - 1) : '';
        const afterLines = lineEnd < val.length ? val.slice(lineEnd + 1) : '';
        if (beforeLines.length === 0 && afterLines.length === 0) {
          emit('transformBlock', props.block.id, { type: 'paragraph', text: '' });
          return;
        }
        if (beforeLines.length === 0) {
          emit('splitBlock', props.block.id, {
            beforeRaw: '',
            afterText: afterLines,
            afterCursorOffset: 0,
            focusBefore: true
          });
          return;
        }
        emit('splitBlock', props.block.id, {
          beforeRaw: beforeLines,
          afterText: '',
          afterCursorOffset: 0,
          trailingRaw: afterLines || undefined
        });
        return;
      }

      const nextVal = `${val.slice(0, start)}\n${nextPrefix}${val.slice(end)}`;
      void applyTextWithCaret(textarea, nextVal, start + 1 + nextPrefix.length);
      return;
    }

    // 3d. 标题或段落：在光标处拆分为当前块与新段落
    event.preventDefault();
    const beforeRaw = val.slice(0, start);
    const afterText = val.slice(end);
    emit('splitBlock', props.block.id, {
      beforeRaw,
      afterText,
      afterCursorOffset: 0
    });
  }
};

/**
 * 构建代码块最新 rawMarkdown 文本
 * @param lang 语言标签
 * @param code 代码正文
 * @returns 序列化后的围栏代码块文本
 */
const buildCodeBlockRaw = (lang: string, code: string): string => {
  const fenceChar = props.block.fenceChar ?? '`';
  const fenceLength = Math.max(3, props.block.fenceLength ?? 3);
  const fence = fenceChar.repeat(fenceLength);
  const cleanLang = lang.trim();
  if (code.length === 0) {
    return `${fence}${cleanLang}\n${fence}`;
  }
  return `${fence}${cleanLang}\n${code}\n${fence}`;
};

/**
 * 更新代码块语言标签
 * @param event 原生输入事件
 */
const handleCodeLangInput = (event: Event): void => {
  const target = event.target as HTMLInputElement;
  const nextRaw = buildCodeBlockRaw(target.value, props.block.code ?? '');
  emit('updateRaw', props.block.id, nextRaw);
};

/**
 * 更新代码块正文内容
 * @param event 原生输入事件
 */
const handleCodeBodyInput = (event: Event): void => {
  const target = event.target as HTMLTextAreaElement;
  const nextRaw = buildCodeBlockRaw(props.block.lang ?? '', target.value);
  emit('updateRaw', props.block.id, nextRaw);
};

/**
 * 在代码语言输入框按回车聚焦代码正文区域
 */
const focusCodeBodyTextarea = (): void => {
  codeTextareaRef.value?.focus();
};

/**
 * 代码块编辑区键盘处理（Tab 插入两空格、空块 Backspace 退回段落、上下跨块）
 * @param event 键盘事件
 */
const handleCodeBodyKeyDown = (event: KeyboardEvent): void => {
  const textarea = event.target as HTMLTextAreaElement;
  const val = textarea.value;
  const start = textarea.selectionStart ?? 0;
  const end = textarea.selectionEnd ?? 0;

  if (event.key === 'Tab') {
    event.preventDefault();
    const nextCode = `${val.slice(0, start)}  ${val.slice(end)}`;
    const nextRaw = buildCodeBlockRaw(props.block.lang ?? '', nextCode);
    emit('updateRaw', props.block.id, nextRaw);
    void nextTick(() => {
      textarea.focus();
      textarea.setSelectionRange(start + 2, start + 2);
    });
    return;
  }

  if (event.key === 'Backspace' && val.length === 0 && start === 0 && end === 0) {
    event.preventDefault();
    emit('transformBlock', props.block.id, { type: 'paragraph', text: '' });
    return;
  }

  if (event.key === 'ArrowUp' && !event.shiftKey && !val.slice(0, start).includes('\n')) {
    event.preventDefault();
    emit('navigateBlock', props.block.id, 'prev');
    return;
  }

  if (event.key === 'ArrowDown' && !event.shiftKey && !val.slice(end).includes('\n')) {
    event.preventDefault();
    emit('navigateBlock', props.block.id, 'next');
  }
};

/**
 * 更新块级数学公式内容并同步回 rawMarkdown
 * @param event 原生输入事件
 */
const handleMathBodyInput = (event: Event): void => {
  const target = event.target as HTMLTextAreaElement;
  const formula = target.value;
  const nextRaw = formula.length === 0 ? '$$\n$$' : `$$\n${formula}\n$$`;
  emit('updateRaw', props.block.id, nextRaw);
};

/**
 * 数学公式编辑框键盘处理（空块 Backspace 退回段落、上下跨块）
 * @param event 键盘事件
 */
const handleMathBodyKeyDown = (event: KeyboardEvent): void => {
  const textarea = event.target as HTMLTextAreaElement;
  const val = textarea.value;
  const start = textarea.selectionStart ?? 0;
  const end = textarea.selectionEnd ?? 0;

  if (event.key === 'Backspace' && val.length === 0 && start === 0 && end === 0) {
    event.preventDefault();
    emit('transformBlock', props.block.id, { type: 'paragraph', text: '' });
    return;
  }
  if (event.key === 'ArrowUp' && !event.shiftKey && !val.slice(0, start).includes('\n')) {
    event.preventDefault();
    emit('navigateBlock', props.block.id, 'prev');
    return;
  }
  if (event.key === 'ArrowDown' && !event.shiftKey && !val.slice(end).includes('\n')) {
    event.preventDefault();
    emit('navigateBlock', props.block.id, 'next');
  }
};

/**
 * 表格单元格 Tab / Shift+Tab 导航（在末格按 Tab 自动新增一行并跳转首格）
 * @param event 键盘事件
 */
const handleTableCellKeyDown = async (event: KeyboardEvent): Promise<void> => {
  if (event.key !== 'Tab') {
    return;
  }
  const wrapper = tableWrapperRef.value;
  if (!wrapper) {
    return;
  }
  const inputs = Array.from(
    wrapper.querySelectorAll('input.md_table_cell_input')
  ) as HTMLInputElement[];
  const currentIdx = inputs.indexOf(event.target as HTMLInputElement);
  if (currentIdx === -1) {
    return;
  }

  event.preventDefault();
  if (event.shiftKey) {
    if (currentIdx > 0) {
      inputs[currentIdx - 1].focus();
      inputs[currentIdx - 1].select();
    }
    return;
  }

  if (currentIdx < inputs.length - 1) {
    inputs[currentIdx + 1].focus();
    inputs[currentIdx + 1].select();
    return;
  }

  // 最后一格按 Tab 自动新增空白行并聚焦新行第一列
  handleAddTableRow();
  await nextTick();
  const updatedInputs = Array.from(
    wrapper.querySelectorAll('input.md_table_cell_input')
  ) as HTMLInputElement[];
  const nextTarget = updatedInputs[currentIdx + 1];
  if (nextTarget) {
    nextTarget.focus();
  }
};

/**
 * 切换表格当前聚焦列的对齐方式
 * @param align 目标对齐方式
 */
const handleSetColumnAlign = (align: TableAlign): void => {
  const base = normalizedTable.value;
  const targetCol = Math.min(Math.max(0, activeTableColIndex.value), base.headers.length - 1);
  const nextAlignments = base.alignments.map((cur, idx) =>
    idx === targetCol ? align : cur
  );
  emit('updateTable', props.block.id, {
    headers: [...base.headers],
    alignments: nextAlignments,
    rows: base.rows.map((row) => [...row])
  });
};

/**
 * 更新表格表头单元格文本
 * @param colIndex 列索引
 * @param event 原生输入事件
 */
const handleTableHeaderInput = (colIndex: number, event: Event): void => {
  const target = event.target as HTMLInputElement;
  const base = normalizedTable.value;
  const nextHeaders = base.headers.map((hText, idx) =>
    idx === colIndex ? target.value : hText
  );
  emit('updateTable', props.block.id, {
    headers: nextHeaders,
    alignments: [...base.alignments],
    rows: base.rows.map((r) => [...r])
  });
};

/**
 * 更新表格数据行单元格文本
 * @param rowIndex 行索引
 * @param colIndex 列索引
 * @param event 原生输入事件
 */
const handleTableCellInput = (
  rowIndex: number,
  colIndex: number,
  event: Event
): void => {
  const target = event.target as HTMLInputElement;
  const base = normalizedTable.value;
  const nextRows = base.rows.map((row, rIdx) =>
    rIdx === rowIndex
      ? row.map((cell, cIdx) => (cIdx === colIndex ? target.value : cell))
      : [...row]
  );
  emit('updateTable', props.block.id, {
    headers: [...base.headers],
    alignments: [...base.alignments],
    rows: nextRows
  });
};

/**
 * 表格尾部新增一行空白数据
 */
const handleAddTableRow = (): void => {
  const base = normalizedTable.value;
  const emptyRow = base.headers.map(() => '');
  emit('updateTable', props.block.id, {
    headers: [...base.headers],
    alignments: [...base.alignments],
    rows: [...base.rows.map((r) => [...r]), emptyRow]
  });
};

/**
 * 删除表格最后一行数据
 */
const handleRemoveTableRow = (): void => {
  const base = normalizedTable.value;
  if (base.rows.length === 0) {
    return;
  }
  emit('updateTable', props.block.id, {
    headers: [...base.headers],
    alignments: [...base.alignments],
    rows: base.rows.slice(0, -1).map((r) => [...r])
  });
};

/**
 * 表格右侧新增一列
 */
const handleAddTableColumn = (): void => {
  const base = normalizedTable.value;
  const nextColNumber = base.headers.length + 1;
  emit('updateTable', props.block.id, {
    headers: [...base.headers, `列 ${nextColNumber}`],
    alignments: [...base.alignments, 'none'],
    rows: base.rows.map((row) => [...row, ''])
  });
};

/**
 * 删除表格最后一列（至少保留一列）
 */
const handleRemoveTableColumn = (): void => {
  const base = normalizedTable.value;
  if (base.headers.length <= 1) {
    return;
  }
  emit('updateTable', props.block.id, {
    headers: base.headers.slice(0, -1),
    alignments: base.alignments.slice(0, -1),
    rows: base.rows.map((row) => row.slice(0, -1))
  });
};

/**
 * 激活态分隔线键盘处理（Backspace 删除或退回段落，Enter 下方新建段落）
 * @param event 键盘事件
 */
const handleHrKeyDown = (event: KeyboardEvent): void => {
  if (event.key === 'Backspace') {
    event.preventDefault();
    emit('deleteBlock', props.block.id);
  } else if (event.key === 'Delete') {
    event.preventDefault();
    emit('deleteBlock', props.block.id);
  } else if (event.key === 'Enter') {
    event.preventDefault();
    emit('splitBlock', props.block.id, {
      beforeRaw: '---',
      afterText: '',
      afterCursorOffset: 0
    });
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    emit('navigateBlock', props.block.id, 'prev');
  } else if (event.key === 'ArrowDown') {
    event.preventDefault();
    emit('navigateBlock', props.block.id, 'next');
  }
};

watch(
  () => [props.isActive, getEditorControlCategory(props.block.type)] as const,
  ([active, nextCategory], [prevActive, prevCategory]) => {
    if (!active) {
      if (prevActive && activePopover.value === 'inlineTable') {
        setActivePopover('none');
      }
      return;
    }
    if (!prevActive || nextCategory !== prevCategory) {
      void focusCurrentBlockControl();
    }
  }
);

watch(
  () => slashCommandQuery.value !== null,
  (isOpen) => {
    if (!isOpen) {
      return;
    }
    if (activePopover.value !== 'none') {
      setActivePopover('none');
    }
    void nextTick(() => {
      slashAnchorRef.value?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest'
      });
    });
  }
);

onBeforeUnmount(() => {
  if (copyFeedbackTimer !== null) {
    clearTimeout(copyFeedbackTimer);
    copyFeedbackTimer = null;
  }
});
</script>

<template>
  <div
    :id="`mf_block_${props.block.id}`"
    :data-block-id="props.block.id"
    class="md_block_wrapper"
    :class="{ is_active_block: props.isActive }"
    @click="handleActivate"
  >
    <!-- 激活态：统一文本类编辑块 -->
    <template v-if="props.isActive && isTextEditableBlock">
      <div class="md_block_input_wrap" :class="editWrapClass">
        <div
          class="auto_grow_grid"
          :data-replicated-value="props.block.rawMarkdown"
        >
          <textarea
            ref="blockTextareaRef"
            :value="props.block.rawMarkdown"
            placeholder="输入内容，或键入 / 呼出快捷插入..."
            @input="handleTextBlockInput"
            @keydown="handleTextBlockKeyDown"
            @select="syncSelectionFlag"
            @mouseup="syncSelectionFlag"
            @keyup="syncSelectionFlag"
          />
        </div>
      </div>
      <!-- 贴近输入位置跟随的横向快捷便捷栏 -->
      <div
        v-if="showInlineQuickToolbar"
        class="inline_quick_toolbar_wrap"
        @mousedown.prevent
        @click.stop
      >
        <div
          class="inline_quick_toolbar"
          :class="{ is_selection_mode: hasTextSelection }"
        >
          <span v-if="hasTextSelection" class="inline_selection_tag">已选文字</span>
          <button
            type="button"
            class="inline_tool_btn"
            title="加粗 (Ctrl/Cmd + B)"
            @click="handleInlineQuickFormat('bold')"
          >
            <Bold :size="13" />
          </button>
          <button
            type="button"
            class="inline_tool_btn"
            title="斜体 (Ctrl/Cmd + I)"
            @click="handleInlineQuickFormat('italic')"
          >
            <Italic :size="13" />
          </button>
          <button
            type="button"
            class="inline_tool_btn"
            title="删除线 (~~文字~~)"
            @click="handleInlineQuickFormat('del')"
          >
            <Strikethrough :size="13" />
          </button>
          <button
            type="button"
            class="inline_tool_btn"
            title="高亮标记 (==重点==)"
            @click="handleInlineQuickFormat('mark')"
          >
            <Highlighter :size="13" />
          </button>
          <button
            type="button"
            class="inline_tool_btn"
            title="行内代码 (Ctrl/Cmd + Shift + C)"
            @click="handleInlineQuickFormat('code')"
          >
            <Code :size="13" />
          </button>
          <button
            type="button"
            class="inline_tool_btn"
            title="插入链接 (Ctrl/Cmd + K)"
            @click="handleInlineQuickFormat('link')"
          >
            <Link2 :size="13" />
          </button>

          <span class="inline_tool_divider" />

          <button
            type="button"
            class="inline_tool_btn is_text_btn"
            title="一级标题"
            @click="handleInlineQuickInsert('heading1')"
          >
            H1
          </button>
          <button
            type="button"
            class="inline_tool_btn is_text_btn"
            title="二级标题"
            @click="handleInlineQuickInsert('heading2')"
          >
            H2
          </button>
          <button
            type="button"
            class="inline_tool_btn is_text_btn"
            title="三级标题"
            @click="handleInlineQuickInsert('heading3')"
          >
            H3
          </button>

          <span class="inline_tool_divider" />

          <button
            type="button"
            class="inline_tool_btn is_labeled_btn"
            :class="{ is_active: isInlineTablePickerOpen }"
            title="手动滑选行列插入表格"
            @click="toggleInlineTablePicker"
          >
            <Table2 :size="13" />
            <span>表格</span>
          </button>
          <button
            type="button"
            class="inline_tool_btn is_labeled_btn"
            title="选择并插入本地图片（自动归档至 assets）"
            @click="handleInlineQuickInsert('image')"
          >
            <ImagePlus :size="13" />
            <span>图片</span>
          </button>
          <button
            type="button"
            class="inline_tool_btn"
            title="插入代码块"
            @click="handleInlineQuickInsert('codeBlock')"
          >
            <Code2 :size="13" />
          </button>
          <button
            type="button"
            class="inline_tool_btn"
            title="插入数学公式块"
            @click="handleInlineQuickInsert('mathBlock')"
          >
            <Sigma :size="13" />
          </button>
          <button
            type="button"
            class="inline_tool_btn"
            title="插入流程图"
            @click="handleInlineQuickInsert('mermaidBlock')"
          >
            <GitBranch :size="13" />
          </button>
          <button
            type="button"
            class="inline_tool_btn"
            title="引用块"
            @click="handleInlineQuickInsert('blockquote')"
          >
            <Quote :size="13" />
          </button>
          <button
            type="button"
            class="inline_tool_btn"
            title="任务清单"
            @click="handleInlineQuickInsert('taskList')"
          >
            <CheckSquare :size="13" />
          </button>
          <button
            type="button"
            class="inline_tool_btn"
            title="无序列表"
            @click="handleInlineQuickInsert('unorderedList')"
          >
            <List :size="13" />
          </button>
          <button
            type="button"
            class="inline_tool_btn"
            title="水平分割线"
            @click="handleInlineQuickInsert('hr')"
          >
            <Minus :size="13" />
          </button>

          <span class="inline_tool_divider" />

          <button
            type="button"
            class="inline_tool_btn is_danger_btn"
            title="删除当前块（支持 Ctrl/Cmd + Z 撤销）"
            @click="emit('deleteBlock', props.block.id)"
          >
            <Trash2 :size="13" />
          </button>
        </div>

        <div
          v-if="isInlineTablePickerOpen"
          ref="inlinePickerRef"
          class="inline_table_picker_popover"
        >
          <tableGridPicker @select="handleInlineTablePick" />
        </div>
      </div>

      <div v-if="slashCommandQuery !== null" ref="slashAnchorRef" class="slash_menu_anchor">
        <slashCommandMenu
          variant="slash"
          :query="slashCommandQuery"
          :active-index="slashActiveIndex"
          @hover-index="(idx) => { slashActiveIndex = idx; }"
          @select="handleSlashMenuSelect"
          @close="slashDismissed = true"
        />
      </div>
    </template>

    <!-- 激活态：代码块 -->
    <template v-else-if="props.isActive && props.block.type === 'codeBlock'">
      <div class="md_code_block_card">
        <div class="md_code_header">
          <input
            type="text"
            class="md_code_lang_input"
            :list="`mf_lang_list_${props.block.id}`"
            :value="props.block.lang ?? ''"
            placeholder="选择或输入语言"
            @click.stop
            @input="handleCodeLangInput"
            @keydown.enter.prevent="focusCodeBodyTextarea"
          />
          <datalist :id="`mf_lang_list_${props.block.id}`">
            <option
              v-for="langItem in COMMON_CODE_LANGUAGES"
              :key="langItem"
              :value="langItem"
            />
          </datalist>
          <div class="md_header_right_actions">
            <span class="md_code_lang_badge">{{ props.block.lang || 'text' }}</span>
            <button
              type="button"
              class="md_header_delete_btn"
              title="删除此代码块"
              @click.stop="emit('deleteBlock', props.block.id)"
            >
              <Trash2 :size="12" />
              <span>删除</span>
            </button>
          </div>
        </div>
        <div class="md_code_edit_body">
          <div
            class="auto_grow_grid"
            :data-replicated-value="props.block.code ?? ''"
          >
            <textarea
              ref="codeTextareaRef"
              :value="props.block.code ?? ''"
              placeholder="在此输入代码..."
              spellcheck="false"
              @input="handleCodeBodyInput"
              @keydown="handleCodeBodyKeyDown"
            />
          </div>
        </div>
      </div>
    </template>

    <!-- 激活态：块级数学公式 -->
    <template v-else-if="props.isActive && props.block.type === 'mathBlock'">
      <div class="md_math_block_card">
        <div class="md_math_header">
          <span class="md_code_lang_badge">LaTeX</span>
          <button
            type="button"
            class="md_header_delete_btn"
            title="删除此公式块"
            @click.stop="emit('deleteBlock', props.block.id)"
          >
            <Trash2 :size="12" />
            <span>删除</span>
          </button>
        </div>
        <div class="md_math_edit_body">
          <div
            class="auto_grow_grid"
            :data-replicated-value="props.block.formula ?? ''"
          >
            <textarea
              ref="mathTextareaRef"
              :value="props.block.formula ?? ''"
              placeholder="在此输入 LaTeX 公式..."
              spellcheck="false"
              @input="handleMathBodyInput"
              @keydown="handleMathBodyKeyDown"
            />
          </div>
        </div>
        <div class="md_math_preview_hint">
          <safeFormulaView :formula="props.block.formula ?? ''" :display-mode="true" />
        </div>
      </div>
    </template>

    <!-- 激活态：GFM 表格（支持就地单元格编辑、Tab 跳转末格加行与工具栏增删行列/对齐） -->
    <template v-else-if="props.isActive && props.block.type === 'table'">
      <div ref="tableWrapperRef" class="md_table_wrapper">
        <div class="md_table_toolbar" @click.stop>
          <div class="md_table_tool_group">
            <button
              type="button"
              class="md_table_tool_btn"
              :class="{ is_active: normalizedTable.alignments[activeTableColIndex] === 'left' }"
              title="当前列左对齐"
              @click="handleSetColumnAlign('left')"
            >
              左对齐
            </button>
            <button
              type="button"
              class="md_table_tool_btn"
              :class="{ is_active: normalizedTable.alignments[activeTableColIndex] === 'center' }"
              title="当前列居中"
              @click="handleSetColumnAlign('center')"
            >
              居中
            </button>
            <button
              type="button"
              class="md_table_tool_btn"
              :class="{ is_active: normalizedTable.alignments[activeTableColIndex] === 'right' }"
              title="当前列右对齐"
              @click="handleSetColumnAlign('right')"
            >
              右对齐
            </button>
          </div>
          <button type="button" class="md_table_tool_btn" @click="handleAddTableRow">
            + 行
          </button>
          <button type="button" class="md_table_tool_btn" @click="handleRemoveTableRow">
            - 行
          </button>
          <button type="button" class="md_table_tool_btn" @click="handleAddTableColumn">
            + 列
          </button>
          <button type="button" class="md_table_tool_btn" @click="handleRemoveTableColumn">
            - 列
          </button>
          <button
            type="button"
            class="md_table_tool_btn is_danger_btn"
            title="删除整个表格"
            @click="emit('deleteBlock', props.block.id)"
          >
            删除表格
          </button>
        </div>
        <table class="md_table">
          <thead>
            <tr>
              <th
                v-for="(header, colIdx) in normalizedTable.headers"
                :key="colIdx"
                :class="getTableAlignClass(normalizedTable.alignments[colIdx])"
              >
                <input
                  :ref="colIdx === 0 ? (el) => { tableFirstInputRef = el as HTMLInputElement | null; } : undefined"
                  type="text"
                  class="md_table_cell_input"
                  :value="header"
                  @focus="activeTableColIndex = colIdx"
                  @click.stop="activeTableColIndex = colIdx"
                  @input="handleTableHeaderInput(colIdx, $event)"
                  @keydown="handleTableCellKeyDown"
                />
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, rowIdx) in normalizedTable.rows" :key="rowIdx">
              <td
                v-for="(cell, colIdx) in row"
                :key="colIdx"
                :class="getTableAlignClass(normalizedTable.alignments[colIdx])"
              >
                <input
                  type="text"
                  class="md_table_cell_input"
                  :value="cell"
                  @focus="activeTableColIndex = colIdx"
                  @click.stop="activeTableColIndex = colIdx"
                  @input="handleTableCellInput(rowIdx, colIdx, $event)"
                  @keydown="handleTableCellKeyDown"
                />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>

    <!-- 激活态：水平分隔线 -->
    <template v-else-if="props.isActive && props.block.type === 'hr'">
      <div ref="hrFocusRef" class="md_hr_active_row" tabindex="0" @keydown="handleHrKeyDown">
        <hr class="md_hr" />
        <button
          type="button"
          class="md_header_delete_btn"
          title="删除分隔线"
          @click.stop="emit('deleteBlock', props.block.id)"
        >
          <Trash2 :size="12" />
          <span>删除</span>
        </button>
      </div>
    </template>

    <!-- 非激活只读渲染态：H1-H6 标题 -->
    <template v-else-if="props.block.type === 'heading'">
      <component
        :is="`h${props.block.level ?? 1}`"
        :class="`md_heading_${props.block.level ?? 1}`"
      >
        <inlineContent
          :text="props.block.text || '无标题'"
          :match-offset="props.searchMatchOffset"
        />
      </component>
    </template>

    <!-- 非激活只读渲染态：普通段落 -->
    <template v-else-if="props.block.type === 'paragraph'">
      <p
        v-if="(props.block.text ?? '').trim().length > 0"
        class="md_paragraph"
      >
        <inlineContent
          :text="props.block.text ?? ''"
          :match-offset="props.searchMatchOffset"
        />
      </p>
      <p v-else class="md_paragraph md_paragraph_placeholder">
        空段落（点击输入内容）
      </p>
    </template>

    <!-- 非激活只读渲染态：引用块与 Callout 提示框 -->
    <template v-else-if="props.block.type === 'blockquote'">
      <div
        v-if="calloutMeta"
        class="md_callout_card"
        :class="`md_callout_${calloutMeta.kind}`"
      >
        <div class="md_callout_title">{{ calloutMeta.label }}</div>
        <p v-if="calloutMeta.bodyText" class="md_callout_body">
          <inlineContent
            :text="calloutMeta.bodyText"
            :match-offset="props.searchMatchOffset"
          />
        </p>
      </div>
      <blockquote v-else class="md_blockquote">
        <p>
          <inlineContent
            :text="props.block.text ?? ''"
            :match-offset="props.searchMatchOffset"
          />
        </p>
      </blockquote>
    </template>

    <!-- 非激活只读渲染态：无序列表 -->
    <template v-else-if="props.block.type === 'unorderedList'">
      <ul class="md_list_unordered">
        <li
          v-for="(item, idx) in props.block.items ?? []"
          :key="item.id"
          class="md_list_item"
          :class="getListIndentClass(item.indent)"
        >
          <inlineContent
            :text="item.text"
            :match-offset="listItemMatchOffsets[idx] ?? props.searchMatchOffset"
          />
        </li>
      </ul>
    </template>

    <!-- 非激活只读渲染态：有序列表 -->
    <template v-else-if="props.block.type === 'orderedList'">
      <ol class="md_list_ordered">
        <li
          v-for="(item, idx) in props.block.items ?? []"
          :key="item.id"
          class="md_list_item"
          :class="getListIndentClass(item.indent)"
        >
          <inlineContent
            :text="item.text"
            :match-offset="listItemMatchOffsets[idx] ?? props.searchMatchOffset"
          />
        </li>
      </ol>
    </template>

    <!-- 非激活只读渲染态：任务列表 -->
    <template v-else-if="props.block.type === 'taskList'">
      <ul class="md_list_task">
        <li
          v-for="(item, idx) in props.block.items ?? []"
          :key="item.id"
          class="md_list_item is_task_item"
          :class="[
            getListIndentClass(item.indent),
            { is_checked: Boolean(item.checked) }
          ]"
        >
          <input
            type="checkbox"
            class="md_task_checkbox"
            :checked="Boolean(item.checked)"
            @click.stop
            @change="emit('toggleTask', props.block.id, idx)"
          />
          <span class="md_task_text">
            <inlineContent
              :text="item.text"
              :match-offset="listItemMatchOffsets[idx] ?? props.searchMatchOffset"
            />
          </span>
        </li>
      </ul>
    </template>

    <!-- 非激活只读渲染态：GFM 表格 -->
    <template v-else-if="props.block.type === 'table'">
      <div class="md_table_wrapper">
        <button
          type="button"
          class="md_block_delete_chip"
          title="删除此表格（支持撤销）"
          @click.stop="emit('deleteBlock', props.block.id)"
        >
          <X :size="13" />
        </button>
        <table class="md_table">
          <thead>
            <tr>
              <th
                v-for="(header, colIdx) in normalizedTable.headers"
                :key="colIdx"
                :class="getTableAlignClass(normalizedTable.alignments[colIdx])"
              >
                <inlineContent
                  :text="header"
                  :match-offset="tableHeaderMatchOffsets[colIdx] ?? props.searchMatchOffset"
                />
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, rowIdx) in normalizedTable.rows" :key="rowIdx">
              <td
                v-for="(cell, colIdx) in row"
                :key="colIdx"
                :class="getTableAlignClass(normalizedTable.alignments[colIdx])"
              >
                <inlineContent
                  :text="cell"
                  :match-offset="
                    tableRowMatchOffsets[rowIdx]?.[colIdx] ?? props.searchMatchOffset
                  "
                />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>

    <!-- 非激活只读渲染态：块级数学公式 -->
    <template v-else-if="props.block.type === 'mathBlock'">
      <div class="md_math_block_card">
        <div class="md_math_header">
          <span class="md_code_lang_badge">LaTeX</span>
          <button
            type="button"
            class="md_header_delete_btn"
            title="删除此公式块（支持撤销）"
            @click.stop="emit('deleteBlock', props.block.id)"
          >
            <Trash2 :size="12" />
            <span>删除</span>
          </button>
        </div>
        <safeFormulaView :formula="props.block.formula ?? ''" :display-mode="true" />
      </div>
    </template>

    <!-- 非激活只读渲染态：Mermaid 图表卡片 -->
    <template v-else-if="isMermaidBlock">
      <div class="md_mermaid_card">
        <div class="md_mermaid_header">
          <span class="md_code_lang_badge">mermaid</span>
          <button
            type="button"
            class="md_header_delete_btn"
            title="删除此流程图（支持撤销）"
            @click.stop="emit('deleteBlock', props.block.id)"
          >
            <Trash2 :size="12" />
            <span>删除</span>
          </button>
        </div>
        <mermaidDiagramView :code="props.block.code ?? ''" />
      </div>
    </template>

    <!-- 非激活只读渲染态：圆角代码块与语言标签（含语法高亮与快捷复制按钮） -->
    <template v-else-if="props.block.type === 'codeBlock'">
      <div class="md_code_block_card">
        <div class="md_code_header">
          <span class="md_code_lang_badge">{{ props.block.lang || 'text' }}</span>
          <div class="md_header_right_actions">
            <button
              type="button"
              class="md_code_copy_btn"
              :class="{ is_copied: isCodeCopied }"
              title="复制代码"
              @click.stop="handleCopyCodeBlock"
            >
              {{ isCodeCopied ? '已复制' : '复制' }}
            </button>
            <button
              type="button"
              class="md_header_delete_btn"
              title="删除此代码块（支持撤销）"
              @click.stop="emit('deleteBlock', props.block.id)"
            >
              <Trash2 :size="12" />
            </button>
          </div>
        </div>
        <pre class="md_code_pre"><code><component :is="() => codeHighlightNodes" /></code></pre>
      </div>
    </template>

    <!-- 非激活只读渲染态：水平分隔线 -->
    <template v-else-if="props.block.type === 'hr'">
      <hr class="md_hr" />
      <button
        type="button"
        class="md_block_delete_chip"
        title="删除此分隔线（支持撤销）"
        @click.stop="emit('deleteBlock', props.block.id)"
      >
        <X :size="13" />
      </button>
    </template>
  </div>
</template>
