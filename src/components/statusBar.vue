<script setup lang="ts">
import { AlignCenterVertical, Code2, Crosshair, Eye, Save } from 'lucide-vue-next';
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
  toggleEditorMode,
  toggleFocusMode,
  toggleTypewriterMode,
  toggleAutoSave
} = useAppStore();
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
    </div>
  </footer>
</template>
