/**
 * 快捷插入命令标识
 */
export type InsertCommandId =
  | 'table'
  | 'image'
  | 'heading1'
  | 'heading2'
  | 'heading3'
  | 'codeBlock'
  | 'mathBlock'
  | 'mermaidBlock'
  | 'blockquote'
  | 'unorderedList'
  | 'orderedList'
  | 'taskList'
  | 'hr';

/**
 * 快捷插入命令定义条目
 */
export interface InsertCommandItem {
  /** 命令唯一标识 */
  id: InsertCommandId;
  /** 中文主标签 */
  label: string;
  /** 简短说明文案 */
  description: string;
  /** 输入过滤关键词列表（支持英文与拼音首字母） */
  keywords: string[];
  /** 右侧快捷键或提示标签 */
  shortcutHint: string;
}

/**
 * 全量快捷插入命令列表（供斜杠菜单与顶部插入面板共用）
 */
export const INSERT_COMMAND_ITEMS: ReadonlyArray<InsertCommandItem> = [
  {
    id: 'table',
    label: '表格',
    description: '手动滑选行列插入可视化表格',
    keywords: ['table', 'bg', 'biaoge', 'tbl', '表格'],
    shortcutHint: '滑选尺寸'
  },
  {
    id: 'image',
    label: '图片',
    description: '选择本地图片并自动归档至 assets 目录',
    keywords: ['image', 'img', 'pic', 'tp', 'tupian', '图片'],
    shortcutHint: '选文件'
  },
  {
    id: 'heading1',
    label: '一级标题',
    description: '文档主标题',
    keywords: ['h1', 'heading', 'title', 'bt', 'biaoti', '标题'],
    shortcutHint: '# '
  },
  {
    id: 'heading2',
    label: '二级标题',
    description: '章节标题',
    keywords: ['h2', 'heading', 'subtitle', 'bt2', 'biaoti', '标题'],
    shortcutHint: '## '
  },
  {
    id: 'heading3',
    label: '三级标题',
    description: '小节标题',
    keywords: ['h3', 'heading', 'bt3', 'biaoti', '标题'],
    shortcutHint: '### '
  },
  {
    id: 'codeBlock',
    label: '代码块',
    description: '多语言语法高亮代码片段',
    keywords: ['code', 'dm', 'daima', 'pre', '代码块'],
    shortcutHint: '```'
  },
  {
    id: 'mathBlock',
    label: '数学公式块',
    description: '独立居中 LaTeX 公式',
    keywords: ['math', 'latex', 'gs', 'gongshi', 'formula', '公式'],
    shortcutHint: '$$'
  },
  {
    id: 'mermaidBlock',
    label: '流程图',
    description: '可视化流程与结构图',
    keywords: ['mermaid', 'chart', 'flow', 'lct', 'liucheng', 'diagram', '流程图'],
    shortcutHint: '图表'
  },
  {
    id: 'blockquote',
    label: '引用块',
    description: '突出引述文字与批注',
    keywords: ['quote', 'blockquote', 'yy', 'yinyong', '引用'],
    shortcutHint: '> '
  },
  {
    id: 'taskList',
    label: '任务清单',
    description: '可勾选的待办事项列表',
    keywords: ['task', 'todo', 'check', 'rw', 'renwu', 'daiban', '待办', '任务'],
    shortcutHint: '- [ ] '
  },
  {
    id: 'unorderedList',
    label: '无序列表',
    description: '圆点条目列表',
    keywords: ['list', 'ul', 'bullet', 'lb', 'liebiao', '无序'],
    shortcutHint: '- '
  },
  {
    id: 'orderedList',
    label: '有序列表',
    description: '编号步骤列表',
    keywords: ['ol', 'number', 'order', 'yx', 'youxu', '有序'],
    shortcutHint: '1. '
  },
  {
    id: 'hr',
    label: '分割线',
    description: '章节之间的水平分隔线',
    keywords: ['hr', 'line', 'divider', 'fgx', 'fengexian', '分割线'],
    shortcutHint: '---'
  }
];

/**
 * 常见代码块语言联想候选列表
 */
export const COMMON_CODE_LANGUAGES: ReadonlyArray<string> = [
  'typescript',
  'javascript',
  'python',
  'bash',
  'sql',
  'json',
  'html',
  'css',
  'scss',
  'yaml',
  'rust',
  'go',
  'java',
  'cpp',
  'markdown',
  'mermaid'
];

/**
 * 按斜杠后的输入关键词筛选匹配的快捷插入命令
 * @param rawKeyword 去除前导 `/` 后的过滤关键词
 * @returns 匹配的命令数组
 */
export const filterInsertCommands = (rawKeyword: string): InsertCommandItem[] => {
  const query = rawKeyword.trim().toLowerCase();
  if (!query) {
    return [...INSERT_COMMAND_ITEMS];
  }
  return INSERT_COMMAND_ITEMS.filter(
    (item) =>
      item.label.toLowerCase().includes(query) ||
      item.description.toLowerCase().includes(query) ||
      item.keywords.some((kw) => kw.toLowerCase().includes(query))
  );
};

/**
 * 生成指定行列数的标准 GFM Markdown 表格源码（rows 包含数据行，不含表头）
 * @param bodyRows 数据行数（自动钳制在 1–12）
 * @param cols 列数（自动钳制在 1–10）
 * @returns 完整表格 Markdown 文本
 */
export const buildMarkdownTableTemplate = (
  bodyRows: number,
  cols: number
): string => {
  const safeRows = Math.max(1, Math.min(12, Math.floor(bodyRows)));
  const safeCols = Math.max(1, Math.min(10, Math.floor(cols)));

  const headerCells = Array.from({ length: safeCols }, (_, idx) => `列 ${idx + 1}`);
  const alignCells = Array.from({ length: safeCols }, () => '---');
  const dataLines = Array.from({ length: safeRows }, () => {
    const emptyCells = Array.from({ length: safeCols }, () => ' ');
    return `| ${emptyCells.join(' | ')} |`;
  });

  return [
    `| ${headerCells.join(' | ')} |`,
    `| ${alignCells.join(' | ')} |`,
    ...dataLines
  ].join('\n');
};

/**
 * 根据插入命令标识生成对应的默认 Markdown 片段
 * @param commandId 快捷插入命令标识
 * @param tableRows 仅 table 命令有效：数据行数
 * @param tableCols 仅 table 命令有效：列数
 * @returns Markdown 文本片段
 */
export const buildInsertSnippet = (
  commandId: InsertCommandId,
  tableRows = 3,
  tableCols = 3
): string => {
  switch (commandId) {
    case 'table':
      return buildMarkdownTableTemplate(tableRows, tableCols);
    case 'heading1':
      return '# ';
    case 'heading2':
      return '## ';
    case 'heading3':
      return '### ';
    case 'codeBlock':
      return '```typescript\n\n```';
    case 'mathBlock':
      return '$$\nE = mc^2\n$$';
    case 'mermaidBlock':
      return '```mermaid\nflowchart LR\n  A["开始"] --> B["处理"] --> C["完成"]\n```';
    case 'blockquote':
      return '> ';
    case 'unorderedList':
      return '- ';
    case 'orderedList':
      return '1. ';
    case 'taskList':
      return '- [ ] ';
    case 'hr':
      return '---';
    default:
      return '';
  }
};
