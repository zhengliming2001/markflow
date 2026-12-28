import type { DocumentStats } from '../types/markflow';

/**
 * 匹配中日韩字符（汉字、假名、谚文）的正则表达式，按单字计入字数
 */
const CJK_CHAR_PATTERN =
  /[\u4E00-\u9FFF\u3400-\u4DBF\uF900-\uFAFF\u3040-\u309F\u30A0-\u30FF\uAC00-\uD7AF]/g;

/**
 * 匹配英文及数字词组的正则表达式
 */
const LATIN_WORD_PATTERN = /[A-Za-z0-9_]+/g;

/**
 * 平均阅读速度常量（字/分钟）
 */
const WORDS_PER_MINUTE = 300;

/**
 * 计算 Markdown 文本的中英混排字数、字符数（含/不含空白）及预计阅读时间
 * @param rawContent 完整 Markdown 原始字符串
 * @returns 文档统计结果对象
 */
export const computeDocumentStats = (rawContent: string): DocumentStats => {
  const normalized = rawContent.replace(/\r\n/g, '\n');
  const charCountWithSpaces = normalized.length;
  const charCountNoSpaces = normalized.replace(/\s/g, '').length;

  if (charCountNoSpaces === 0) {
    return {
      wordCount: 0,
      charCountNoSpaces: 0,
      charCountWithSpaces,
      readingMinutes: 0,
    };
  }

  const cjkMatches = normalized.match(CJK_CHAR_PATTERN);
  const cjkCount = cjkMatches ? cjkMatches.length : 0;

  const textWithoutCjk = normalized.replace(CJK_CHAR_PATTERN, ' ');
  const latinMatches = textWithoutCjk.match(LATIN_WORD_PATTERN);
  const latinCount = latinMatches ? latinMatches.length : 0;

  const wordCount = cjkCount + latinCount;
  const readingMinutes = Math.max(1, Math.ceil(wordCount / WORDS_PER_MINUTE));

  return {
    wordCount,
    charCountNoSpaces,
    charCountWithSpaces,
    readingMinutes,
  };
};
