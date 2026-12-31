---
'@10coding/plugin-jsx-scoped': minor
'@10coding/vite-plugin-jsx-scoped': minor
---

精简 scoped 属性 API，并收紧外部 scoped 样式导入规则。

- 自定义组件标签默认与 DOM 元素一样注入 `data-v-{hash}=""`，不再默认注入
  `scopedId="data-v-{hash}"`；
- 新增 `scopedAttr: (hash) => [attrName, attrValue]` 回调，可把自定义组件标签上的
  属性换成 `scopedId` 等任意属性对；DOM 元素始终注入 `data-v-{hash}`；
- 移除 `componentScoped`、`scopedIdAttributeName`，并移除 Vite 插件的
  `warnMultiScopedImport`；
- Vite 插件的 `scopeHashLength` 缩短为 `hashLength`，
  `directScopedAttributeName` 缩短为 `directAttr`（Babel 包同步）；
- 每个组件只允许导入一个外部 `*.scoped.*` 文件，多出的直接抛错；内联
  `<style scoped>` 不参与该限制，可继续自由组织。
