/**
 * 语法高亮 Token 类型标识（对应 markdown.scss 中 .hl_* 纯样式类）
 */
export type SyntaxTokenType =
  | 'plain'
  | 'keyword'
  | 'string'
  | 'comment'
  | 'number'
  | 'function'
  | 'type'
  | 'property'
  | 'operator'
  | 'punctuation'
  | 'tag'
  | 'attr';

/**
 * 单个语法高亮片段
 */
export interface SyntaxToken {
  /** Token 类别 */
  type: SyntaxTokenType;
  /** 原始文本片段 */
  value: string;
}

/** 通用类 C / JS / TS / Go / Rust 关键字集合 */
const C_STYLE_KEYWORDS = new Set<string>([
  'as', 'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue',
  'debugger', 'default', 'delete', 'do', 'else', 'enum', 'export', 'extends',
  'false', 'finally', 'fn', 'for', 'from', 'func', 'function', 'go', 'if',
  'impl', 'import', 'in', 'interface', 'let', 'loop', 'match', 'mod', 'mut',
  'namespace', 'new', 'null', 'of', 'package', 'private', 'protected', 'pub',
  'public', 'readonly', 'return', 'select', 'self', 'static', 'struct', 'super',
  'switch', 'this', 'throw', 'trait', 'true', 'try', 'type', 'typeof', 'undefined',
  'use', 'var', 'void', 'while', 'with', 'yield'
]);

/** Python 关键字集合 */
const PYTHON_KEYWORDS = new Set<string>([
  'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def',
  'del', 'elif', 'else', 'except', 'False', 'finally', 'for', 'from', 'global',
  'if', 'import', 'in', 'is', 'lambda', 'None', 'nonlocal', 'not', 'or', 'pass',
  'raise', 'return', 'True', 'try', 'while', 'with', 'yield'
]);

/** Shell / Bash 关键字集合 */
const SHELL_KEYWORDS = new Set<string>([
  'case', 'do', 'done', 'elif', 'else', 'esac', 'exit', 'export', 'fi', 'for',
  'function', 'if', 'in', 'local', 'readonly', 'return', 'select', 'set', 'shift',
  'source', 'then', 'unset', 'until', 'while', 'echo', 'cd', 'pnpm', 'npm', 'node',
  'git', 'curl', 'mkdir', 'rm', 'cp', 'mv'
]);

/** SQL 关键字集合（统一转大写比对） */
const SQL_KEYWORDS = new Set<string>([
  'SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE',
  'CREATE', 'TABLE', 'ALTER', 'DROP', 'INDEX', 'JOIN', 'INNER', 'LEFT', 'RIGHT',
  'OUTER', 'ON', 'AS', 'AND', 'OR', 'NOT', 'NULL', 'IS', 'IN', 'LIKE', 'ORDER',
  'BY', 'GROUP', 'HAVING', 'LIMIT', 'OFFSET', 'DISTINCT', 'UNION', 'ALL', 'CASE',
  'WHEN', 'THEN', 'ELSE', 'END', 'PRIMARY', 'KEY', 'FOREIGN', 'REFERENCES', 'DEFAULT',
  'ASC', 'DESC', 'TRUE', 'FALSE'
]);

/** 语言别名归一化映射表 */
const LANGUAGE_ALIAS_MAP: Record<string, string> = {
  ts: 'typescript',
  tsx: 'typescript',
  typescript: 'typescript',
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  javascript: 'javascript',
  json: 'json',
  py: 'python',
  python: 'python',
  sh: 'bash',
  bash: 'bash',
  shell: 'bash',
  zsh: 'bash',
  ps1: 'bash',
  powershell: 'bash',
  css: 'css',
  scss: 'css',
  less: 'css',
  html: 'html',
  xml: 'html',
  svg: 'html',
  vue: 'html',
  sql: 'sql',
  yaml: 'yaml',
  yml: 'yaml',
  go: 'cstyle',
  golang: 'cstyle',
  rs: 'cstyle',
  rust: 'cstyle',
  c: 'cstyle',
  cpp: 'cstyle',
  java: 'cstyle',
  md: 'markdown',
  markdown: 'markdown'
};

/**
 * 归一化代码块语言标签
 * @param rawLang 用户输入的语言标识
 * @returns 归一化后的高亮器语言分类
 */
export const normalizeHighlightLanguage = (rawLang: string): string => {
  const clean = rawLang.trim().toLowerCase().split(/\s+/)[0] ?? '';
  return LANGUAGE_ALIAS_MAP[clean] ?? 'plain';
};

