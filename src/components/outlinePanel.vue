<script setup lang="ts">
import { useAppStore } from '../stores/useAppStore';
import type { OutlineItem } from '../types/markflow';

/**
 * 大纲面板对外派发的跳转定位事件
 */
const emit = defineEmits<{
  /** 点击大纲条目后请求编辑器滚动定位 */
  (eventName: 'select', item: OutlineItem): void;
}>();

/**
 * 全局文档大纲状态与选中动作
 */
const { outlineItems, activeOutlineId, selectOutlineItem } = useAppStore();

/**
 * 选中大纲条目并通知编辑器平滑跳转至目标标题
 * @param item 目标大纲条目
 */
const handleSelectOutline = (item: OutlineItem): void => {
  selectOutlineItem(item);
  emit('select', item);
};
</script>

<template>
  <div class="outline_list_container">
    <template v-if="outlineItems.length > 0">
      <button
        v-for="item in outlineItems"
        :key="item.id"
        type="button"
        class="outline_item_row"
        :class="[
          `outline_level_${item.level}`,
          { is_active: activeOutlineId === item.id }
        ]"
        :title="item.text || '无标题'"
        @click="handleSelectOutline(item)"
      >
        <span class="outline_item_text">{{ item.text || '无标题' }}</span>
      </button>
    </template>
    <div v-else class="outline_empty_state">
      当前文档暂无标题大纲<br />
      输入 # 标题即可实时生成
    </div>
  </div>
</template>
