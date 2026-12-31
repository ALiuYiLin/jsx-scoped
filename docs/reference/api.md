---
title: API 参考
description: jsx-scoped 三包 API —— plugin-jsx-scoped（babel 插件 + hash 工具）、postcss-jsx-scoped（transformScopedCss）、vite-plugin-jsx-scoped（配置项 / JsxScopedPipeline / registry / 导出类型）
---

# API 参考

## @10coding/plugin-jsx-scoped

### 配置项（Babel 插件）

```ts
interface JsxScopedBabelOptions {
  /** 组件文件路径，默认用它计算 data-v-{hash} */
  componentFilePath?: string
  /** 完整 scope 属性名，如 'data-v-3f2a9c1d'（优先级最高） */
  scopeAttr?: string
  /** 仅 hash 部分，如 '3f2a9c1d'，自动补 data-v- 前缀 */
  scopeHash?: string
  /** 项目根目录（计算相对路径 hash），缺省 process.cwd() */
  root?: string
  /** 自定义组件标签上注入的属性对，默认直接注入 [`data-v-${hash}`, ''] */
  scopedAttr?: (hash: string) => readonly [name: string, value: string]
  /** direct-scoped marker 属性名，默认 'direct-scoped' */
  directAttr?: string
}
```

scope 属性名优先级：显式 `scopeAttr` > `scopeHash`（拼前缀）>
`componentFilePath`（相对 `root` 的 SHA-256 前 8 位）。三者都不传则抛错。

### hash 工具函数

```ts
import {
  generateScopeHash,      // (filePath, root?) => 8 位 sha256
  createScopeAttr,        // (hash) => 'data-v-{hash}'
  computeScopeAttr,       // (filePath, root?) => 'data-v-{hash}'
  normalizeComponentPath, // Windows 反斜杠归一化为 '/'
} from '@10coding/plugin-jsx-scoped'
```

## @10coding/postcss-jsx-scoped

选择器改写规则内置自 Vue 3.5.43 `@vue/compiler-sfc` 的 scoped PostCSS 插件
（MIT），行为与 Vue SFC `<style scoped>` 一致。

```ts
import postcss from 'postcss'
import postcssJsxScoped from '@10coding/postcss-jsx-scoped' // PostCSS 插件（默认导出）
import { transformScopedCss } from '@10coding/postcss-jsx-scoped'

// 异步：返回追加好 scope 属性的 css 文本
const css = await transformScopedCss(source, 'data-v-3f2a9c1d', { from: 'x.css' })
```

`transformScopedCss(css, scopeAttr, options?)` 的 options：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `from` | `string` | 文件名（sourcemap / 报错定位用） |

PostCSS 插件工厂选项：`scopeAttr`、`scopeHash`、`resolveScope(from)`。
与 Vue 一致，最终属性名固定为 `data-v-xxxxxxxx`。

选择器规则（与 Vue 一致）：

```css
.parent :deep(.child) { }    /* → .parent[data-v-x] .child */
:deep(.child) { }            /* → [data-v-x] .child */
:global(.foo) { }            /* → .foo */
:slotted(.foo) { }           /* → .foo[data-v-x-s]（仅 CSS 侧） */
```

- `:deep()` / `::v-deep()`、`:global()` / `::v-global()`、`:slotted()` /
  `::v-slotted()` 均支持；`>>>`、`/deep/` 老写法仍可用但会输出弃用告警；
- `:is()` / `:where()` / `:not()` / `:has()` 会递归处理，并支持其中嵌套 `:deep()`；
- `*`、尾部伪元素、原生 CSS nesting 均按 Vue 的规则处理；
- `@keyframes` 名追加 `-{shortId}`（不再带 `data-v-` 前缀），`animation` /
  `animation-name` 引用同步改写；没有关闭开关；
- 与 Vue 一样，本插件不保证重复执行幂等；`>>>`、`::v-deep` 等旧写法的兼容行为
  也以 Vue 为准；
- `:slotted()` 目前只有 CSS 侧 `-s` 属性支持，JSX 侧尚未注入对应 DOM 属性。

