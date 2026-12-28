import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  CustomThemeCssResult,
  FileActionResult,
  FileTreeNode,
  OpenedFilePayload,
  WorkspaceSearchHit
} from '../src/types/markflow';

/** 允许打开的 Markdown 文件扩展名集合 */
const MARKDOWN_EXTENSIONS = new Set(['.md', '.markdown']);

/** 目录树扫描时默认跳过的目录或系统文件 */
const IGNORED_ENTRY_NAMES = new Set([
  'node_modules',
  '.git',
  '.DS_Store',
  'Thumbs.db'
]);

/** 目录树默认最大递归深度 */
const DEFAULT_MAX_TREE_DEPTH = 8;

/** 自定义 CSS 主题文件最大字节限制（1MB） */
const MAX_CUSTOM_CSS_BYTES = 1024 * 1024;

/** 跨文件搜索单文件最大字节限制（2MB） */
const MAX_SEARCH_FILE_BYTES = 2 * 1024 * 1024;

/** 跨文件搜索最大返回命中条数 */
const MAX_SEARCH_RESULTS = 200;

/** Windows 与跨平台文件名非法字符匹配正则 */
const INVALID_NAME_CHAR_REGEX = /[<>:"/\\|?*\u0000-\u001f]/;

/** Windows 系统保留设备名匹配正则 */
const WINDOWS_RESERVED_NAME_REGEX = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/;

/**
 * 判断文件名是否为受支持的 Markdown 文件
 * @param fileName 文件名或路径
 * @returns 是否为 .md 或 .markdown 文件
 */
export const isMarkdownFileName = (fileName: string): boolean => {
  const ext = path.extname(fileName).toLowerCase();
  return MARKDOWN_EXTENSIONS.has(ext);
};

/**
 * 校验文件或文件夹名称是否合法，防止空串、非法字符及路径穿越
 * @param entryName 待校验的条目名称
 * @returns 不合法时返回中文错误提示，合法返回 null
 */
export const validateEntryName = (entryName: string): string | null => {
  if (!entryName || entryName.trim().length === 0) {
    return '名称不能为空';
  }
  if (entryName !== entryName.trim()) {
    return '名称首尾不能包含空白字符';
  }
  if (entryName === '.' || entryName === '..' || entryName.includes('..')) {
    return '名称不能包含路径穿越片段';
  }
  if (entryName.includes('/') || entryName.includes('\\')) {
    return '名称不能包含路径分隔符';
  }
  if (INVALID_NAME_CHAR_REGEX.test(entryName)) {
    return '名称包含系统不支持的特殊字符';
  }
  if (entryName.endsWith('.')) {
    return '名称不能以点号结尾';
  }
  const baseName = entryName.split('.')[0].toUpperCase();
  if (WINDOWS_RESERVED_NAME_REGEX.test(baseName)) {
    return '名称不能使用系统保留设备名';
  }
  return null;
};

/**
 * 解析并校验子条目路径是否严格位于父目录边界内部
 * @param parentDir 父目录路径
 * @param entryName 子条目名称
 * @returns 安全解析后的绝对路径
 */
export const resolveSafeChildPath = (
  parentDir: string,
  entryName: string
): string => {
  const validationError = validateEntryName(entryName);
  if (validationError) {
    throw new Error(validationError);
  }
  const resolvedParent = path.resolve(parentDir);
  const resolvedTarget = path.resolve(resolvedParent, entryName);
  const relativePath = path.relative(resolvedParent, resolvedTarget);
  if (
    !relativePath ||
    relativePath === '..' ||
    relativePath.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relativePath)
  ) {
    throw new Error('目标路径超出工作目录安全范围');
  }
  return resolvedTarget;
};

/**
 * 判断目标路径在磁盘上是否已存在
 * @param targetPath 待检查路径
 * @returns 是否存在
 */
const pathExists = async (targetPath: string): Promise<boolean> => {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
};

/**
 * 对文件树同级节点执行“目录优先 + 不区分大小写字母序”排序
 * @param nodes 同级节点列表
 * @returns 排序后的新节点列表
 */
