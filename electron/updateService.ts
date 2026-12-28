import { app, type BrowserWindow } from 'electron';
import updaterPkg from 'electron-updater';
import type { ProgressInfo, UpdateInfo } from 'electron-updater';
import type { UpdateStatusPayload } from '../src/types/markflow';

const { autoUpdater } = updaterPkg;

/** 默认 GitHub Releases 发布仓库拥有者 */
const UPDATE_GITHUB_OWNER = 'zhengliming2001';

/** 默认 GitHub Releases 发布仓库名称 */
const UPDATE_GITHUB_REPO = 'markflow';

/** GitHub Releases 发布页兜底地址 */
export const GITHUB_RELEASES_URL = `https://github.com/${UPDATE_GITHUB_OWNER}/${UPDATE_GITHUB_REPO}/releases`;

/** 启动后延迟静默检查更新的毫秒数（避开首屏加载阶段） */
const STARTUP_CHECK_DELAY_MS = 3500;

/** 当前是否已完成更新器初始化与事件绑定 */
let isUpdaterInitialized = false;

/** 启动延迟检查定时器句柄 */
let startupCheckTimer: ReturnType<typeof setTimeout> | null = null;

/** 当前主窗口访问器 */
let mainWindowGetter: (() => BrowserWindow | null) | null = null;

/** 安装更新前用于放行窗口关闭拦截的回调 */
let prepareInstallCallback: (() => void) | null = null;

/** 最近一次检查是否由用户手动触发 */
let isCurrentCheckManual = false;

/** 当前缓存的最新更新状态 */
let currentStatus: UpdateStatusPayload = {
  phase: 'idle',
  currentVersion: '0.1.0',
  releasePageUrl: GITHUB_RELEASES_URL
};

/**
 * 将 updater 返回的更新说明统一清洗为纯文本（杜绝 HTML 注入风险）
 * @param releaseNotes 原始更新日志（可能为字符串、数组或空）
 * @returns 纯文本说明摘要
 */
export const extractPlainReleaseNotes = (
  releaseNotes: UpdateInfo['releaseNotes']
): string => {
  if (!releaseNotes) {
    return '';
  }

  const rawText = Array.isArray(releaseNotes)
    ? releaseNotes
        .map((item) => (typeof item === 'string' ? item : item?.note ?? ''))
        .filter(Boolean)
        .join('\n\n')
    : releaseNotes;

  return rawText
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};

/**
 * 将 updater 底层异常转为简洁友好的中文提示
 * @param error 捕获到的异常对象
 * @returns 面向用户的错误提示文案
 */
export const buildFriendlyUpdateError = (error: unknown): string => {
  const message = error instanceof Error ? error.message : String(error ?? '');
  const lower = message.toLowerCase();

  if (
    lower.includes('404') ||
    lower.includes('no published versions') ||
    lower.includes('cannot find latest') ||
    lower.includes('unable to find latest')
  ) {
    return '暂未检测到已发布的正式版本，请确认 GitHub Releases 已上传安装包与 latest.yml。';
  }
  if (
    lower.includes('err_internet_disconnected') ||
    lower.includes('enotfound') ||
    lower.includes('econnrefused') ||
    lower.includes('err_network')
  ) {
    return '网络连接不可用，无法连接 GitHub 检查更新。';
  }
  if (
    lower.includes('timed out') ||
    lower.includes('etimedout') ||
    lower.includes('econnreset') ||
    lower.includes('timeout')
  ) {
    return '连接 GitHub 超时，可稍后重试或点击下方按钮前往发布页手动下载。';
  }
  return message.trim() || '检查更新失败，请稍后重试或前往发布页手动下载。';
};

/**
 * 向渲染进程广播最新更新状态
 * @param nextStatus 目标状态对象
 */
const emitUpdateStatus = (nextStatus: UpdateStatusPayload): void => {
  currentStatus = nextStatus;
  const win = mainWindowGetter?.();
  if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) {
    win.webContents.send('update:statusChanged', nextStatus);
  }
};

/**
 * 清理启动静默检查定时器
 */
export const clearStartupUpdateTimer = (): void => {
  if (startupCheckTimer !== null) {
    clearTimeout(startupCheckTimer);
    startupCheckTimer = null;
  }
};

/**
 * 初始化桌面端自动更新监听（幂等，仅绑定一次）
 * @param getMainWindow 获取当前主窗口的访问器
 * @param onPrepareInstall 调用 quitAndInstall 前用于解除未保存关闭拦截的回调
 */
