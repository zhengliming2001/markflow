<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import {
  Code2,
  Copy,
  Download,
  Eye,
  Minus,
  Moon,
  Palette,
  PanelLeft,
  Plus,
  Square,
  Sun,
  X
} from 'lucide-vue-next';
import { useAppStore } from '../stores/useAppStore';
import {
  BUILTIN_THEME_LIST,
  BUILTIN_THEME_MAP
} from '../core/themeRegistry';
import type { InsertCommandId } from '../core/insertTemplates';
import type { BuiltinThemeId, EditorMode } from '../types/markflow';
import slashCommandMenu from './slashCommandMenu.vue';

/**
 * 标题栏对外派发快捷插入命令事件
 */
const emit = defineEmits<{
  /** 从标题栏快捷插入浮层选择命令 */
  (eventName: 'insertCommand', commandId: InsertCommandId, tableRows?: number, tableCols?: number): void;
}>();

/**
 * 插入按钮与浮层锚点 DOM 引用（用于点击外部自动关闭）
 */
const insertAnchorRef = ref<HTMLDivElement | null>(null);

/**
 * 主题按钮与浮层锚点 DOM 引用（用于点击外部自动关闭）
 */
const themeAnchorRef = ref<HTMLDivElement | null>(null);

/**
 * 排版偏好按钮与浮层锚点 DOM 引用
 */
const typoAnchorRef = ref<HTMLDivElement | null>(null);

/**
 * 全局应用状态与标题栏控制动作
 */
const {
  editorMode,
  themeMode,
  baseThemeBeforeCustom,
  customThemeFileName,
  isSidebarCollapsed,
  activePopover,
  isMaximized,
  typographyPrefs,
  toggleSidebar,
  toggleEditorMode,
  setBuiltinThemeMode,
  setActivePopover,
  updateTypographyPrefs,
  resetTypographyPrefs,
  importCustomTheme
} = useAppStore();

/**
 * 产品图标访问地址（兼容开发模式与离线 file:// 打包路径）
 */
const markflowIconUrl = `${import.meta.env.BASE_URL}markflow_icon.svg`;

/**
 * 标题栏“+ 插入”下拉面板是否展开（受全局浮层互斥状态控制）
 */
const isInsertMenuOpen = computed<boolean>(() => activePopover.value === 'insert');

/**
 * 标题栏主题选择浮层是否展开（受全局浮层互斥状态控制）
 */
const isThemePickerOpen = computed<boolean>(() => activePopover.value === 'theme');

/**
 * 标题栏排版偏好浮层是否展开（受全局浮层互斥状态控制）
 */
const isTypoPopoverOpen = computed<boolean>(() => activePopover.value === 'typo');

/**
 * 计算当前生效的基础视觉主题标识（6 套内置主题之一）
 */
const effectiveBaseTheme = computed<BuiltinThemeId>(() =>
  themeMode.value === 'custom' ? baseThemeBeforeCustom.value : themeMode.value
);

/**
 * 当前生效主题的完整元数据
 */
const currentThemeMeta = computed(() => BUILTIN_THEME_MAP[effectiveBaseTheme.value]);

/**
 * 浅色组内置主题列表
 */
const lightThemes = computed(() =>
  BUILTIN_THEME_LIST.filter((item) => item.polarity === 'light')
);

/**
 * 深色组内置主题列表
 */
const darkThemes = computed(() =>
  BUILTIN_THEME_LIST.filter((item) => item.polarity === 'dark')
);

/**
 * 标题栏主题按钮展示文案
 */
const themeButtonLabel = computed<string>(() => {
  if (themeMode.value === 'custom') {
    return '自定义';
  }
  return currentThemeMeta.value.nameZh;
});

/**
 * 主题切换按钮悬停提示文案
 */
const themeToggleTitle = computed<string>(() => '切换界面主题（7 套内置 + 自定义 CSS）');

/**
 * 侧边栏折叠按钮悬停提示文案
 */
const sidebarToggleTitle = computed<string>(() =>
  isSidebarCollapsed.value ? '展开左侧边栏' : '折叠左侧边栏'
);

/**
 * 切换实时预览与源码模式
 * @param targetMode 目标编辑视图模式
 */
const switchEditorMode = (targetMode: EditorMode): void => {
  if (editorMode.value !== targetMode) {
    toggleEditorMode();
  }
};

/**
 * 调用主进程桥接最小化当前窗口
 */