const sortTreeNodes = (nodes: FileTreeNode[]): FileTreeNode[] =>
  [...nodes].sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) {
      return a.isDirectory ? -1 : 1;
    }
    return a.name.localeCompare(b.name, undefined, {
      numeric: true,
      sensitivity: 'base'
    });
  });

/**
 * 递归扫描目录树内部实现，内置深度上限与真实路径防循环保护
 * @param currentDir 当前扫描目录
 * @param depth 当前递归深度
 * @param maxDepth 最大允许递归深度
 * @param visitedRealPaths 已访问真实目录集合
 * @returns 当前目录的子节点数组
 */
const scanDirectoryRecursive = async (
  currentDir: string,
  depth: number,
  maxDepth: number,
  visitedRealPaths: Set<string>
): Promise<FileTreeNode[]> => {
  if (depth >= maxDepth) {
    return [];
  }

  let realDirPath: string;
  try {
    realDirPath = await fs.realpath(currentDir);
  } catch {
    return [];
  }

  if (visitedRealPaths.has(realDirPath)) {
    return [];
  }
  visitedRealPaths.add(realDirPath);

  let dirEntries;
  try {
    dirEntries = await fs.readdir(currentDir, { withFileTypes: true });
  } catch {
    return [];
  }

  const collected: FileTreeNode[] = [];

  for (const entry of dirEntries) {
    if (IGNORED_ENTRY_NAMES.has(entry.name)) {
      continue;
    }

    const fullPath = path.join(currentDir, entry.name);
    let isDir = entry.isDirectory();
    let isFile = entry.isFile();

    if (entry.isSymbolicLink()) {
      try {
        const targetStat = await fs.stat(fullPath);
        isDir = targetStat.isDirectory();
        isFile = targetStat.isFile();
      } catch {
        continue;
      }
    }

    if (isDir) {
      const children = await scanDirectoryRecursive(
        fullPath,
        depth + 1,
        maxDepth,
        visitedRealPaths
      );
      collected.push({
        name: entry.name,
        path: fullPath,
        isDirectory: true,
        children
      });
    } else if (isFile && isMarkdownFileName(entry.name)) {
      collected.push({
        name: entry.name,
        path: fullPath,
        isDirectory: false
      });
    }
  }

  return sortTreeNodes(collected);
};

/**
 * 读取本地 Markdown 文件内容
 * @param filePath 本地文件路径
 * @returns 文件负载对象，若不存在、非 Markdown 或读取失败返回 null
 */
export const readMarkdownFile = async (
  filePath: string
): Promise<OpenedFilePayload | null> => {
  try {
    const resolvedPath = path.resolve(filePath);
    if (!isMarkdownFileName(resolvedPath)) {
      return null;
    }
    const stat = await fs.stat(resolvedPath);
    if (!stat.isFile()) {
      return null;
    }
    const content = await fs.readFile(resolvedPath, 'utf-8');
    return {
      filePath: resolvedPath,
      fileName: path.basename(resolvedPath),
      content
    };
  } catch {
    return null;
  }
};

/**
 * 将文本内容写入指定本地文件
 * @param filePath 目标文件路径
 * @param content 待写入 UTF-8 文本
 * @returns 结构化操作结果
 */
