---
# https://vitepress.dev/reference/default-theme-home-page
layout: home

hero:
  name: "jsx-scoped"
  text: "Vue-like scoped styles for JSX/TSX"
  tagline: 组件级样式隔离工具链 —— React / Solid / Vue JSX / 任意 JSX 应用通用（babel 注入 · postcss 追加 · vite 编排）
  actions:
    - theme: brand
      text: 快速开始
      link: /guide/getting-started
    - theme: alt
      text: API 参考
      link: /reference/api

features:
  - title: 组件级 scoped 样式
    details: 组件文件路径 → data-v-{hash}，scoped 规则只命中本组件 DOM，不泄漏
  - title: 框架无关
    details: 纯 JSX AST 注入，React / Solid / Vue JSX / md 生成的 TSX 通用
  - title: 默认注入与 scopedAttr
    details: 自定义组件默认注入 data-v-*；需要用 scopedId 等写法时，用 scopedAttr 回调自定义属性对
  - title: 三包分层
    details: plugin-jsx-scoped / postcss-jsx-scoped / vite-plugin-jsx-scoped
  - title: 虚拟 css 模块
    details: 交给 Vite 原生管线——dev 注入、HMR、build 产物全部开箱即用
  - title: 可自行组合
    details: 需要脱离 Vite 编排时，直接组合 plugin-jsx-scoped 与 postcss-jsx-scoped
---
