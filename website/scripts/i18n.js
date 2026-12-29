/**
 * Bilingual i18n dictionary and DOM translation helpers for the Markflow website.
 */

/**
 * Supported interface language codes.
 * @type {string[]}
 */
export const supportedLanguages = ['zh-CN', 'en'];

/**
 * Default fallback language code.
 * @type {string}
 */
export const defaultLanguage = 'zh-CN';

/**
 * Storage key used to persist visitor language preference.
 * @type {string}
 */
const languageStorageKey = 'markflow_website_lang';

/**
 * Currently active UI language code.
 * @type {string}
 */
let activeLanguage = defaultLanguage;

/**
 * Complete bilingual translation dictionary covering static HTML nodes and dynamic UI states.
 * @type {Record<string, Record<string, unknown>>}
 */
const translations = {
  'zh-CN': {
    meta: {
      title: 'Markflow — 纸感极简本地 Markdown 桌面工作室',
      description:
        'Markflow 是一款面向 Windows 与 macOS 的纸感极简本地 Markdown 桌面写作与阅读工作室，支持所见即所得与源码双模式、7 套内置主题与独立 HTML/PDF 导出。'
    },
    header: {
      brandAria: 'Markflow 首页',
      navAria: '主导航',
      themeSwitchAria: '切换内置主题',
      langToggleAria: '切换语言',
      mobileMenuAria: '展开导航菜单'
    },
    nav: {
      features: '核心特色',
      themes: '内置主题',
      download: '下载与指南',
      getApp: '立即下载'
    },
    common: {
      modePreview: '实时预览',
      modeSource: '源码'
    },
    hero: {
      versionTag: '纯本地离线',
      eyebrow: '纸感极简 Markdown 桌面工作室',
      lead: '将数字笔记还原为温和舒展的纸面阅读与创作体验。无需云端账号，所见即所得与源码双模式毫秒切换，助你在 Windows 与 macOS 上安静写下每一页长文。',
      pillLocal: '100% 本地文档存储',
      pillPlatforms: 'Windows & macOS 原生',
      pillThemes: '7 套纸墨光暗主题',
      ctaWin: '下载 Windows 版 (.exe)',
      ctaMacArm: '下载 macOS Apple 芯片版 (.dmg)',
      ctaMacX64: '下载 macOS Intel 版 (.dmg)',
      ctaFallback: '获取 Markflow 桌面版',
      ctaMetaLoading: '正在匹配当前系统安装包',
      ctaMetaReady: '已匹配 {arch} · {version} · {size}',
      ctaMetaDetected: '推荐 {arch} · {version}',
      ctaMetaMacUncertain: '推荐 {arch}（下方亦提供 Intel 版）· {version}',
      ctaMetaFallback: '前往 GitHub Releases 获取 {version} 安装包',
      allDownloads: '查看全部系统版本与更新日志',
      modeSwitchAria: '编辑器视图模式',
      mockFileName: '折页手记.md',
      mockSidebarTitle: '工作区文件',
      mockTree1: '折页手记.md',
      mockTree2: '产品周报.md',
      mockTree3: '阅读摘录.md',
      mockOutlineTitle: '文档大纲',
      mockOutline1: '让写作回归纸面',
      mockOutline2: '双模式无感切换',
      mockOutline3: '今天的工作清单',
      mockDocTitle: '让写作回归纸面',
      mockDocQuote: '好的工具应当像一张铺平的暖纸：界面退至幕后，文字与思考自然浮现。',
      mockDocParaPre: '在 ',
      mockDocParaMid: ' 中轻点右上角即可切入',
      mockDocHighlight: '纯净源码模式',
      mockDocParaPost: '，保留完整语法掌控。',
      mockCheck1: '开启护眼「暖纸」与极简大纲',
      mockCheck2: '导出独立单文件 HTML 与 A4 PDF',
      mockSrcH1: '让写作回归纸面',
      mockSrcQuote: '好的工具应当像一张铺平的暖纸：界面退至幕后，文字与思考自然浮现。',
      mockSrcParaPre: '在 `Markflow` 中轻点右上角即可切入',
      mockSrcHighlight: '纯净源码模式',
      mockSrcParaPost: '，保留完整语法掌控。',
      mockSrcCheck1: '开启护眼「暖纸」与极简大纲',
      mockSrcCheck2: '导出独立单文件 HTML 与 A4 PDF'
    },
    features: {
      eyebrow: '五大核心体验',
      heading: '专为长文与笔记打磨的交互细节',
      subheading: '下面每一项能力都可在网页中直接点选试玩，感受 Markflow 桌面端一致的纸感节奏与克制动效。',
      f1: {
        title: '所见即所得与源码双模式',
        desc: '在富文本即时排版与原生 Markdown 源码之间平滑切换。预览态下直接勾选任务清单，底层语法实时同步，兼顾顺手直觉与结构精准。',
        demoTitle: '季度设计复盘',
        demoQuote: '点击下方任意任务项，观察右侧/源码模式中的复选标记同步变化。',
        task1: '完成折页视觉规范定稿',
        task2: '校对数学公式与 Mermaid 图表',
        task3: '打包发布 Windows 与 macOS 安装包'
      },
      f2: {
        title: '贴身便捷栏与滑选表格',
        desc: '选中文字即现轻量浮动工具栏，一键施加加粗、斜体、高亮或行内代码；插入表格无需手敲竖线，滑选行列格子即可即时生成排版表格。',
        toolbarAria: '行内格式便捷栏',
        fmtHighlight: '高亮',
        samplePre: '文字样式实时叠加：',
        sampleTarget: '专注纸面上的清晰表达',
        pickerTitle: '滑选表格尺寸',
        gridAria: '表格行列选择器',
        col1: '列 1',
        col2: '列 2',
        col3: '列 3'
      },
      f3: {
        title: '多语言代码高亮 / 数学公式 / 流程图',
        desc: '内置适配 7 套主题的代码高亮、块级/行内数学公式排版，以及随主题自动重绘配色的 Mermaid 流程图，技术笔记与学术手稿同样从容。',
        tabCode: '代码高亮',
        tabMath: '数学公式',
        tabFlow: '流程图',
        mathCaption: '高斯积分与纸面阅读节奏公式',
        flowCaption: '切换上方 7 套主题，流程图自动同步节点与连线配色',
        flowSvgAria: 'Markflow 渲染流水线',
        flowStep1: '纯文本源码',
        flowStep2: '实时解析管线',
        flowStep3: '纸面排版输出'
      },
      f4: {
        title: '多标签文档与跨文件全文搜索',
        desc: '同时打开多篇手稿并通过未保存状态圆点清晰追踪修订；配合跨文件毫秒级全文检索，输入关键词即可直达任意笔记中的匹配片段。',
        tab1: '写作规范.md',
        tab2: '灵感草稿.md',
        tab3: '发布清单.md',
        doc1Title: '写作规范.md',
        doc1Body: '保持段落呼吸感，使用暖纸主题与适中行宽，让长文阅读如翻阅实体书页般从容。',
        searchPlaceholder: '搜索示例笔记（如 Markflow / PDF / 主题）...',
        searchAria: '跨文件全文搜索演示',
        clearBtn: '清空'
      },
      f5: {
        title: '排版偏好与独立 HTML/PDF 导出',
        desc: '像调整纸张开本一样细调字号、行距、版心宽度与衬线字体；定稿后一键导出零外部依赖的单文件 HTML 或适合打印分发的 A4 PDF。',
        sizeLabel: '字号',
        lhLabel: '行距',
        tight: '紧凑',
        normal: '舒展',
        loose: '宽松',
        widthLabel: '版心',
        narrow: '窄',
        medium: '中',
        wide: '宽',
        fontLabel: '字体',
        sans: '无衬线',
        serif: '衬线',
        paperHeading: '纸张排版预览',
        paperBody: '无论是技术架构说明书，还是长篇阅读随笔，细腻的行距与克制的版心留白都能显著缓解长时间屏幕阅读的视觉疲劳。',
        htmlBadge: '独立单文件 · 样式内联',
        htmlDesc: 'Markflow_手稿.html — 自动嵌入当前主题配色与排版样式，离线浏览器直接打开。',
        pdfBadge: 'A4 分页打印 · 矢量清晰',
        pdfDesc: 'Markflow_手稿.pdf — 保留数学公式、流程图与当前主题质感，适合审阅归档。'
      }
    },
    themesSection: {
      eyebrow: '7 套内置主题',
      heading: '四套纸感浅色，三套静谧深色',
      subheading: '点击任意色卡立即切换整站实时氛围与编辑器预览，参数与 Markflow 桌面端完全一致。',
      lightTag: '浅色',
      darkTag: '深色'
    },
    themes: {
      pure: { name: '素宣', desc: '素净宣纸白底与清朗黛墨' },
      paper: { name: '暖纸', desc: '亚麻底色与森林墨绿' },
      sepia: { name: '羊皮', desc: '复古暖茶与琥珀棕' },
      mist: { name: '雾蓝', desc: '清透冰雾与靛湖蓝' },
      ink: { name: '深墨', desc: '深石墨灰与鼠尾草绿' },
      nord: { name: '极夜', desc: '北欧冷蓝与冰川青' },
      forest: { name: '苔夜', desc: '静谧松林与柔和苔绿' }
    },
    download: {
      eyebrow: '下载与安装指引',
      heading: '获取 Markflow 桌面应用',
      dateLoading: '正在获取最新发布信息…',
      datePrefix: '发布于 ',
      dateFallback: '兜底直链模式（GitHub Releases）',
      statusLoading: '正在连接 GitHub Releases 获取最新安装包直链…',
      statusReady: '已同步 GitHub Releases 最新版本 {version}，可点击下方对应系统安装包直接下载。',
      statusError: '暂无法连接 GitHub Releases 接口（可能受网络或频率限制），已自动切换至 Releases 官网兜底入口。',
      recommended: '当前系统推荐',
      winTitle: 'Windows 桌面安装版',
      winArch: 'x64 架构 · NSIS 安装向导 (.exe)',
      winBtn: '下载 .exe 安装包',
      macArmTitle: 'macOS Apple 芯片版',
      macArmArch: 'M1 / M2 / M3 / M4 (arm64.dmg)',
      macArmBtn: '下载 arm64.dmg',
      macX64Title: 'macOS Intel 处理器版',
      macX64Arch: 'Intel x86_64 (x64.dmg)',
      macX64Btn: '下载 x64.dmg',
      metaPending: '等待获取文件大小',
      metaFallback: '前往 GitHub Releases 获取',
      missingAsset: '该版本暂未上传此平台附件',
      missingAssetBtn: '前往 Releases 查看',
      releaseNotesTitle: '最新版本更新日志',
      fallbackLink: '前往 GitHub Releases 查看全部版本 ↗',
      notesLoading: '正在加载发布说明…',
      notesEmpty: '当前版本暂无额外更新说明，可前往 GitHub Releases 查看提交记录。',
      notesError: '当前离线或接口请求超时，请点击右上角链接前往 GitHub Releases 查看完整更新日志。'
    },
    macosGuide: {
      title: 'macOS 未签名首次打开指引',
      tag: 'Gatekeeper 说明',
      intro: '由于开源个人分发尚未购买 Apple 开发者公证签名，macOS 首次启动时可能提示「无法验证开发者」或「已损坏」。请任选以下一种方式放行：',
      step1Title: '方式一：通过系统设置放行（推荐）',
      step1Desc: '先将 Markflow.app 拖入「应用程序」并尝试打开一次，随后打开「系统设置 → 隐私与安全性」，在底部安全提示处点击「仍要打开」即可正常启动。',
      step2Title: '方式二：终端执行隔离属性清理命令',
      step2Desc: '若仍提示无法打开，请在「终端」中粘贴并执行以下命令移除隔离标记：',
      copyBtn: '复制命令',
      copiedBtn: '已复制 ✓'
    },
    footer: {
      motto: '纸感极简本地 Markdown 桌面工作室',
      backTop: '回到顶部'
    },
    demos: {
      f1: {
        sourceHeading: '## 季度设计复盘',
        sourceQuote: '> 点击下方任意任务项，观察源码模式中的复选标记同步变化。',
        tasks: [
          '完成折页视觉规范定稿',
          '校对数学公式与 Mermaid 图表',
          '打包发布 Windows 与 macOS 安装包'
        ]
      },
      f2: {
        colPrefix: '列 ',
        cellWords: ['Markdown', 'AST', 'Paper', 'HTML', 'PDF', 'Print', 'Theme', 'Local', 'Export', 'Notes', 'Clean', 'Focus']
      },
      f4: {
        docs: {
          guide: {
            title: '写作规范.md',
            body: '保持段落呼吸感，使用暖纸主题与适中行宽，让长文阅读如翻阅实体书页般从容。'
          },
          notes: {
            title: '灵感草稿.md',
            body: 'Markflow 支持实时预览与源码双模式切换，在深墨主题下撰写技术笔记也毫不刺眼。'
          },
          plan: {
            title: '发布清单.md',
            body: '定稿后一键导出独立单文件 HTML 或 A4 PDF，并同时为 Windows 与 macOS 生成安装包。'
          },
          archive: {
            title: '主题配色笔记.md',
            body: '内置素宣、暖纸、羊皮、雾蓝、深墨、极夜与苔夜 7 套主题，全面适配代码高亮与流程图。'
          }
        },
        searchEmptyPrompt: '输入关键词，即时检索 4 篇本地示例笔记',
        searchNoMatch: '未找到包含“{query}”的示例内容',
        searchCountSummary: '共找到 {count} 篇匹配笔记（关键词：{query}）'
      }
    }
  },
  en: {
    meta: {
      title: 'Markflow — Minimalist Paper-Like Local Markdown Desktop Studio',
      description:
        'Markflow is a local-first, paper-inspired Markdown writing and reading studio for Windows and macOS with instant WYSIWYG & Source switching, 7 built-in themes, and standalone HTML/PDF export.'
    },
    header: {
      brandAria: 'Markflow Home',
      navAria: 'Primary navigation',
      themeSwitchAria: 'Switch built-in theme',
      langToggleAria: 'Switch language',
      mobileMenuAria: 'Toggle navigation menu'
    },
    nav: {
      features: 'Features',
      themes: 'Themes',
      download: 'Download & Guide',
      getApp: 'Download'
    },
    common: {
      modePreview: 'Preview',
      modeSource: 'Source'
    },
    hero: {
      versionTag: '100% Local & Offline',
      eyebrow: 'Minimalist Paper-Like Markdown Desktop Studio',
      lead: 'Restore digital note-taking to the calm rhythm of real paper. No cloud account required — switch effortlessly between WYSIWYG preview and Markdown source on Windows and macOS.',
      pillLocal: '100% Local File Storage',
      pillPlatforms: 'Native Windows & macOS',
      pillThemes: '7 Light & Dark Themes',
      ctaWin: 'Download for Windows (.exe)',
      ctaMacArm: 'Download for macOS Apple Silicon',
      ctaMacX64: 'Download for macOS Intel',
      ctaFallback: 'Get Markflow Desktop',
      ctaMetaLoading: 'Detecting your platform installer…',
      ctaMetaReady: 'Matched {arch} · {version} · {size}',
      ctaMetaDetected: 'Recommended: {arch} · {version}',
      ctaMetaMacUncertain: 'Recommended: {arch} (Intel also below) · {version}',
      ctaMetaFallback: 'Open GitHub Releases for {version} installers',
      allDownloads: 'All platforms & release notes',
      modeSwitchAria: 'Editor view mode',
      mockFileName: 'folded_notes.md',
      mockSidebarTitle: 'Workspace',
      mockTree1: 'folded_notes.md',
      mockTree2: 'weekly_review.md',
      mockTree3: 'reading_clips.md',
      mockOutlineTitle: 'Outline',
      mockOutline1: 'Writing Back on Paper',
      mockOutline2: 'Seamless Dual Mode',
      mockOutline3: 'Today Checklist',
      mockDocTitle: 'Writing Back on Paper',
      mockDocQuote: 'A great tool feels like a flat sheet of warm paper: chrome recedes, and words take center stage.',
      mockDocParaPre: 'Click the top-right switch in ',
      mockDocParaMid: ' to enter ',
      mockDocHighlight: 'pure Source Mode',
      mockDocParaPost: ' with full syntax control.',
      mockCheck1: 'Enable warm Paper theme & minimal outline',
      mockCheck2: 'Export standalone HTML & paginated A4 PDF',
      mockSrcH1: 'Writing Back on Paper',
      mockSrcQuote: 'A great tool feels like a flat sheet of warm paper: chrome recedes, and words take center stage.',
      mockSrcParaPre: 'Click the top-right switch in `Markflow` to enter',
      mockSrcHighlight: 'pure Source Mode',
      mockSrcParaPost: 'with full syntax control.',
      mockSrcCheck1: 'Enable warm Paper theme & minimal outline',
      mockSrcCheck2: 'Export standalone HTML & paginated A4 PDF'
    },
    features: {
      eyebrow: 'Five Core Capabilities',
      heading: 'Thoughtful Details Built for Long-Form Writing',
      subheading: 'Every capability below is live and interactive right in your browser, echoing Markflow’s calm desktop rhythm.',
      f1: {
        title: 'WYSIWYG & Source Dual-Mode',
        desc: 'Switch smoothly between live rendered typography and raw Markdown syntax. Check off task items directly in preview mode and watch the underlying source sync in real time.',
        demoTitle: 'Quarterly Design Review',
        demoQuote: 'Click any task below, then switch to Source mode to inspect the live checkbox sync.',
        task1: 'Finalize folded-page visual guidelines',
        task2: 'Verify math equations and Mermaid diagrams',
        task3: 'Package installers for Windows and macOS'
      },
      f2: {
        title: 'Floating Toolbar & Table Grid Picker',
        desc: 'Select text to reveal a lightweight inline toolbar for bold, italic, code, and highlights; insert tables by hovering a visual row/column grid instead of typing pipes.',
        toolbarAria: 'Inline formatting toolbar',
        fmtHighlight: 'Highlight',
        samplePre: 'Live inline styles: ',
        sampleTarget: 'Clarity on every quiet sheet',
        pickerTitle: 'Pick table size',
        gridAria: 'Table dimension grid picker',
        col1: 'Col 1',
        col2: 'Col 2',
        col3: 'Col 3'
      },
      f3: {
        title: 'Code Highlighting, Math & Flowcharts',
        desc: 'Enjoy theme-aware syntax highlighting, crisp mathematical formulas, and Mermaid flowcharts that automatically adapt node and edge palettes across all 7 themes.',
        tabCode: 'Code',
        tabMath: 'Math',
        tabFlow: 'Flowchart',
        mathCaption: 'Gaussian Integral & Paper Typography Ratio',
        flowCaption: 'Switch any of the 7 themes above to recolor diagram nodes and edges live',
        flowSvgAria: 'Markflow rendering pipeline',
        flowStep1: 'Plain Markdown',
        flowStep2: 'Local AST Engine',
        flowStep3: 'Paper / HTML / PDF'
      },
      f4: {
        title: 'Multi-Tab Docs & Cross-File Search',
        desc: 'Keep multiple manuscripts open with subtle unsaved indicators, and search across notes instantaneously with highlighted matching snippets.',
        tab1: 'writing_guide.md',
        tab2: 'draft_ideas.md',
        tab3: 'release_list.md',
        doc1Title: 'writing_guide.md',
        doc1Body: 'Keep generous paragraph breathing room with the Paper theme and balanced line width for effortless long-form reading.',
        searchPlaceholder: 'Search sample notes (e.g. Markflow / PDF / theme)...',
        searchAria: 'Cross-file full-text search demo',
        clearBtn: 'Clear'
      },
      f5: {
        title: 'Typography Controls & HTML/PDF Export',
        desc: 'Fine-tune font size, line height, paper measure, and serif/sans typefaces like choosing book trim size; export zero-dependency HTML or print-ready A4 PDF.',
        sizeLabel: 'Size',
        lhLabel: 'Leading',
        tight: 'Tight',
        normal: 'Balanced',
        loose: 'Loose',
        widthLabel: 'Measure',
        narrow: 'Narrow',
        medium: 'Medium',
        wide: 'Wide',
        fontLabel: 'Type',
        sans: 'Sans',
        serif: 'Serif',
        paperHeading: 'Paper Typography Preview',
        paperBody: 'Whether drafting architecture specs or personal essays, calibrated line spacing and restrained margins ease eye strain during long reading sessions.',
        htmlBadge: 'Single-File HTML · Inlined CSS',
        htmlDesc: 'Markflow_Draft.html — Embeds active theme tokens and typography cleanly for offline viewing.',
        pdfBadge: 'Paginated A4 PDF · Crisp Vector',
        pdfDesc: 'Markflow_Draft.pdf — Preserves math, flowcharts, and paper palette for sharing and printing.'
      }
    },
    themesSection: {
      eyebrow: '7 Built-in Themes',
      heading: 'Four Paper Lights, Three Quiet Darks',
      subheading: 'Click any swatch card to re-theme the entire website and live editor preview using Markflow’s exact desktop palette.',
      lightTag: 'Light',
      darkTag: 'Dark'
    },
    themes: {
      pure: { name: 'Pure', desc: 'Crisp rice-paper white with slate ink' },
      paper: { name: 'Paper', desc: 'Warm linen canvas with forest green' },
      sepia: { name: 'Sepia', desc: 'Vintage parchment with amber brown' },
      mist: { name: 'Mist', desc: 'Cool ice-fog tint with indigo blue' },
      ink: { name: 'Ink', desc: 'Deep graphite dark with sage accent' },
      nord: { name: 'Nord', desc: 'Arctic slate blue with glacier cyan' },
      forest: { name: 'Forest', desc: 'Quiet pine night with soft moss green' }
    },
    download: {
      eyebrow: 'Download & Setup',
      heading: 'Get Markflow Desktop',
      dateLoading: 'Fetching latest release info…',
      datePrefix: 'Released ',
      dateFallback: 'Direct fallback (GitHub Releases)',
      statusLoading: 'Connecting to GitHub Releases for the latest installers…',
      statusReady: 'Synced latest GitHub Release {version}. Choose your installer below.',
      statusError: 'Could not reach GitHub Releases API (network or rate limit). Switched to GitHub Releases fallback links.',
      recommended: 'Recommended',
      winTitle: 'Windows Installer',
      winArch: 'x64 Architecture · NSIS Setup (.exe)',
      winBtn: 'Download .exe',
      macArmTitle: 'macOS Apple Silicon',
      macArmArch: 'M1 / M2 / M3 / M4 (arm64.dmg)',
      macArmBtn: 'Download arm64.dmg',
      macX64Title: 'macOS Intel',
      macX64Arch: 'Intel x86_64 (x64.dmg)',
      macX64Btn: 'Download x64.dmg',
      metaPending: 'Fetching file size…',
      metaFallback: 'Available on GitHub Releases',
      missingAsset: 'Installer not attached to this release',
      missingAssetBtn: 'View on Releases',
      releaseNotesTitle: 'Latest Release Notes',
      fallbackLink: 'View all releases on GitHub ↗',
      notesLoading: 'Loading release notes…',
      notesEmpty: 'No extra release notes were provided for this version. Visit GitHub Releases for full commit details.',
      notesError: 'Offline or request timed out. Please open GitHub Releases using the link above to read the release notes.'
    },
    macosGuide: {
      title: 'macOS Unsigned First-Launch Guide',
      tag: 'Gatekeeper Help',
      intro: 'Because this open-source desktop build is not yet notarized with a paid Apple Developer ID, macOS may show “Developer cannot be verified” on first launch. Use either step below:',
      step1Title: 'Option 1: Open via System Settings (Recommended)',
      step1Desc: 'Drag Markflow.app into Applications and open it once, then go to System Settings → Privacy & Security and click “Open Anyway” near the bottom.',
      step2Title: 'Option 2: Clear Quarantine Attribute in Terminal',
      step2Desc: 'If Gatekeeper still blocks launch, run this command in Terminal to clear the quarantine flag:',
      copyBtn: 'Copy',
      copiedBtn: 'Copied ✓'
    },
    footer: {
      motto: 'Minimalist paper-like local Markdown desktop studio',
      backTop: 'Back to top'
    },
    demos: {
      f1: {
        sourceHeading: '## Quarterly Design Review',
        sourceQuote: '> Click any task below to see the checkbox syntax update in real time.',
        tasks: [
          'Finalize folded-page visual guidelines',
          'Verify math equations and Mermaid diagrams',
          'Package installers for Windows and macOS'
        ]
      },
      f2: {
        colPrefix: 'Col ',
        cellWords: ['Markdown', 'AST', 'Paper', 'HTML', 'PDF', 'Print', 'Theme', 'Local', 'Export', 'Notes', 'Clean', 'Focus']
      },
      f4: {
        docs: {
          guide: {
            title: 'writing_guide.md',
            body: 'Keep generous paragraph breathing room with the Paper theme and balanced line width for effortless long-form reading.'
          },
          notes: {
            title: 'draft_ideas.md',
            body: 'Markflow supports instant WYSIWYG and Source mode switching, staying comfortable even in the dark Ink theme.'
          },
          plan: {
            title: 'release_list.md',
            body: 'Export standalone single-file HTML or A4 PDF in one click, and package native builds for Windows and macOS.'
          },
          archive: {
            title: 'theme_palette.md',
            body: 'Includes 7 themes — Pure, Paper, Sepia, Mist, Ink, Nord, and Forest — with synced code highlighting and flowcharts.'
          }
        },
        searchEmptyPrompt: 'Type a keyword to search across 4 sample local notes',
        searchNoMatch: 'No sample notes matched "{query}"',
        searchCountSummary: 'Found {count} matching note(s) for "{query}"'
      }
    }
  }
};

