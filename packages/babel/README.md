# @10coding/plugin-jsx-scoped

面向 JSX / TSX（React 等框架）的 **Vue-like scoped 样式**工具链中的 **Babel 插件**。

它只负责「注入 scope 属性」这一环：以组件文件相对项目根目录的路径为种子生成 hash，
给 JSX 元素注入 `data-v-{hash}` 属性，为后续 CSS 选择器追加
`[data-v-{hash}]`（由 postcss / vite 插件完成）提供匹配基础。

> 原理复刻 Vue SFC scoped：采用 Vue 官方 `@vitejs/plugin-vue` 的
> `componentIdGenerator: 'filepath'` 模式 —— 项目根目录相对路径的 SHA-256 前 8 位。

## 特性

- 纯 Babel 插件，无运行时依赖（`@babel/core` 为 peer，可选）
- 种子：`normalize(path.relative(root, 组件路径))` → `sha256` → 截取前 8 位 → `data-v-xxxxxxxx`
- **DOM 元素和自定义组件标签默认都注入** `data-v-{hash}=""`
  - 跳过 `<style>`（含 `<style scoped>`，留给上层流水线处理）
  - 跳过 `<Fragment>` 与文本节点（本来也不是元素）
- **`scopedAttr` 回调**：自定义组件标签可改成任意属性对，例如
  `(hash) => ['scopedId', hash]` → `<Child scopedId="<hash>" />`
- **`direct-scoped` marker**：配置了 `scopedAttr` 后，在单个大写组件标签上强制
  按默认 DOM 方式注入 `data-v-{hash}=""`；marker 会从产物中移除
- 元素已存在同名属性时自动覆盖，不会重复添加
- 附带独立的 hash 工具函数，供 vite/postcss 包复用

## 安装

```bash
pnpm add -D @babel/core @10coding/plugin-jsx-scoped
```

## 用法

### 方式一：babel.config.js

```js
// babel.config.cjs
module.exports = {
  plugins: [
    // 需要拿到每个文件的绝对路径：babel 提供 filename，可再用插件填充
    ['@10coding/plugin-jsx-scoped', { componentFilePath: /* __filename */ }],
  ],
}
```

### 方式二：@babel/core 编程式（推荐，vite 插件内部即如此调用）

```ts
import { transformSync } from '@babel/core'
import jsxScoped from '@10coding/plugin-jsx-scoped'

const filename = 'E:/proj/src/demo.tsx' // 组件文件绝对路径
const root = 'E:/proj' // 项目根目录
const result = transformSync(code, {
  filename,
  parserOpts: { plugins: ['typescript', 'jsx'] },
  plugins: [[jsxScoped, { componentFilePath: filename, root }]],
})
```

### 转换效果

输入 `demo.tsx`：

```tsx
import Child from './Child'

export function Demo() {
  return (
    <section className="demo">
      <h2 className="title">Hello</h2>
      <Child />
      <style scoped>{'h2 { color: red; }'}</style>
    </section>
  )
}
```

输出（root = `E:/proj` 时，scope 属性名由 `sha256('src/demo.tsx')` 前 8 位决定）：

```tsx
import Child from './Child'

export function Demo() {
  return (
    <section className="demo" data-v-b1463edc="">
      <h2 className="title" data-v-b1463edc="">Hello</h2>
      <Child data-v-b1463edc="" />
      <style scoped>{'h2 { color: red; }'}</style>
    </section>
  )
}
```

## 组件 scoped：默认直接注入 `data-v-*`

自定义组件标签默认和 DOM 元素一样带 `data-v-{hash}=""`。它本质上是一个普通
prop / attr：

- React / Solid：子组件如果把它展开到根元素，父组件 scoped 样式才能命中；
- Vue JSX：未声明的 attrs 会被透传到单根元素，通常零改造即可继承。

```tsx
// Child.tsx —— 需要继承父级 scope 时手动展开（可选）
interface ChildProps {
  [key: `data-v-${string}`]: string | undefined
}

export default function Child(scope: ChildProps) {
  return (
    <div className="child-root" {...scope}>
      ...
    </div>
  )
}
```

