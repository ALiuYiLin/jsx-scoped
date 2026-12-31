# jsx-scoped —— 面向 JSX/TSX 的 Vue-like scoped 样式工具链

让 React 等 JSX 框架获得 **Vue SFC scoped** 一样的样式隔离能力：

- Scope hash 采用 Vue 官方 `componentIdGenerator: 'filepath'` 模式：
  **项目根目录相对路径 → SHA-256 → 前 8 位**，开发与生产一致；
- 组件内所有 JSX DOM 元素自动注入唯一属性 `data-v-xxxxxxxx`；
- 组件关联的 `*.scoped.{css,scss,sass,less}` 样式与内联 `<style scoped>`，
  所有选择器自动追加 `[data-v-xxxxxxxx]`；
- 支持外部样式导入 + 内联 `<style scoped>`（含 `lang="scss"/"less"/...`），
  支持 css / scss / sass / less。
- CSS 选择器改写内置自 Vue 3.5.43 的 scoped PostCSS 插件，规则与 Vue 保持一致。

## 仓库结构（pnpm monorepo + tsup）

```
jsx-scoped/
├─ packages/
│  ├─ babel/     → @10coding/plugin-jsx-scoped      # Babel 插件：注入 data-v-{hash}
│  ├─ postcss/   → @10coding/postcss-jsx-scoped     # PostCSS 插件：选择器追加 [data-v-{hash}]
│  └─ vite/      → @10coding/vite-plugin-jsx-scoped # Vite 主入口：编排以上两者 + 预处理编译
└─ playground/
   ├─ react/     → React 示例（demo.tsx + demo.scoped.scss 等）
   ├─ solid/     → Solid 示例（验证非 React 的 JSX 框架同样生效）
   └─ vue/       → Vue JSX 示例（Vue 3 + @vitejs/plugin-vue-jsx）
```

> 框架无关性：管线在 JSX AST 层工作（hash 种子 = 相对项目根的组件路径、注入属性/提取内联
> style、css 选择器追加），不依赖具体运行时——React、Solid、Vue JSX 示例均已实测通过
> （Vue 侧还额外验证了 `verify` 脚本：dev SSR 渲染断言 + dev HTTP 拉取虚拟 css 模块）。

## 快速开始

```bash
pnpm install
pnpm build          # 构建三个包
pnpm demo           # 启动 React 示例（vite dev）
pnpm build:demo     # 生产构建 React 示例
pnpm demo:solid     # 启动 Solid 示例
pnpm build:demo:solid # 生产构建 Solid 示例
pnpm demo:vue         # 启动 Vue JSX 示例
pnpm build:demo:vue   # 生产构建 Vue JSX 示例
pnpm verify:demo:vue  # Vue JSX 示例校验（dev SSR 渲染断言 + dev HTTP 虚拟 css 断言）
```

React 示例包含：外部 `*.scoped.scss`、外部 `*.scoped.less`、外部 `*.scoped.css`、
组件内联 `<style scoped>`（纯 css）与 `<style scoped lang="scss">`（sass 嵌套）、
全局非 scoped css，以及自定义组件接收并展开父级 `data-v-*` 的 child-root 继承。

Solid 示例包含：外部 `*.scoped.scss` + 内联 `<style scoped lang="scss">` +
自定义组件展开父级 `data-v-*`（child-root），用于验证样式隔离在非 React 的 JSX
框架下依然有效。

Vue JSX 示例（`playground/vue`）包含：外部 `*.scoped.scss` / `*.scoped.less` /
`*.scoped.css`、内联 `<style scoped>`（css）与 `<style scoped lang="scss">`、
以及 Vue 的 **attrs 透传零改造 child-root 继承**，详见
[playground/vue/README.md](./playground/vue/README.md)。

## 发布（changesets）