const handleMinimizeWindow = (): void => {
  void window.markflowApi?.minimizeWindow();
};

/**
 * 调用主进程桥接切换窗口最大化/还原状态
 */
const handleToggleMaximizeWindow = (): void => {
  void window.markflowApi?.toggleMaximizeWindow();
};

/**
 * 调用主进程桥接请求关闭窗口（主进程将联动未保存确认）
 */
const handleCloseWindow = (): void => {
  void window.markflowApi?.closeWindow();
};

/**
 * 弹出原生导出菜单（导出为独立 HTML 或 PDF）
 */
const handlePopupExportMenu = (): void => {
  setActivePopover('none');
  void window.markflowApi?.popupExportMenu();
};

/**
 * 切换标题栏快捷插入菜单展开状态
 */
const toggleInsertMenu = (): void => {
  setActivePopover(activePopover.value === 'insert' ? 'none' : 'insert');
};

/**
 * 切换标题栏主题选择浮层展开状态
 */
const toggleThemePicker = (): void => {
  setActivePopover(activePopover.value === 'theme' ? 'none' : 'theme');
};

/**
 * 切换标题栏排版偏好设置浮层展开状态
 */
const toggleTypoPopover = (): void => {
  setActivePopover(activePopover.value === 'typo' ? 'none' : 'typo');
};

/**
 * 选择指定内置主题并关闭浮层
 * @param id 目标内置主题 ID
 */
const handleSelectBuiltinTheme = (id: BuiltinThemeId): void => {
  setActivePopover('none');
  void setBuiltinThemeMode(id);
};

/**
 * 导入自定义 CSS 主题并关闭浮层
 */
const handleImportCustomThemeClick = (): void => {
  setActivePopover('none');
  void importCustomTheme();
};

/**
 * 处理插入菜单选中事件并通知主编辑区
 * @param commandId 选中命令标识
 * @param tableRows 可选表格数据行数
 * @param tableCols 可选表格列数
 */
const handleSelectInsertCommand = (
  commandId: InsertCommandId,
  tableRows?: number,
  tableCols?: number
): void => {
  setActivePopover('none');
  emit('insertCommand', commandId, tableRows, tableCols);
};

/**
 * 点击标题栏插入区域外部时自动收起浮层
 * @param event 全局鼠标按下事件
 */
const handleOutsidePointerDown = (event: MouseEvent): void => {
  const targetNode = event.target as Node;
  if (isInsertMenuOpen.value && insertAnchorRef.value && !insertAnchorRef.value.contains(targetNode)) {
    setActivePopover('none');
  }
  if (isThemePickerOpen.value && themeAnchorRef.value && !themeAnchorRef.value.contains(targetNode)) {
    setActivePopover('none');
  }
  if (isTypoPopoverOpen.value && typoAnchorRef.value && !typoAnchorRef.value.contains(targetNode)) {
    setActivePopover('none');
  }
};

onMounted(() => {
  window.addEventListener('mousedown', handleOutsidePointerDown);
});

onBeforeUnmount(() => {
  window.removeEventListener('mousedown', handleOutsidePointerDown);
});
</script>

