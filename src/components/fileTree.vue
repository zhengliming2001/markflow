<script setup lang="ts">
import {
  computed,
  inject,
  nextTick,
  provide,
  ref,
  watch,
  type InjectionKey,
  type Ref
} from 'vue';
import {
  ChevronRight,
  FilePlus,
  FileText,
  Folder,
  FolderPlus,
  RefreshCw
} from 'lucide-vue-next';
import { useAppStore } from '../stores/useAppStore';
import type { FileTreeNode } from '../types/markflow';
import fileTreeRecursive from './fileTree.vue';

/**
 * 递归文件树组件输入属性
 */
interface FileTreeProps {
  /** 嵌套层级传入的子节点列表（根节点可省略） */
  nodes?: FileTreeNode[];
  /** 是否为递归嵌套渲染的子目录列表 */
  isNested?: boolean;
}

/**
 * 在根文件树与递归子树之间共享已展开目录集合的注入键
 */
const EXPANDED_DIRS_KEY: InjectionKey<Ref<Set<string>>> = Symbol('expandedDirs');

/**
 * 接收可选递归子节点属性
 */
const props = withDefaults(defineProps<FileTreeProps>(), {
  nodes: undefined,
  isNested: false
});

/**
 * 全局工作区目录树、当前打开文件与内联命名状态
 */
const {
  rootFolderPath,
  recentFolders,
  fileTree,
  currentFilePath,
  editingNodeState,
  openFileByPath,
  openFolderByPath,
  refreshFileTree,
  startInlineEdit,
  cancelInlineEdit,
  commitInlineEdit
} = useAppStore();

/**
 * 提取路径末尾文件夹名称用于最近列表展示
 * @param targetPath 文件夹完整路径
 * @returns 末尾名称
 */
const getFolderBaseName = (targetPath: string): string => {
  const clean = targetPath.replace(/[\\/]+$/, '');
  const idx = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'));
  return idx >= 0 ? clean.slice(idx + 1) : clean;
};

/**
 * 当前树级联使用的目录展开路径集合
 */
const localExpandedPaths = ref<Set<string>>(new Set());

/**
 * 注入或提供共享的展开目录集合
 */
const expandedPaths: Ref<Set<string>> = props.isNested
  ? inject(EXPANDED_DIRS_KEY, localExpandedPaths)
  : localExpandedPaths;

if (!props.isNested) {
  provide(EXPANDED_DIRS_KEY, expandedPaths);
}

/**
 * 内联命名输入框 DOM 引用
 */
const inlineInputRef = ref<HTMLInputElement | null>(null);

/**
 * 防止 Enter 提交与 Blur 失焦重复触发的互斥标记
 */
let isCommittingInline = false;

/**
 * 当前层级需要渲染的节点集合
 */
const renderedNodes = computed<FileTreeNode[]>(() =>
  props.isNested ? (props.nodes ?? []) : fileTree.value
);

/**
 * 当前工作区根目录显示名称
 */
const rootFolderName = computed<string>(() => {
  if (!rootFolderPath.value) {
    return '';
  }
  const normalized = rootFolderPath.value.replace(/[\\/]+$/, '');
  const lastSlash = Math.max(normalized.lastIndexOf('/'), normalized.lastIndexOf('\\'));
  return lastSlash >= 0 ? normalized.slice(lastSlash + 1) : normalized;
});

/**
 * 判断根目录级是否正在显示内联新建输入行
 */
const isCreatingInRoot = computed<boolean>(() => {
  if (props.isNested || !rootFolderPath.value || !editingNodeState.value) {
    return false;
  }
  const edit = editingNodeState.value;
  return (
    (edit.mode === 'createFile' || edit.mode === 'createFolder') &&
    edit.parentDirPath === rootFolderPath.value
  );
});

/**
 * 判断指定目录节点当前是否处于展开状态
 * @param dirPath 目录绝对路径
 * @returns 是否已展开
 */
const isDirectoryExpanded = (dirPath: string): boolean =>
  expandedPaths.value.has(dirPath);

