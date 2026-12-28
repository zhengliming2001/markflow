<script setup lang="ts">
import { computed } from 'vue';
import { FilePlus2, FolderOpen, FileText } from 'lucide-vue-next';
import { useAppStore } from '../stores/useAppStore';

/**
 * 空状态快捷动作与平台信息
 */
const {
  platform,
  newDocument,
  openFileDialog,
  openFolderDialog
} = useAppStore();

/**
 * 产品图标访问地址（兼容开发模式与离线 file:// 打包路径）
 */
const markflowIconUrl = `${import.meta.env.BASE_URL}markflow_icon.svg`;

/**
 * 当前平台主键文案（macOS 为 Cmd，其余为 Ctrl）
 */
const modKey = computed<string>(() => (platform.value === 'darwin' ? 'Cmd' : 'Ctrl'));
</script>

<template>
  <div class="empty_doc_state">
    <div class="empty_doc_card">
      <div class="empty_doc_emblem">
        <img
          :src="markflowIconUrl"
          alt="Markflow"
          class="empty_doc_icon_img"
        />
      </div>
      <h2 class="empty_doc_title">Markflow</h2>
      <p class="empty_doc_subtitle">
        当前没有打开的文档。新建一张空白纸页开始写作，或打开本地文稿与工作目录。
      </p>

      <div class="empty_doc_actions">
        <button
          type="button"
          class="empty_doc_action_btn is_primary"
          @click="newDocument"
        >
          <FilePlus2 :size="16" />
          <span>新建文档</span>
          <kbd class="empty_doc_kbd">{{ modKey }} + N</kbd>
        </button>
        <button
          type="button"
          class="empty_doc_action_btn"
          @click="openFileDialog"
        >
          <FileText :size="16" />
          <span>打开文件</span>
          <kbd class="empty_doc_kbd">{{ modKey }} + O</kbd>
        </button>
        <button
          type="button"
          class="empty_doc_action_btn"
          @click="openFolderDialog"
        >
          <FolderOpen :size="16" />
          <span>打开文件夹</span>
          <kbd class="empty_doc_kbd">{{ modKey }} + Shift + O</kbd>
        </button>
      </div>

      <div class="empty_doc_tips">
        <span>支持直接将 .md 文档拖入窗口打开</span>
        <span class="empty_doc_tip_dot">·</span>
        <span>{{ modKey }} + / 切换模式</span>
        <span class="empty_doc_tip_dot">·</span>
        <span>{{ modKey }} + H 查找替换</span>
      </div>
    </div>
  </div>
</template>
