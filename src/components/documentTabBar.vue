<script setup lang="ts">
import { ref } from 'vue';
import { FileText, Plus, X } from 'lucide-vue-next';
import { useAppStore } from '../stores/useAppStore';
import type { DocumentTab } from '../types/markflow';

/**
 * 多文档标签页状态与操作方法
 */
const {
  tabs,
  activeTabId,
  activateTab,
  closeTab,
  reorderTabs,
  newDocument,
  isTabDirty
} = useAppStore();

/**
 * 当前正在拖拽的标签页索引
 */
const draggingTabIndex = ref<number | null>(null);

/**
 * 当前悬停接收释放的标签页索引
 */
const dragOverTabIndex = ref<number | null>(null);

/**
 * 点击标签关闭按钮或中键关闭指定标签
 * @param tabId 待关闭标签页 ID
 */
const handleCloseTab = (tabId: string): void => {
  void closeTab(tabId);
};

/**
 * 支持鼠标中键快捷关闭标签页
 * @param event 鼠标按下事件
 * @param tabId 目标标签页 ID
 */
const handleTabAuxClick = (event: MouseEvent, tabId: string): void => {
  if (event.button === 1) {
    event.preventDefault();
    void closeTab(tabId);
  }
};

/**
 * 弹出原生标签页右键菜单（关闭 / 关闭其他 / 关闭右侧 / 关闭全部 / 在资源管理器中显示）
 * @param tab 目标标签页
 * @param idx 标签索引
 */
const handleTabContextMenu = (tab: DocumentTab, idx: number): void => {
  void window.markflowApi?.popupTabContextMenu({
    tabId: tab.id,
    filePath: tab.filePath,
    tabCount: tabs.value.length,
    hasRightTabs: idx < tabs.value.length - 1
  });
};

/**
 * 开始拖拽标签页
 * @param idx 拖拽源索引
 * @param event 原生拖拽事件
 */
const handleTabDragStart = (idx: number, event: DragEvent): void => {
  draggingTabIndex.value = idx;
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', String(idx));
  }
};

/**
 * 悬停在其他标签页上时标记释放位置
 * @param idx 目标标签索引
 */
const handleTabDragOver = (idx: number): void => {
  if (draggingTabIndex.value === null || draggingTabIndex.value === idx) {
    dragOverTabIndex.value = null;
    return;
  }
  dragOverTabIndex.value = idx;
};

/**
 * 释放并完成标签页顺序调整
 * @param idx 目标索引
 */
const handleTabDrop = (idx: number): void => {
  if (draggingTabIndex.value !== null && draggingTabIndex.value !== idx) {
    reorderTabs(draggingTabIndex.value, idx);
  }
  draggingTabIndex.value = null;
  dragOverTabIndex.value = null;
};

/**
 * 结束拖拽状态清理高亮
 */
const handleTabDragEnd = (): void => {
  draggingTabIndex.value = null;
  dragOverTabIndex.value = null;
};
</script>

<template>
  <nav v-if="tabs.length > 0" class="doc_tabs_bar" aria-label="已打开文档标签页">
    <div class="doc_tabs_scroll">
      <div
        v-for="(tab, idx) in tabs"
        :key="tab.id"
        draggable="true"
        class="doc_tab_item"
        :class="{
          is_active: tab.id === activeTabId,
          is_dirty: isTabDirty(tab),
          is_drag_target: dragOverTabIndex === idx
        }"
        :title="tab.filePath ?? tab.fileName"
        @click="activateTab(tab.id)"
        @auxclick="handleTabAuxClick($event, tab.id)"
        @contextmenu.prevent="handleTabContextMenu(tab, idx)"
        @dragstart="handleTabDragStart(idx, $event)"
        @dragover.prevent="handleTabDragOver(idx)"
        @drop.prevent="handleTabDrop(idx)"
        @dragend="handleTabDragEnd"
      >
        <FileText :size="13" class="doc_tab_icon" />
        <span class="doc_tab_name">{{ tab.fileName }}</span>
        <span class="doc_tab_tail">
          <span class="doc_tab_dirty_dot" title="有未保存的更改" />
          <button
            type="button"
            class="doc_tab_close_btn"
            title="关闭此文档"
            @click.stop="handleCloseTab(tab.id)"
          >
            <X :size="12" />
          </button>
        </span>
      </div>
    </div>

    <button
      type="button"
      class="doc_tabs_add_btn"
      title="新建文档标签 (Ctrl/Cmd + N)"
      @click="newDocument"
    >
      <Plus :size="14" />
    </button>
  </nav>
</template>
