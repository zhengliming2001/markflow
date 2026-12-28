import type { BuiltinThemeId, ThemeMode } from '../types/markflow';
import { BUILTIN_THEME_MAP } from './themeRegistry';

/**
 * 独立文档导出配置参数
 */
export interface ExportHtmlOptions {
  /** 导出文档标题 */
  title: string;
  /** 渲染完成的文档主体 HTML 片段 */
  bodyHtml: string;
  /** 当前主题模式 */
  theme: ThemeMode;
  /** 自定义主题回退基础主题 */
  baseTheme?: BuiltinThemeId;
  /** 可选额外 CSS（例如 KaTeX 样式或自定义主题样式） */
  extraCss?: string;
  /** 是否以打印友好浅色风格导出（导出 PDF 时推荐开启） */
  forPrint?: boolean;
}

/**
 * 转义 HTML 文本特殊字符，防止标题或属性注入
 * @param raw 原始文本
 * @returns 转义后安全的 HTML 字符串
 */
export const escapeHtmlText = (raw: string): string =>
  raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/**
 * 构建独立导出文档的内嵌排版与代码高亮 CSS
 * @param effectiveTheme 实际生效的主题（paper 或 ink）
 * @param forPrint 是否为打印 PDF 模式
 * @returns 内嵌样式文本
 */