/**
 * 判断指定节点是否正在进行内联重命名
 * @param nodePath 节点绝对路径
 * @returns 是否正在重命名该节点
 */
const isRenamingNode = (nodePath: string): boolean =>
  Boolean(
    editingNodeState.value &&
      editingNodeState.value.mode === 'rename' &&
      editingNodeState.value.targetPath === nodePath
  );

/**
 * 判断指定目录节点下是否正在显示内联新建输入行
 * @param dirPath 目录绝对路径
 * @returns 是否在该目录下创建子项
 */
const isCreatingInsideDir = (dirPath: string): boolean =>
  Boolean(
    editingNodeState.value &&
      (editingNodeState.value.mode === 'createFile' ||
        editingNodeState.value.mode === 'createFolder') &&
      editingNodeState.value.parentDirPath === dirPath
  );

/**
 * 切换目录展开/折叠状态
 * @param dirPath 目录绝对路径
 */
const toggleDirectoryExpand = (dirPath: string): void => {
  const nextSet = new Set(expandedPaths.value);
  if (nextSet.has(dirPath)) {
    nextSet.delete(dirPath);
  } else {
    nextSet.add(dirPath);
  }
  expandedPaths.value = nextSet;
};

/**
 * 点击树节点：目录切换展开状态，Markdown 文件切换打开
 * @param node 目标文件树节点
 */
const handleNodeClick = (node: FileTreeNode): void => {
  if (node.isDirectory) {
    toggleDirectoryExpand(node.path);
    return;
  }
  void openFileByPath(node.path);
};

/**
 * 右键树节点弹出原生 Electron 文件树上下文菜单
 * @param node 目标文件树节点
 */
const handleNodeContextMenu = (node: FileTreeNode): void => {
  void window.markflowApi?.popupContextMenu({
    target: 'fileTree',
    filePath: node.path,
    isDirectory: node.isDirectory
  });
};

/**
 * 在根目录启动内联新建 Markdown 文件
 */
const handleRootCreateFile = (): void => {
  if (!rootFolderPath.value) {
    return;
  }
  startInlineEdit({
    mode: 'createFile',
    parentDirPath: rootFolderPath.value,
    draftName: '新建文档.md'
  });
};

/**
 * 在根目录启动内联新建文件夹
 */
const handleRootCreateFolder = (): void => {
  if (!rootFolderPath.value) {
    return;
  }
  startInlineEdit({
    mode: 'createFolder',
    parentDirPath: rootFolderPath.value,
    draftName: '新建文件夹'
  });
};

/**
 * 同步更新内联输入框草稿名称
 * @param event 原生输入事件
 */
const handleInlineDraftInput = (event: Event): void => {
  if (!editingNodeState.value) {
    return;
  }
  const target = event.target as HTMLInputElement;
  editingNodeState.value.draftName = target.value;
};

/**
 * 提交内联新建或重命名操作
 */
const handleCommitInline = async (): Promise<void> => {
  if (isCommittingInline) {
    return;
  }
  isCommittingInline = true;
  try {
    await commitInlineEdit();
  } finally {
    isCommittingInline = false;
  }
};

/**
 * 取消内联编辑操作
 */
const handleCancelInline = (): void => {
  if (isCommittingInline) {
    return;
  }
  cancelInlineEdit();
};

/**
 * 输入框失焦时提交有效名称或取消空输入
 */
const handleBlurInline = (): void => {
  if (isCommittingInline || !editingNodeState.value) {
    return;
  }
  if (editingNodeState.value.draftName.trim().length === 0) {
    cancelInlineEdit();
    return;
  }
  void handleCommitInline();
};

/**
 * 聚焦并智能选中内联输入框文件名主体部分
 */
const focusInlineInput = async (): Promise<void> => {
  await nextTick();
  const inputEl = inlineInputRef.value;
  if (!inputEl) {
    return;
  }
  inputEl.focus();
  const val = inputEl.value;
  const dotIndex = val.lastIndexOf('.');
  if (dotIndex > 0) {
    inputEl.setSelectionRange(0, dotIndex);
  } else {
    inputEl.select();
  }
};

