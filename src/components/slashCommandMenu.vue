<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  CheckSquare,
  Code2,
  GitBranch,
  Heading1,
  Heading2,
  Heading3,
  ImagePlus,
  List,
  ListOrdered,
  Minus,
  Quote,
  Sigma,
  Table2
} from 'lucide-vue-next';
import {
  filterInsertCommands,
  type InsertCommandId,
  type InsertCommandItem
} from '../core/insertTemplates';
import tableGridPicker from './tableGridPicker.vue';

/**
 * 快捷插入面板属性
 */
interface SlashCommandMenuProps {
  /** 可选关键词过滤（斜杠命令模式传入） */
  query?: string;
  /** 面板外部受控当前高亮项索引 */
  activeIndex?: number;
  /** 面板显示模式（slash 为块内弹出，toolbar 为标题栏下拉） */
  variant?: 'slash' | 'toolbar';
}

/**
 * 接收面板参数
 */
const props = withDefaults(defineProps<SlashCommandMenuProps>(), {
  query: '',
  activeIndex: 0,
  variant: 'toolbar'
});

/**
 * 对外派发插入命令或关闭事件
 */
const emit = defineEmits<{
  /** 选择普通插入命令 */
  (eventName: 'select', commandId: InsertCommandId, tableRows?: number, tableCols?: number): void;
  /** 鼠标移动更新高亮索引 */
  (eventName: 'hoverIndex', index: number): void;
  /** 请求关闭菜单 */
  (eventName: 'close'): void;
}>();

/**
 * 是否展开可视化表格尺寸网格选择器
 */
const showTablePicker = ref<boolean>(props.variant === 'toolbar');

/**
 * 根据过滤词计算当前可见命令列表
 */
const filteredCommands = computed<InsertCommandItem[]>(() =>
  filterInsertCommands(props.query)
);

/**
 * 映射命令标识到对应图标组件
 * @param id 命令标识
 * @returns Lucide 图标组件
 */
const getCommandIcon = (id: InsertCommandId) => {
  switch (id) {
    case 'table':
      return Table2;
    case 'image':
      return ImagePlus;
    case 'heading1':
      return Heading1;
    case 'heading2':
      return Heading2;
    case 'heading3':
      return Heading3;
    case 'codeBlock':
      return Code2;
    case 'mathBlock':
      return Sigma;
    case 'mermaidBlock':
      return GitBranch;
    case 'blockquote':
      return Quote;
    case 'taskList':
      return CheckSquare;
    case 'unorderedList':
      return List;
    case 'orderedList':
      return ListOrdered;
    case 'hr':
      return Minus;
    default:
      return Code2;
  }
};

/**
 * 触发选中指定命令（表格项先展开滑选网格）
 * @param item 命中的命令对象
 */
const handleCommandClick = (item: InsertCommandItem): void => {
  if (item.id === 'table') {
    showTablePicker.value = true;
    return;
  }
  emit('select', item.id);
};

/**
 * 确认选择可视化网格尺寸并插入表格
 * @param rows 数据行数
 * @param cols 列数
 */
const handleTableSizeSelect = (rows: number, cols: number): void => {
  emit('select', 'table', rows, cols);
};

watch(
  () => props.query,
  (nextQuery) => {
    if (nextQuery.trim().toLowerCase().startsWith('table') || nextQuery.includes('表')) {
      showTablePicker.value = true;
    }
  }
);
</script>

<template>
  <div
    class="slash_menu_container"
    :class="{ is_toolbar_variant: props.variant === 'toolbar' }"
    @mousedown.prevent
    @click.stop
  >
    <div v-if="showTablePicker" class="slash_menu_picker_section">
      <tableGridPicker @select="handleTableSizeSelect" />
    </div>

    <div class="slash_menu_list_header">
      <span>{{ props.variant === 'slash' ? '快捷插入（↑↓ 选择，Enter 确认）' : '插入内容块' }}</span>
      <button
        v-if="!showTablePicker"
        type="button"
        class="slash_menu_toggle_grid_btn"
        @click="showTablePicker = true"
      >
        表格选格
      </button>
    </div>

    <div v-if="filteredCommands.length > 0" class="slash_menu_items_list">
      <button
        v-for="(item, idx) in filteredCommands"
        :key="item.id"
        type="button"
        class="slash_menu_item"
        :class="{ is_active: props.variant === 'slash' && idx === props.activeIndex }"
        @mouseenter="emit('hoverIndex', idx)"
        @click="handleCommandClick(item)"
      >
        <span class="slash_menu_item_icon">
          <component :is="getCommandIcon(item.id)" :size="15" />
        </span>
        <span class="slash_menu_item_body">
          <span class="slash_menu_item_label">{{ item.label }}</span>
          <span class="slash_menu_item_desc">{{ item.description }}</span>
        </span>
        <span class="slash_menu_item_hint">{{ item.shortcutHint }}</span>
      </button>
    </div>

    <div v-else class="slash_menu_empty">未找到匹配的插入项</div>
  </div>
</template>
