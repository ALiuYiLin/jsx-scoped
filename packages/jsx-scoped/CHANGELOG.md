# @10coding/jsx-scoped

## 0.8.0

### Minor Changes

- b3fdc05: 把 Babel / PostCSS / Vite 三个包合并为单包 `@10coding/jsx-scoped`：
  
  - 默认入口 `@10coding/jsx-scoped` 是 Vite 插件；
  - Babel 插件与 hash 工具改为 `@10coding/jsx-scoped/babel`；
  - PostCSS 插件与 `transformScopedCss` 改为 `@10coding/jsx-scoped/postcss`；
  - TS 模块声明改为 `@10coding/jsx-scoped/client`；
  - 旧的 `@10coding/vite-plugin-jsx-scoped`、`@10coding/plugin-jsx-scoped`、
    `@10coding/postcss-jsx-scoped` 不再发布新版本，统一由本包替代；
  - 包内源码合并为 `src/index.ts`（Vite）、`src/babel/`、`src/postcss/`，测试统一放在
    `test/`。
- 4289e86: 移除 Vite 插件的公共可编程 API 与会话状态：
  
  - 删除 `JsxScopedPipeline` / `createJsxScopedPipeline`、`JsxScopedRegistry` /
    `createJsxScopedRegistry` / `getDefaultJsxScopedRegistry`、`parseVirtualId`，
    以及虚拟 id、转换结果等内部类型导出；
  - 删除 `registry`、`isolated` 配置项和相关生命周期钩子；
  - 插件只导出默认插件函数与 `JsxScopedViteOptions`，文件归属、内联样式缓存和 HMR
    映射全部改为插件实例内部状态；
  - 需要脱离 Vite 自行编排时，直接组合 `@10coding/jsx-scoped/babel` 与
    `@10coding/jsx-scoped/postcss` 两个入口。
- 2f2375c: 精简 scoped 属性 API，并收紧外部 scoped 样式导入规则。
  
  - 自定义组件标签默认与 DOM 元素一样注入 `data-v-{hash}=""`，不再默认注入
    `scopedId="data-v-{hash}"`；
  - 新增 `scopedAttr: (hash) => [attrName, attrValue]` 回调，可把自定义组件标签上的
    属性换成 `scopedId` 等任意属性对；DOM 元素始终注入 `data-v-{hash}`；
  - 移除 `componentScoped`、`scopedIdAttributeName`，并移除 Vite 插件的
    `warnMultiScopedImport`；
  - `directScopedAttributeName` 缩短为 `directAttr`（`/babel` 入口同步）；
  - 每个组件只允许导入一个外部 `*.scoped.*` 文件，多出的直接抛错；内联
    `<style scoped>` 不参与该限制，可继续自由组织。
- aaabd59: scoped CSS 规则与 hash 对齐 Vue：
  
  - `@10coding/jsx-scoped/postcss` 改为内置 Vue 3.5.43 `@vue/compiler-sfc` 的
    scoped PostCSS 插件源码（MIT，保留署名），移除自研选择器改写；行为与 Vue SFC
    `<style scoped>` 一致，包括 `:deep()` / `::v-deep()`、`:global()`、`:slotted()`、
    容器伪类、通配符、CSS nesting、旧 `>>>` / `/deep/` 写法的兼容与告警；
  - keyframes 后缀改为 Vue 的 shortId（不再带 `data-v-`），并移除
    `scopeKeyframes`、自定义 `prefix` 等非 Vue 配置；不再承诺重复处理幂等；
  - hash 改为 Vue 官方 `componentIdGenerator: 'filepath'` 模式：
    `sha256(normalize(path.relative(root, componentFilePath))).slice(0, 8)`；
    Vite 插件使用 `config.root`，Babel 插件新增 `root` 选项（默认 `process.cwd()`）；
  - 移除 hash 长度配置（`hashLength`），固定 8 位；不再使用组件绝对路径与 MD5。
