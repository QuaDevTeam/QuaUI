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

Rust 项目用 `cargo add quaui` 安装 [`quaui`](https://crates.io/crates/quaui)，TSX 项目用 `pnpm add @quajs/quaui`。桌面宿主可按需添加 `quaui-desktop`、`quaui-display` 和 `quaui-vector`。

当前分支对应 `@quajs/quaui` 0.3，并包含尚未发布的 Rust API。升级、使用已发布的 crate 或维护自定义宿主时，请参阅[升级指南](docs/content/docs/migration.md)。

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

在页面上打开表单时，Rust 可用 `dialog`、`drawer`、`popup`，TSX 可用 `Dialog`、`Drawer`、`Popup`。两端共享遮罩关闭、Tab 导航和焦点恢复规则。参见 [Rust 示例](docs/content/docs/rust.md#焦点与对话框) 和 [TSX 示例](docs/content/docs/tsx.md#焦点与对话框)。

面板和遮罩默认透明，可以自定义容器、页头、关闭按钮和页脚。密码框的显隐由应用控制，按钮样式可自行设计。使用 `FilePicker` / `file_picker` 可以通过自定义按钮打开系统文件选择器。

任意按钮都可以直接选文件。Web 在用户点击时调用 `@quajs/quaui/web` 的 `pickFiles()`，桌面端启用 `file-picker` 特性后在 UI 线程调用 `quaui_desktop::FilePickerOptions::default().pick_files(None)`。也可以[按 ID 打开隐藏的选择器](docs/content/docs/hosts.md#文件选择)。选择窗口由系统绘制。

用 `List` 和 `ListItem`（Rust 为 `list` 和 `list_item`）构建滚动列表。等高长列表可用 [`VirtualList` 和 `virtual_list`](docs/content/docs/layout-state.md#虚拟列表模式)，只渲染可见行和少量相邻行。

## 选择后端

| 宿主 | 入口 | 接入方式 |
| --- | --- | --- |
| 浏览器 | `@quajs/quaui/web` | 复用真实 DOM 控件、SVG/位图图片与 2D 矢量 `Canvas`，分发意图，管理资源 URL 租约。 |
| 场景图 | `@quajs/quaui/scene` | 将逻辑边界、图片、`Canvas` 绘制与播放器映射到宿主场景节点。 |
| 桌面与离屏 | `quaui-desktop` | 配置原生窗口、独立浮窗、窗口通信与可选的 `wgpu 30` 呈现。 |
| GPU 矢量（SVG 与 `Canvas`） | `quaui-vector` | 基于 `wgpu 30`（`vello`）渲染 `.svg`/`.svgz` 图片与 `Canvas` 矢量画布，内置 L1/L2/L3 缓存。 |
| 原生 | `quaui::renderer` | 实现 `NativePaintHost`，接入绘制、裁剪与命中测试。QuaEngine 的 wgpu 渲染器使用这条路径。 |

两种语言都能描述文字、控件、位图与 SVG 矢量图片（`Image` 自动识别 `.svg`/`.svgz`）、音视频、2D 矢量 `Canvas` 画布、`<Embed>` 自定义上屏槽位（TSX `Embed` / `defineQuiEmbed`，Rust `embed`，支持按插槽键在 DOM/场景图/wgpu 原生纹理间动态切换绑定）以及 WGSL 图层效果（支持 `LayerShader::data` 只读浮点存储缓冲）。宿主提供媒体解码，支持 wgpu 的宿主可按解析后的 CSS 动态规划渲染管线，并仅在需要时对子树应用后处理或 WGSL 着色器。详见[媒体与图层效果](https://ui.quaengine.com/docs/media/)和[宿主接入](https://ui.quaengine.com/docs/hosts/)。

QSS 实现了[有明确范围的 CSS 子集](https://ui.quaengine.com/docs/layout/)。[属性注册表](src/compiler/registry/qss.ts)与[验收用例](test/qss-acceptance.test.ts)记录了支持的语法。`@quajs/quaui/compiler` 还提供格式化、诊断和可选的构建期 Sass 支持。

## 运行完整应用

[examples/todo](examples/todo) 是同一布局写了两遍的待办清单：TSX 版本运行在浏览器中，Rust 版本运行在原生 wgpu 窗口中。它涵盖文字输入、筛选、滚动列表和切换按钮。测试会让两个版本重放同一段操作，并要求得到完全相同的界面树。

```sh
pnpm --dir examples/todo/web install --frozen-lockfile && pnpm --dir examples/todo/web dev
cargo run --release --manifest-path examples/todo/native/Cargo.toml
```

在 Cargo 命令后追加 `-- --multi-window`，可同时打开主窗口和同步待办事项的浮窗。追加 `-- --floating` 可单独打开浮窗，`-- --floating --headless palette.png` 可离屏导出。窗口配置可用 `mode: "fullscreen"` 开启无边框全屏，并在支持的显示器上自动选择 VRR 呈现。每个窗口可配置系统标题栏、逐像素透明、圆角、尺寸范围及系统按钮权限。Rust 和 TSX 组件共用挂载、更新、卸载意图。[桌面宿主与生命周期指南](docs/content/docs/hosts.md)

布局和命中测试使用逻辑像素。调整窗口后，各窗口按所在显示器的密度绘制文字与图形。Web 宿主可用 `observeDomViewport` 跟踪挂载容器。追加 `-- --headless todo.png --scale 1.5`，可将 480 × 640 的示例导出为 720 × 960 物理像素的图片。

## 工程目录结构

| 目录 | 职责 |
| --- | --- |
| `src/` | TypeScript JSX 运行时、QSS/Sass 编译器、逻辑布局，以及浏览器 DOM（`web/`）与场景图（`scene/`）后端（`@quajs/quaui`）。 |
| `test/` | Vitest 对等/单元测试、跨语言样例（`test/fixtures/`）及 Playwright Chromium 测试集（`test/chromium/`）。 |
| `native/` | 纯 Rust 核心 crate `quaui`（Rust 构建器、Taffy 布局、表面契约、`NativePaintHost` 与可选 `wgpu 30` 着色器管线）。 |
| `vector/` | 可选 `quaui-vector` crate（基于 `wgpu 30` + `vello` 的 GPU SVG 图片与 `Canvas` 矢量渲染及缓存）。 |
| `desktop/` | 可选 `quaui-desktop` crate（`winit 0.30` 窗口管理、透明圆角客户区与可选 `wgpu 30` 呈现）。 |
| `display/` | 可选 `quaui-display` crate（系统显示器刷新率与全屏 VRR 能力检测）。 |
| `examples/todo/` | 使用 TSX（`web/`）与 Rust（`native/`）双端实现的完整待办清单示例。 |
| `docs/` | 中英双语 svedocs 文档站（`ui.quaengine.com`）。 |
| `bench/` | 原生与 Web 端布局及绘制性能基准测试。 |

## 开发与验证

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm exec playwright install chromium
pnpm test:chromium
cargo test --locked --manifest-path native/Cargo.toml
cargo test --locked --manifest-path native/Cargo.toml --features wgpu
cargo test --locked --manifest-path vector/Cargo.toml
cargo test --locked --manifest-path desktop/Cargo.toml --all-features
```

在有窗口管理器的桌面上，设置 `QUAUI_TEST_DISPLAY=1` 后运行桌面测试，即可验证原生窗口的创建、运行时更新和独立关闭。

[Rust 样例](native/examples/support/parity.rs)与 [TSX 样例](test/fixtures/authoring.tsx)覆盖相同的几何、层叠和媒体请求。Chromium 测试使用独立的 HTML 与 CSS 作为绘制参照。文档站开发见 [docs/README.md](docs/README.md)，项目许可见 [Apache 2.0](LICENSE)。
