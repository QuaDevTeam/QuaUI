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

<p align="center"><a href="https://ui.quaengine.com/">在线示例</a> · <a href="https://ui.quaengine.com/docs/rust/">Rust 入门</a> · <a href="https://ui.quaengine.com/docs/tsx/">TSX 入门</a> · <a href="README.md">English</a></p>

## 用 Rust 写一个菜单

```rust
use quaui::prelude::*;

fn menu() -> Result<Surface, LayoutError> {
    column("menu")
        .size(240.0, 100.0)
        .gap(8.0)
        .child(text("title", "Paused").size(240.0, 24.0))
        .child(button("resume", "Continue").size(160.0, 44.0).on_click("resume"))
        .compile(240.0, 100.0)
}
```

`quaui` crate 位于 [native/](native)。导入一个 prelude 就能构造控件、设置样式并绑定意图。调用 `surface.paint(&mut host)` 将结果交给宿主，宿主负责绘制并处理 `resume`。内容或布局输入改变时，重新编译一次即可。

## 用 TSX 与 QSS 表达同一组控件

```tsx
import { Button, Column, Text, makeIntent } from '@quajs/quaui'
import { analyzeQssSource, compileQuiTsxProjection } from '@quajs/quaui/runtime'

const tree = (
  <Column id="menu">
    <Text id="title">Paused</Text>
    <Button id="resume" onClick={makeIntent('ui/intent', 'resume')}>Continue</Button>
  </Column>
)
const qss = analyzeQssSource(`
  Column { width: 240px; height: 100px; gap: 8px; }
  Text { width: 240px; height: 24px; }
  Button { width: 160px; height: 44px; }
`)
const surface = compileQuiTsxProjection(tree, { qss })
```

在 TypeScript 配置中设置 `jsx: "react-jsx"` 和 `jsxImportSource: "@quajs/quaui"`。使用 `@quajs/quaui/web` 的 `createDomSurface` 挂载 `surface.root`，状态变化后更新，卸载时释放。[TSX 入门](https://ui.quaengine.com/docs/tsx/) 提供安装命令与完整的浏览器示例。

## 选择后端

| 宿主 | 入口 | 接入方式 |
| --- | --- | --- |
| 浏览器 | `@quajs/quaui/web` | 复用真实 DOM 控件，分发意图，管理资源 URL 租约。 |
| 场景图 | `@quajs/quaui/scene` | 将逻辑边界、图片和播放器映射到宿主场景节点。 |
| 原生 | `quaui::renderer` | 实现 `NativePaintHost`，接入绘制、裁剪与命中测试。QuaEngine 的 wgpu 渲染器使用这条路径。 |

两种语言都能描述文字、控件、图片、音视频和图层效果。宿主提供媒体解码，支持 wgpu 的宿主可对子树应用 WGSL 着色器。详见[媒体与图层效果](https://ui.quaengine.com/docs/media/)和[宿主接入](https://ui.quaengine.com/docs/hosts/)。

QSS 实现了[有明确范围的 CSS 子集](https://ui.quaengine.com/docs/layout/)。[属性注册表](src/compiler/registry/qss.ts)与[验收用例](test/qss-acceptance.test.ts)记录了支持的语法。`@quajs/quaui/compiler` 还提供格式化、诊断和可选的构建期 Sass 支持。

## 开发与验证

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm exec playwright install chromium
pnpm test:chromium
cargo test --locked --manifest-path native/Cargo.toml
```

[Rust 样例](native/examples/support/parity.rs)与 [TSX 样例](test/fixtures/authoring.tsx)覆盖相同的几何、层叠和媒体请求。Chromium 测试使用独立的 HTML 与 CSS 作为绘制参照。文档站开发见 [docs/README.md](docs/README.md)，项目许可见 [Apache 2.0](LICENSE)。