<template>
  <header class="titlebar_wrap_container">
    <div class="titlebar_drag_region">
      <div class="titlebar_left_group">
        <button
          type="button"
          class="titlebar_icon_btn no_drag_control"
          :class="{ is_active: !isSidebarCollapsed }"
          :title="sidebarToggleTitle"
          @click="toggleSidebar"
        >
          <PanelLeft :size="15" />
        </button>
      </div>

      <div class="titlebar_center_group">
        <div class="titlebar_brand_badge" aria-label="Markflow">
          <img
            :src="markflowIconUrl"
            alt="Markflow"
            class="titlebar_brand_icon_img"
          />
          <span class="titlebar_brand_name">Markflow</span>
        </div>
      </div>

      <div class="titlebar_right_group">
        <div class="titlebar_mode_switch no_drag_control">
          <button
            type="button"
            class="titlebar_mode_btn"
            :class="{ is_active: editorMode === 'wysiwyg' }"
            title="实时预览模式"
            @click="switchEditorMode('wysiwyg')"
          >
            <Eye :size="13" />
            <span class="titlebar_btn_label">实时预览</span>
          </button>
          <button
            type="button"
            class="titlebar_mode_btn"
            :class="{ is_active: editorMode === 'source' }"
            title="源码模式"
            @click="switchEditorMode('source')"
          >
            <Code2 :size="13" />
            <span class="titlebar_btn_label">源码</span>
          </button>
        </div>

        <div class="titlebar_theme_group no_drag_control">
          <div ref="typoAnchorRef" class="typo_picker_anchor">
            <button
              type="button"
              class="titlebar_icon_btn"
              :class="{ is_active: isTypoPopoverOpen }"
              title="排版偏好（字号 / 行高 / 页宽 / 字体）"
              @click="toggleTypoPopover"
            >
              <span class="typo_trigger_glyph">Aa</span>
            </button>

            <div v-if="isTypoPopoverOpen" class="typo_popover_panel" @click.stop>
              <div class="typo_row">
                <span class="typo_row_label">字号</span>
                <div class="typo_seg_group">
                  <button
                    type="button"
                    class="typo_seg_btn"
                    :class="{ is_active: typographyPrefs.fontSize === 'sm' }"
                    @click="updateTypographyPrefs({ fontSize: 'sm' })"
                  >小</button>
                  <button
                    type="button"
                    class="typo_seg_btn"
                    :class="{ is_active: typographyPrefs.fontSize === 'md' }"
                    @click="updateTypographyPrefs({ fontSize: 'md' })"
                  >中</button>
                  <button
                    type="button"
                    class="typo_seg_btn"
                    :class="{ is_active: typographyPrefs.fontSize === 'lg' }"
                    @click="updateTypographyPrefs({ fontSize: 'lg' })"
                  >大</button>
                  <button
                    type="button"
                    class="typo_seg_btn"
                    :class="{ is_active: typographyPrefs.fontSize === 'xl' }"
                    @click="updateTypographyPrefs({ fontSize: 'xl' })"
                  >特大</button>
                </div>
              </div>

              <div class="typo_row">
                <span class="typo_row_label">行高</span>
                <div class="typo_seg_group">
                  <button
                    type="button"
                    class="typo_seg_btn"
                    :class="{ is_active: typographyPrefs.lineHeight === 'tight' }"
                    @click="updateTypographyPrefs({ lineHeight: 'tight' })"
                  >紧凑</button>
                  <button
                    type="button"
                    class="typo_seg_btn"
                    :class="{ is_active: typographyPrefs.lineHeight === 'normal' }"
                    @click="updateTypographyPrefs({ lineHeight: 'normal' })"
                  >标准</button>
                  <button
                    type="button"
                    class="typo_seg_btn"
                    :class="{ is_active: typographyPrefs.lineHeight === 'loose' }"
                    @click="updateTypographyPrefs({ lineHeight: 'loose' })"
                  >宽松</button>
                </div>
              </div>

              <div class="typo_row">
                <span class="typo_row_label">页宽</span>
                <div class="typo_seg_group">
                  <button
                    type="button"
                    class="typo_seg_btn"
                    :class="{ is_active: typographyPrefs.paperWidth === 'narrow' }"
                    @click="updateTypographyPrefs({ paperWidth: 'narrow' })"
                  >窄版</button>
                  <button
                    type="button"
                    class="typo_seg_btn"
                    :class="{ is_active: typographyPrefs.paperWidth === 'normal' }"
                    @click="updateTypographyPrefs({ paperWidth: 'normal' })"
                  >标准</button>
                  <button
                    type="button"
                    class="typo_seg_btn"
                    :class="{ is_active: typographyPrefs.paperWidth === 'wide' }"
                    @click="updateTypographyPrefs({ paperWidth: 'wide' })"
                  >宽版</button>
                  <button
                    type="button"
                    class="typo_seg_btn"
                    :class="{ is_active: typographyPrefs.paperWidth === 'full' }"
                    @click="updateTypographyPrefs({ paperWidth: 'full' })"
                  >铺满</button>
                </div>
              </div>

              <div class="typo_row">
                <span class="typo_row_label">字体</span>
                <div class="typo_seg_group">
                  <button
                    type="button"
                    class="typo_seg_btn"
                    :class="{ is_active: typographyPrefs.fontFamily === 'sans' }"
                    @click="updateTypographyPrefs({ fontFamily: 'sans' })"
                  >无衬线</button>
                  <button
                    type="button"
                    class="typo_seg_btn"
                    :class="{ is_active: typographyPrefs.fontFamily === 'serif' }"
                    @click="updateTypographyPrefs({ fontFamily: 'serif' })"
                  >衬线书卷</button>
                </div>
              </div>

              <div class="typo_footer">
                <button
                  type="button"
                  class="typo_reset_btn"
                  @click="resetTypographyPrefs"
                >恢复默认排版</button>
              </div>
            </div>
          </div>

          <div ref="insertAnchorRef" class="titlebar_insert_anchor">
            <button
              type="button"
              class="titlebar_icon_btn"
              :class="{ is_active: isInsertMenuOpen }"
              title="快捷插入表格、公式、流程图与常用块"
              @click="toggleInsertMenu"
            >
              <Plus :size="14" />
              <span class="titlebar_btn_label">插入</span>
            </button>
            <slashCommandMenu
              v-if="isInsertMenuOpen"
              variant="toolbar"
              @select="handleSelectInsertCommand"
              @close="setActivePopover('none')"
            />
          </div>
          <button
            type="button"
            class="titlebar_icon_btn"
            title="导出文档（HTML / PDF）"
            @click="handlePopupExportMenu"
          >
            <Download :size="14" />
            <span class="titlebar_btn_label">导出</span>
          </button>
          <div ref="themeAnchorRef" class="theme_picker_anchor">
            <button
              type="button"
              class="titlebar_icon_btn"
              :class="{ is_active: isThemePickerOpen || themeMode === 'custom' }"
              :title="themeToggleTitle"
              @click="toggleThemePicker"
            >
              <Sun v-if="currentThemeMeta.polarity === 'light'" :size="14" />
              <Moon v-else :size="14" />
              <span class="titlebar_btn_label">{{ themeButtonLabel }}</span>
            </button>

            <div v-if="isThemePickerOpen" class="theme_picker_popover" @click.stop>
              <div class="theme_picker_group_title">浅色主题</div>
              <div class="theme_picker_grid is_light_grid">
                <button
                  v-for="item in lightThemes"
                  :key="item.id"
                  type="button"
                  class="theme_picker_card"
                  :class="{ is_active: themeMode === item.id }"
                  :title="item.description"
                  @click="handleSelectBuiltinTheme(item.id)"
                >
                  <span class="theme_swatch_preview" :class="`swatch_${item.id}`">
                    <span class="theme_swatch_dot" />
                  </span>
                  <span class="theme_card_meta">
                    <span class="theme_card_name">{{ item.nameZh }}</span>
                    <span class="theme_card_en">{{ item.label }}</span>
                  </span>
                </button>
              </div>

              <div class="theme_picker_group_title">深色主题</div>
              <div class="theme_picker_grid">
                <button
                  v-for="item in darkThemes"
                  :key="item.id"
                  type="button"
                  class="theme_picker_card"
                  :class="{ is_active: themeMode === item.id }"
                  :title="item.description"
                  @click="handleSelectBuiltinTheme(item.id)"
                >
                  <span class="theme_swatch_preview" :class="`swatch_${item.id}`">
                    <span class="theme_swatch_dot" />
                  </span>
                  <span class="theme_card_meta">
                    <span class="theme_card_name">{{ item.nameZh }}</span>
                    <span class="theme_card_en">{{ item.label }}</span>
                  </span>
                </button>
              </div>

              <div class="theme_picker_footer">
                <button
                  type="button"
                  class="theme_import_btn"
                  @click="handleImportCustomThemeClick"
                >
                  <Palette :size="13" />
                  <span>导入自定义 CSS 主题</span>
                </button>
              </div>
            </div>
          </div>
          <span
            v-if="themeMode === 'custom' && customThemeFileName"
            class="titlebar_theme_tag"
            :title="customThemeFileName"
          >
            {{ customThemeFileName }}
          </span>
        </div>

        <div class="titlebar_win_controls no_drag_control">
          <button
            type="button"
            class="titlebar_win_btn"
            title="最小化"
            @click="handleMinimizeWindow"
          >
            <Minus :size="14" />
          </button>
          <button
            type="button"
            class="titlebar_win_btn"
            :title="isMaximized ? '向下还原' : '最大化'"
            @click="handleToggleMaximizeWindow"
          >
            <Copy v-if="isMaximized" :size="12" />
            <Square v-else :size="12" />
          </button>
          <button
            type="button"
            class="titlebar_win_btn is_close_btn"
            title="关闭"
            @click="handleCloseWindow"
          >
            <X :size="14" />
          </button>
        </div>
      </div>
    </div>
  </header>
</template>
