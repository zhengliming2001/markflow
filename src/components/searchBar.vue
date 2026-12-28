<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { ChevronDown, ChevronRight, ChevronUp, X } from 'lucide-vue-next';
import { useAppStore } from '../stores/useAppStore';

/**
 * 页内查找与替换状态及交互动作
 */
const {
  searchState,
  closeSearchBar,
  toggleReplaceBar,
  setSearchQuery,
  setReplaceText,
  toggleSearchCaseSensitive,
  nextSearchMatch,
  prevSearchMatch,
  replaceCurrentMatch,
  replaceAllMatches
} = useAppStore();

/**
 * 查找关键词输入框 DOM 引用
 */
const searchInputRef = ref<HTMLInputElement | null>(null);

/**
 * 替换文本输入框 DOM 引用
 */
const replaceInputRef = ref<HTMLInputElement | null>(null);

/**
 * 匹配总数与当前索引展示文案（例如 `1/5` 或 `0/0`）
 */
const matchCounterLabel = computed<string>(() => {
  if (!searchState.value.query || searchState.value.totalMatches === 0) {
    return '0/0';
  }
  return `${searchState.value.currentIndex + 1}/${searchState.value.totalMatches}`;
});

/**
 * 聚焦并全选查找输入框内容
 */
const focusSearchInput = async (): Promise<void> => {
  await nextTick();
  const inputEl = searchInputRef.value;
  if (!inputEl) {
    return;
  }
  inputEl.focus();
  inputEl.select();
};

/**
 * 同步查找关键词输入变化
 * @param event 原生输入事件
 */
const handleQueryInput = (event: Event): void => {
  const target = event.target as HTMLInputElement;
  setSearchQuery(target.value);
};

/**
 * 同步替换文本输入变化
 * @param event 原生输入事件
 */
const handleReplaceInput = (event: Event): void => {
  const target = event.target as HTMLInputElement;
  setReplaceText(target.value);
};

/**
 * 关闭页内查找与替换条
 */
const handleClose = (): void => {
  closeSearchBar();
};

watch(
  () => searchState.value.isOpen,
  (isOpen) => {
    if (isOpen) {
      void focusSearchInput();
    }
  }
);

watch(
  () => searchState.value.isReplaceOpen,
  (isOpen) => {
    if (isOpen && searchState.value.isOpen) {
      void nextTick(() => {
        if (searchState.value.query) {
          replaceInputRef.value?.focus();
        }
      });
    }
  }
);

defineExpose({
  focusSearchInput
});
</script>

<template>
  <div
    v-if="searchState.isOpen"
    class="search_bar_container"
    @keydown.esc.prevent="handleClose"
  >
    <div class="search_bar_row">
      <button
        type="button"
        class="search_action_btn"
        :class="{ is_active: searchState.isReplaceOpen }"
        title="展开或收起替换"
        @click="toggleReplaceBar"
      >
        <ChevronDown v-if="searchState.isReplaceOpen" :size="14" />
        <ChevronRight v-else :size="14" />
      </button>
      <input
        ref="searchInputRef"
        type="text"
        class="search_input_box"
        placeholder="查找文档内容..."
        :value="searchState.query"
        @input="handleQueryInput"
        @keydown.enter.exact.prevent="nextSearchMatch"
        @keydown.shift.enter.prevent="prevSearchMatch"
      />
      <span class="search_match_counter">{{ matchCounterLabel }}</span>
      <button
        type="button"
        class="search_action_btn"
        :class="{ is_active: searchState.caseSensitive }"
        title="区分大小写"
        @click="toggleSearchCaseSensitive"
      >
        Aa
      </button>
      <button
        type="button"
        class="search_action_btn"
        title="上一条匹配 (Shift+Enter)"
        @click="prevSearchMatch"
      >
        <ChevronUp :size="14" />
      </button>
      <button
        type="button"
        class="search_action_btn"
        title="下一条匹配 (Enter)"
        @click="nextSearchMatch"
      >
        <ChevronDown :size="14" />
      </button>
      <button
        type="button"
        class="search_close_btn"
        title="关闭查找 (Esc)"
        @click="handleClose"
      >
        <X :size="14" />
      </button>
    </div>

    <div v-if="searchState.isReplaceOpen" class="search_bar_row">
      <input
        ref="replaceInputRef"
        type="text"
        class="search_input_box"
        placeholder="替换为..."
        :value="searchState.replaceText"
        @input="handleReplaceInput"
        @keydown.enter.exact.prevent="replaceCurrentMatch"
      />
      <button
        type="button"
        class="search_replace_btn"
        title="替换当前匹配项"
        @click="replaceCurrentMatch"
      >
        替换
      </button>
      <button
        type="button"
        class="search_replace_btn"
        title="全部替换（支持 Ctrl/Cmd + Z 撤销）"
        @click="replaceAllMatches"
      >
        全部替换
      </button>
    </div>
  </div>
</template>
