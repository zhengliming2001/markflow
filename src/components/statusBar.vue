<script setup lang="ts">
import { computed } from 'vue';
import {
  AlignCenterVertical,
  Code2,
  Crosshair,
  Download,
  Eye,
  RefreshCw,
  Save
} from 'lucide-vue-next';
import { useAppStore } from '../stores/useAppStore';

/**
 * 全局统计、模式与状态提示数据
 */
const {
  stats,
  hasActiveDocument,
  editorMode,
  isFocusMode,
  isTypewriterMode,
  isAutoSaveEnabled,
  statusNotice,
  appVersion,
  updateStatus,
  toggleEditorMode,
  toggleFocusMode,
  toggleTypewriterMode,
  toggleAutoSave,
  checkForUpdatesAction
} = useAppStore();

/**
 * 当前是否存在待下载或待安装的新版本
 */
const hasPendingUpdate = computed<boolean>(
  () =>
    updateStatus.value.phase === 'available' ||
    updateStatus.value.phase === 'downloaded'
);

/**
 * 更新检查按钮悬停提示文案
 */
const updateButtonTitle = computed<string>(() => {
  if (updateStatus.value.phase === 'checking') {
    return '正在检查更新…';
  }
  if (updateStatus.value.phase === 'downloading') {
    return `正在下载新版本（${updateStatus.value.progressPercent ?? 0}%）`;
  }
  if (updateStatus.value.phase === 'downloaded') {
    return `新版本 v${updateStatus.value.latestVersion || ''} 已就绪，点击重启安装`;
  }
  if (updateStatus.value.phase === 'available') {
    return `发现新版本 v${updateStatus.value.latestVersion || ''}，点击查看`;
  }
  return `检查更新（当前 v${appVersion.value}）`;
});

/**
 * 响应状态栏更新图标按钮点击
 */
const handleCheckUpdateClick = (): void => {
  void checkForUpdatesAction(true);
};
</script>

<template>
  <footer class="status_bar_container">
    <div class="status_bar_left">
      <template v-if="hasActiveDocument">
        <span class="status_stat_item">{{ stats.wordCount }} 字</span>
        <span class="status_divider" />
        <span class="status_stat_item">{{ stats.charCountNoSpaces }} 字符</span>
        <span class="status_divider" />
        <span class="status_stat_item">预计阅读 {{ stats.readingMinutes }} 分钟</span>
      </template>
      <span v-else class="status_stat_item">未打开文档</span>
      <span v-if="statusNotice" class="status_notice_badge">{{ statusNotice }}</span>
    </div>

    <div class="status_bar_right">
      <button
        type="button"
        class="status_toggle_btn"
        :class="{ is_active: isAutoSaveEnabled }"
        title="自动保存（已保存文件停止输入 2 秒后自动写回）"
        @click="toggleAutoSave"
      >
        <Save :size="12" />
        <span>自动保存</span>
      </button>
      <button
        type="button"
        class="status_toggle_btn"
        :class="{ is_active: isFocusMode }"
        title="聚焦模式（仅高亮当前段落）"
        @click="toggleFocusMode"
      >
        <Crosshair :size="12" />
        <span>聚焦模式</span>
      </button>
      <button
        type="button"
        class="status_toggle_btn"
        :class="{ is_active: isTypewriterMode }"
        title="打字机模式（保持当前行居中）"
        @click="toggleTypewriterMode"
      >
        <AlignCenterVertical :size="12" />
        <span>打字机模式</span>
      </button>
      <button
        type="button"
        class="status_toggle_btn"
        :class="{ is_active: editorMode === 'source' }"
        title="切换实时预览与源码模式"
        @click="toggleEditorMode"
      >
        <Code2 v-if="editorMode === 'source'" :size="12" />
        <Eye v-else :size="12" />
        <span>{{ editorMode === 'source' ? '源码模式' : '实时预览' }}</span>
      </button>
      <span class="status_divider" />
      <button
        type="button"
        class="status_update_btn"
        :class="{ is_has_update: hasPendingUpdate }"
        :title="updateButtonTitle"
        :aria-label="updateButtonTitle"
        @click="handleCheckUpdateClick"
      >
        <Download
          v-if="hasPendingUpdate || updateStatus.phase === 'downloading'"
          :size="12"
        />
        <RefreshCw
          v-else
          :size="12"
          :class="{ is_spinning: updateStatus.phase === 'checking' }"
        />
        <span
          v-if="updateStatus.phase === 'downloading'"
          class="status_update_pct"
        >{{ updateStatus.progressPercent ?? 0 }}%</span>
        <span v-if="hasPendingUpdate" class="status_update_dot" />
      </button>
    </div>
  </footer>
</template>