完整规则见 [PostCSS README](https://github.com/ALiuYiLin/jsx-scoped/blob/master/packages/postcss/README.md)。

## @10coding/vite-plugin-jsx-scoped

### 配置项

```ts
interface JsxScopedViteOptions {
  /** 自定义组件标签上注入的属性对；默认直接注入 data-v-{hash} */
  scopedAttr?: (hash: string) => readonly [name: string, value: string]
  /** direct-scoped marker 属性名，默认 'direct-scoped' */
  directAttr?: string
  /** 会话级共享状态 registry */
  registry?: JsxScopedRegistry
  /** true 时本实例独占全新 registry */
  isolated?: boolean
}
```

优先级：显式 `registry` > `isolated: true`（新建）> 进程级默认单例。

scope hash 采用 Vue 官方 `componentIdGenerator: 'filepath'` 模式：
`sha256(normalize(path.relative(root, componentFilePath))).slice(0, 8)`。
Vite 插件使用 `config.root`；未绑定 Vite config 的编程式 pipeline 使用
`process.cwd()`。

### scoped 样式导入的路径解析

外部 `*.scoped.*` 导入的 specifier 按 **vite 自身的解析顺序** 解析成磁盘真实路径：

1. `resolve.alias`（如 `@` → `src`）—— 插件在 `configResolved` 时读取同一份配置，
   支持字符串与正则写法，语义对齐 `@rollup/plugin-alias`（精确匹配或 `find/` 前缀）；
2. 相对路径（`./x.scoped.css`）与绝对路径。

命中 alias 但文件不存在、以及裸包名（`some-pkg/x.scoped.css`）不参与 scope，插件
会给出「已跳过 scoped 化」的警告。别名与相对路径指向同一文件时完全等价 ——
「同一份 css 只允许一个组件导入」也按解析后的真实路径判定。

### client 模块声明

`@10coding/vite-plugin-jsx-scoped/client` 声明了 `*.scoped.{css,scss,sass,less}`
模块类型；在 tsconfig `types` 引入即可（见[快速开始](/guide/getting-started)）。

### 编程式复用：JsxScopedPipeline

```ts
import {
  createJsxScopedPipeline,   // 工厂
  JsxScopedPipeline,         // 类
  createJsxScopedRegistry,
  getDefaultJsxScopedRegistry,
  parseVirtualId,
} from '@10coding/vite-plugin-jsx-scoped'

const core = createJsxScopedPipeline() // 默认共享进程级 registry；未绑定配置时 root = process.cwd()
const result = core.transform(tsxText, '/abs/path/page.md')
// result: TransformScopedResult
// {
//   enabled, code, map,
//   warnings: string[], parseError?,
//   scopeAttr?, scopeHash?,
//   virtualIds: string[]        // 不含 \0 前缀
// }

const site = createJsxScopedPipeline()        // 另一实例共享同一单例
const css = await site.load(result.virtualIds[0]) // 已追加 [data-v-{hash}]

const parsed = parseVirtualId(result.virtualIds[0])
// { kind: 'file'|'inline', cssRealPath/componentFilePath, index }
```

未命中 transform 登记且文件不存在时，`load` 返回带友好说明的错误。

### JsxScopedRegistry（会话状态）

持有 6 份状态：`cssOwners`（文件归属）、`virtualModulesByCss` 与
`inlineModulesByComponent`（HMR 失效映射）、`inlineSourcesByComponent`
（内联样式登记）、`scopeHashes`（filepath hash 缓存）、`warnedKeys`（提示去重）。

```ts
const R = createJsxScopedRegistry()  // 全新独立 registry（显式共享给多个实例用）
getDefaultJsxScopedRegistry()        // 进程级默认单例

R.reset()   // 清空全部会话状态（保留 Map/Set 引用，实例可继续复用）
R.dispose() // reset 的语义别名：本 registry 不再使用
```

生命周期：Vite 插件在 dev server `close` 与单次 build（`closeBundle`，watch 模式
除外）后自动 `dispose()` 其**自建** registry；显式传入 `options.registry` 时归调用方，
插件不自动清理。编程式/测试在 teardown 手动调用。清空后旧虚拟 id 无法 load。

### 其它导出类型

`JsxScopedRegistry`、`JsxScopedViteOptions`、`ScopedAttr`、`TransformScopedResult`、
`ParsedVirtualId` / `FileVirtualId` / `InlineVirtualId`、`SourceMapLike`、
`AdditionalData`（vite css.preprocessorOptions 透传类型）。

## 常见问题

- **`.scoped.scss` 导入 TS 报错**：tsconfig `types` 加
  `@10coding/vite-plugin-jsx-scoped/client`；
- **构建报“组件 X 导入了 scoped 文件，而该文件已属于组件 Y”**：同一
  `*.scoped.*` 被两个组件共享，属于设计限制——每个组件应维护自己的 scoped 文件；
- **构建报“每个组件只允许导入一个 `.scoped.*` 文件”**：一个组件只能保留一个
  外部 scoped 样式文件；内联 `<style scoped>` 不参与这个限制，可以继续多个；
- **想让组件标签使用 `scopedId` 之类的自定义属性**：配置
  `scopedAttr: (hash) => ['scopedId', hash]`；DOM 元素仍固定注入 `data-v-{hash}`。
