<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import mermaid from 'mermaid';
import { BUILTIN_THEME_MAP } from '../core/themeRegistry';
import { useAppStore } from '../stores/useAppStore';

/**
 * 流程图渲染组件输入属性
 */
interface MermaidDiagramViewProps {
  /** 图表源码文本 */
  code: string;
}

/**
 * 接收图表源码参数
 */
const props = defineProps<MermaidDiagramViewProps>();

/**
 * 当前界面主题状态（用于同步图表浅色/深色风格）
 */
const { themeMode, baseThemeBeforeCustom } = useAppStore();

/**
 * SVG 图表安全挂载容器引用
 */
const svgHostRef = ref<HTMLDivElement | null>(null);

/**
 * 渲染加载状态
 */
const isRendering = ref<boolean>(false);

/**
 * 图表语法错误提示信息
 */
const renderError = ref<string>('');

/**
 * 模块级自增渲染 ID，防止多图表并发渲染冲突
 */
let diagramRenderSequence = 0;

/**
 * 递增版本号防止旧异步结果覆盖最新渲染
 */
let activeRenderToken = 0;

/**
 * 清理 SVG 文档中的危险节点与事件处理器属性
 * @param svgRoot 待净化的 SVG 根元素
 */
const sanitizeSvgElement = (svgRoot: Element): void => {
  const blockedNodes = svgRoot.querySelectorAll('script, iframe, object, embed');
  blockedNodes.forEach((node) => node.remove());

  const allElements = [svgRoot, ...Array.from(svgRoot.querySelectorAll('*'))];
  for (const el of allElements) {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const val = attr.value.trim().toLowerCase();
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name);
      } else if (
        (name === 'href' || name === 'xlink:href') &&
        (val.startsWith('javascript:') || val.startsWith('data:text/html'))
      ) {
        el.removeAttribute(attr.name);
      }
    }
  }
};

/**
 * 异步渲染 Mermaid 图表并安全挂载至容器
 */
const renderDiagram = async (): Promise<void> => {
  const host = svgHostRef.value;
  if (!host) {
    return;
  }

  const trimmed = props.code.trim();
  if (!trimmed) {
    host.replaceChildren();
    renderError.value = '';
    isRendering.value = false;
    return;
  }

  const currentToken = ++activeRenderToken;
  const effectiveBase =
    themeMode.value === 'custom' ? baseThemeBeforeCustom.value : themeMode.value;
  const mVars = BUILTIN_THEME_MAP[effectiveBase].mermaid;

  isRendering.value = true;
  renderError.value = '';

  try {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: 'base',
      flowchart: {
        padding: 16,
        nodeSpacing: 36,
        rankSpacing: 46
      },
      themeVariables: {
        background: mVars.background,
        primaryColor: mVars.primaryColor,
        primaryTextColor: mVars.primaryTextColor,
        primaryBorderColor: mVars.primaryBorderColor,
        lineColor: mVars.lineColor,
        secondaryColor: mVars.secondaryColor,
        tertiaryColor: mVars.tertiaryColor,
        nodeBorder: mVars.primaryBorderColor,
        clusterBkg: mVars.clusterBkg,
        clusterBorder: mVars.clusterBorder,
        edgeLabelBackground: mVars.edgeLabelBackground
      },
      fontFamily:
        "'PingFang SC', 'Microsoft YaHei UI', 'Segoe UI', -apple-system, sans-serif"
    });

    diagramRenderSequence += 1;
    const renderId = `mf_diagram_${diagramRenderSequence}_${Date.now()}`;
    const result = await mermaid.render(renderId, trimmed);

    if (currentToken !== activeRenderToken || !svgHostRef.value) {
      return;
    }

    const parser = new DOMParser();
    const parsedDoc = parser.parseFromString(result.svg, 'image/svg+xml');
    const svgEl = parsedDoc.documentElement;
    if (!svgEl || svgEl.tagName.toLowerCase() !== 'svg') {
      throw new Error('未能生成有效的 SVG 图表节点');
    }

    sanitizeSvgElement(svgEl);
    svgHostRef.value.replaceChildren(svgEl);
    renderError.value = '';
  } catch (error) {
    if (currentToken !== activeRenderToken) {
      return;
    }
    svgHostRef.value?.replaceChildren();
    renderError.value =
      error instanceof Error ? error.message : '图表语法有误，请检查定义内容';
  } finally {
    if (currentToken === activeRenderToken) {
      isRendering.value = false;
    }
  }
};

onMounted(() => {
  void renderDiagram();
});

watch(
  () => [props.code, themeMode.value, baseThemeBeforeCustom.value],
  () => {
    void renderDiagram();
  }
);
</script>

<template>
  <div class="md_mermaid_body">
    <div v-if="isRendering" class="md_mermaid_loading">正在渲染图表...</div>
    <div v-show="!renderError && !isRendering" ref="svgHostRef" class="md_mermaid_svg_wrap" />
    <div v-if="renderError" class="md_mermaid_error_box">图表解析失败：{{ renderError }}</div>
  </div>
</template>