/**
 * 向 Token 数组追加片段并合并相邻同类 Token，降低渲染 VNode 数量
 * @param tokens 目标数组
 * @param type Token 类型
 * @param value 文本片段
 */
const pushToken = (tokens: SyntaxToken[], type: SyntaxTokenType, value: string): void => {
  if (!value) {
    return;
  }
  const prev = tokens[tokens.length - 1];
  if (prev && prev.type === type) {
    prev.value += value;
    return;
  }
  tokens.push({ type, value });
};

/**
 * 读取引号包裹的字符串字面量结束位置（支持反斜杠转义）
 * @param code 代码全文
 * @param start 起始引号索引
 * @param allowMultiline 是否允许跨行
 * @returns 字符串闭合后的下一个索引位置
 */
const readQuotedLiteralEnd = (
  code: string,
  start: number,
  allowMultiline: boolean
): number => {
  const quote = code[start];
  let idx = start + 1;
  while (idx < code.length) {
    const ch = code[idx];
    if (ch === '\\' && idx + 1 < code.length) {
      idx += 2;
      continue;
    }
    if (ch === quote) {
      return idx + 1;
    }
    if (!allowMultiline && ch === '\n') {
      return idx;
    }
    idx += 1;
  }
  return code.length;
};

/**
 * 判断字符是否为标识符起始字符
 * @param ch 字符
 * @returns 是否为字母、下划线或 $
 */
const isIdentStart = (ch: string): boolean => /[A-Za-z_$]/.test(ch);

/**
 * 判断字符是否为标识符续接字符
 * @param ch 字符
 * @returns 是否为字母、数字、下划线或 $
 */
const isIdentPart = (ch: string): boolean => /[A-Za-z0-9_$]/.test(ch);

/**
 * 判断字符是否为数字字面量起始
 * @param code 代码文本
 * @param index 当前索引
 * @returns 是否起始数字
 */
const isNumberStart = (code: string, index: number): boolean => {
  const ch = code[index];
  if (ch >= '0' && ch <= '9') {
    return true;
  }
  return false;
};

/**
 * 读取数字字面量结束索引（兼容十六进制、小数、科学计数法与下划线分隔）
 * @param code 代码文本
 * @param start 起始索引
 * @returns 结束后的下一索引
 */
const readNumberEnd = (code: string, start: number): number => {
  let idx = start;
  while (idx < code.length && /[0-9a-fA-FxXoObB._]/.test(code[idx])) {
    idx += 1;
  }
  return idx;
};

/**
 * 读取至当前行末尾（不含换行符）
 * @param code 代码文本
 * @param start 起始索引
 * @returns 行尾索引
 */
const readLineEnd = (code: string, start: number): number => {
  const end = code.indexOf('\n', start);
  return end === -1 ? code.length : end;
};

/**
 * 高亮类 C / JS / TS / JSON / Python / Bash / SQL 通用代码
 * @param code 原始代码字符串
 * @param lang 归一化语言分类
 * @returns 语法 Token 列表
 */
