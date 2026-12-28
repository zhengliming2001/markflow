<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import katex from 'katex';

/**
 * 数学公式渲染组件输入属性
 */
interface SafeFormulaViewProps {
  /** LaTeX 数学公式源码 */
  formula: string;
  /** 是否为块级居中展示模式 */
  displayMode?: boolean;
}

/**
 * 接收公式与展示模式参数
 */
const props = withDefaults(defineProps<SafeFormulaViewProps>(), {
  displayMode: false
});

/**
 * 公式渲染宿主 DOM 容器引用
 */
const hostRef = ref<HTMLElement | null>(null);

/**
 * 语法错误提示信息（为空表示渲染成功）
 */
const renderError = ref<string>('');

/**
 * 解析并安全挂载 KaTeX 产出的受信任 DOM 节点（避免 v-html 与内联脚本）
 */
const renderFormulaToHost = (): void => {
  const host = hostRef.value;
  if (!host) {
    return;
  }

  const trimmed = props.formula.trim();
  if (!trimmed) {
    host.replaceChildren();
    renderError.value = '';
    return;
  }

  try {
    const renderedMarkup = katex.renderToString(trimmed, {
      displayMode: props.displayMode,
      throwOnError: true,
      strict: 'ignore',
      trust: false
    });
    const parser = new DOMParser();
    const doc = parser.parseFromString(renderedMarkup, 'text/html');
    const dangerousNodes = doc.body.querySelectorAll('script, iframe, object, embed');
    dangerousNodes.forEach((node) => node.remove());
    host.replaceChildren(...Array.from(doc.body.childNodes));
    renderError.value = '';
  } catch (error) {
    host.replaceChildren();
    renderError.value =
      error instanceof Error ? error.message : '公式语法有误，请检查 LaTeX 表达式';
  }
};

onMounted(() => {
  renderFormulaToHost();
});

watch(
  () => [props.formula, props.displayMode],
  () => {
    renderFormulaToHost();
  }
);
</script>

<template>
  <div v-if="props.displayMode" class="md_math_render_wrap">
    <div v-show="!renderError" ref="hostRef" class="md_math_render_area" />
    <div v-if="renderError" class="md_math_error_text">公式解析失败：{{ renderError }}</div>
  </div>
  <span
    v-else
    class="md_inline_math"
    :class="{ is_math_error: Boolean(renderError) }"
    :title="renderError || props.formula"
  >
    <span v-show="!renderError" ref="hostRef" />
    <span v-if="renderError">${{ props.formula }}$</span>
  </span>
</template>
