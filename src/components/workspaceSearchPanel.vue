<script setup lang="ts">
import { ref, watch } from 'vue';
import { FileText, Search } from 'lucide-vue-next';
import { useAppStore } from '../stores/useAppStore';
import type { WorkspaceSearchHit } from '../types/markflow';

/**
 * 工作区路径与打开文件方法
 */
const {
  rootFolderPath,
  openFileByPath,
  openFolderDialog,
  openSearchBar
} = useAppStore();

/**
 * 搜索关键词输入值
 */
const searchQuery = ref<string>('');

/**
 * 是否区分大小写
 */
const caseSensitive = ref<boolean>(false);

/**
 * 搜索结果集合
 */
const searchHits = ref<WorkspaceSearchHit[]>([]);

/**
 * 是否正在执行搜索
 */
const isSearching = ref<boolean>(false);

/**
 * 搜索防抖定时器
 */
let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * 递增序号防止旧请求结果覆盖新结果
 */
let searchSeq = 0;

/**
 * 执行跨文件全文检索
 */
const executeWorkspaceSearch = async (): Promise<void> => {
  const root = rootFolderPath.value;
  const query = searchQuery.value.trim();
  if (!root || !query || !window.markflowApi?.searchWorkspaceText) {
    searchHits.value = [];
    isSearching.value = false;
    return;
  }

  const currentSeq = ++searchSeq;
  isSearching.value = true;
  try {
    const hits = await window.markflowApi.searchWorkspaceText({
      rootPath: root,
      query,
      caseSensitive: caseSensitive.value
    });
    if (currentSeq === searchSeq) {
      searchHits.value = hits;
    }
  } finally {
    if (currentSeq === searchSeq) {
      isSearching.value = false;
    }
  }
};

/**
 * 防抖调度全文检索
 */
const scheduleSearch = (): void => {
  if (searchDebounceTimer !== null) {
    clearTimeout(searchDebounceTimer);
  }
  searchDebounceTimer = setTimeout(() => {
    searchDebounceTimer = null;
    void executeWorkspaceSearch();
  }, 220);
};

/**
 * 点击命中结果打开目标文件并同步填入页内查找词方便高亮定位
 * @param hit 搜索命中条目
 */
const handleOpenHit = async (hit: WorkspaceSearchHit): Promise<void> => {
  await openFileByPath(hit.filePath);
  openSearchBar(searchQuery.value.trim(), false);
};

watch([searchQuery, caseSensitive, rootFolderPath], () => {
  scheduleSearch();
});
</script>

<template>
  <div class="workspace_search_panel">
    <div v-if="!rootFolderPath" class="workspace_search_empty">
      <p>打开本地文件夹后，可在此一键搜索所有文档内容。</p>
      <button
        type="button"
        class="workspace_search_open_btn"
        @click="openFolderDialog"
      >
        打开文件夹
      </button>
    </div>

    <template v-else>
      <div class="workspace_search_input_row">
        <Search :size="13" class="workspace_search_icon" />
        <input
          v-model="searchQuery"
          type="text"
          class="workspace_search_input"
          placeholder="搜索全部文档..."
          @keydown.enter.prevent="executeWorkspaceSearch"
        />
        <button
          type="button"
          class="workspace_search_case_btn"
          :class="{ is_active: caseSensitive }"
          title="区分大小写"
          @click="caseSensitive = !caseSensitive"
        >
          Aa
        </button>
      </div>

      <div class="workspace_search_meta">
        <span v-if="isSearching">正在搜索...</span>
        <span v-else-if="searchQuery.trim()">共找到 {{ searchHits.length }} 处匹配</span>
        <span v-else>输入关键词检索工作区 Markdown 文档</span>
      </div>

      <div v-if="searchHits.length > 0" class="workspace_search_list">
        <button
          v-for="(hit, idx) in searchHits"
          :key="`${hit.filePath}_${hit.line}_${idx}`"
          type="button"
          class="workspace_search_hit"
          :title="`${hit.filePath}:${hit.line}`"
          @click="handleOpenHit(hit)"
        >
          <span class="workspace_hit_header">
            <FileText :size="12" class="workspace_hit_icon" />
            <span class="workspace_hit_file">{{ hit.fileName }}</span>
            <span class="workspace_hit_line">:{{ hit.line }}</span>
          </span>
          <span class="workspace_hit_snippet">{{ hit.snippet }}</span>
        </button>
      </div>

      <div
        v-else-if="!isSearching && searchQuery.trim()"
        class="workspace_search_empty"
      >
        未在当前文件夹中找到匹配内容
      </div>
    </template>
  </div>
</template>