const tokenizeGenericCode = (code: string, lang: string): SyntaxToken[] => {
  const tokens: SyntaxToken[] = [];
  const isPython = lang === 'python';
  const isShell = lang === 'bash';
  const isSql = lang === 'sql';
  const isJson = lang === 'json';
  const isCss = lang === 'css';
  const isYaml = lang === 'yaml';

  let i = 0;
  while (i < code.length) {
    const ch = code[i];
    const nextCh = code[i + 1] ?? '';

    // 1. 单行注释与多行块注释
    if (!isJson && !isPython && !isShell && !isSql && !isYaml && ch === '/' && nextCh === '/') {
      const end = readLineEnd(code, i);
      pushToken(tokens, 'comment', code.slice(i, end));
      i = end;
      continue;
    }
    if (!isJson && !isPython && !isShell && !isYaml && ch === '/' && nextCh === '*') {
      const closeIdx = code.indexOf('*/', i + 2);
      const end = closeIdx === -1 ? code.length : closeIdx + 2;
      pushToken(tokens, 'comment', code.slice(i, end));
      i = end;
      continue;
    }
    if (isSql && ch === '-' && nextCh === '-') {
      const end = readLineEnd(code, i);
      pushToken(tokens, 'comment', code.slice(i, end));
      i = end;
      continue;
    }
    if ((isPython || isShell || isYaml) && ch === '#') {
      const end = readLineEnd(code, i);
      pushToken(tokens, 'comment', code.slice(i, end));
      i = end;
      continue;
    }

    // 2. Python 三引号字符串
    if (
      isPython &&
      (code.startsWith('"""', i) || code.startsWith("'''", i))
    ) {
      const delim = code.slice(i, i + 3);
      const closeIdx = code.indexOf(delim, i + 3);
      const end = closeIdx === -1 ? code.length : closeIdx + 3;
      pushToken(tokens, 'string', code.slice(i, end));
      i = end;
      continue;
    }

    // 3. 字符串与模板字符串
    if (ch === '"' || ch === "'" || (ch === '`' && !isJson && !isSql && !isYaml)) {
      const end = readQuotedLiteralEnd(code, i, ch === '`');
      const literal = code.slice(i, end);
      if (isJson) {
        let look = end;
        while (look < code.length && (code[look] === ' ' || code[look] === '\t')) {
          look += 1;
        }
        pushToken(tokens, code[look] === ':' ? 'property' : 'string', literal);
      } else {
        pushToken(tokens, 'string', literal);
      }
      i = end;
      continue;
    }

    // 4. CSS 十六进制颜色值与 @ 规则
    if (isCss && ch === '#') {
      let end = i + 1;
      while (end < code.length && /[0-9a-fA-F]/.test(code[end])) {
        end += 1;
      }
      if (end > i + 1) {
        pushToken(tokens, 'number', code.slice(i, end));
        i = end;
        continue;
      }
    }
    if (isCss && (ch === '@' || ch === '$')) {
      let end = i + 1;
      while (end < code.length && /[A-Za-z0-9_-]/.test(code[end])) {
        end += 1;
      }
      pushToken(tokens, ch === '@' ? 'keyword' : 'property', code.slice(i, end));
      i = end;
      continue;
    }

    // 5. Shell 变量 $VAR
    if (isShell && ch === '$') {
      let end = i + 1;
      if (code[end] === '{') {
        const closeBrace = code.indexOf('}', end + 1);
        end = closeBrace === -1 ? code.length : closeBrace + 1;
      } else {
        while (end < code.length && /[A-Za-z0-9_]/.test(code[end])) {
          end += 1;
        }
      }
      pushToken(tokens, 'property', code.slice(i, end));
      i = end;
      continue;
    }

    // 6. 数字字面量
    if (isNumberStart(code, i)) {
      const end = readNumberEnd(code, i);
      pushToken(tokens, 'number', code.slice(i, end));
      i = end;
      continue;
    }

    // 7. 标识符 / 关键字 / 函数 / 类型
    if (isIdentStart(ch)) {
      let end = i + 1;
      while (
        end < code.length &&
        (isIdentPart(code[end]) || (isCss && code[end] === '-'))
      ) {
        end += 1;
      }
      const word = code.slice(i, end);
      let look = end;
      while (look < code.length && (code[look] === ' ' || code[look] === '\t')) {
        look += 1;
      }

      if (isJson) {
        pushToken(
          tokens,
          word === 'true' || word === 'false' || word === 'null' ? 'keyword' : 'plain',
          word
        );
      } else if (isYaml) {
        if (code[look] === ':') {
          pushToken(tokens, 'property', word);
        } else if (word === 'true' || word === 'false' || word === 'null') {
          pushToken(tokens, 'keyword', word);
        } else {
          pushToken(tokens, 'plain', word);
        }
      } else if (isCss) {
        if (code[look] === ':') {
          pushToken(tokens, 'property', word);
        } else {
          pushToken(tokens, 'tag', word);
        }
      } else if (isSql && SQL_KEYWORDS.has(word.toUpperCase())) {
        pushToken(tokens, 'keyword', word);
      } else if (isPython && PYTHON_KEYWORDS.has(word)) {
        pushToken(tokens, 'keyword', word);
      } else if (isShell && SHELL_KEYWORDS.has(word)) {
        pushToken(tokens, 'keyword', word);
      } else if (!isPython && !isShell && !isSql && C_STYLE_KEYWORDS.has(word)) {
        pushToken(tokens, 'keyword', word);
      } else if (code[look] === '(') {
        pushToken(tokens, 'function', word);
      } else if (!isSql && !isShell && /^[A-Z][A-Za-z0-9_]*$/.test(word)) {
        pushToken(tokens, 'type', word);
      } else {
        pushToken(tokens, 'plain', word);
      }
      i = end;
      continue;
    }

    // 8. 运算符与标点
    if (/[=+\-*/%<>!&|^~?:]/.test(ch)) {
      pushToken(tokens, 'operator', ch);
      i += 1;
      continue;
    }
    if (/[(){}[\],.;]/.test(ch)) {
      pushToken(tokens, 'punctuation', ch);
      i += 1;
      continue;
    }

    pushToken(tokens, 'plain', ch);
    i += 1;
  }

  return tokens;
};

