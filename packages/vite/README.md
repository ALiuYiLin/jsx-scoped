# @10coding/vite-plugin-jsx-scoped

Vite 主入口插件：为 React / Solid / Vue JSX 等 JSX 框架提供 **Vue-like scoped 样式隔离**。

## 安装

```bash
pnpm add -D vite @10coding/vite-plugin-jsx-scoped
# 可选：用到 scss/sass / less 时安装对应编译器
pnpm add -D sass less
```

> 内部依赖 `@10coding/plugin-jsx-scoped`（注入 `data-v-*`）与
> `@10coding/postcss-jsx-scoped`（选择器追加 `[data-v-*]`），会随本包自动安装。

> **兼容 Vite 5 / 6 / 7 / 8**（peer: `^5.0.0 || ^6.0.0 || ^7.0.0 || ^8.0.0`）。
> Vite 8（Rolldown 内核）已实测：dev 注入与 SSR、虚拟 css 模块、HMR 联动、
> `resolve.alias` 解析、`build --watch`、生产产物追加选择器全部通过
> （`playground/vue` 的 `verify` 在 Vite 6.4.3 与 8.2.2 下逐项一致）。
> 注意 Vite 8 自身要求 Node `^20.19.0 || >=22.12.0`，与本包 `engines: node >=18` 无关。
>
> 产物 `d.ts` 以 **Vite 6 类型为编译基线**：Vite 8 的 rolldown `Plugin` 类型与
> Vite 6/7 不兼容（会反向破坏老版本消费者的 `tsc`），而 Vite 6 基线产出的类型在
> Vite 6 / 8 消费者下均可通过检查。升级到 Vite 8 的项目无需改 tsconfig。

## 用法

```ts
// vite.config.ts —— jsxScoped 必须在 react()/preact()/solid()/vueJsx() 之前！
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import jsxScoped from '@10coding/vite-plugin-jsx-scoped'

export default defineConfig({
  plugins: [jsxScoped(), react()],
})
```

## 类型声明：消除 `*.scoped.*` 导入报错（TS2307）

`*.scoped.scss` 这类命名约定没有内置 TS 声明，直接 `import './demo.scoped.scss'`
可能报 `Cannot find module './demo.scoped.scss' or its corresponding type declarations`。
本包附带模块声明文件，在 tsconfig 的 `types` 字段引入即可：

```jsonc
// tsconfig.json
{
  "compilerOptions": {
    "types": ["vite/client", "@10coding/vite-plugin-jsx-scoped/client"]
    // 可选：TS 5.6+ 开启副作用导入严格检查，让声明真正被用到
    // "noUncheckedSideEffectImports": true
  }
}
```

或者用三斜线引用：`/// <reference types="@10coding/vite-plugin-jsx-scoped/client" />`。

> 若项目已引入 `vite/client`，其 `*.scss` 等通配声明也能覆盖到 `demo.scoped.scss`；
> 本声明文件让**不依赖 vite/client** 的项目同样不再报错，且语义更精确
> （只声明 `*.scoped.{css,scss,sass,less}`）。

## 触发 scoped 的两种标记

1. 导入命名约定样式文件：`*.scoped.css`、`*.scoped.scss`、`*.scoped.sass`、`*.scoped.less`
2. JSX 内联标签：`<style scoped>`（lang 缺省按 css）

```tsx
import './demo.scoped.scss'
export default function Demo() {
  return (
    <section className="demo">
      <span className="demo__tip">ok</span>
      <style scoped>{`.demo__tip { color: teal; }`}</style>
    </section>
  )
}
```

## 默认注入

JSX 里的 DOM 元素和自定义组件标签都会默认注入 `data-v-{hash}`：

```tsx
<section className="demo">
  <Child className="abc" />
</section>
```

```tsx
<section className="demo" data-v-xxxxxxxx="">
  <Child className="abc" data-v-xxxxxxxx="" />
</section>
```

默认值等价于：

```ts
scopedAttr: (hash) => [`data-v-${hash}`, '']
```

自定义组件标签上的 `data-v-*` 是普通 prop / attr：

- React / Solid：子组件如果把它展开到根元素，父组件 scoped 样式才能命中；
- Vue JSX：未声明的 attrs 会自动透传到单根元素，通常零改造即可继承。

## 自定义组件属性：`scopedAttr`

需要把组件标签上的属性换成 `scopedId` 或其他名字时，只配置一个回调：

```ts
jsxScoped({
  scopedAttr: (hash) => ['scopedId', hash],
})
```

```tsx
<Child className="abc" />
// 编译后：<Child className="abc" scopedId="<hash>" />
```

