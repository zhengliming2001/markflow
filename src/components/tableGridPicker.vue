<script setup lang="ts">
import { computed, ref } from 'vue';

/**
 * 可视化表格网格选格器输入属性
 */
interface TableGridPickerProps {
  /** 最大可选数据行数 */
  maxRows?: number;
  /** 最大可选列数 */
  maxCols?: number;
}

/**
 * 接收网格上限配置
 */
const props = withDefaults(defineProps<TableGridPickerProps>(), {
  maxRows: 6,
  maxCols: 6
});

/**
 * 对外派发选定行列数事件（rows 为数据行，不含表头）
 */
const emit = defineEmits<{
  /** 选中目标行列尺寸 */
  (eventName: 'select', rows: number, cols: number): void;
}>();

/**
 * 当前鼠标悬停高亮的行数（表头之外计 1 行起步）
 */
const hoverRows = ref<number>(3);

/**
 * 当前鼠标悬停高亮的列数
 */
const hoverCols = ref<number>(3);

/**
 * 行号序列（1..maxRows）
 */
const rowIndices = computed<number[]>(() =>
  Array.from({ length: props.maxRows }, (_, idx) => idx + 1)
);

/**
 * 列号序列（1..maxCols）
 */
const colIndices = computed<number[]>(() =>
  Array.from({ length: props.maxCols }, (_, idx) => idx + 1)
);

/**
 * 底部维度提示文案（例如 `3 行 × 4 列（含表头）`）
 */
const sizeHintLabel = computed<string>(
  () => `插入 ${hoverRows.value} × ${hoverCols.value} 表格（含表头共 ${hoverRows.value + 1} 行）`
);

/**
 * 更新鼠标悬停区域
 * @param row 当前格子行号
 * @param col 当前格子列号
 */
const handleCellHover = (row: number, col: number): void => {
  hoverRows.value = row;
  hoverCols.value = col;
};

/**
 * 点击确定选定表格尺寸并派发给父组件
 * @param row 选定数据行数
 * @param col 选定列数
 */
const handleCellSelect = (row: number, col: number): void => {
  emit('select', row, col);
};
</script>

<template>
  <div class="table_picker_container" @click.stop>
    <div class="table_picker_title">拖拽或悬停选择表格尺寸</div>
    <div class="table_picker_grid">
      <div
        v-for="row in rowIndices"
        :key="row"
        class="table_picker_row"
      >
        <button
          v-for="col in colIndices"
          :key="`${row}_${col}`"
          type="button"
          class="table_picker_cell"
          :class="{ is_selected: row <= hoverRows && col <= hoverCols }"
          :title="`${row} 行 × ${col} 列`"
          @mouseenter="handleCellHover(row, col)"
          @focus="handleCellHover(row, col)"
          @click="handleCellSelect(row, col)"
        />
      </div>
    </div>
    <div class="table_picker_hint">{{ sizeHintLabel }}</div>
  </div>
</template>
