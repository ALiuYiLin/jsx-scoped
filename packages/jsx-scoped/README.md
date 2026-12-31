# @10coding/jsx-scoped

Vue-like scoped styles for JSX/TSX in one package:

- **Vite 插件（默认入口）**：在 Vite 管线内组合 JSX 与 CSS；
- **`/babel`**：JSX 属性注入插件与 hash 工具；
- **`/postcss`**：选择器追加 scope 属性的 PostCSS 插件；
- **`/client`**：`*.scoped.*` 的 TypeScript 模块声明。

## 安装

```bash
pnpm add -D @10coding/jsx-scoped
```

用到 scss / sass / less 时再安装对应编译器：

```bash
pnpm add -D sass less
```

## 入口

| 入口 | 用途 |
| --- | --- |
| `@10coding/jsx-scoped` | Vite 插件（默认入口） |
| `@10coding/jsx-scoped/babel` | Babel 插件 + hash 工具 |
| `@10coding/jsx-scoped/postcss` | PostCSS 插件 + `transformScopedCss` |
| `@10coding/jsx-scoped/client` | `*.scoped.*` TS 类型声明 |

## Vite 用法

```ts
// vite.config.ts —— jsxScoped 必须在 react() / solid() / vueJsx() 之前
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import jsxScoped from '@10coding/jsx-scoped'

export default defineConfig({
  plugins: [jsxScoped(), react()],
})
```

支持 Vite 5 / 6 / 7 / 8。`package.json` 中 `vite` 是可选 peer；使用这个入口时项目中
本来就需要安装 Vite。

### 类型声明（消除 TS2307）

```jsonc
// tsconfig.json
{
  "compilerOptions": {
    "types": ["vite/client", "@10coding/jsx-scoped/client"]
  }
}
```

### 两种 scoped 样式来源

```tsx
// 外部 scoped 样式（一个组件只允许一个）
import './demo.scoped.scss'

export default function Demo() {
  return (
    <section className="demo">
      <Child />
      {/* 内联 scoped 样式，可写多个 */}
      <style scoped lang="scss">{`.demo { color: teal; }`}</style>
    </section>
  )
}
```

- 仅 `*.scoped.{css,scss,sass,less}` 参与 scope；
- 每个组件只允许一个外部 scoped 文件，多出的直接报错；
- 内联 `<style scoped>` 不参与这个数量限制；
- 同一份外部 scoped 文件只能属于一个组件；
- 路径解析优先 `resolve.alias`，再相对 / 绝对路径；
- scss / less 会先编译成普通 CSS，再交给 PostCSS 规则处理。

### 注入规则

DOM 元素和自定义组件标签默认都会得到 `data-v-{hash}=""`：

```tsx
<section className="demo" data-v-xxxxxxxx="">
  <Child className="abc" data-v-xxxxxxxx="" />
</section>
```

自定义组件可以把收到的 `data-v-*` 展开到自己的 DOM 上；Vue JSX 的 attrs 透传可以
自动完成这一步。

#### 自定义组件属性对：`scopedAttr`

```ts
jsxScoped({
  scopedAttr: (hash) => ['scopedId', hash],
})
```

```tsx
<Child className="abc" />
// → <Child className="abc" scopedId="<hash>" />
```

- 回调只作用于自定义组件标签，DOM 元素始终注入 `data-v-{hash}`；
- 回调收到原始 hash（不含 `data-v-` 前缀）；
- 返回 `[属性名, 属性值]`，同名属性会被覆盖；
- 想传完整 scope 名时，写成 `(hash) => ['scopedId', 'data-v-' + hash]`。

#### `direct-scoped`

默认自定义组件已经直接注入 `data-v-*`，通常不需要 marker。配置了 `scopedAttr` 后，
marker 可用于让单个标签跳过回调、强制按默认方式注入：

```tsx
<Comp direct-scoped />
// marker 会被移除，只注入 data-v-{hash}=""，不注入 scopedId
```

marker 名可用 `directAttr` 配置，默认 `'direct-scoped'`。

### hash

采用 Vue 官方 `componentIdGenerator: 'filepath'` 模式：

```text
sha256(normalize(path.relative(viteConfig.root, componentFilePath))).slice(0, 8)
```

- 固定 8 位，不含源码内容，开发与生产结果一致；
- 组件文件路径变化 → hash 变化；
- 最终 scope 属性形如 `data-v-3f2a9c1d`。

### CSS 规则

选择器改写规则内置自 Vue 3.5.43 scoped PostCSS 插件，行为与 Vue SFC
`<style scoped>` 一致，包括：

- 普通选择器、逗号列表、伪类 / 伪元素；
- `:deep()` / `::v-deep()`、`:global()` / `::v-global()`、`:slotted()` /
  `::v-slotted()`；
- `>>>`、`/deep/` 老写法仍可用，但会输出弃用告警；
- `:is()` / `:where()` / `:not()` / `:has()` 的递归处理；
- 通配符 `*`、原生 CSS nesting；
- `@keyframes` 名追加 `-{shortId}`，并同步 `animation` / `animation-name`；
- `@media` / `@supports` / `@layer` / `@container` 内规则正常处理。

`:slotted()` 目前只有 CSS 侧输出 `[data-v-x-s]`，JSX 侧尚未注入对应 DOM 属性；
与 Vue 一样，本插件不保证重复处理幂等。

## Babel 用法

```ts
import { transformSync } from '@babel/core'
import jsxScoped from '@10coding/jsx-scoped/babel'

const result = transformSync(code, {
  filename: '/project/src/demo.tsx',
  parserOpts: { plugins: ['typescript', 'jsx'] },
  plugins: [[jsxScoped, { componentFilePath: '/project/src/demo.tsx', root: '/project' }]],
})
```

主要配置：`componentFilePath`、`scopeAttr`、`scopeHash`、`root`、`scopedAttr`、
`directAttr`。`root` 默认 `process.cwd()`，用于 filepath hash。

导出的辅助函数：`generateScopeHash`、`computeScopeAttr`、`createScopeAttr`、
`normalizeComponentPath`、`analyzeScopedUsage` 等。

## PostCSS 用法

```ts
import { transformScopedCss } from '@10coding/jsx-scoped/postcss'

const css = await transformScopedCss(plainCss, 'data-v-3f2a9c1d', {
  from: '/abs/path/to/file.css',
})
```

或作为 PostCSS 插件：

```ts
import postcss from 'postcss'
import postcssJsxScoped from '@10coding/jsx-scoped/postcss'

const result = await postcss([
  postcssJsxScoped({ scopeAttr: 'data-v-3f2a9c1d' }),
]).process(css, { from: '/abs/path/to/file.css' })
```

- 输入必须是已预处理好的普通 CSS；
- 插件选项：`scopeAttr`、`scopeHash`、`resolveScope(from)`；
- 没有解析到 scope 时原样返回；
- 选择器规则与 Vue scoped CSS 一致（见上一条）。

## 自行编排

Vite 插件不对外暴露可编程 pipeline 或 registry。需要脱离 Vite 自行处理生成代码时，
直接组合 `/babel` 与 `/postcss` 两个入口即可。

## 开发

```bash
pnpm --filter @10coding/jsx-scoped build
pnpm --filter @10coding/jsx-scoped typecheck
pnpm --filter @10coding/jsx-scoped test
```

License: MIT。内置的 Vue scoped 规则与 filepath hash 实现见
[THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。
