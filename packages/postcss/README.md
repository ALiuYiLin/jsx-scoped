# @10coding/postcss-jsx-scoped

PostCSS 插件：为 CSS 选择器追加 scope 属性，实现 Vue-like scoped 样式。

> 选择器改写规则内置自 Vue 3.5.43 `@vue/compiler-sfc` 的 scoped PostCSS 插件
> （MIT，见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)），因此行为与
> Vue SFC `<style scoped>` 保持一致。

## 安装

```bash
pnpm add -D postcss @10coding/postcss-jsx-scoped
```

## 用法

### 编程式

```ts
import { transformScopedCss } from '@10coding/postcss-jsx-scoped'

// 输入必须已经是普通 CSS（scss / less 需先由预处理器编译）
const css = await transformScopedCss(plainCss, 'data-v-3f2a9c1d', {
  from: '/abs/path/to/file.css',
})
```

### 作为 PostCSS 插件

```js
import postcss from 'postcss'
import postcssJsxScoped from '@10coding/postcss-jsx-scoped'

const result = await postcss([
  postcssJsxScoped({ scopeAttr: 'data-v-3f2a9c1d' }),
]).process(css, { from: '/abs/path/to/file.css' })
```

### 多文件共用实例

```js
postcssJsxScoped({
  resolveScope: (from) =>
    from?.endsWith('.scoped.css') ? scopeRegistry.get(from) : undefined,
})
```

## 配置

```ts
interface JsxScopedPostcssOptions {
  /** 完整 scope 属性名，如 'data-v-3f2a9c1d' */
  scopeAttr?: string
  /** 仅 hash 部分，自动补 data-v- 前缀 */
  scopeHash?: string
  /** 按 CSS 文件路径解析 scope；拿不到 scopeAttr / scopeHash 时使用 */
  resolveScope?: (from?: string) => string | undefined
}
```

`scopeAttr` 可传 `data-v-xxx` 或 `xxx`，最终输出统一为 `data-v-xxx`。
没有解析到 scope 时，本次处理原样返回、不做任何修改。

## 规则

与 Vue 3.5.43 scoped CSS 一致：

| 写法 | 结果 |
| --- | --- |
| `.a .b` | `.a .b[data-v-x]` |
| `.a:is(.b, .c)` | `.a[data-v-x]:is(.b, .c)` |
| `:is(.a, .b)` | `:is(.a[data-v-x], .b[data-v-x])` |
| `.a:hover` | `.a[data-v-x]:hover` |
| `.a::before` | `.a[data-v-x]::before` |
| `*` | `[data-v-x]` |
| `.a *` | `.a[data-v-x] *` |
| `.a ::before` | `.a[data-v-x] ::before` |
| `.a :deep(.b)` | `.a[data-v-x] .b` |
| `:deep(.b)` | `[data-v-x] .b` |
| `.a >>> .b` | 已废弃写法也能识别，行为对齐 Vue |
| `:slotted(.a)` | `.a[data-v-x-s]` |
| `.a :global(.b) .c` | `.b`（按 Vue 语义，整条选择器替换为括号内内容） |

其它行为：

- `:deep()` / `::v-deep()`、`:global()` / `::v-global()`、`:slotted()` / `::v-slotted()` 均支持；
- `>>>`、`/deep/` 老组合器可用，但会输出弃用告警；
- `:is()` / `:where()` / `:not()` / `:has()` 会递归处理，并支持其中嵌套的 `:deep()`；
- 通配符 `*` 会按 Vue 的规则删除冗余部分，并把属性挂到前面真正的复合选择器上；
- 原生 CSS nesting 使用 Vue 的嵌套规则处理；
- `@keyframes` 名追加 `-{shortId}`（如 `spin-3f2a9c1d`），并同步改写 `animation` / `animation-name`；帧选择器不追加属性；
- `@media`、`@supports`、`@layer`、`@container` 内规则正常处理；
- 与 Vue 一样，本插件应只处理一次，**不保证重复执行幂等**；
- 输入必须是普通 CSS；scss / less 请先由预处理器编译，插件不负责嵌套语法 / 变量展开。

## 和 JSX scoped 的关系

- hash 由本仓库的 Babel / Vite 包按 Vue 官方 `filepath` 模式生成：
  `sha256(相对项目根目录的路径).slice(0, 8)`，再拼成 `data-v-{hash}`；
- 本包只负责把传入的 id 应用到 CSS 选择器；
- `:slotted()` 目前只有 CSS 侧规则对齐 Vue；JSX 侧尚未注入 `data-v-xxx-s` 属性，
  因此不能算完整的 Vue 插槽语义；
- 本包不处理 `v-bind()`、CSS Modules 等 Vue SFC 专属能力。

## 开发

```bash
pnpm --filter @10coding/postcss-jsx-scoped build
pnpm --filter @10coding/postcss-jsx-scoped test
```

License: MIT（内置的 Vue 代码同样使用 MIT，见
[THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)）。