export const writeMarkdownFile = async (
  filePath: string,
  content: string
): Promise<FileActionResult> => {
  try {
    const resolvedPath = path.resolve(filePath);
    await fs.writeFile(resolvedPath, content, 'utf-8');
    return {
      success: true,
      filePath: resolvedPath,
      fileName: path.basename(resolvedPath)
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : '保存文件失败';
    return {
      success: false,
      error: message
    };
  }
};

/**
 * 扫描指定根目录并生成文件树结构
 * @param rootPath 工作区根目录路径
 * @param maxDepth 最大递归深度（默认 8 层）
 * @returns 目录树节点列表
 */
export const readDirectoryTree = async (
  rootPath: string,
  maxDepth: number = DEFAULT_MAX_TREE_DEPTH
): Promise<FileTreeNode[]> => {
  try {
    const resolvedRoot = path.resolve(rootPath);
    const stat = await fs.stat(resolvedRoot);
    if (!stat.isDirectory()) {
      return [];
    }
    const visitedRealPaths = new Set<string>();
    return await scanDirectoryRecursive(
      resolvedRoot,
      0,
      maxDepth,
      visitedRealPaths
    );
  } catch {
    return [];
  }
};

/**
 * 在指定目录中新建空白 Markdown 文件（自动补全 .md 后缀并防冲突）
 * @param dirPath 父目录路径
 * @param fileName 目标文件名
 * @returns 结构化操作结果
 */
export const createMarkdownFile = async (
  dirPath: string,
  fileName: string
): Promise<FileActionResult> => {
  try {
    const rawError = validateEntryName(fileName);
    if (rawError) {
      return { success: false, error: rawError };
    }
    const normalizedName = isMarkdownFileName(fileName)
      ? fileName
      : `${fileName}.md`;
    const targetPath = resolveSafeChildPath(dirPath, normalizedName);
    if (await pathExists(targetPath)) {
      return { success: false, error: '同名文件已存在' };
    }
    await fs.writeFile(targetPath, '', { encoding: 'utf-8', flag: 'wx' });
    return {
      success: true,
      filePath: targetPath,
      fileName: path.basename(targetPath)
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : '创建文件失败';
    return { success: false, error: message };
  }
};

/**
 * 在指定目录中新建子文件夹
 * @param dirPath 父目录路径
 * @param folderName 新建文件夹名称
 * @returns 结构化操作结果
 */
export const createDirectory = async (
  dirPath: string,
  folderName: string
): Promise<FileActionResult> => {
  try {
    const targetPath = resolveSafeChildPath(dirPath, folderName);
    if (await pathExists(targetPath)) {
      return { success: false, error: '同名文件夹已存在' };
    }
    await fs.mkdir(targetPath, { recursive: false });
    return {
      success: true,
      filePath: targetPath,
      fileName: path.basename(targetPath)
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : '创建文件夹失败';
    return { success: false, error: message };
  }
};

/**
 * 安全重命名文件或目录
 * @param targetPath 原目标路径
 * @param newName 新名称
 * @returns 结构化操作结果
 */
export const renameTarget = async (
  targetPath: string,
  newName: string
): Promise<FileActionResult> => {
  try {
    const nameError = validateEntryName(newName);
    if (nameError) {
      return { success: false, error: nameError };
    }

    const resolvedSource = path.resolve(targetPath);
    const sourceStat = await fs.stat(resolvedSource);
    const parentDir = path.dirname(resolvedSource);

    const finalName =
      sourceStat.isFile() && path.extname(newName) === ''
        ? `${newName}.md`
        : newName;
    const resolvedDest = resolveSafeChildPath(parentDir, finalName);

    if (resolvedDest === resolvedSource) {
      return {
        success: true,
        filePath: resolvedDest,
        fileName: path.basename(resolvedDest)
      };
    }

    const isSameCaseInsensitivePath =
      process.platform === 'win32' &&
      resolvedDest.toLowerCase() === resolvedSource.toLowerCase();

    if (!isSameCaseInsensitivePath && (await pathExists(resolvedDest))) {
      return { success: false, error: '目标名称已存在' };
    }

    await fs.rename(resolvedSource, resolvedDest);
    return {
      success: true,
      filePath: resolvedDest,
      fileName: path.basename(resolvedDest)
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : '重命名失败';
    return { success: false, error: message };
  }
};

/**
 * 将本地文件或目录安全移入系统回收站
 * @param targetPath 目标路径
 * @returns 结构化操作结果
 */
export const trashTarget = async (
  targetPath: string
): Promise<FileActionResult> => {
  try {
    const resolvedPath = path.resolve(targetPath);
    if (!(await pathExists(resolvedPath))) {
      return { success: false, error: '目标路径不存在' };
    }
    const { shell } = await import('electron');
    await shell.trashItem(resolvedPath);
    return {
      success: true,
      filePath: resolvedPath
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : '移入回收站失败';
    return { success: false, error: message };
  }
};

/**
 * 在系统文件管理器（访达/资源管理器）中定位显示目标路径
 * @param targetPath 目标文件或目录路径
 */
export const revealTargetInExplorer = async (
  targetPath: string
): Promise<void> => {
  try {
    const resolvedPath = path.resolve(targetPath);
    if (!(await pathExists(resolvedPath))) {
      return;
    }
    const { shell } = await import('electron');
    shell.showItemInFolder(resolvedPath);
  } catch {
    // 定位失败时静默忽略，避免主进程抛出未捕获异常
  }
};

/**
 * 读取外部自定义 CSS 主题文件（严格校验 .css 扩展名与 1MB 大小上限）
 * @param filePath CSS 文件路径
 * @returns CSS 内容与文件名；不符合校验条件返回 null
 */
export const readCustomCssFile = async (
  filePath: string
): Promise<CustomThemeCssResult | null> => {
  try {
    const resolvedPath = path.resolve(filePath);
    if (path.extname(resolvedPath).toLowerCase() !== '.css') {
      return null;
    }
    const stat = await fs.stat(resolvedPath);
    if (!stat.isFile() || stat.size > MAX_CUSTOM_CSS_BYTES) {
      return null;
    }
    const cssText = await fs.readFile(resolvedPath, 'utf-8');
    return {
      cssText,
      fileName: path.basename(resolvedPath)
    };
  } catch {
    return null;
  }
};

/**
 * 递归搜集工作区内所有 Markdown 文件路径
 * @param dirPath 当前目录路径
 * @param depth 当前递归深度
 * @param maxDepth 最大深度上限
 * @param collected 结果集合
 */
const collectMarkdownFilesForSearch = async (
  dirPath: string,
  depth: number,
  maxDepth: number,
  collected: string[]
): Promise<void> => {
  if (depth >= maxDepth) {
    return;
  }
  let entries;
  try {
    entries = await fs.readdir(dirPath, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (IGNORED_ENTRY_NAMES.has(entry.name)) {
      continue;
    }
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      await collectMarkdownFilesForSearch(fullPath, depth + 1, maxDepth, collected);
    } else if (entry.isFile() && isMarkdownFileName(entry.name)) {
      collected.push(fullPath);
    }
  }
};

/**
 * 在指定工作区目录的所有 Markdown 文档中执行跨文件全文搜索
 * @param rootPath 工作区根目录
 * @param query 搜索关键词
 * @param caseSensitive 是否区分大小写
 * @returns 命中结果列表（最多 200 条）
 */
export const searchMarkdownWorkspace = async (
  rootPath: string,
  query: string,
  caseSensitive = false
): Promise<WorkspaceSearchHit[]> => {
  const trimmedQuery = query.trim();
  if (!rootPath || !trimmedQuery) {
    return [];
  }
  const needle = caseSensitive ? trimmedQuery : trimmedQuery.toLowerCase();
  const files: string[] = [];
  await collectMarkdownFilesForSearch(path.resolve(rootPath), 0, DEFAULT_MAX_TREE_DEPTH, files);

  const hits: WorkspaceSearchHit[] = [];
  for (const filePath of files) {
    if (hits.length >= MAX_SEARCH_RESULTS) {
      break;
    }
    try {
      const stat = await fs.stat(filePath);
      if (!stat.isFile() || stat.size > MAX_SEARCH_FILE_BYTES) {
        continue;
      }
      const content = await fs.readFile(filePath, 'utf-8');
      const lines = content.split(/\r?\n/);
      const fileName = path.basename(filePath);
      for (let i = 0; i < lines.length; i += 1) {
        const lineText = lines[i];
        const haystack = caseSensitive ? lineText : lineText.toLowerCase();
        if (haystack.includes(needle)) {
          const compact = lineText.trim();
          hits.push({
            filePath,
            fileName,
            line: i + 1,
            snippet: compact.length > 110 ? `${compact.slice(0, 110)}…` : compact
          });
          if (hits.length >= MAX_SEARCH_RESULTS) {
            break;
          }
        }
      }
    } catch {
      // 跳过无权限或读取失败文件
    }
  }

  return hits;
};
