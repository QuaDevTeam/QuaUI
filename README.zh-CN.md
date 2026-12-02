<h1 align="center">
  <a href="https://ui.quaengine.com/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="assets/brand/readme-dark.png">
      <img src="assets/brand/readme-light.png" width="100%" alt="QuaUI · Rust、TSX 与 QSS · 樱花折纸鹤">
    </picture>
  </a>
</h1>

<p align="center"><b>用纯 Rust 或 TSX 与 QSS 编写跨平台界面。</b><br>
在逻辑坐标中排布控件，让 DOM、场景图或原生宿主绘制同一棵界面树。</p>

<p align="center"><a href="https://ui.quaengine.com/">在线示例</a> · <a href="https://ui.quaengine.com/docs/rust/">Rust 入门</a> · <a href="https://ui.quaengine.com/docs/tsx/">TSX 入门</a> · <a href="https://ui.quaengine.com/docs/api/">API 参考</a> · <a href="README.md">English</a></p>

## 用 Rust 写一个菜单

```rust
use quaui::prelude::*;

fn menu(actions: &mut Actions<'_>, resume: fn()) -> Result<Surface, LayoutError> {
    let resume = button("Continue")
        .id("resume")
        .size(160, 44).bg(rgb(0xa34161)).text_color(white())
        .hover(|s| s.bg(rgb(0x85344f)))
        .focus_visible(|s| s.bg(rgb(0x573361)))
        .on_click_with(actions, resume);

    column().size(240, 100).gap(8)
        .child(text("Paused").size(240, 24))
        .child(resume)
        .compile()
}
```

应用为当前界面创建一个 `Actions::new()`。原生宿主绘制 `surface.paint(&mut host)`，输入命中控件时调用 `actions.dispatch(intent)`，就会执行传入的 `resume` 函数。多个按钮可以共用动作名，如 `.on_click("resume")`。复用样式时，用 `let primary = class(|e| ...)` 把修饰方法组合成类，再用 `.class(&primary)` 应用。 [Rust 入门](https://ui.quaengine.com/docs/rust/)

## 用 TSX 写同一个菜单

```tsx
import { Button, Column, Text } from '@quajs/quaui'
import { compileQuiTsxProjection } from '@quajs/quaui/runtime'
import { createDomSurface } from '@quajs/quaui/web'

function mountMenu(stage: HTMLElement, resume: () => void) {
  const menu = <Column style={{ width: 240, height: 100, gap: 8 }}>
    <Text width={240} height={24}>Paused</Text>
    <Button id="resume" onClick="resume" style={{
      width: 160, height: 44, backgroundColor: '#a34161', color: '#ffffff',
      ':hover': { backgroundColor: '#85344f' },
      ':focus-visible': { backgroundColor: '#573361' },
    }}>Continue</Button>
  </Column>
  const dom = createDomSurface({ container: stage, actions: { resume } })
  dom.update(compileQuiTsxProjection(menu).root)
  return dom.dispose
}
```

`style` 接受逻辑像素数值，交互态只填写变化的属性。复用时把对象提取为 `const primary = { … } satisfies UiStyle`。跨页面的选择器规则仍可放在 QSS 样式表。安装说明、带参数的动作与完整挂载示例见 [TSX 入门](https://ui.quaengine.com/docs/tsx/)。

## 选择后端

| 宿主 | 入口 | 接入方式 |
| --- | --- | --- |
| 浏览器 | `@quajs/quaui/web` | 复用真实 DOM 控件，分发意图，管理资源 URL 租约。 |
| 场景图 | `@quajs/quaui/scene` | 将逻辑边界、图片和播放器映射到宿主场景节点。 |
| 原生 | `quaui::renderer` | 实现 `NativePaintHost`，接入绘制、裁剪与命中测试。QuaEngine 的 wgpu 渲染器使用这条路径。 |

两种语言都能描述文字、控件、图片、音视频、`<Embed>` 自定义上屏槽位（TSX `Embed` / `defineQuiEmbed`，Rust `embed`，支持按插槽键在 DOM/场景图/wgpu 原生纹理间动态切换绑定）以及图层效果。宿主提供媒体解码，支持 wgpu 的宿主可按解析后的 CSS 动态规划渲染管线，并仅在需要时对子树应用后处理或 WGSL 着色器。详见[媒体与图层效果](https://ui.quaengine.com/docs/media/)和[宿主接入](https://ui.quaengine.com/docs/hosts/)。

QSS 实现了[有明确范围的 CSS 子集](https://ui.quaengine.com/docs/layout/)。[属性注册表](src/compiler/registry/qss.ts)与[验收用例](test/qss-acceptance.test.ts)记录了支持的语法。`@quajs/quaui/compiler` 还提供格式化、诊断和可选的构建期 Sass 支持。

## 运行完整应用

[examples/todo](examples/todo) 是同一布局写了两遍的待办清单：TSX 版本运行在浏览器中，Rust 版本运行在原生 wgpu 窗口中。它涵盖文字输入、筛选、滚动列表和切换按钮。测试会让两个版本重放同一段操作，并要求得到完全相同的界面树。

```sh
pnpm --dir examples/todo/web install --frozen-lockfile && pnpm --dir examples/todo/web dev
cargo run --release --manifest-path examples/todo/native/Cargo.toml
```

## 开发与验证

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm exec playwright install chromium
pnpm test:chromium
cargo test --locked --manifest-path native/Cargo.toml
```

[Rust 样例](native/examples/support/parity.rs)与 [TSX 样例](test/fixtures/authoring.tsx)覆盖相同的几何、层叠和媒体请求。Chromium 测试使用独立的 HTML 与 CSS 作为绘制参照。文档站开发见 [docs/README.md](docs/README.md)，项目许可见 [Apache 2.0](LICENSE)。