if (!props.isNested) {
  watch(
    () => rootFolderPath.value,
    () => {
      expandedPaths.value = new Set();
    }
  );
}

watch(
  () => editingNodeState.value,
  (nextState) => {
    if (!nextState) {
      return;
    }
    if (
      (nextState.mode === 'createFile' || nextState.mode === 'createFolder') &&
      nextState.parentDirPath &&
      !expandedPaths.value.has(nextState.parentDirPath)
    ) {
      const nextSet = new Set(expandedPaths.value);
      nextSet.add(nextState.parentDirPath);
      expandedPaths.value = nextSet;
    }
    void focusInlineInput();
  },
  { flush: 'post' }
);
</script>

<template>
  <ul v-if="props.isNested" class="tree_children_list">
    <li
      v-for="node in renderedNodes"
      :key="node.path"
      class="tree_node_item"
    >
      <div v-if="isRenamingNode(node.path)" class="tree_inline_input_row">
        <span class="tree_node_icon">
          <Folder v-if="node.isDirectory" :size="14" />
          <FileText v-else :size="14" />
        </span>
        <input
          ref="inlineInputRef"
          type="text"
          class="tree_inline_input"
          :value="editingNodeState?.draftName ?? ''"
          @input="handleInlineDraftInput"
          @keydown.enter.prevent="handleCommitInline"
          @keydown.esc.prevent="handleCancelInline"
          @blur="handleBlurInline"
        />
      </div>

      <button
        v-else
        type="button"
        class="tree_node_row"
        :class="{
          is_directory: node.isDirectory,
          is_active: !node.isDirectory && currentFilePath === node.path
        }"
        :title="node.path"
        @click="handleNodeClick(node)"
        @contextmenu.prevent="handleNodeContextMenu(node)"
      >
        <span
          v-if="node.isDirectory"
          class="tree_node_chevron"
          :class="{ is_expanded: isDirectoryExpanded(node.path) }"
        >
          <ChevronRight :size="13" />
        </span>
        <span class="tree_node_icon">
          <Folder v-if="node.isDirectory" :size="14" />
          <FileText v-else :size="14" />
        </span>
        <span class="tree_node_label">{{ node.name }}</span>
      </button>

      <template v-if="node.isDirectory && isDirectoryExpanded(node.path)">
        <div
          v-if="isCreatingInsideDir(node.path)"
          class="tree_children_list"
        >
          <div class="tree_inline_input_row">
            <span class="tree_node_icon">
              <Folder v-if="editingNodeState?.mode === 'createFolder'" :size="14" />
              <FileText v-else :size="14" />
            </span>
            <input
              ref="inlineInputRef"
              type="text"
              class="tree_inline_input"
              :value="editingNodeState?.draftName ?? ''"
              @input="handleInlineDraftInput"
              @keydown.enter.prevent="handleCommitInline"
              @keydown.esc.prevent="handleCancelInline"
              @blur="handleBlurInline"
            />
          </div>
        </div>
        <fileTreeRecursive
          v-if="node.children && node.children.length > 0"
          :nodes="node.children"
          :is-nested="true"
        />
      </template>
    </li>
  </ul>

  <div v-else class="tree_panel_container">
    <template v-if="rootFolderPath">
      <div class="tree_root_header">
        <span class="tree_root_title" :title="rootFolderPath">{{ rootFolderName }}</span>
        <div class="tree_root_actions">
          <button
            type="button"
            class="tree_refresh_btn"
            title="新建 Markdown 文件"
            @click="handleRootCreateFile"
          >
            <FilePlus :size="13" />
          </button>
          <button
            type="button"
            class="tree_refresh_btn"
            title="新建文件夹"
            @click="handleRootCreateFolder"
          >
            <FolderPlus :size="13" />
          </button>
          <button
            type="button"
            class="tree_refresh_btn"
            title="刷新目录树"
            @click="refreshFileTree"
          >
            <RefreshCw :size="13" />
          </button>
        </div>
      </div>

      <div v-if="isCreatingInRoot" class="tree_inline_input_row">
        <span class="tree_node_icon">
          <Folder v-if="editingNodeState?.mode === 'createFolder'" :size="14" />
          <FileText v-else :size="14" />
        </span>
        <input
          ref="inlineInputRef"
          type="text"
          class="tree_inline_input"
          :value="editingNodeState?.draftName ?? ''"
          @input="handleInlineDraftInput"
          @keydown.enter.prevent="handleCommitInline"
          @keydown.esc.prevent="handleCancelInline"
          @blur="handleBlurInline"
        />
      </div>

      <ul v-if="renderedNodes.length > 0" class="tree_root_list">
        <li
          v-for="node in renderedNodes"
          :key="node.path"
          class="tree_node_item"
        >
          <div v-if="isRenamingNode(node.path)" class="tree_inline_input_row">
            <span class="tree_node_icon">
              <Folder v-if="node.isDirectory" :size="14" />
              <FileText v-else :size="14" />
            </span>
            <input
              ref="inlineInputRef"
              type="text"
              class="tree_inline_input"
              :value="editingNodeState?.draftName ?? ''"
              @input="handleInlineDraftInput"
              @keydown.enter.prevent="handleCommitInline"
              @keydown.esc.prevent="handleCancelInline"
              @blur="handleBlurInline"
            />
          </div>

          <button
            v-else
            type="button"
            class="tree_node_row"
            :class="{
              is_directory: node.isDirectory,
              is_active: !node.isDirectory && currentFilePath === node.path
            }"
            :title="node.path"
            @click="handleNodeClick(node)"
            @contextmenu.prevent="handleNodeContextMenu(node)"
          >
            <span
              v-if="node.isDirectory"
              class="tree_node_chevron"
              :class="{ is_expanded: isDirectoryExpanded(node.path) }"
            >
              <ChevronRight :size="13" />
            </span>
            <span class="tree_node_icon">
              <Folder v-if="node.isDirectory" :size="14" />
              <FileText v-else :size="14" />
            </span>
            <span class="tree_node_label">{{ node.name }}</span>
          </button>

          <template v-if="node.isDirectory && isDirectoryExpanded(node.path)">
            <div
              v-if="isCreatingInsideDir(node.path)"
              class="tree_children_list"
            >
              <div class="tree_inline_input_row">
                <span class="tree_node_icon">
                  <Folder v-if="editingNodeState?.mode === 'createFolder'" :size="14" />
                  <FileText v-else :size="14" />
                </span>
                <input
                  ref="inlineInputRef"
                  type="text"
                  class="tree_inline_input"
                  :value="editingNodeState?.draftName ?? ''"
                  @input="handleInlineDraftInput"
                  @keydown.enter.prevent="handleCommitInline"
                  @keydown.esc.prevent="handleCancelInline"
                  @blur="handleBlurInline"
                />
              </div>
            </div>
            <fileTreeRecursive
              v-if="node.children && node.children.length > 0"
              :nodes="node.children"
              :is-nested="true"
            />
          </template>
        </li>
      </ul>

      <div v-else-if="!isCreatingInRoot" class="tree_empty_state">
        该文件夹内暂无 Markdown 文档
      </div>
    </template>

    <div v-else class="tree_empty_state">
      <div>尚未打开工作文件夹</div>
      <div>点击下方“打开文件夹”开始浏览</div>

      <div v-if="recentFolders.length > 0" class="tree_recent_section">
        <div class="tree_recent_title">最近打开</div>
        <button
          v-for="folder in recentFolders"
          :key="folder"
          type="button"
          class="tree_recent_item"
          :title="folder"
          @click="openFolderByPath(folder)"
        >
          <Folder :size="13" />
          <span>{{ getFolderBaseName(folder) }}</span>
        </button>
      </div>
    </div>
  </div>
</template>
