/**
 * @10coding/plugin-jsx-scoped 的插件配置。
 *
 * scope 属性名优先级：
 *   1. scopeAttr（显式给定完整属性名）
 *   2. scopeHash + SCOPE_ATTR_PREFIX（data-v- 前缀由插件拼）
 *   3. componentFilePath → 相对 root 路径的 sha256 前 8 位 → data-v-{hash}
 */
/** 自定义组件标签上注入的属性对：[属性名, 属性值] */
export type ScopedAttr = (
  hash: string,
) => readonly [name: string, value: string]

export interface JsxScopedBabelOptions {
  /**
   * 组件文件绝对路径（.tsx/.jsx）。
   * 未显式传 scopeAttr/scopeHash 时，用它计算 data-v-{hash}。
   */
  componentFilePath?: string
  /** 完整 scope 属性名，如 'data-v-3f2a9c1d'。优先于其它来源。 */
  scopeAttr?: string
  /** 仅 hash 部分，如 '3f2a9c1d'，插件会自动拼 data-v- 前缀。 */
  scopeHash?: string
  /**
   * 项目根目录，用于 filepath 模式 hash：
   * `sha256(normalize(path.relative(root, componentFilePath))).slice(0, 8)`。
   * 缺省 `process.cwd()`；Vite 插件会传入 Vite 的 `config.root`。
   */
  root?: string
  /**
   * 自定义组件标签上注入的属性对。
   *
   * 默认直接注入 `data-v-{hash}=""`（与 DOM 元素一致）；需要
   * `scopedId` 之类的写法时，可配置为 `(hash) => ['scopedId', hash]`。
   * 该回调只作用于自定义组件标签；DOM 元素始终注入 `data-v-{hash}`。
   *
   * @default (hash) => [`data-v-${hash}`, '']
   */
  scopedAttr?: ScopedAttr
  /**
   * 「变量当标签」marker 属性名。
   *
   * 当大写组件标签实际渲染成原生 DOM 标签时（如
   * `const Comp: any = tag || (href ? 'a' : 'button')` 后写 `<Comp />`），
   * 在该标签上加 marker（默认 `<Comp direct-scoped />`）即可让插件把它当普通
   * DOM 元素处理：直接注入 `data-v-{hash}=""`，不再注入 scopedId。
   * marker 为编译期指令，会从产物中移除。
   * @default 'direct-scoped'
   */
  directAttr?: string
}

/** babel 插件会注入的最小 api 形状（避免对外依赖 @babel/core 类型） */
export interface JsxScopedBabelApi {
  assertVersion?: (range: string | number) => void
  types?: {
    jsxIdentifier(name: string): unknown
    stringLiteral(value: string): unknown
    jsxAttribute(name: unknown, value?: unknown): unknown
  }
}

/** babel 插件对象的最小编码形状 */
export interface JsxScopedBabelPlugin {
  name: string
  visitor: Record<string, unknown>
}

/** 简单样式语言（为后续 postcss/vite 包预留） */
export type ScopedStyleLang = 'css' | 'scss' | 'sass' | 'less'