```scss
/* demo.scoped.scss —— 选择器追加 [data-v-b1463edc]，可命中上面的 child-root */
.child-root { border-left: 4px solid #4f46e5; }
```

## 自定义组件属性：`scopedAttr`

如果不想在组件标签上使用 `data-v-*`，配置一个回调：

```ts
jsxScoped({
  scopedAttr: (hash) => ['scopedId', hash],
})
```

```tsx
<Child />
// 编译后：<Child scopedId="<hash>" />
```

- 回调收到**原始 hash**（不含 `data-v-` 前缀）；
- 只作用于自定义组件标签，DOM 元素始终注入 `data-v-{hash}`；
- 返回 `[属性名, 属性值]`，同名属性覆盖；
- 想传完整 scope 名时，返回 `['scopedId', 'data-v-' + hash]`。

## 变量当标签：`<Comp direct-scoped />`

默认情况下自定义组件已经直接注入 `data-v-{hash}`，所以原生变量标签通常不需要
marker。

配置了 `scopedAttr` 后，marker 可以让当前标签跳过回调，仍按默认 DOM 方式注入：

```tsx
// 配置了 scopedAttr: (hash) => ['scopedId', hash]
const Comp: any = tag || (href ? 'a' : 'button')

export default function Demo() {
  return (
    <Comp direct-scoped className="vp-button">
      按钮
    </Comp>
  )
}
```

```tsx
// 产物 ≈ <Comp data-v-xxxxxxxx="" className="vp-button">…（marker 已移除）
```

- 大写组件、成员表达式组件（`<UI.Button direct-scoped />`）均可；
- 原生标签上写 marker 无意义（静默忽略并移除）；
- marker 是编译期指令，不会作为 prop / attr 残留；
- 属性名可通过 `directAttr` 自定义。

## 配置项

```ts
interface JsxScopedBabelOptions {
  /** 组件文件路径（.tsx/.jsx），默认用它计算 data-v-{hash} */
  componentFilePath?: string
  /** 完整 scope 属性名，如 'data-v-3f2a9c1d'（优先级最高） */
  scopeAttr?: string
  /** 仅 hash 部分，如 '3f2a9c1d'，自动补 data-v- 前缀 */
  scopeHash?: string
  /**
   * 项目根目录，用于计算 filepath 模式 hash；缺省 process.cwd()。
   * Vite 插件会传入 Vite 的 config.root。
   */
  root?: string
  /**
   * 自定义组件标签上注入的属性对。
   * 默认 (hash) => [`data-v-${hash}`, '']；DOM 元素始终注入 data-v-{hash}。
   */
  scopedAttr?: (hash: string) => readonly [name: string, value: string]
  /** direct-scoped marker 属性名，默认 'direct-scoped' */
  directAttr?: string
}
```

## 工具函数

```ts
import {
  generateScopeHash, // (filePath, root?) => 'b1463edc'
  createScopeAttr, // (hash) => 'data-v-b1463edc'
  computeScopeAttr, // (filePath, root?) => 'data-v-b1463edc'
  normalizeComponentPath, // Windows 反斜杠归一化为 '/'
} from '@10coding/plugin-jsx-scoped'
```

## 开发

```bash
pnpm --filter @10coding/plugin-jsx-scoped build   # tsup 构建 esm/cjs/dts
pnpm --filter @10coding/plugin-jsx-scoped test    # 冒烟验证（@babel/core 实际转换）
```

## 说明

- 本插件只负责 JSX AST 侧注入；「样式文件选择器追加 `[data-v-{hash}]`」由
  仓库内的 `@10coding/postcss-jsx-scoped` 完成，Vite 编排由
  `@10coding/vite-plugin-jsx-scoped` 完成（见仓库根目录）。
- filepath hash 算法对齐 Vue 官方 `@vitejs/plugin-vue`，见
  [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。
- License: MIT
