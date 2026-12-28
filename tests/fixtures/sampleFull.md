# Markflow 类纸排版测试文档 Overview

本文档用于验证 Markflow 在实时预览与源码模式下的全套核心排版规范、双主题视觉表现及无损解析能力。通过自然舒适的版心宽度与克制的纸墨对比度，让长篇技术写作与日常笔记都保持安静沉稳的阅读节奏。

## 二级标题：中英文混排长文与行高节奏（Typography Rhythm）

在日常知识整理与技术文档撰写中，中英文混排是最常见的阅读场景。合理的行高（1.7 至 1.8 倍行高）能够让汉字方块字形与西文字母在垂直方向上保持呼吸感，避免密集排版带来的视觉压迫。The careful balance between line length, paragraph spacing, and warm paper contrast allows readers to focus on ideas rather than UI chrome.

除了段间距与行高之外，行内元素的和谐共生同样关键。我们可以在正文中自然穿插**加粗强调文本**、*斜体术语提示*、以及用于标识命令或符号的`inlineCodeToken`，还可以通过[Markflow 规范参考链接](https://example.com/markflow-spec "Markflow Spec")快速跳转至外部资料，确保重点信息一目了然而不喧宾夺主。

### 三级标题：引用块与结构化列表（Blockquotes & Lists）

> 优秀的编辑环境应当像一张铺在书桌上的好纸：光线柔和、边界清晰，没有多余的干扰元素。
> 当你在其中记录`关键结论`或*重要摘录*时，左侧的竖线与微弱底色变化会自然引导视线。

#### 四级标题：无序与有序列表

- 极简三栏桌面布局，支持左侧边栏平滑折叠与展开
- Paper 浅纸主题与 Ink 深墨主题一键切换
- 支持独立外部主题样式表扩展，满足个性化阅读偏好

1. 打开本地工作文件夹或拖拽 Markdown 文档进入窗口
2. 在实时预览模式下直接点击段落、标题或列表进行就地编辑
3. 使用快捷键随时切换源码模式并实时同步大纲与字数统计

##### 五级标题：任务清单（Task List）

- [x] 完成类纸感三栏界面框架与双端窗口控制适配
- [x] 实现 H1–H6 标题阶梯、引用块与斑马纹表格排版
- [ ] 导入自定义主题样式并验证长文档滚动定位体验

###### 六级标题：GFM 对齐表格、代码块与分隔线

| 功能模块 | 对齐与状态 | 优先级 | 预计耗时 |
| :--- | :---: | ---: | :---: |
| 实时预览解析引擎 | 已实现 | 1 | 45 |
| 双向源码无损同步 | 已实现 | 2 | 30 |
| 双平台快捷键映射 | 已实现 | 3 | 20 |
| 聚焦与打字机模式 | 验证中 | 4 | 25 |
| 自定义主题扩展 | 待复测 | 5 | 15 |

```typescript
interface ReadingMetric {
  wordCount: number;
  readingMinutes: number;
}

const formatMetricSummary = (metric: ReadingMetric): string => {
  return `${metric.wordCount} 词 · 约 ${metric.readingMinutes} 分钟`;
};
```

```bash
pnpm typecheck
pnpm test
```

---

全文测试样例到此结束，用于检验文档末尾分隔线与收尾段落的稳定渲染。
