import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';
import electron from 'vite-plugin-electron';
import { purgeCSSPlugin } from '@fullhuman/postcss-purgecss';

/** 是否处于 Vitest 测试运行环境 */
const isVitestEnv = Boolean(process.env.VITEST);

/**
 * 创建打包阶段使用的 PurgeCSS 插件实例，用于清理未使用的冗余样式
 * @returns PostCSS PurgeCSS 插件配置对象
 */
const createPurgeCssPlugin = () =>
  purgeCSSPlugin({
    content: ['./index.html', './src/**/*.vue', './src/**/*.ts'],
    defaultExtractor: (content: string): string[] =>
      content.match(/[A-Za-z0-9_-]+/g) ?? [],
    variables: false,
    safelist: {
      standard: [
        'html',
        'body',
        'page',
        'scroll',
        'theme_paper',
        'theme_ink',
        'theme_custom',
        'platform_win32',
        'platform_darwin',
        'platform_linux',
        'mode_wysiwyg',
        'mode_source',
        'is_collapsed',
        'is_dirty',
        'is_active',
        'is_active_block',
        'is_focus_mode',
        'is_typewriter_mode',
        'is_drag_over',
        'search_match_mark',
        'is_current_match',
        'is_spinning',
        'no_drag_control'
      ],
      deep: [
        /^md_/,
        /^hl_/,
        /^katex/,
        /^search_/,
        /^slash_menu_/,
        /^table_picker_/,
        /^inline_/,
        /^swatch_/,
        /^doc_tab/,
        /^empty_doc_/,
        /^typo_/,
        /^workspace_/,
        /^outline_level_/,
        /^theme_/,
        /^update_/,
        /^status_update/,
        /^is_/,
        /^platform_/,
        /^mode_/,
        /^data-v-/
      ]
    }
  });

/**
 * Vite 与 Vitest 共享构建及开发服务配置工厂
 */
export default defineConfig(({ command }) => {
  const isBuildCommand = command === 'build';

  return {
    base: './',
    plugins: [
      vue(),
      ...(isVitestEnv
        ? []
        : electron([
            {
              entry: 'electron/main.ts',
              onstart: (args) => {
                void args.startup();
              },
              vite: {
                build: {
                  outDir: 'dist-electron'
                }
              }
            },
            {
              onstart: (args) => {
                args.reload();
              },
              vite: {
                build: {
                  outDir: 'dist-electron',
                  lib: {
                    entry: 'electron/preload.ts',
                    formats: ['cjs'],
                    fileName: () => 'preload.cjs'
                  }
                }
              }
            }
          ]))
    ],
    css: {
      postcss: {
        plugins: isBuildCommand ? [createPurgeCssPlugin()] : []
      }
    },
    test: {
      environment: 'node',
      include: ['tests/**/*.spec.ts']
    }
  };
});
