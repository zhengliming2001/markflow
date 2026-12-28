import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/** 工作区根目录绝对路径 */
const WORKSPACE_ROOT = process.cwd();

/** 递归收集指定目录下匹配扩展名的文件列表 */
const collectFiles = (
  dirPath: string,
  extensions: string[],
  result: string[] = []
): string[] => {
  if (!fs.existsSync(dirPath)) {
    return result;
  }
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist') {
        continue;
      }
      collectFiles(fullPath, extensions, result);
    } else if (
      entry.isFile() &&
      extensions.some((ext) => entry.name.endsWith(ext))
    ) {
      result.push(fullPath);
    }
  }
  return result;
};

/** 剥离注释与字符串字面量，仅保留可执行代码结构用于静态规则扫描 */
const stripCommentsAndStrings = (code: string): string =>
  code
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/.*$/gm, ' ')
    .replace(/`(?:\\[\s\S]|[^`\\])*`/g, '""')
    .replace(/'(?:\\.|[^'\\])*'/g, '""')
    .replace(/"(?:\\.|[^"\\])*"/g, '""');

/** 从 .vue 单文件组件中提取 <template> 区块内容 */
const extractVueTemplate = (vueSource: string): string => {
  const match = vueSource.match(/<template[^>]*>([\s\S]*?)<\/template>/i);
  return match ? match[1] : '';
};

/** 从 .vue 单文件组件中提取 <script> 区块内容 */
const extractVueScript = (vueSource: string): string => {
  const match = vueSource.match(/<script[^>]*>([\s\S]*?)<\/script>/i);
  return match ? match[1] : '';
};

/** 豁免下划线命名校验的基础类名集合 */
const EXEMPT_CLASS_NAMES = new Set(['page', 'scroll']);

/** 判断类名是否受豁免（page、scroll 或 lucide-vue-next 自带类名） */
const isExemptClassName = (className: string): boolean =>
  EXEMPT_CLASS_NAMES.has(className) ||
  className === 'lucide' ||
  className.startsWith('lucide-');

describe('Markflow 工程规范与 UI 静态契约扫描', () => {
  it('必需的源码目录、核心组件与样式文件均已完整落地', () => {
    const requiredFiles = [
      'src/app.vue',
      'src/main.ts',
      'src/styles/variables.scss',
      'src/styles/base.scss',
      'src/styles/layout.scss',
      'src/styles/markdown.scss',
      'src/components/titleBar.vue',
      'src/components/sideBar.vue',
      'src/components/fileTree.vue',
      'src/components/outlinePanel.vue',
      'src/components/editorWorkspace.vue',
      'src/components/markdownBlockView.vue',
      'src/components/searchBar.vue',
      'src/components/statusBar.vue',
      'vite.config.ts',
      'README.md'
    ];

    const missingFiles = requiredFiles.filter(
      (relPath) => !fs.existsSync(path.resolve(WORKSPACE_ROOT, relPath))
    );
    expect(missingFiles).toEqual([]);
  });

  it('禁止在任何 .vue 组件中使用 <style scoped> 或动态/内联 style 绑定', () => {
    const vueFiles = collectFiles(path.resolve(WORKSPACE_ROOT, 'src'), ['.vue']);
    expect(vueFiles.length).toBeGreaterThan(0);

    for (const filePath of vueFiles) {
      const content = fs.readFileSync(filePath, 'utf-8');
      const template = extractVueTemplate(content);
      const script = stripCommentsAndStrings(extractVueScript(content));

      expect(content, `${filePath} 不得包含 <style scoped>`).not.toMatch(
        /<style\b[^>]*\bscoped\b/i
      );
      expect(template, `${filePath} 不得使用 :style 绑定`).not.toMatch(
        /:style\s*=/i
      );
      expect(template, `${filePath} 不得使用 v-bind:style`).not.toMatch(
        /v-bind:style\s*=/i
      );
      expect(template, `${filePath} 不得使用内联 style= 属性`).not.toMatch(
        /(?<![:@\w-])style\s*=/i
      );
      expect(script, `${filePath} 不得直接操作 element.style`).not.toMatch(
        /\.\s*style\s*\./
      );
    }
  });

  it('禁止在 .ts/.vue 与 Electron/Vite 源码中直接操作 element.style 或使用 window.prompt/alert/confirm', () => {
    const srcFiles = [
      ...collectFiles(path.resolve(WORKSPACE_ROOT, 'src'), ['.ts', '.vue']),
      ...collectFiles(path.resolve(WORKSPACE_ROOT, 'electron'), ['.ts']),
      path.resolve(WORKSPACE_ROOT, 'vite.config.ts')
    ];
    expect(srcFiles.length).toBeGreaterThan(0);

    for (const filePath of srcFiles) {
      const raw = fs.readFileSync(filePath, 'utf-8');
      const scriptContent = filePath.endsWith('.vue')
        ? extractVueScript(raw)
        : raw;
      const stripped = stripCommentsAndStrings(scriptContent);

      expect(stripped, `${filePath} 不得操作 .style.`).not.toMatch(
        /\.\s*style\s*\./
      );
      expect(
        scriptContent,
        `${filePath} 不得使用 setAttribute("style")`
      ).not.toMatch(/\.setAttribute\s*\(\s*['"`]style['"`]/i);
      expect(stripped, `${filePath} 禁用 window.prompt/alert/confirm`).not.toMatch(
        /\bwindow\s*\.\s*(prompt|alert|confirm)\s*\(/
      );
    }
  });

  it('禁止安装或使用 TailwindCSS，且所有源码使用箭头函数（无 function 声明）', () => {
    const packageJson = fs.readFileSync(
      path.resolve(WORKSPACE_ROOT, 'package.json'),
      'utf-8'
    );
    expect(packageJson.toLowerCase()).not.toContain('tailwind');

    const sourceFiles = [
      ...collectFiles(path.resolve(WORKSPACE_ROOT, 'src'), [
        '.ts',
        '.vue',
        '.scss'
      ]),
      ...collectFiles(path.resolve(WORKSPACE_ROOT, 'electron'), ['.ts']),
      path.resolve(WORKSPACE_ROOT, 'vite.config.ts')
    ];
    expect(sourceFiles.length).toBeGreaterThan(0);

    for (const filePath of sourceFiles) {
      const raw = fs.readFileSync(filePath, 'utf-8');
      expect(raw.toLowerCase(), `${filePath} 不得包含 tailwind`).not.toContain(
        'tailwind'
      );

      if (filePath.endsWith('.ts') || filePath.endsWith('.vue')) {
        const scriptContent = filePath.endsWith('.vue')
          ? extractVueScript(raw)
          : raw;
        const stripped = stripCommentsAndStrings(scriptContent);
        expect(
          stripped,
          `${filePath} 应统一使用箭头函数，禁止 function 关键字声明`
        ).not.toMatch(
          /(?:^|\n)\s*(?:export\s+)?(?:async\s+)?function\s+[A-Za-z_$]|=\s*(?:async\s+)?function\s*\(/
        );
      }
    }
  });

  it('主编辑区严格保留 .page > .scroll 容器结构，且自定义 SCSS 类名以 _ 连接', () => {
    const editorWorkspacePath = path.resolve(
      WORKSPACE_ROOT,
      'src/components/editorWorkspace.vue'
    );
    expect(fs.existsSync(editorWorkspacePath)).toBe(true);
    const editorTemplate = extractVueTemplate(
      fs.readFileSync(editorWorkspacePath, 'utf-8')
    );

    expect(editorTemplate).toMatch(/class\s*=\s*["'][^"']*\bpage\b[^"']*["']/);
    expect(editorTemplate).toMatch(/class\s*=\s*["'][^"']*\bscroll\b[^"']*["']/);

    const scssFiles = collectFiles(path.resolve(WORKSPACE_ROOT, 'src'), ['.scss']);
    expect(scssFiles.length).toBeGreaterThan(0);

    const allScssContent = scssFiles
      .map((filePath) => fs.readFileSync(filePath, 'utf-8'))
      .join('\n');
    expect(allScssContent).toMatch(/\.page\b/);
    expect(allScssContent).toMatch(/\.scroll\b/);

    for (const filePath of scssFiles) {
      const strippedScss = stripCommentsAndStrings(
        fs.readFileSync(filePath, 'utf-8')
      ).replace(/url\([^)]*\)/g, '');
      const classSelectorMatches = strippedScss.matchAll(
        /(?:^|[\s{,>+~&])\.([A-Za-z_][A-Za-z0-9_-]*)/gm
      );
      for (const match of classSelectorMatches) {
        const className = match[1];
        if (isExemptClassName(className)) {
          continue;
        }
        expect(
          className,
          `${filePath} 中自定义类 .${className} 必须使用小写与下划线 _ 连接`
        ).toMatch(/^[a-z0-9_]+$/);
      }
    }

    const vueFiles = collectFiles(path.resolve(WORKSPACE_ROOT, 'src'), ['.vue']);
    for (const filePath of vueFiles) {
      const template = extractVueTemplate(fs.readFileSync(filePath, 'utf-8'));
      const staticClassMatches = template.matchAll(
        /(?<![:@\w-])class\s*=\s*"([^"]+)"/g
      );
      for (const match of staticClassMatches) {
        const tokens = match[1].trim().split(/\s+/);
        for (const token of tokens) {
          if (!token || isExemptClassName(token)) {
            continue;
          }
          expect(
            token,
            `${filePath} 模板类名 ${token} 必须使用小写与下划线 _ 连接`
          ).toMatch(/^[a-z0-9_]+$/);
        }
      }
    }
  });

  it('vite.config.ts 仅在 build 模式启用 PurgeCSS 并配置完整 safelist 与 variables: false', () => {
    const viteConfigPath = path.resolve(WORKSPACE_ROOT, 'vite.config.ts');
    const viteConfig = fs.readFileSync(viteConfigPath, 'utf-8');

    expect(viteConfig).toContain('@fullhuman/postcss-purgecss');
    expect(viteConfig).toMatch(/command\s*===\s*['"]build['"]/);
    expect(viteConfig).toMatch(/isBuildCommand\s*\?\s*\[createPurgeCssPlugin\(\)\]\s*:\s*\[\]/);
    expect(viteConfig).toMatch(/variables\s*:\s*false/);

    const requiredSafelistTokens = [
      'page',
      'scroll',
      'theme_paper',
      'theme_ink',
      'theme_custom',
      'platform_win32',
      'platform_darwin',
      'mode_wysiwyg',
      'mode_source',
      'is_collapsed',
      'is_focus_mode',
      'is_typewriter_mode',
      'no_drag_control'
    ];
    for (const token of requiredSafelistTokens) {
      expect(viteConfig).toContain(`'${token}'`);
    }
  });

  it('README.md 严格聚焦业务，不包含技术栈清单、底层术语与流程图', () => {
    const readmePath = path.resolve(WORKSPACE_ROOT, 'README.md');
    expect(fs.existsSync(readmePath)).toBe(true);
    const readme = fs.readFileSync(readmePath, 'utf-8');
    expect(readme.trim().length).toBeGreaterThan(50);

    const forbiddenTermPatterns: Array<{ label: string; pattern: RegExp }> = [
      { label: 'Electron', pattern: /\belectron\b/i },
      { label: 'Vue', pattern: /\bvue\b/i },
      { label: 'Vite', pattern: /\bvite\b/i },
      { label: 'TypeScript', pattern: /\btypescript\b/i },
      { label: 'SCSS', pattern: /\bscss\b/i },
      { label: 'Pinia', pattern: /\bpinia\b/i },
      { label: 'PurgeCSS', pattern: /\bpurgecss\b/i },
      { label: 'Vitest', pattern: /\bvitest\b/i },
      { label: 'Mermaid', pattern: /\bmermaid\b/i },
      { label: 'AST', pattern: /\bast\b/i },
      { label: 'IPC', pattern: /\bipc\b/i },
      { label: '正则', pattern: /正则/ }
    ];
    for (const item of forbiddenTermPatterns) {
      expect(
        readme,
        `README.md 不得包含技术术语: ${item.label}`
      ).not.toMatch(item.pattern);
    }
  });
});