/**
 * Resolve a dot-separated key path inside a nested dictionary object.
 * @param {Record<string, unknown>} source - Dictionary root object.
 * @param {string} keyPath - Dot-separated translation key.
 * @returns {unknown} Resolved value or undefined when missing.
 */
const getNestedValue = (source, keyPath) => {
  const segments = keyPath.split('.');
  let current = source;
  for (let i = 0; i < segments.length; i += 1) {
    if (current === null || typeof current !== 'object') {
      return undefined;
    }
    current = current[segments[i]];
  }
  return current;
};

/**
 * Translate a dictionary key for the active language and interpolate parameters.
 * @param {string} key - Dot-separated translation key.
 * @param {Record<string, string | number>} [params] - Optional placeholder values.
 * @returns {string} Localized string or the key itself if missing.
 */
export const t = (key, params) => {
  const activeDict = translations[activeLanguage] || translations[defaultLanguage];
  let resolved = getNestedValue(activeDict, key);
  if (resolved === undefined) {
    resolved = getNestedValue(translations[defaultLanguage], key);
  }
  if (typeof resolved !== 'string') {
    return key;
  }
  if (!params) {
    return resolved;
  }
  return resolved.replace(/\{(\w+)\}/g, (match, token) => {
    if (Object.prototype.hasOwnProperty.call(params, token)) {
      return String(params[token]);
    }
    return match;
  });
};