/**
 * 高亮 HTML / XML / SVG / Vue 模板标记文本
 * @param code 原始标记文本
 * @returns 语法 Token 列表
 */
const tokenizeHtmlCode = (code: string): SyntaxToken[] => {
  const tokens: SyntaxToken[] = [];
  let i = 0;

  while (i < code.length) {
    if (code.startsWith('<!--', i)) {
      const closeIdx = code.indexOf('-->', i + 4);
      const end = closeIdx === -1 ? code.length : closeIdx + 3;
      pushToken(tokens, 'comment', code.slice(i, end));
      i = end;
      continue;
    }

    if (code[i] === '<') {
      const tagEnd = code.indexOf('>', i + 1);
      if (tagEnd === -1) {
        pushToken(tokens, 'plain', code.slice(i));
        break;
      }
      const rawTag = code.slice(i, tagEnd + 1);
      const tagMatch = /^<\/?([A-Za-z][A-Za-z0-9:_-]*)/.exec(rawTag);
      if (!tagMatch) {
        pushToken(tokens, 'punctuation', rawTag);
        i = tagEnd + 1;
        continue;
      }
      const openLen = rawTag.startsWith('</') ? 2 : 1;
      pushToken(tokens, 'punctuation', rawTag.slice(0, openLen));
      pushToken(tokens, 'tag', tagMatch[1]);

      let cursor = openLen + tagMatch[1].length;
      while (cursor < rawTag.length) {
        const c = rawTag[cursor];
        if (c === '"' || c === "'") {
          const strEnd = readQuotedLiteralEnd(rawTag, cursor, true);
          pushToken(tokens, 'string', rawTag.slice(cursor, strEnd));
          cursor = strEnd;
        } else if (c === '/' || c === '>' || c === '=') {
          pushToken(tokens, 'punctuation', c);
          cursor += 1;
        } else if (/[A-Za-z@:#_-]/.test(c)) {
          let attrEnd = cursor + 1;
          while (attrEnd < rawTag.length && /[A-Za-z0-9:@.#_-]/.test(rawTag[attrEnd])) {
            attrEnd += 1;
          }
          pushToken(tokens, 'attr', rawTag.slice(cursor, attrEnd));
          cursor = attrEnd;
        } else {
          pushToken(tokens, 'plain', c);
          cursor += 1;
        }
      }
      i = tagEnd + 1;
      continue;
    }

    const nextTag = code.indexOf('<', i);
    const end = nextTag === -1 ? code.length : nextTag;
    pushToken(tokens, 'plain', code.slice(i, end));
    i = end;
  }

  return tokens;
};

/**
 * 高亮 Markdown 代码示例文本
 * @param code 原始 Markdown 文本
 * @returns 语法 Token 列表
 */
const tokenizeMarkdownCode = (code: string): SyntaxToken[] => {
  const tokens: SyntaxToken[] = [];
  const lines = code.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^\s{0,3}#{1,6}\s/.test(line)) {
      pushToken(tokens, 'keyword', line);
    } else if (/^\s{0,3}>\s?/.test(line)) {
      pushToken(tokens, 'comment', line);
    } else if (/^\s*(?:[-*+]|\d+\.)\s/.test(line)) {
      const m = /^(\s*(?:[-*+]|\d+\.)\s)(.*)$/.exec(line);
      if (m) {
        pushToken(tokens, 'operator', m[1]);
        pushToken(tokens, 'plain', m[2]);
      } else {
        pushToken(tokens, 'plain', line);
      }
    } else {
      pushToken(tokens, 'plain', line);
    }
    if (i < lines.length - 1) {
      pushToken(tokens, 'plain', '\n');
    }
  }
  return tokens;
};

/**
 * 对代码块正文执行零依赖词法高亮分析
 * @param code 原始代码字符串
 * @param rawLang 代码块语言标签
 * @returns 可安全渲染为 VNode 或 HTML 的高亮 Token 数组
 */
export const highlightCodeTokens = (code: string, rawLang: string): SyntaxToken[] => {
  if (!code) {
    return [];
  }
  const normalized = normalizeHighlightLanguage(rawLang);
  if (normalized === 'plain') {
    return [{ type: 'plain', value: code }];
  }
  if (normalized === 'html') {
    return tokenizeHtmlCode(code);
  }
  if (normalized === 'markdown') {
    return tokenizeMarkdownCode(code);
  }
  return tokenizeGenericCode(code, normalized);
};
