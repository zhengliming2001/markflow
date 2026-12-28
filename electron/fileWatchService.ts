import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import type { ExternalFileChangedPayload } from '../src/types/markflow';

/** 外部变更事件防抖毫秒数 */
const WATCH_DEBOUNCE_MS = 280;

/** 本应用写入文件后忽略外部变更事件的时间窗口（毫秒） */
const SELF_WRITE_SUPPRESS_MS = 900;

/** 当前活跃的文件监听器引用 */
let activeWatcher: fs.FSWatcher | null = null;

/** 当前监听的规范化文件绝对路径 */
let watchedFilePath: string | null = null;

/** 防抖定时器引用 */
let debounceTimer: ReturnType<typeof setTimeout> | null = null;

/** 记录每个文件最近一次本应用主动写入截止时间戳 */
const selfWriteIgnoreUntil = new Map<string, number>();

/**
 * 标记指定文件刚由本应用主动保存，在短窗口内抑制自身触发的外部变更误报
 * @param filePath 被保存的文件路径
 */
export const markFileSelfWritten = (filePath: string): void => {
  const normalized = path.resolve(filePath).toLowerCase();
  selfWriteIgnoreUntil.set(normalized, Date.now() + SELF_WRITE_SUPPRESS_MS);
};

/**
 * 停止并释放当前活跃的文件监听器与定时器
 */
export const stopWatchingActiveFile = (): void => {
  if (debounceTimer !== null) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  if (activeWatcher) {
    try {
      activeWatcher.close();
    } catch {
      // 忽略关闭已失效监听器异常
    }
    activeWatcher = null;
  }
  watchedFilePath = null;
};

/**
 * 启动对当前打开本地 Markdown 文件的外部变更监听
 * @param targetFilePath 待监听文件绝对路径（传 null 表示停止监听）
 * @param onChanged 检测到真实外部修改或删除时的回调
 */
export const watchActiveMarkdownFile = (
  targetFilePath: string | null,
  onChanged: (payload: ExternalFileChangedPayload) => void
): void => {
  if (!targetFilePath) {
    stopWatchingActiveFile();
    return;
  }

  const resolved = path.resolve(targetFilePath);
  if (watchedFilePath === resolved && activeWatcher) {
    return;
  }

  stopWatchingActiveFile();

  if (!fs.existsSync(resolved)) {
    return;
  }

  watchedFilePath = resolved;

  const scheduleCheck = (): void => {
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
    }
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      const key = resolved.toLowerCase();
      const ignoreUntil = selfWriteIgnoreUntil.get(key) ?? 0;
      if (Date.now() < ignoreUntil) {
        return;
      }

      void (async () => {
        try {
          const stat = await fsp.stat(resolved);
          if (!stat.isFile()) {
            onChanged({ filePath: resolved, exists: false });
            return;
          }
          const content = await fsp.readFile(resolved, 'utf-8');
          onChanged({
            filePath: resolved,
            exists: true,
            content
          });
        } catch {
          onChanged({ filePath: resolved, exists: false });
        }
      })();
    }, WATCH_DEBOUNCE_MS);
  };

  try {
    activeWatcher = fs.watch(resolved, { persistent: false }, () => {
      scheduleCheck();
    });
    activeWatcher.on('error', () => {
      stopWatchingActiveFile();
    });
  } catch {
    stopWatchingActiveFile();
  }
};