export const initializeUpdateService = (
  getMainWindow: () => BrowserWindow | null,
  onPrepareInstall: () => void
): void => {
  mainWindowGetter = getMainWindow;
  prepareInstallCallback = onPrepareInstall;

  const currentVersion = app.getVersion();
  currentStatus = {
    phase: 'idle',
    currentVersion,
    releasePageUrl: GITHUB_RELEASES_URL
  };

  if (isUpdaterInitialized) {
    return;
  }
  isUpdaterInitialized = true;

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.allowPrerelease = false;
  autoUpdater.allowDowngrade = false;

  autoUpdater.on('checking-for-update', () => {
    emitUpdateStatus({
      phase: 'checking',
      currentVersion: app.getVersion(),
      isManualCheck: isCurrentCheckManual,
      releasePageUrl: GITHUB_RELEASES_URL
    });
  });

  autoUpdater.on('update-available', (info: UpdateInfo) => {
    const version = info.version;
    emitUpdateStatus({
      phase: 'available',
      currentVersion: app.getVersion(),
      latestVersion: version,
      releaseNotes: extractPlainReleaseNotes(info.releaseNotes),
      isManualCheck: isCurrentCheckManual,
      releasePageUrl: version
        ? `${GITHUB_RELEASES_URL}/tag/v${version}`
        : GITHUB_RELEASES_URL
    });
  });

  autoUpdater.on('update-not-available', (info: UpdateInfo) => {
    emitUpdateStatus({
      phase: 'upToDate',
      currentVersion: app.getVersion(),
      latestVersion: info.version,
      isManualCheck: isCurrentCheckManual,
      releasePageUrl: GITHUB_RELEASES_URL
    });
  });

  autoUpdater.on('download-progress', (progress: ProgressInfo) => {
    emitUpdateStatus({
      ...currentStatus,
      phase: 'downloading',
      currentVersion: app.getVersion(),
      progressPercent: Math.max(0, Math.min(100, Math.round(progress.percent))),
      transferredBytes: progress.transferred,
      totalBytes: progress.total,
      bytesPerSecond: progress.bytesPerSecond
    });
  });

  autoUpdater.on('update-downloaded', (event) => {
    const version = event.version || currentStatus.latestVersion;
    emitUpdateStatus({
      ...currentStatus,
      phase: 'downloaded',
      currentVersion: app.getVersion(),
      latestVersion: version,
      progressPercent: 100,
      releaseNotes:
        extractPlainReleaseNotes(event.releaseNotes) || currentStatus.releaseNotes,
      releasePageUrl: version
        ? `${GITHUB_RELEASES_URL}/tag/v${version}`
        : GITHUB_RELEASES_URL
    });
  });

  autoUpdater.on('error', (error: Error) => {
    emitUpdateStatus({
      ...currentStatus,
      phase: 'error',
      currentVersion: app.getVersion(),
      errorMessage: buildFriendlyUpdateError(error),
      isManualCheck: isCurrentCheckManual,
      releasePageUrl: currentStatus.releasePageUrl || GITHUB_RELEASES_URL
    });
  });
};

/**
 * 触发一次更新检查（开发模式下自动跳过静默检查，手动检查则返回友好提示）
 * @param isManual 是否由用户主动点击触发
 * @returns 检查完成后的最新更新状态
 */
export const checkForUpdates = async (
  isManual = false
): Promise<UpdateStatusPayload> => {
  const currentVersion = app.getVersion();

  if (!app.isPackaged) {
    if (!isManual) {
      return currentStatus;
    }
    const devStatus: UpdateStatusPayload = {
      phase: 'unsupported',
      currentVersion,
      errorMessage: '当前处于开发运行模式，请在打包安装后的正式版中检查更新。',
      isManualCheck: true,
      releasePageUrl: GITHUB_RELEASES_URL
    };
    emitUpdateStatus(devStatus);
    return devStatus;
  }

  if (
    currentStatus.phase === 'checking' ||
    currentStatus.phase === 'downloading'
  ) {
    return currentStatus;
  }

  if (currentStatus.phase === 'downloaded' && isManual) {
    emitUpdateStatus({
      ...currentStatus,
      isManualCheck: true
    });
    return currentStatus;
  }

  isCurrentCheckManual = isManual;
  try {
    await autoUpdater.checkForUpdates();
  } catch (error) {
    const errStatus: UpdateStatusPayload = {
      ...currentStatus,
      phase: 'error',
      currentVersion,
      errorMessage: buildFriendlyUpdateError(error),
      isManualCheck: isManual,
      releasePageUrl: currentStatus.releasePageUrl || GITHUB_RELEASES_URL
    };
    emitUpdateStatus(errStatus);
    return errStatus;
  }
  return currentStatus;
};

/**
 * 在应用启动完成后延迟执行一次静默更新检查（仅正式安装包生效）
 */
export const scheduleStartupUpdateCheck = (): void => {
  clearStartupUpdateTimer();
  if (!app.isPackaged) {
    return;
  }
  startupCheckTimer = setTimeout(() => {
    startupCheckTimer = null;
    void checkForUpdates(false);
  }, STARTUP_CHECK_DELAY_MS);
};

/**
 * 用户确认后开始下载已发现的新版本安装包
 */
export const startUpdateDownload = async (): Promise<void> => {
  if (!app.isPackaged) {
    return;
  }
  if (currentStatus.phase === 'downloading' || currentStatus.phase === 'downloaded') {
    return;
  }
  emitUpdateStatus({
    ...currentStatus,
    phase: 'downloading',
    currentVersion: app.getVersion(),
    progressPercent: 0
  });
  try {
    await autoUpdater.downloadUpdate();
  } catch (error) {
    emitUpdateStatus({
      ...currentStatus,
      phase: 'error',
      currentVersion: app.getVersion(),
      errorMessage: buildFriendlyUpdateError(error),
      isManualCheck: true,
      releasePageUrl: currentStatus.releasePageUrl || GITHUB_RELEASES_URL
    });
  }
};

/**
 * 用户确认安装后解除关闭拦截并退出拉起安装器完成升级
 */
export const installDownloadedUpdate = (): void => {
  if (!app.isPackaged || currentStatus.phase !== 'downloaded') {
    return;
  }
  prepareInstallCallback?.();
  autoUpdater.quitAndInstall(false, true);
};
