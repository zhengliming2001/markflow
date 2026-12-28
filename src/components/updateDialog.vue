<script setup lang="ts">
import { computed } from 'vue';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Download,
  ExternalLink,
  RefreshCw,
  Rocket,
  X
} from 'lucide-vue-next';
import { useAppStore } from '../stores/useAppStore';

/**
 * 全局更新状态与控制方法
 */
const {
  appVersion,
  updateStatus,
  isUpdateDialogOpen,
  checkForUpdatesAction,
  startDownloadUpdate,
  installUpdateNowAction,
  openUpdateReleasePage,
  dismissUpdateDialog
} = useAppStore();

/**
 * 将字节数格式化为易读的 MB 或 KB 文本
 * @param bytes 字节数
 * @returns 格式化后的容量字符串
 */
const formatByteSize = (bytes: number | undefined): string => {
  if (!bytes || bytes <= 0) {
    return '0 MB';
  }
  const megabytes = bytes / (1024 * 1024);
  if (megabytes >= 1) {
    return `${megabytes.toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
};

/**
 * 当前更新弹窗标题文案
 */
const dialogTitle = computed<string>(() => {
  switch (updateStatus.value.phase) {
    case 'checking':
      return '正在检查更新';
    case 'available':
      return '发现新版本';
    case 'downloading':
      return '正在下载更新';
    case 'downloaded':
      return '新版本已就绪';
    case 'upToDate':
      return '当前已是最新版本';
    case 'unsupported':
      return '开发模式提示';
    case 'error':
      return '检查更新失败';
    default:
      return '软件更新';
  }
});

/**
 * 当前归一化下载进度百分比（0-100）
 */
const progressPercent = computed<number>(() => {
  const value = updateStatus.value.progressPercent ?? 0;
  return Math.max(0, Math.min(100, Math.round(value)));
});

/**
 * 下载速度展示文案
 */
const speedText = computed<string>(() => {
  const bps = updateStatus.value.bytesPerSecond ?? 0;
  if (bps <= 0) {
    return '';
  }
  const mbps = bps / (1024 * 1024);
  if (mbps >= 1) {
    return `${mbps.toFixed(1)} MB/s`;
  }
  return `${Math.max(1, Math.round(bps / 1024))} KB/s`;
});

/**
 * 响应背景遮罩点击关闭弹窗
 */
const handleBackdropClick = (): void => {
  dismissUpdateDialog();
};

/**
 * 重新触发手动检查更新
 */
const handleRetryCheck = (): void => {
  void checkForUpdatesAction(true);
};

/**
 * 开始下载新版本安装包
 */
const handleStartDownload = (): void => {
  void startDownloadUpdate();
};

/**
 * 重启应用并安装已下载的新版本
 */
const handleInstallNow = (): void => {
  void installUpdateNowAction();
};

/**
 * 打开 GitHub Release 发布页进行手动下载兜底
 */
const handleOpenReleasePage = (): void => {
  void openUpdateReleasePage();
};
</script>

<template>
  <div
    v-if="isUpdateDialogOpen"
    class="update_modal_backdrop"
    @click="handleBackdropClick"
  >
    <div
      class="update_modal_card"
      role="dialog"
      aria-modal="true"
      aria-label="软件更新提示"
      @click.stop
    >
      <div class="update_modal_header">
        <div
          class="update_modal_icon"
          :class="{
            is_error_tone: updateStatus.phase === 'error',
            is_success_tone:
              updateStatus.phase === 'downloaded' ||
              updateStatus.phase === 'upToDate'
          }"
        >
          <RefreshCw
            v-if="updateStatus.phase === 'checking'"
            :size="16"
            class="is_spinning"
          />
          <Download
            v-else-if="
              updateStatus.phase === 'available' ||
              updateStatus.phase === 'downloading'
            "
            :size="16"
          />
          <Rocket v-else-if="updateStatus.phase === 'downloaded'" :size="16" />
          <CheckCircle2
            v-else-if="updateStatus.phase === 'upToDate'"
            :size="16"
          />
          <AlertCircle v-else :size="16" />
        </div>
        <h3 class="update_modal_title">{{ dialogTitle }}</h3>
        <button
          type="button"
          class="update_modal_close"
          title="关闭弹窗"
          @click="dismissUpdateDialog"
        >
          <X :size="14" />
        </button>
      </div>

      <div class="update_modal_body">
        <div
          v-if="
            updateStatus.latestVersion &&
            (updateStatus.phase === 'available' ||
              updateStatus.phase === 'downloading' ||
              updateStatus.phase === 'downloaded')
          "
          class="update_version_row"
        >
          <span class="update_version_pill">v{{ updateStatus.currentVersion || appVersion }}</span>
          <ArrowRight :size="13" class="update_version_arrow" />
          <span class="update_version_pill is_latest">v{{ updateStatus.latestVersion }}</span>
        </div>

        <p v-if="updateStatus.phase === 'checking'" class="update_message_text">
          正在连接 GitHub Releases 检查最新版本，请稍候…
        </p>

        <p v-else-if="updateStatus.phase === 'available'" class="update_message_text">
          Markflow 发布了新版本，是否现在下载更新？（下载完成后可自行选择何时重启安装）
        </p>

        <p v-else-if="updateStatus.phase === 'downloaded'" class="update_message_text">
          安装包已下载完成。点击「重启并安装」将先确认未保存文档，随后自动完成升级并重新启动。
        </p>

        <p v-else-if="updateStatus.phase === 'upToDate'" class="update_message_text">
          你当前使用的 Markflow v{{ updateStatus.currentVersion || appVersion }} 已是最新发布版本。
        </p>

        <p v-else-if="updateStatus.phase === 'unsupported'" class="update_message_text">
          {{ updateStatus.errorMessage || '当前处于开发模式，请在安装后的正式版中检查更新。' }}
        </p>

        <p v-else-if="updateStatus.phase === 'error'" class="update_message_text is_error_tone">
          {{ updateStatus.errorMessage || '检查更新失败，请稍后重试。' }}
        </p>

        <div
          v-if="updateStatus.phase === 'downloading'"
          class="update_progress_wrap"
        >
          <progress
            class="update_progress_native"
            max="100"
            :value="progressPercent"
          />
          <div class="update_progress_meta">
            <span>
              {{ progressPercent }}%
              <template v-if="updateStatus.totalBytes">
                · {{ formatByteSize(updateStatus.transferredBytes) }} / {{ formatByteSize(updateStatus.totalBytes) }}
              </template>
            </span>
            <span v-if="speedText">{{ speedText }}</span>
          </div>
        </div>

        <div
          v-if="
            updateStatus.releaseNotes &&
            (updateStatus.phase === 'available' ||
              updateStatus.phase === 'downloading' ||
              updateStatus.phase === 'downloaded')
          "
          class="update_notes_box"
        >
          <div class="update_notes_label">更新说明</div>
          <div class="update_notes_text">{{ updateStatus.releaseNotes }}</div>
        </div>
      </div>

      <div class="update_modal_footer">
        <template v-if="updateStatus.phase === 'available'">
          <button
            type="button"
            class="update_action_btn is_link"
            @click="handleOpenReleasePage"
          >
            <ExternalLink :size="13" />
            <span>去下载页</span>
          </button>
          <button
            type="button"
            class="update_action_btn is_ghost"
            @click="dismissUpdateDialog"
          >
            稍后提醒
          </button>
          <button
            type="button"
            class="update_action_btn is_primary"
            @click="handleStartDownload"
          >
            立即更新
          </button>
        </template>

        <template v-else-if="updateStatus.phase === 'downloading'">
          <button
            type="button"
            class="update_action_btn is_link"
            @click="handleOpenReleasePage"
          >
            <ExternalLink :size="13" />
            <span>浏览器下载</span>
          </button>
          <button
            type="button"
            class="update_action_btn is_ghost"
            @click="dismissUpdateDialog"
          >
            后台继续下载
          </button>
        </template>

        <template v-else-if="updateStatus.phase === 'downloaded'">
          <button
            type="button"
            class="update_action_btn is_ghost"
            @click="dismissUpdateDialog"
          >
            稍后重启
          </button>
          <button
            type="button"
            class="update_action_btn is_primary"
            @click="handleInstallNow"
          >
            重启并安装
          </button>
        </template>

        <template v-else-if="updateStatus.phase === 'error'">
          <button
            type="button"
            class="update_action_btn is_link"
            @click="handleOpenReleasePage"
          >
            <ExternalLink :size="13" />
            <span>前往发布页</span>
          </button>
          <button
            type="button"
            class="update_action_btn is_ghost"
            @click="dismissUpdateDialog"
          >
            关闭
          </button>
          <button
            type="button"
            class="update_action_btn is_primary"
            @click="handleRetryCheck"
          >
            重试检查
          </button>
        </template>

        <template v-else-if="updateStatus.phase === 'unsupported'">
          <button
            type="button"
            class="update_action_btn is_link"
            @click="handleOpenReleasePage"
          >
            <ExternalLink :size="13" />
            <span>打开发布页</span>
          </button>
          <button
            type="button"
            class="update_action_btn is_primary"
            @click="dismissUpdateDialog"
          >
            知道了
          </button>
        </template>

        <template v-else-if="updateStatus.phase === 'checking'">
          <button
            type="button"
            class="update_action_btn is_ghost"
            @click="dismissUpdateDialog"
          >
            隐藏
          </button>
        </template>

        <template v-else>
          <button
            type="button"
            class="update_action_btn is_primary"
            @click="dismissUpdateDialog"
          >
            知道了
          </button>
        </template>
      </div>
    </div>
  </div>
</template>
