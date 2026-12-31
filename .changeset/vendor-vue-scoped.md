---
'@10coding/plugin-jsx-scoped': minor
'@10coding/postcss-jsx-scoped': minor
'@10coding/vite-plugin-jsx-scoped': minor
---

scoped CSS 规则与 hash 对齐 Vue：

- `@10coding/postcss-jsx-scoped` 改为内置 Vue 3.5.43 `@vue/compiler-sfc` 的
  scoped PostCSS 插件源码（MIT，保留署名），移除自研选择器改写；行为与 Vue SFC
  `<style scoped>` 一致，包括 `:deep()` / `::v-deep()`、`:global()`、`:slotted()`、
  容器伪类、通配符、CSS nesting、旧 `>>>` / `/deep/` 写法的兼容与告警；
- keyframes 后缀改为 Vue 的 shortId（不再带 `data-v-`），并移除
  `scopeKeyframes`、自定义 `prefix` 等非 Vue 配置；不再承诺重复处理幂等；
- hash 改为 Vue 官方 `componentIdGenerator: 'filepath'` 模式：
  `sha256(normalize(path.relative(root, componentFilePath))).slice(0, 8)`；
  Vite 插件使用 `config.root`，Babel 插件新增 `root` 选项（默认 `process.cwd()`）；
- 移除 hash 长度配置（`hashLength`），固定 8 位；不再使用组件绝对路径与 MD5。