const buildExportBaseCss = (
  effectiveTheme: BuiltinThemeId,
  forPrint: boolean
): string => {
  const chosenDef = forPrint
    ? BUILTIN_THEME_MAP.paper
    : BUILTIN_THEME_MAP[effectiveTheme];
  const palette = forPrint
    ? {
        ...chosenDef.exportPalette,
        bgApp: '#FFFFFF',
        bgPaper: '#FFFFFF'
      }
    : chosenDef.exportPalette;

  return `
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background-color: ${palette.bgApp};
    color: ${palette.textPrimary};
    font-family: 'PingFang SC', 'Microsoft YaHei UI', 'Segoe UI', -apple-system, sans-serif;
    font-size: 15.5px;
    line-height: 1.75;
    -webkit-font-smoothing: antialiased;
  }
  .mf_export_shell {
    padding: ${forPrint ? '0' : '36px 24px 64px'};
  }
  .mf_export_paper {
    max-width: ${forPrint ? '100%' : '780px'};
    margin: 0 auto;
    padding: ${forPrint ? '12px 18px' : '48px 56px 72px'};
    background-color: ${palette.bgPaper};
    border: ${forPrint ? '0' : `1px solid ${palette.border}`};
    border-radius: ${forPrint ? '0' : '8px'};
  }
  h1, h2, h3, h4, h5, h6 {
    color: ${palette.textPrimary};
    font-weight: 700;
    page-break-after: avoid;
    break-after: avoid;
  }
  h1 { font-size: 2.05rem; margin: 1.3em 0 0.55em; padding-bottom: 0.28em; border-bottom: 1px solid ${palette.border}; line-height: 1.3; }
  h2 { font-size: 1.6rem; margin: 1.2em 0 0.5em; padding-bottom: 0.22em; border-bottom: 1px solid ${palette.border}; line-height: 1.35; }
  h3 { font-size: 1.32rem; margin: 1.1em 0 0.45em; line-height: 1.4; }
  h4 { font-size: 1.12rem; margin: 1em 0 0.4em; line-height: 1.45; }
  h5 { font-size: 1rem; margin: 0.95em 0 0.35em; color: ${palette.textSecondary}; }
  h6 { font-size: 0.92rem; margin: 0.9em 0 0.35em; color: ${palette.textMuted}; }
  .mf_export_paper > :first-child { margin-top: 0; }
  p { margin: 0.78em 0; word-break: break-word; }
  blockquote {
    margin: 1em 0;
    padding: 10px 16px;
    border-left: 4px solid ${palette.quoteBorder};
    background-color: ${palette.quoteBg};
    border-radius: 0 6px 6px 0;
    color: ${palette.textSecondary};
  }
  blockquote p { margin: 0.35em 0; }
  ul, ol { margin: 0.78em 0; padding-left: 1.55em; }
  .md_list_task { list-style: none; padding-left: 0.4em; }
  .md_list_item.is_task_item { display: flex; align-items: flex-start; gap: 8px; }
  .md_list_item.is_checked .md_task_text { color: ${palette.textMuted}; text-decoration: line-through; }
  .md_list_indent_1 { margin-left: 1.4em; }
  .md_list_indent_2 { margin-left: 2.8em; }
  .md_list_indent_3 { margin-left: 4.2em; }
  .md_list_indent_4 { margin-left: 5.6em; }
  .md_inline_code {
    padding: 0.14em 0.42em;
    border-radius: 4px;
    background-color: ${palette.inlineCodeBg};
    color: ${palette.inlineCodeText};
    font-family: 'JetBrains Mono', 'Cascadia Code', Consolas, monospace;
    font-size: 0.88em;
  }
  .md_inline_link { color: ${palette.accent}; text-decoration: underline; }
  .md_table_wrapper { margin: 1.15em 0; border-radius: 6px; border: 1px solid ${palette.border}; overflow: hidden; }
  .md_table { width: 100%; border-collapse: collapse; font-size: 0.94rem; page-break-inside: avoid; break-inside: avoid; }
  .md_table thead { background-color: ${palette.tableHeaderBg}; }
  .md_table th, .md_table td { padding: 8px 12px; border: 1px solid ${palette.border}; text-align: left; }
  .md_table th.md_align_center, .md_table td.md_align_center { text-align: center; }
  .md_table th.md_align_right, .md_table td.md_align_right { text-align: right; }
  .md_table tbody tr:nth-child(even) { background-color: ${palette.tableStripeBg}; }
  .md_code_block_card, .md_math_block_card, .md_mermaid_card {
    margin: 1.15em 0;
    border-radius: 8px;
    background-color: ${palette.codeBg};
    border: 1px solid ${palette.border};
    overflow: hidden;
    page-break-inside: avoid;
    break-inside: avoid;
  }
  .md_code_header, .md_mermaid_header {
    display: flex;
    align-items: center;
    padding: 6px 12px;
    background-color: ${palette.codeHeaderBg};
    border-bottom: 1px solid ${palette.border};
  }
  .md_code_lang_badge {
    display: inline-flex;
    padding: 1px 8px;
    border-radius: 4px;
    font-family: 'JetBrains Mono', Consolas, monospace;
    font-size: 11px;
    font-weight: 600;
    color: ${palette.textSecondary};
    background-color: ${palette.bgPaper};
    border: 1px solid ${palette.border};
  }
  .md_code_pre {
    margin: 0;
    padding: 14px 16px;
    overflow-x: auto;
    font-family: 'JetBrains Mono', 'Cascadia Code', Consolas, monospace;
    font-size: 13.5px;
    line-height: 1.65;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .md_math_render_area { padding: 14px 18px; text-align: center; overflow-x: auto; }
  .md_mermaid_svg_wrap { padding: 16px; display: flex; justify-content: center; }
  .md_mermaid_svg_wrap svg { max-width: 100%; height: auto; }
  .md_image_figure { display: inline-flex; flex-direction: column; align-items: center; margin: 10px 0; max-width: 100%; }
  .md_inline_image { max-width: 100%; border-radius: 6px; border: 1px solid ${palette.border}; }
  .md_image_caption { margin-top: 6px; font-size: 12px; color: ${palette.textMuted}; }
  .md_hr { margin: 1.8em 0; border: 0; border-top: 1px solid ${palette.border}; }
  .hl_keyword { color: ${palette.hlKeyword}; font-weight: 600; }
  .hl_string { color: ${palette.hlString}; }
  .hl_comment { color: ${palette.hlComment}; font-style: italic; }
  .hl_number { color: ${palette.hlNumber}; }
  .hl_function { color: ${palette.hlFunction}; }
  .hl_type { color: ${palette.hlType}; }
  .hl_property { color: ${palette.hlProperty}; }
  .hl_tag { color: ${palette.hlTag}; }
  .hl_attr { color: ${palette.hlAttr}; }
  .hl_operator { color: ${palette.hlOperator}; }
  .md_table_toolbar, .search_bar_container { display: none !important; }
  @media print {
    body { background-color: #FFFFFF; }
    .mf_export_shell { padding: 0; }
    .mf_export_paper { border: 0; max-width: 100%; padding: 0; }
    @page { size: A4; margin: 18mm 16mm; }
  }
`;
};

/**
 * 构建完整独立的单文件 HTML 导出文本（适用于导出 HTML 与离屏 PDF 打印）
 * @param options 导出选项
 * @returns 完整的 UTF-8 HTML 文档字符串
 */
export const buildStandaloneHtmlDocument = (options: ExportHtmlOptions): string => {
  const safeTitle = escapeHtmlText(options.title.replace(/\.(md|markdown)$/i, '') || 'Markflow 文档');
  const effectiveTheme: BuiltinThemeId =
    options.theme === 'custom' ? (options.baseTheme ?? 'paper') : options.theme;
  const baseCss = buildExportBaseCss(effectiveTheme, Boolean(options.forPrint));
  const extraCss = options.extraCss ? `\n${options.extraCss}\n` : '';

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <style>${baseCss}${extraCss}</style>
</head>
<body>
  <div class="mf_export_shell">
    <main class="mf_export_paper">
      ${options.bodyHtml}
    </main>
  </div>
</body>
</html>`;
};
