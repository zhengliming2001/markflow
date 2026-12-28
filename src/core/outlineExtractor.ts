import type { MarkdownBlock, OutlineItem } from '../types/markflow';
import { parseMarkdownToDocument } from './markdownParser';

/**
 * 将标题文本转换为适合作为锚点的基础 slug
 * @param text 标题纯文本
 * @returns 规范化后的 slug 字符串
 */
const slugifyHeadingText = (text: string): string => {
  const normalized = text
    .trim()
    .toLowerCase()
    .replace(/[`*_~[\]()]/g, '')
    .replace(/\s+/g, '-')
    .replace(/[^\p{L}\p{N}_-]+/gu, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return normalized.length > 0 ? normalized : 'heading';
};

/**
 * 从已解析的块级节点序列中提取 H1–H6 大纲条目，并生成唯一锚点 ID 与行号映射
 * @param blocks 文档块级节点列表
 * @returns 大纲条目列表
 */
export const extractOutlineFromBlocks = (blocks: MarkdownBlock[]): OutlineItem[] => {
  const outline: OutlineItem[] = [];
  const slugCountMap = new Map<string, number>();

  for (const block of blocks) {
    if (block.type !== 'heading') {
      continue;
    }
    const level = block.level ?? 1;
    const text = (block.text ?? '').trim();
    const baseSlug = slugifyHeadingText(text);
    const prevCount = slugCountMap.get(baseSlug) ?? 0;
    slugCountMap.set(baseSlug, prevCount + 1);
    const uniqueId = prevCount === 0 ? baseSlug : `${baseSlug}-${prevCount}`;

    outline.push({
      id: uniqueId,
      blockId: block.id,
      level,
      text,
      line: block.startLine,
    });
  }

  return outline;
};

/**
 * 直接从原始 Markdown 文本解析并提取 H1–H6 大纲条目
 * @param rawContent 完整 Markdown 原始字符串
 * @returns 大纲条目列表
 */
export const extractOutlineFromMarkdown = (rawContent: string): OutlineItem[] => {
  const doc = parseMarkdownToDocument(rawContent);
  return extractOutlineFromBlocks(doc.blocks);
};
