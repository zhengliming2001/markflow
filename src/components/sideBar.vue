<script setup lang="ts">
import { FilePlus, FolderOpen, FolderTree, ListTree, Search } from 'lucide-vue-next';
import { useAppStore } from '../stores/useAppStore';
import type { OutlineItem } from '../types/markflow';
import fileTree from './fileTree.vue';
import outlinePanel from './outlinePanel.vue';
import workspaceSearchPanel from './workspaceSearchPanel.vue';

/**
 * 侧边栏对外派发的跳转事件
 */
const emit = defineEmits<{
  /** 将大纲点击导航请求向上转发至根应用与编辑器 */
  (eventName: 'navigateOutline', item: OutlineItem): void;
}>();

/**
 * 全局侧边栏与文件操作状态
 */
const {
  isSidebarCollapsed,
  sidebarTab,
  rootFolderPath,
  setSidebarTab,
  openFolderDialog,
  newDocument,
  startInlineEdit
} = useAppStore();

/**
 * 触发底部“新建文件”入口：已打开文件夹时在根目录开启内联创建，否则新建内存缓冲文档
 */
const handleQuickNewFile = (): void => {
  if (rootFolderPath.value) {
    startInlineEdit({
      mode: 'createFile',
      parentDirPath: rootFolderPath.value,
      draftName: '新建文档.md'
    });
    return;
  }
  void newDocument();
};

/**
 * 转发大纲点击事件
 * @param item 被点击的大纲条目
 */
const handleOutlineSelect = (item: OutlineItem): void => {
  emit('navigateOutline', item);
};
</script>

<template>
  <aside
    class="sidebar_wrap_container"
    :class="{ is_collapsed: isSidebarCollapsed }"
  >
    <div class="sidebar_tabs_header">
      <button
        type="button"
        class="sidebar_tab_btn"
        :class="{ is_active: sidebarTab === 'files' }"
        @click="setSidebarTab('files')"
      >
        <FolderTree :size="14" />
        <span>文件树</span>
      </button>
      <button
        type="button"
        class="sidebar_tab_btn"
        :class="{ is_active: sidebarTab === 'outline' }"
        @click="setSidebarTab('outline')"
      >
        <ListTree :size="14" />
        <span>大纲</span>
      </button>
      <button
        type="button"
        class="sidebar_tab_btn"
        :class="{ is_active: sidebarTab === 'search' }"
        @click="setSidebarTab('search')"
      >
        <Search :size="14" />
        <span>搜索</span>
      </button>
    </div>

    <div class="sidebar_content_area">
      <fileTree v-if="sidebarTab === 'files'" />
      <outlinePanel v-else-if="sidebarTab === 'outline'" @select="handleOutlineSelect" />
      <workspaceSearchPanel v-else />
    </div>

    <div class="sidebar_footer_actions">
      <button
        type="button"
        class="sidebar_action_btn"
        title="打开本地文件夹"
        @click="openFolderDialog"
      >
        <FolderOpen :size="14" />
        <span>打开文件夹</span>
      </button>
      <button
        type="button"
        class="sidebar_action_btn"
        title="新建 Markdown 文档"
        @click="handleQuickNewFile"
      >
        <FilePlus :size="14" />
        <span>新建文件</span>
      </button>
    </div>
  </aside>
</template>