/**
 * Retrieve a structured object or array from the active translation dictionary.
 * @param {string} key - Dot-separated translation key.
 * @returns {unknown} Structured translation data.
 */
export const tData = (key) => {
  const activeDict = translations[activeLanguage] || translations[defaultLanguage];
  const resolved = getNestedValue(activeDict, key);
  if (resolved !== undefined) {
    return resolved;
  }
  return getNestedValue(translations[defaultLanguage], key);
};

/**
 * Return the currently active language code.
 * @returns {string} Active language ('zh-CN' or 'en').
 */
export const getCurrentLanguage = () => activeLanguage;

/**
 * Read saved language preference from localStorage safely.
 * @returns {string} Saved supported language or default 'zh-CN'.
 */
export const loadSavedLanguage = () => {
  try {
    const saved = window.localStorage.getItem(languageStorageKey);
    if (saved && supportedLanguages.includes(saved)) {
      return saved;
    }
  } catch {
    return defaultLanguage;
  }
  return defaultLanguage;
};

/**
 * Apply language across the document, metadata, toggle button, and i18n attributes.
 * @param {string} lang - Target language code ('zh-CN' or 'en').
 * @returns {string} Applied language code.
 */
export const setLanguage = (lang) => {
  const normalized = supportedLanguages.includes(lang) ? lang : defaultLanguage;
  activeLanguage = normalized;

  try {
    window.localStorage.setItem(languageStorageKey, normalized);
  } catch {
    // Ignore storage quota or privacy-mode errors
  }

  document.documentElement.lang = normalized;
  document.title = t('meta.title');

  const metaDesc = document.querySelector('meta[name="description"]');
  if (metaDesc) {
    metaDesc.setAttribute('content', t('meta.description'));
  }

  const toggleBtn = document.getElementById('langToggleBtn');
  if (toggleBtn) {
    toggleBtn.textContent = normalized === 'zh-CN' ? 'EN' : '中文';
  }

  const textNodes = document.querySelectorAll('[data-i18n]');
  textNodes.forEach((node) => {
    const key = node.getAttribute('data-i18n');
    if (key) {
      node.textContent = t(key);
    }
  });

  const ariaNodes = document.querySelectorAll('[data-i18n-aria]');
  ariaNodes.forEach((node) => {
    const key = node.getAttribute('data-i18n-aria');
    if (key) {
      node.setAttribute('aria-label', t(key));
    }
  });

  const placeholderNodes = document.querySelectorAll('[data-i18n-placeholder]');
  placeholderNodes.forEach((node) => {
    const key = node.getAttribute('data-i18n-placeholder');
    if (key && 'placeholder' in node) {
      node.setAttribute('placeholder', t(key));
    }
  });

  return normalized;
};

/**
 * Toggle between Simplified Chinese ('zh-CN') and English ('en').
 * @returns {string} Newly activated language code.
 */
export const toggleLanguage = () => {
  const nextLanguage = activeLanguage === 'zh-CN' ? 'en' : 'zh-CN';
  return setLanguage(nextLanguage);
};
