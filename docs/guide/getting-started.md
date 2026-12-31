---
title: 快速开始
description: 安装与接入 jsx-scoped —— vite 插件顺序、tsconfig 类型声明、第一个 scoped 组件与内联样式
---

# 快速开始

jsx-scoped 给 **JSX/TSX（React 等）** 提供 Vue-like 的组件级样式隔离：把组件文件
相对项目根目录的路径按 Vue 官方 filepath 模式做 SHA-256、取前 8 位得到
`data-v-{hash}`，JSX 元素自动带上该属性，`*.scoped.*` / 内联
`<style scoped>` 编译后选择器追加 `[data-v-{hash}]`，规则只命中本组件 DOM。

所有能力都在一个 npm 包中，通过入口区分：

| 入口 | 职责 |
| --- | --- |
| `@10coding/jsx-scoped` | Vite 插件（默认入口）：transform / 虚拟 css 模块 / 预处理器 / HMR |
| `@10coding/jsx-scoped/babel` | Babel 插件 + hash 工具（自行编排时使用） |
| `@10coding/jsx-scoped/postcss` | PostCSS 插件 + `transformScopedCss`（自行编排时使用） |
| `@10coding/jsx-scoped/client` | `*.scoped.*` 的 TS 类型声明 |

特性速览：

- 默认注入：DOM 元素与自定义组件都得到 `data-v-{hash}=""`；组件上可用 `scopedAttr` 回调替换属性对
- `direct-scoped`：配置了 `scopedAttr` 后，可在单个标签上强制按默认 DOM 方式注入
- 外部 `*.scoped.{css,scss,sass,less}` 与内联 `<style scoped>` 可共存，同组件共享一把 hash
- 每个组件只允许导入一个外部 scoped 文件，多出的直接报错；内联数量不限
- 同一 `*.scoped.*` 被两个组件导入 → 构建报错（私有资源）
- scss/sass/less 先编译成普通 CSS 再追加属性，绝不改写源文件
- 虚拟 css 模块交给 Vite 原生管线：dev 注入 + HMR + build 产物

## 安装

```bash
pnpm add -D @10coding/jsx-scoped
```

Babel / PostCSS 入口已包含在同一包中，无需单独安装（见 [API 参考](/reference/api)）。

> **Vite 版本**：支持 Vite 5 / 6 / 7 / 8。Vite 8 的 Rolldown 内核已实测
> （dev 注入 + HMR + 生产构建 + `resolve.alias` 与 Vite 6 行为一致）；
> 注意 Vite 8 自身要求 Node `^20.19.0 || >=22.12.0`。
> 类型声明以 Vite 6 为编译基线，在 Vite 6 / 8 消费者下都能通过 `tsc`，
> 升级 Vite 版本不需要改 tsconfig。

## 接入 Vite

```ts
// vite.config.ts —— 注意顺序：jsxScoped() 必须排在 react()/solid()/vueJsx() 等
// JSX 编译插件之前
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import jsxScoped from '@10coding/jsx-scoped'

export default defineConfig({
  plugins: [jsxScoped(), react()]
})
```

Vue JSX（Vue 3 + `@vitejs/plugin-vue-jsx`）同样适用，只是插件顺序换成
`plugins: [jsxScoped(), vueJsx()]`，并把 tsconfig 的 `jsx` 设为 `preserve`、
`jsxImportSource` 设为 `vue`；完整说明见
[Vue JSX 示例](https://github.com/ALiuYiLin/jsx-scoped/tree/master/playground/vue)。

## TS 类型声明

`*.scoped.scss` 这类导入需要模块声明，否则 TS 报 `Cannot find module`：

```jsonc
// tsconfig.json
{
  "compilerOptions": {
    "types": ["vite/client", "@10coding/jsx-scoped/client"]
  }
}
```

## 第一个组件

```tsx
import './demo.scoped.scss' // 选择器会被追加 [data-v-{hash}]

export default function Demo({ title }: { title: string }) {
  return (
    <section className="demo">
      <h2 className="title">{title}</h2>
      {/* 自动注入 data-v-{hash}=""；.title 规则只命中这里 */}
    </section>
  )
}
```

```tsx
// 内联写法：lang 默认 css，可 scss/sass/less
export default function Demo() {
  return (
    <div className="card">
      <style scoped>{`.card { border: 1px solid #4f46e5 }`}</style>
      card…
    </div>
  )
}
```

更完整的用法见 [功能与用法](/guide/usage)，底层机制见 [原理](/guide/architecture)。

## 本地体验

本仓库自带三个示例：`playground/react`、`playground/solid`、`playground/vue`
（后两者验证框架无关性）：

```bash
pnpm demo             # React 示例
pnpm demo:solid       # Solid 示例
pnpm demo:vue         # Vue JSX 示例
pnpm verify:demo:vue  # Vue JSX 示例校验（dev SSR 渲染 + dev HTTP 虚拟 css 断言）
```
