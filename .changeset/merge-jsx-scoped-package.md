---
'@10coding/jsx-scoped': minor
---

把 Babel / PostCSS / Vite 三个包合并为单包 `@10coding/jsx-scoped`：

- 默认入口 `@10coding/jsx-scoped` 是 Vite 插件；
- Babel 插件与 hash 工具改为 `@10coding/jsx-scoped/babel`；
- PostCSS 插件与 `transformScopedCss` 改为 `@10coding/jsx-scoped/postcss`；
- TS 模块声明改为 `@10coding/jsx-scoped/client`；
- 旧的 `@10coding/vite-plugin-jsx-scoped`、`@10coding/plugin-jsx-scoped`、
  `@10coding/postcss-jsx-scoped` 不再发布新版本，统一由本包替代；
- 包内源码合并为 `src/index.ts`（Vite）、`src/babel/`、`src/postcss/`，测试统一放在
  `test/`。
