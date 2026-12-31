---
'@10coding/vite-plugin-jsx-scoped': minor
---

移除 Vite 插件的公共可编程 API 与会话状态：

- 删除 `JsxScopedPipeline` / `createJsxScopedPipeline`、`JsxScopedRegistry` /
  `createJsxScopedRegistry` / `getDefaultJsxScopedRegistry`、`parseVirtualId`，
  以及虚拟 id、转换结果等内部类型导出；
- 删除 `registry`、`isolated` 配置项和相关生命周期钩子；
- 插件只导出默认插件函数与 `JsxScopedViteOptions`，文件归属、内联样式缓存和 HMR
  映射全部改为插件实例内部状态；
- 需要脱离 Vite 自行编排时，直接组合 `@10coding/plugin-jsx-scoped` 与
  `@10coding/postcss-jsx-scoped` 两个包。
