---
title: "升级指南"
description: "从 @quajs/quaui 0.2 和 Rust quaui 0.1 升级，迁移组件封装、文件选择、下拉框和自定义宿主。"
image: "/brand/quaui.png"
order: 9
---

本页介绍 `@quajs/quaui` 0.3.0，以及 Rust crate 0.2.0。普通的 `button("保存")`、`<Button>保存</Button>` 和逐项绑定动作的选择控件可以继续使用。维护组件库或自定义渲染宿主时，请先检查下面的兼容性变化。

| 包 | 升级起点 | 新版本 |
| --- | --- | --- |
| `@quajs/quaui` | `0.2.0` | `0.3.0` |
| `quaui`、`quaui-desktop`、`quaui-vector` | `0.1.0` | `0.2.0` |
| `quaui-display` | `0.1.1` | 保持 `0.1.1` |

请同时升级用到的 Rust crate。`quaui-desktop` 和 `quaui-vector` 0.2 依赖 `quaui` 0.2，与 0.1 的类型不兼容。

## 选择控件

`Select`、`Switch` 和分档 `Slider` 支持两种绑定方式，选用其中一种。原有的 `{ label, intent }` 选项保留各自的动作。需要一个回调时，传字符串数组和 `onChange`，从 `metadata.selectedIndex` 读取目标索引并更新应用状态。索引从 0 开始，`Switch` 固定为两项。

`SelectProps`、`SwitchProps`、`OptionSliderProps` 现在是联合类型。封装组件时，用交叉类型替换 `interface … extends SelectProps`。读取标题前先区分字符串和对象。

```tsx
import { Select, type SelectProps } from '@quajs/quaui'

type SizeSelectProps = SelectProps & { caption: string }

function SizeSelect({ caption, ...props }: SizeSelectProps) {
  return <Select {...props} ariaLabel={caption} />
}

function firstLabel(props: SelectProps) {
  const item = props.options[0]
  return typeof item === 'string' ? item : item?.label
}
```

Rust 中用 `select(index, ["S", "L"]).on_change("size")` 和 `intent.selected_index()` 实现相同的交互。`.on_change(...)` 会替换所有选项动作。若原先传入 `("S", "small")` 这样的元组，请保留元组并省略统一绑定，或将所有选项改为字符串。

## 内容和嵌入组件

Rust 的 `button` 和 `label` 与 `file_picker`、`list_item`、`table_cell` 共用 `IntoContent`。可以直接传入字符串、数字或元素。原有 `IntoCell` 名称继续有效。泛型封装可以放宽到 `IntoContent`，也可以保留原有入参并在调用前转换。

```rust
use quaui::prelude::*;

fn save(content: impl IntoContent) -> Element {
    button(content).on_click("save")
}

fn caption(value: impl Into<String>) -> Element {
    let text: String = value.into();
    label(text).for_id("name")
}
```

`defineQuiEmbed` 将 `onFocus`、`onDrag` 等公共属性交给宿主。若嵌入数据中也有同名字段，请改用业务名称，或通过 `<Embed type="chart" props={{ onFocus: "series" }} />` 显式传入。自定义的 `onPeak` 等字段仍会传给嵌入内容。

## 自定义宿主

1. **先升级读取界面树的宿主。** 为 `UiSurfaceControlProjection::File` 和 TypeScript 的 `kind: 'file'` 补上分支。旧版 Rust 宿主收到含此控件的界面树会反序列化失败。升级完成前不要向旧宿主发送此类界面树。穷举 `QuiNodeKind` 的工具也要处理 `FilePicker`、`List` 和 `ListItem`。
2. **更新节点构造和命中测试。** Rust 字面量需要补上 `pointer_events_none`、`pos_in_set` 和 `set_size`，解构时可用 `..`。旧数据缺少这些字段时分别取 `false`、`None` 和 `None`。指针输入使用 `pointer_target` 或 `nativeUiPointerTarget`，以免装饰元素拦截点击。
3. **检查下拉框绘制。** 没有子元素的 `Select` 自动生成 `{id}:select-value` 和 `{id}:select-chevron`。自绘宿主应按 `control.parts` 绘制一次，避免叠加旧的标题和箭头。DOM 后端继续使用浏览器的 `<select>`。
4. **验证表单和弹层。** 测试 Tab 与 Shift+Tab、Escape 关闭后焦点恢复、密码显隐、选择文件和取消。多行输入框的 Enter 插入换行，`onSubmit` 仅适用于单行输入框。

文件与路径保留在宿主中。按钮可以直接调用 Web 的 `pickFiles()`，桌面端启用 `file-picker` 后可调用 `FilePickerOptions::pick_files`。详见[宿主接入](/docs/hosts#文件选择)、[界面树与事件契约](/docs/api/surface-contract)和[Rust 与 TSX 对照](/docs/reference)。

## 动画

以下变化晚于 `@quajs/quaui` 0.3.0 与 Rust crates 0.2.0。节点与状态样式可列出 `animations`，过渡新增 `steps(...)` 缓动和更多属性。旧版 Rust 宿主会忽略 `animations`，但遇到新的缓动或属性名时会反序列化失败，因此请先升级宿主。Rust 字面量需要补上 `animations`，穷举匹配缓动类型时要处理 `Easing::Steps`。已通过 `Motion` 或 `SurfaceMotion` 绘制的宿主无需其他改动即可播放动画。过渡时间不再限制为 5 秒以内。