三个可发布包（`@10coding/plugin-jsx-scoped`、`@10coding/postcss-jsx-scoped`、
`@10coding/vite-plugin-jsx-scoped`）用 [changesets](https://github.com/changesets/changesets)
管理版本与发布；示例应用为 private 包，不参与版本号变更与发布。

**一条命令发布**（`pnpm release` = 预构建 + 自动 version + publish）：

```bash
pnpm changeset   # 1. 写变更集（.changeset/*.md）—— 之后随时可发布
pnpm release     # 2. 预构建 → changeset version（消费 md、升版本、生成 CHANGELOG、
                 #    自动 git commit）→ changeset publish（发 npm + 打 git tag）
```

> 说明：`.changeset/*.md` 只是待发布清单，`changeset publish` 本身不消费它；
> release 脚本内置了 `changeset version` 才会真正升版本。`commit: true` 让
> version 自动提交（发布前请保持工作区干净）。若想手动分步（先审版本变更再发）：
> `pnpm version:packages` 提交后，再执行 `pnpm build && changeset publish`。

- 三个包的 `prepublishOnly: pnpm build` 保证发布前先出 dist（预构建）；
  `pnpm publish:packages`（`pnpm -r publish`）等价入口，同样会先执行各包预构建。
- 配置见 `.changeset/config.json`：`access: public`（`@10coding` scope 需公开发布）、
  `baseBranch: master`；发布需要 npm 仓库凭据（如 `NPM_TOKEN` 环境变量）。

## 在项目里使用

```ts
// vite.config.ts —— 注意：jsxScoped 必须排在 react() 之前
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import jsxScoped from '@10coding/vite-plugin-jsx-scoped'

export default defineConfig({
  plugins: [jsxScoped(), react()],
  css: {
    preprocessorOptions: {
      scss: { additionalData: '$brand: #4f46e5;\n' }, // 照常生效
    },
  },
})
```

> 兼容 **Vite 5 / 6 / 7 / 8**（`playground/vue` 的 verify 在 Vite 6.4.3 与 8.2.2
> 下逐项一致：dev、HMR、`resolve.alias`、生产产物）。

组件侧写法：

```tsx
// src/demo/demo.tsx
import './demo.scoped.scss' // 命名约定触发 scoped

export default function Demo() {
  return (
    <section className="demo">
      <h2 className="demo__title">标题</h2>
      {/* 内联 scoped 样式同样支持 */}
      <style scoped>{`.demo__tip { color: teal; }`}</style>
    </section>
  )
}
```

### 类型声明（消除 `*.scoped.*` 导入的 TS2307）

`*.scoped.scss` 等命名约定没有内置 TS 声明，在 tsconfig `types` 引入本插件自带的
模块声明文件即可（可选配合 `noUncheckedSideEffectImports` 严格检查）：

```jsonc
{
  "compilerOptions": {
    "types": ["vite/client", "@10coding/vite-plugin-jsx-scoped/client"],
    "noUncheckedSideEffectImports": true
  }
}
```

```scss
// src/demo/demo.scoped.scss —— 编译后每条选择器都追加 [data-v-<hash>]
.demo {
  &__title { color: $brand; }
  &:hover { box-shadow: ...; }
  @media (max-width: 640px) { padding: 12px; }
}
@keyframes pulse { from { opacity: 1; } to { opacity: 0.5; } } // keyframes 帧选择器不会被追加
```

## 在 Vue JSX 项目中使用

Vue 3 + `@vitejs/plugin-vue-jsx` 下同样适用（`playground/vue` 示例已实测）：

```ts
// vite.config.ts —— 与 React 一样：jsxScoped() 必须排在 vueJsx() 之前
import vueJsx from '@vitejs/plugin-vue-jsx'
import jsxScoped from '@10coding/vite-plugin-jsx-scoped'

export default defineConfig({
  plugins: [jsxScoped(), vueJsx()],
})
```

```jsonc
// tsconfig.json —— Vue JSX 需要 preserve + jsxImportSource
{ "compilerOptions": { "jsx": "preserve", "jsxImportSource": "vue" } }
```

组件写法与 React 版一致，只是用 `class`、自定义组件的 props 用 `defineComponent`
声明；`<style scoped lang="scss">` 不需要额外类型声明（Vue 自带的
`StyleHTMLAttributes` 本就有 `scoped`）。纯 JSX 项目只需要 `@vitejs/plugin-vue-jsx`，
项目里同时有 `.vue` 文件时按 `[jsxScoped(), vueJsx(), vue()]` 追加即可。

Vue 特有的两点（原理与限制见 [playground/vue/README.md](./playground/vue/README.md)）：

- **child-root 继承可以零改造**：自定义组件标签默认注入 `data-v-{父hash}`，Vue 的
  **attrs 透传**会把它合并到子组件唯一根元素上，子组件不需要写任何 scoped 专用代码。
  限制：仅单根组件生效（多根 / Fragment 根会触发 Vue 的继承警告）。
- **自定义属性对**：如果配置了 `scopedAttr`（例如返回 `['scopedId', hash]`），
  Vue 仍会按普通 attrs 透传；需要子组件声明并消费对应 prop 时，按 Vue 的方式声明即可。

## 内联 `<style scoped>` 样式隔离用法

内联样式与外部 `*.scoped.*` 完全等价：同样以组件文件路径生成 scope hash；
`<style scoped>` 标签会在编译期被**提取并移除**（不会渲染成真实 `<style>` 节点），
样式由 Vite css 管线注入（dev 注入 + HMR、build 抽取进 css 产物）。

```tsx
export default function Demo() {
  return (
    <section className="demo">
      {/* 写法一：纯 css —— 不需要写 lang */}
      <style scoped>{`
        .demo__tip { color: teal; }
        .demo__tip::before { content: '◆ '; }
      `}</style>

      {/* 写法二：scss 嵌套 —— 必须声明 lang="scss" */}
      <style scoped lang="scss">{`
        .panel {
          padding: 8px;
          .panel__title { font-weight: 700; } // 嵌套由 sass 先编译展开
          &:hover { border-color: #4f46e5; }
        }
      `}</style>

      {/* 写法三：less */}
      <style scoped lang="less">{`
        @brand: #0ea5e9;
        .badge { color: @brand; }
      `}</style>
    </section>
  )
}
```

### 识别规则

| 写法 | 处理方式 |
| --- | --- |
| `<style scoped>` | ✅ 按 **css** 处理（lang 缺省） |
| `<style scoped lang="scss">` / `"sass"` / `"less"` / `"css"` | ✅ 先由对应预处理器编译成普通 CSS，再追加 `[data-v-{hash}]` |
| `<style ...>`（不带 `scoped`） | ❌ 不进入 scoped 流水线，原样留在 JSX 中 |
| `lang` 与 `scoped` 顺序任意、大小写不敏感 | ✅ |
| `lang={'scss'}`（表达式写法） | ⚠️ 不识别，会按 css 处理（lang 需为字符串字面量） |

### 约束

- **触发条件 = 属性名 `scoped` 存在**（与 Vue 布尔属性语义一致，不看值）。
  请直接写 `scoped`，不要写 `scoped={false}`——属性存在即视为开启。
- 内容必须为**静态文本**：直接写文本，或用 `{'字符串'}` / 无插值模板字符串包一层；
  含 JS 表达式插值会在构建期直接报错。
- 同一组件里外部 `*.scoped.*` 与内联 `<style scoped>` 可以混用，全部复用同一
  `data-v-{hash}`。外部 scoped 文件**只允许导入一个**，多出的直接报错；
  内联 `<style scoped>` 不参与这个限制，由用户自行组织。
- `lang` 决定预处理方式：`scss`→sass、`sass`→sass 缩进语法、`less`→less，
  未知/缺省一律按 css。

## 处理流程（分阶段）

| 阶段 | 输入 | 动作 | 输出 |
| --- | --- | --- | --- |
| 1. Vite transform 扫描 | tsx/jsx 源码 + 组件路径 + Vite root | 匹配 `*.scoped.(css\|scss\|sass\|less)` 导入、扫描 `<style scoped>`；命中即用 **sha256(相对 root 的组件路径)** 前 8 位生成 `data-v-{hash}` 并登记 | 标记开启 + ComponentScopeInfo |
| 2. Babel 插件（@10coding/plugin-jsx-scoped） | JSX AST + 组件路径/scopeAttr | 给 JSX DOM 元素注入 `data-v-{hash}`；自定义组件默认同样注入 `data-v-{hash}`，可用 `scopedAttr` 换成自定义属性对；跳过 Fragment、文本、`<style>`；同名属性覆盖 | 修改后的 JSX AST |
| 3. 样式编译（Vite 插件 load） | 样式资源 + ComponentScopeInfo | scss/sass → sass；less → less；css 直用；**先编译成普通 CSS** | 纯 CSS |
| 4. PostCSS 插件（@10coding/postcss-jsx-scoped） | CSS AST + scopeAttr | 内置 Vue 3.5.43 scoped 插件：普通选择器、`:deep/:slotted/:global`、容器伪类、通配符、`@keyframes` 等规则均与 Vue 一致 | 最终 scoped CSS |

> 在 Vite 中，第 3、4 步由 `@10coding/vite-plugin-jsx-scoped` 的虚拟 css 模块完成：
> 组件里的 scoped 导入被改写到虚拟模块，load 阶段读原文件 → 预处理 → 交给
> postcss 插件追加属性 → 以普通 `.css` 模块交还 Vite css 管线
> （dev 注入 + HMR、build 抽取 css 产物均由 Vite 原生完成）。

## 数据对象

```ts
interface ComponentScopeInfo {
  componentFilePath: string // 组件文件路径
  scopeHash: string         // sha256(相对项目根的路径) 前 8 位
  scopeAttr: string         // 完整属性名 data-v-xxxxxxxx
  styleResources: Array<{
    type: 'external-file' | 'inline-style'
    filePath?: string            // 外部样式磁盘路径
    inlineStyleContent?: string  // 内联样式源码文本
    lang?: 'css' | 'scss' | 'sass' | 'less'
  }>
}

// vite 插件内部：Map<组件绝对路径, ComponentScopeInfo> + Map<css路径, 归属组件>
```

## 边界条件与异常处理

1. **一个组件多个外部 scoped 文件**：只允许导入一个 `*.scoped.*`，多出的直接抛出
   构建错误。内联 `<style scoped>` 不参与这个限制，由用户自行处理。
2. **多个组件导入同一份 scoped 样式**：构建抛错
   （`scoped 样式文件被多个组件共享`），`*.scoped.*` 属于组件私有资源。
3. **@import 引入的外部样式**：不会自动追加 scope hash（与 Vue scoped 行为一致；
   scss/less 里的 `@import` 由编译器内联时同样不追加）。
4. **没有开启标记的组件**：跳过全部流程，源码零改动。
5. **内联 `<style scoped>` 无 lang**：按 css 处理。

## 配置项（vite 插件）

```ts
interface JsxScopedViteOptions {
  /** 自定义组件标签上注入的属性对，默认 (hash) => [`data-v-${hash}`, ''] */
  scopedAttr?: (hash: string) => readonly [name: string, value: string]
  /** 「变量当标签」marker 属性名，默认 'direct-scoped' */
  directAttr?: string
  /** 会话级共享状态 registry / 是否独占新 registry */
  registry?: JsxScopedRegistry
  isolated?: boolean
}
```

## 各包文档

- [packages/babel/README.md](./packages/babel/README.md) —— Babel 插件（注入）
- [packages/postcss/README.md](./packages/postcss/README.md) —— PostCSS 插件（追加选择器）
- [packages/vite/README.md](./packages/vite/README.md) —— Vite 插件（编排）

## 组件 scoped（child-root 继承）

自定义组件标签**默认与 DOM 元素一样注入** `<Child data-v-<parentHash>="">`。
子组件需要继承父级 scope 时，把这个属性展开到根元素（React / Solid 手动转发，
Vue 由 attrs 透传自动完成）：

```tsx
// Child.tsx —— 把收到的 data-v-* 透传到根元素
interface ChildProps {
  [key: `data-v-${string}`]: string | undefined
}

export default function Child(scope: ChildProps) {
  return <div className="child-root" {...scope}>…</div>
}
```

```scss
// 父组件 demo.scoped.scss —— .child-root 选择器会被追加父级 [data-v-…]
.child-root { border-left: 4px solid #4f46e5; }
```

### 自定义属性对：`scopedAttr`

默认直接注入 `data-v-{hash}`。如果希望组件标签上换成别的属性，配置一个回调：

```ts
jsxScoped({
  scopedAttr: (hash) => ['scopedId', hash],
})
```

```tsx
<Child className="abc" />
// 编译后：<Child className="abc" scopedId="<hash>" />
```

回调收到的是原始 hash（不含 `data-v-` 前缀），只作用于自定义组件标签；
DOM 元素始终注入 `data-v-{hash}`。如果仍想传完整的 `data-v-{hash}` 值，把回调
写成 `(hash) => ['scopedId', 'data-v-' + hash]` 即可。

### 变量当标签：`<Comp direct-scoped />`

默认情况下自定义组件已经直接注入 `data-v-{hash}`，因此原生变量标签通常不需要
marker。只有配置了 `scopedAttr` 时，marker 才用于强制某处仍按默认 DOM 方式注入：

```tsx
<Comp direct-scoped className="vp-button">按钮</Comp>
// → 产物：<Comp data-v-xxxxxxxx="" className="vp-button">…  （marker 已移除）
```

marker 为编译期指令、不泄漏为 prop；属性名可经 `directAttr`
配置。详见 [packages/babel/README.md](./packages/babel/README.md#变量当标签comp-direct-scoped-)。

## 已知限制（v1）

- 样式隔离只作用于「本文件里书写的 JSX 元素」。跨文件组件内部 DOM 默认不带
  父组件 scope 属性；需要时把父级 `data-v-*` 展开到子组件根元素（Vue 会自动
  attrs 透传），或使用 `:deep(...)`。
- 内联 `<style scoped>` / scoped css 文件里的相对 `url(...)`、css `@import`
  以虚拟模块路径为基准，可能无法正确解析；**推荐资源引用走绝对路径或经
  Vite 资源管线处理**（scss/less 的 `@import` 由编译器内联，不受影响）。
- 内联 `<style scoped>` 内容需为静态文本（不支持 JS 表达式插值），
  `lang` 需为字符串字面量（如 `lang="scss"`）。
- scope 属性在 dev 与 build 行为一致（都会照常注入）。

## License

MIT