- 回调收到**原始 hash**（如 `3f2a9c1d`，不含 `data-v-` 前缀）；
- 只作用于自定义组件标签；DOM 元素始终注入 `data-v-{hash}=""`；
- 返回 `[属性名, 属性值]`；同名属性会被覆盖；
- 如果想传完整 scope 名，可写成 `(hash) => ['scopedId', 'data-v-' + hash]`。

## 组件 scoped（child-root 继承）

默认给自定义组件注入 `data-v-{父hash}`。子组件需要父级 scope 时，把这个属性
展开到根元素：

```tsx
// Child.tsx
interface ChildProps {
  [key: `data-v-${string}`]: string | undefined
}

export default function Child(scope: ChildProps) {
  return <div className="child-root" {...scope}>…</div>
}
```

```scss
/* 父组件 demo.scoped.scss —— .child-root 选择器追加父级 [data-v-…] */
.child-root { border-left: 4px solid #4f46e5; }
```

这样父组件的 scoped 样式可以命中子组件根元素（同 Vue scoped 的 child-root
语义；子组件内部其它 DOM 仍由子组件自身 scope 决定）。

## 变量当标签：`<Comp direct-scoped />`

默认自定义组件已经直接注入 `data-v-{hash}`，所以运行时实际渲染成原生 DOM 标签的
大写变量通常不需要 marker。

只有配置了 `scopedAttr` 时，marker 才用于让当前标签跳过 `scopedAttr`、强制按默认
DOM 方式注入 `data-v-{hash}=""`：

```tsx
// 配置了 scopedAttr: (hash) => ['scopedId', hash] 时
<Comp direct-scoped className="vp-button">按钮</Comp>
// → 产物：<Comp data-v-xxxxxxxx="" className="vp-button">…（marker 已移除）
```

marker 为编译期指令、不泄漏为 prop；属性名可用 `directAttr` 配置
（默认 `'direct-scoped'`）。

## 配置

```ts
interface JsxScopedViteOptions {
  /**
   * 自定义组件标签上注入的属性对。
   * 默认 (hash) => [`data-v-${hash}`, '']；DOM 元素始终注入 data-v-{hash}。
   */
  scopedAttr?: (hash: string) => readonly [name: string, value: string]
  /** 「变量当标签」marker 属性名，默认 'direct-scoped' */
  directAttr?: string
}
```

## 行为与边界

- 同一组件所有 scoped 资源共享同一 `data-v-{hash}`；hash 使用 Vue 官方
  `componentIdGenerator: 'filepath'` 模式：
  `sha256(normalize(path.relative(viteConfig.root, componentFilePath))).slice(0, 8)`；
- CSS 选择器改写内置自 Vue 3.5.43 的 scoped PostCSS 插件，规则与 Vue 一致
  （`:deep()`、`:slotted()`、`:global()`、容器伪类、通配符、`@keyframes` 等）；
- **一个组件只允许导入一个外部 `*.scoped.*` 文件**；多出的外部导入会在 transform
  阶段直接报错；
- **内联 `<style scoped>` 不参与这个限制**：可以写多个，由用户自行组织顺序；
- **同一份 `*.scoped.*` 文件被多个组件导入 → 构建直接报错**（组件私有资源）；
- 未命中标记的组件完全跳过，源码不被改写；
- 外部导入仅支持静态 import、相对 / 绝对路径或 Vite `resolve.alias`；解析失败时
  给出警告并跳过该文件的 scoped 化；
- scss/less 里的 `@import` 由编译器内联，内联内容**不会**再被追加 scope
  （与 Vue scoped 一致）；`css.preprocessorOptions.*.additionalData` 照常生效；
- 内联 `<style scoped>` 必须是静态文本；组件热更新时联动刷新对应样式模块。
- 插件不对外暴露可编程 pipeline / registry；需要脱离 Vite 自行编排时，直接使用
  `@10coding/plugin-jsx-scoped` 与 `@10coding/postcss-jsx-scoped` 两个包。

## 原理速览

组件 transform 阶段把 scoped 导入改写到「虚拟 css 模块」，并给 JSX 元素注入
scope 属性；模块 load 阶段：读原始样式 → sass/less/css 编译为普通 CSS →
`@10coding/postcss-jsx-scoped`（内置 Vue 3.5.43 scoped PostCSS 插件）改写选择器 → 以普通 `.css` 模块交还
Vite css 管线（dev 注入 + HMR、build 抽取产物均由 Vite 完成）。

## 开发

```bash
pnpm --filter @10coding/vite-plugin-jsx-scoped build
pnpm demo   # 仓库根目录启动 React 示例
```

License: MIT
