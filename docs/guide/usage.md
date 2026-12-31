---
title: 功能与用法
description: jsx-scoped 用法细节 —— 默认 data-v 注入、组件 scopedAttr、direct-scoped、只允许一个外部 scoped 导入与内联样式、CSS 规则边界
---

# 功能与用法

## 默认注入

组件的 scope 属性使用 Vue 官方 `componentIdGenerator: 'filepath'` 模式生成：

```text
normalize(path.relative(root, 组件路径)) → sha256 → 取前 8 位 → data-v-{hash}
```

JSX 里两类元素都会默认注入：

- DOM 元素：`<div className="card">` → `<div className="card" data-v-xxxxxxxx="">`
- 自定义组件：`<Child />` → `<Child data-v-xxxxxxxx="" />`

自定义组件上的 `data-v-*` 本质上是一个普通 prop / attr。子组件**如果把它继续
展开或透传**到 DOM 上，父组件的 scoped 样式就能命中；不接收就只是普通 prop，
不会自动穿透到子组件内部。

### 子组件继承父级 scope

React / Solid 里由子组件把收到的 `data-v-*` 展开到根元素：

```tsx
// Child.tsx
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
/* demo.scoped.scss —— 选择器追加 [data-v-{父hash}]，可命中上面的 child-root */
.child-root { border-left: 4px solid #4f46e5; }
```

如果需要父级样式命中的是内部元素，而不仅仅是根元素，就把同一个 `scope`
对象继续展开到那些元素上；或者用 `:deep(...)` 穿透。

Vue JSX 下不需要写展开代码：

```tsx
<Child />
```

插件默认注入 `data-v-{父hash}`，Vue 的 **attrs 透传**会把它落到子组件唯一根元素
上。限制是仅单根组件生效（多根 / Fragment 根会触发 Vue 的继承警告）。

## 自定义组件属性：`scopedAttr`

如果不想在组件标签上使用 `data-v-*`（例如想传语义化的 `scopedId`），配置一个
回调即可：

```ts
jsxScoped({
  scopedAttr: (hash) => ['scopedId', hash],
})
```

```tsx
<Child className="abc" />
// 编译后：<Child className="abc" scopedId="<hash>" />
```

规则：

- 回调收到的是**原始 hash**（不含 `data-v-` 前缀）；
- 只作用于自定义组件标签，DOM 元素始终注入 `data-v-{hash}`；
- 返回 `['属性名', '属性值']`，属性名与已有属性同名时覆盖；
- 如果想传完整的 scope 属性名作为值，返回
  `['scopedId', 'data-v-' + hash]` 即可；
- 没有配置 `scopedAttr` 时，默认直接注入 `data-v-{hash}`（值为空字符串）。

子组件按对应 prop 接收即可：

```tsx
interface Props {
  scopedId?: string
}

export default function Child({ scopedId }: Props) {
  return (
    <div className="child-root" {...(scopedId ? { [scopedId]: '' } : {})}>
      ...
    </div>
  )
}
```

Vue 下未声明的 `scopedId` 依然会按普通 attrs 透传；如果不希望它落到 DOM 上，
在子组件里声明并消费这个 prop。

## 变量当标签：`<Comp direct-scoped />`

默认情况下自定义组件已经直接注入 `data-v-{hash}`，所以运行时实际渲染成原生
标签的大写变量通常**不需要 marker**。

只有配置了 `scopedAttr` 时，marker 才有意义：它让当前这一个标签跳过 `scopedAttr`，
强制按默认 DOM 方式注入 `data-v-{hash}=""`：

```tsx
// 全局配置了 scopedAttr: (hash) => ['scopedId', hash]
const Comp: any = tag || (href ? 'a' : 'button')

export default function Demo() {
  return (
    <Comp direct-scoped className="vp-button">按钮</Comp>
  )
}
// 产物 ≈ <Comp data-v-xxxxxxxx="" className="vp-button">…</Comp>
```

- 大写组件、成员表达式组件（`<UI.Button direct-scoped />`）均可；
- 原生标签上写 marker 无意义，静默移除；
- marker 是编译期指令，不会作为 prop / attr 残留；
- 属性名可通过 `directAttr` 配置。

## 样式来源一：外部 `*.scoped.*` 导入

```tsx
import './a.scoped.css'
// import './b.scoped.scss'  ← 同一个组件不允许再导入第二个外部 scoped 文件
import '@/components/c.scoped.less' // vite resolve.alias（@ → src）同样支持
```

- 仅 `*.scoped.{css,scss,sass,less}` 参与 scope（其余样式文件按 Vite 常规处理）；
- 路径解析顺序与 Vite 一致：先 `resolve.alias`，再相对 / 绝对路径；裸包名不参与 scope；
- **一个组件只允许导入一个外部 `*.scoped.*` 文件**，多出的直接抛出构建错误；
- **同一份文件被两个不同组件导入 → 构建报错**（组件私有资源）；
- 内联 `<style scoped>` 不参与“只允许一个”的限制，由用户自行组织。

## 样式来源二：内联 `<style scoped>`

```tsx
export default function Demo() {
  return (
    <div className="wrap">
      <style scoped>{`.wrap { padding: 1rem }`}</style>
      <style scoped lang="scss">{`.btn { &:hover { opacity: .9 } }`}</style>
    </div>
  )
}
```

- 属性存在即生效（布尔语义，同 Vue）；`lang` 只认字符串字面量（默认 css）；
- 内容只支持静态文本；含 JSX 表达式会报错；
- 组件内可以写多个内联块，全部共享组件 hash，插件不限制数量、不负责它们之间的
  覆盖顺序。

## CSS 追加规则与边界

选择器改写规则内置自 Vue 3.5.43 的 scoped PostCSS 插件，行为与 Vue SFC
`<style scoped>` 一致：

- 普通选择器在最后一个复合选择器处注入属性，逗号列表逐段处理；
- 伪类 / 伪元素 / 嵌套 `:is()`、`:where()`、`:not()`、`:has()` / 通配符 `*` /
  原生 CSS nesting 均按 Vue 的方式改写；
- `:deep()` / `::v-deep()` 可用，`>>>`、`/deep/` 兼容但会输出弃用告警；
- `:global()` / `::v-global()` 按 Vue 语义会把整条选择器替换为括号内内容；
- `:slotted()` / `::v-slotted()` 在 CSS 侧输出 `[data-v-x-s]`；但 JSX 侧还没有
  注入 `data-v-x-s`，目前只算 CSS 侧兼容；
- `@keyframes` 名追加 `-{shortId}`（不含 `data-v-`），`animation` /
  `animation-name` 引用同步改写；帧选择器、`@page` 不追加属性；
- 与 Vue 一样，本插件不保证重复执行幂等；
- `@media`、`@supports`、`@layer`、`@container` 内正常生效；scss/less 的
  `@import` 由预处理器内联展开后再按上述规则处理。

## 注意

- 隔离只作用于「本文件书写的 JSX 元素」；跨文件组件内部 DOM 默认不带父级 scope，
  需要时把父级 `data-v-*` 展开到子组件根元素（Vue 自动 attrs 透传），或用
  `:deep(...)`；
- 全局样式（普通 `<style>` / 非 `.scoped.*` 文件）不受本工具影响。

配置项与完整 API 见 [API 参考](/reference/api)。
