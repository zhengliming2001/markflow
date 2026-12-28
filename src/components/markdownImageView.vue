<script setup lang="ts">
import { ref, watch } from 'vue';
import { useAppStore } from '../stores/useAppStore';

/**
 * Markdown 图片展示组件输入属性
 */
interface MarkdownImageViewProps {
  /** 原始图片地址（支持外链或本地相对路径） */
  src: string;
  /** 图片替代说明文本 */
  alt?: string;
  /** 图片可选标题 */
  title?: string;
}

/**
 * 接收图片属性
 */
const props = withDefaults(defineProps<MarkdownImageViewProps>(), {
  alt: '',
  title: undefined
});

/**
 * 当前文档与工作区路径（用于解析相对图片路径）
 */
const { currentFilePath, rootFolderPath } = useAppStore();

/**
 * 解析后的安全可渲染图片 URL
 */
const resolvedSrc = ref<string>('');

/**
 * 加载失败标识
 */
const loadFailed = ref<boolean>(false);

/**
 * 判断地址是否为外部网络图片协议
 * @param rawUrl 原始地址
 * @returns 是否为 http 或 https
 */
const isExternalHttpUrl = (rawUrl: string): boolean => {
  const lower = rawUrl.trim().toLowerCase();
  return lower.startsWith('http://') || lower.startsWith('https://');
};

/**
 * 判断地址是否为安全的内联图片 Data URL
 * @param rawUrl 原始地址
 * @returns 是否为安全 image Data URL
 */
const isSafeDataImageUrl = (rawUrl: string): boolean =>
  /^data:image\/(png|jpeg|jpg|gif|webp|bmp);base64,/i.test(rawUrl.trim());

/**
 * 判断地址是否包含危险脚本协议
 * @param rawUrl 原始地址
 * @returns 是否属于应拦截协议
 */
const isBlockedScheme = (rawUrl: string): boolean => {
  const clean = rawUrl.replace(/[\u0000-\u001F\s]+/g, '').toLowerCase();
  return (
    clean.startsWith('javascript:') ||
    clean.startsWith('vbscript:') ||
    (clean.startsWith('data:') && !isSafeDataImageUrl(rawUrl))
  );
};

/**
 * 解析图片地址：外链直接使用，本地路径通过主进程安全读取为 Data URL
 */
const resolveImageSource = async (): Promise<void> => {
  const raw = props.src.trim();
  loadFailed.value = false;

  if (!raw || isBlockedScheme(raw)) {
    resolvedSrc.value = '';
    loadFailed.value = true;
    return;
  }

  if (isExternalHttpUrl(raw) || isSafeDataImageUrl(raw)) {
    resolvedSrc.value = raw;
    return;
  }

  if (!window.markflowApi?.readAssetDataUrl) {
    resolvedSrc.value = raw;
    return;
  }

  const dataUrl = await window.markflowApi.readAssetDataUrl({
    currentFilePath: currentFilePath.value,
    rootFolderPath: rootFolderPath.value,
    assetPath: raw
  });

  if (dataUrl) {
    resolvedSrc.value = dataUrl;
  } else {
    resolvedSrc.value = '';
    loadFailed.value = true;
  }
};

watch(
  () => [props.src, currentFilePath.value, rootFolderPath.value],
  () => {
    void resolveImageSource();
  },
  { immediate: true }
);
</script>

<template>
  <span class="md_image_figure">
    <img
      v-if="resolvedSrc && !loadFailed"
      class="md_inline_image"
      :src="resolvedSrc"
      :alt="props.alt"
      :title="props.title"
      @error="loadFailed = true"
    />
    <span v-else class="md_image_placeholder">
      图片无法加载：{{ props.alt || props.src }}
    </span>
    <span v-if="props.alt" class="md_image_caption">{{ props.alt }}</span>
  </span>
</template>
