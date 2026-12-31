import postcss, { type Plugin, type Result } from 'postcss'

import { vueScopedPlugin } from './vendor/vueScopedPlugin'

/**
 * @10coding/jsx-scoped/postcss 的插件配置。
 *
 * scope 属性名取值优先级：scopeAttr > scopeHash（自动补 data-v- 前缀）>
 * resolveScope(from)。与 Vue 一致，最终属性名固定为 `data-v-xxxxxxxx`。
 */
export interface JsxScopedPostcssOptions {
  /** 完整 scope 属性名，如 'data-v-3f2a9c1d'（也可传不带前缀的 id） */
  scopeAttr?: string
  /** 仅 hash 部分，自动拼 data-v- 前缀 */
  scopeHash?: string
  /**
   * 当 options 拿不到 scopeAttr 时（例如通过 css.postcss 全局注册、多个
   * css 文件共用一个插件实例），可用 resolveScope 依据 css 文件路径解析。
   */
  resolveScope?: (from?: string) => string | undefined
}

function resolveScopeAttr(
  options: JsxScopedPostcssOptions,
  from?: string,
): string | undefined {
  if (options.scopeAttr) return options.scopeAttr
  if (options.scopeHash) return `data-v-${options.scopeHash}`
  return options.resolveScope?.(from)
}

/**
 * PostCSS 插件工厂。
 *
 * 选择器改写规则直接内置自 Vue 3.5.43 的 scoped PostCSS 插件
 * （见 `src/postcss/vendor/vueScopedPlugin.ts`），行为与 Vue SFC `<style scoped>` 一致。
 *
 * ```js
 * import postcssJsxScoped from '@10coding/jsx-scoped/postcss'
 * postcss([postcssJsxScoped({ scopeAttr: 'data-v-3f2a9c1d' })]).process(css)
 * ```
 */
export default function postcssJsxScoped(
  options: JsxScopedPostcssOptions = {},
): Plugin {
  return {
    postcssPlugin: '@10coding/jsx-scoped/postcss',
    prepare(result: Result) {
      const scopeAttr = resolveScopeAttr(options, result.opts.from)
      if (!scopeAttr) return {}
      const { Rule, AtRule, OnceExit } = vueScopedPlugin(scopeAttr)
      return { Rule, AtRule, OnceExit }
    },
  }
}

/**
 * 编程式便捷入口：直接给一段（已编译为普通 CSS 的）源码追加 scope 属性。
 *
 * ```ts
 * import { transformScopedCss } from '@10coding/jsx-scoped/postcss'
 * const css = await transformScopedCss(plainCss, 'data-v-3f2a9c1d')
 * ```
 */
export async function transformScopedCss(
  css: string,
  scopeAttr: string,
  options: { from?: string } = {},
): Promise<string> {
  const result = await postcss([
    postcssJsxScoped({
      scopeAttr,
    }),
  ]).process(css, { from: options.from })
  return result.css
}

export { postcssJsxScoped }
