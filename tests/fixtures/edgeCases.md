

# 边界用例测试集合 Edge Cases


段落一包含多空行间隔以及词内下划线保护验证：类名 `header_wrap_container` 与普通文本中的 header_wrap_container、user_profile_id 不应被误解析为斜体，而独立包裹的 _italic_phrase_ 应当正常识别。


- 顶层无序项一
  - 两空格缩进子项 A
    - 四空格缩进孙项 B
* 星号顶层项二
  1. 嵌套有序子项 1
  2. 嵌套有序子项 2

| 字段名 | 说明（含转义管道） | 示例值 |
| :--- | :--- | ---: |
| col_a | 支持 `a \| b` 表达式 | 100 |
| col_b | 短行补齐测试 |
| col_c | 多余列截断测试 | 200 | extra_ignored_cell |

````markdown
# 代码块内部伪标题不应进入大纲
```ts
const nestedFence = "inside 4 backticks";
```
````

~~~bash
# 波浪线代码块内的伪标题同样不应进入大纲
echo "tilde fence test"
~~~

```typescript
// 未闭合代码块边界容错测试（必须位于文档末尾）
const unclosedBlock = true;
