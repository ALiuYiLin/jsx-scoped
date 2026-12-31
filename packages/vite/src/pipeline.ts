import { existsSync } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { transformSync, type PluginItem } from '@babel/core'
import jsxScopedBabelPlugin, {
  analyzeScopedUsage,
  createScopeAttr,
  generateScopeHash,
  type ScopedInlineStyle,
  type ScopedAttr,
} from '@10coding/plugin-jsx-scoped'
import { transformScopedCss } from '@10coding/postcss-jsx-scoped'

import { compileCssToPlain, langFromFilename, type AdditionalData } from './compile'
import { buildExtractor } from './extract'
import type { Alias, AliasOptions, ResolvedConfig } from 'vite'

/** 单个 Vite 插件实例内部使用的状态，不对外暴露 */
interface ScopedState {
  /** cssRealPath(归一化) → componentFilePath:用于多组件共享校验 */
  cssOwners: Map<string, string>
  /** cssRealPath → 已生成的虚拟模块 id 列表(HMR 失效用) */
  virtualModulesByCss: Map<string, string[]>
  /** componentFilePath → 内联样式虚拟模块 id 列表(HMR 失效用) */
  inlineModulesByComponent: Map<string, string[]>
  /** componentFilePath → transform 时登记的 <style scoped> 内容(文档序) */
  inlineSourcesByComponent: Map<string, ScopedInlineStyle[]>
  /** 去重提示 key(避免 HMR 反复 transform 时刷屏) */
  warnedKeys: Set<string>
}

function createScopedState(): ScopedState {
  return {
    cssOwners: new Map<string, string>(),
    virtualModulesByCss: new Map<string, string[]>(),
    inlineModulesByComponent: new Map<string, string[]>(),
    inlineSourcesByComponent: new Map<string, ScopedInlineStyle[]>(),
    warnedKeys: new Set<string>(),
  }
}

/**
 * @10coding/vite-plugin-jsx-scoped 配置项
 */
export interface JsxScopedViteOptions {
  /**
   * 自定义组件标签上注入的属性对。
   *
   * 默认与 DOM 元素一致，直接注入 `data-v-{hash}=""`；需要 `scopedId` 等
   * 自定义写法时配置 `(hash) => ['scopedId', hash]`。回调只作用于自定义组件，
   * DOM 元素始终使用 `data-v-{hash}`。
   *
   * @default (hash) => [`data-v-${hash}`, '']
   */
  scopedAttr?: ScopedAttr
  /**
   * 「变量当标签」marker 属性名（透传给 babel 插件）。
   * 大写组件标签实际渲染成原生 DOM 标签时（如变量持有 'a'/'button'），
   * 在该标签上加默认名为 `direct-scoped` 的 marker，即按普通 DOM 元素处理：
   * 直接注入 `data-v-{hash}=""`、不再注入 scopedId。
   * @default 'direct-scoped'
   */
  directAttr?: string
}

/** Babel sourcemap 的最小形状(与 Vite 接受的 ExistingRawSourceMap 兼容) */
interface SourceMapLike {
  version: number
  file?: string
  sources: string[]
  sourcesContent?: string[]
  names: string[]
  mappings: string
}

/** 组件转换结果(插件内部使用) */
interface TransformScopedResult {
  /** 是否命中 scoped 开启标记(未命中时 code 原样返回) */
  enabled: boolean
  /** 注入/改写后的代码;enabled=false 时等于输入 code */
  code: string
  /** Babel sourcemap */
  map: SourceMapLike | null
  /** 本次 transform 产生的提示信息(需调用方决定如何输出) */
  warnings: string[]
  /** 解析失败原因(enabled=false 且因解析失败跳过时存在) */
  parseError?: string
  /** scope 属性全名,如 data-v-xxxxxxxx */
  scopeAttr?: string
  /** scope hash */
  scopeHash?: string
  /** 本组件产生的虚拟 css 模块 id(不含 \0 前缀) */
  virtualIds: string[]
}

interface FileVirtualId {
  kind: 'file'
  cssRealPath: string
  componentFilePath: string
}

interface InlineVirtualId {
  kind: 'inline'
  componentFilePath: string
  index: number
}

type ParsedVirtualId = FileVirtualId | InlineVirtualId | null

// ---------------------------------------------------------------------------
// 内部常量 / 工具
// ---------------------------------------------------------------------------
const VIRT_FILE_PREFIX = 'jsx-scoped-file:'
const VIRT_INLINE_PREFIX = 'jsx-scoped-inline:'

function normalizePath(p: string): string {
  return p.replace(/\\/g, '/')
}

function b64url(input: string): string {
  return Buffer.from(input, 'utf8').toString('base64url')
}

function unb64(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8')
}

/** 外部 scoped 样式 → 虚拟 css 模块 specifier */
function makeFileVirtual(cssRealPath: string, componentFilePath: string): string {
  return `${VIRT_FILE_PREFIX}${b64url(cssRealPath)}:${b64url(componentFilePath)}.css`
}

/** 内联样式 → 虚拟 css 模块 specifier */
function makeInlineVirtual(componentFilePath: string, index: number): string {
  return `${VIRT_INLINE_PREFIX}${b64url(componentFilePath)}:${index}.css`
}

/** 解析虚拟模块 id(入参为去掉 \0 的字符串) */
function parseVirtualId(id: string): ParsedVirtualId {
  if (id.startsWith(VIRT_FILE_PREFIX)) {
    const rest = id.slice(VIRT_FILE_PREFIX.length).replace(/\.css$/, '')
    const sep = rest.lastIndexOf(':')
    if (sep <= 0) return null
    return {
      kind: 'file',
      cssRealPath: unb64(rest.slice(0, sep)),
      componentFilePath: unb64(rest.slice(sep + 1)),
    }
  }
  if (id.startsWith(VIRT_INLINE_PREFIX)) {
    const rest = id.slice(VIRT_INLINE_PREFIX.length).replace(/\.css$/, '')
    const sep = rest.lastIndexOf(':')
    if (sep <= 0) return null
    const index = Number(rest.slice(sep + 1))
    if (!Number.isInteger(index) || index < 0) return null
    return { kind: 'inline', componentFilePath: unb64(rest.slice(0, sep)), index }
  }
  return null
}

/**
 * scoped 样式导入的解析结果:
 *  - `resolved`:拿到了磁盘真实路径,可以生成虚拟 css 模块;
 *  - `unsupported`:既不是相对/绝对路径,也没命中 vite `resolve.alias`;
 *  - `missing`:命中了 alias,但映射出的文件不存在(通常是别名配置写错)。
 */
type ScopedCssResolution =
  | { kind: 'resolved'; realPath: string }
  | { kind: 'unsupported' }
  | { kind: 'missing'; attempted: string }

/** 归一化 alias 配置:resolved config 一般是数组,也兼容对象的 InlineConfig 写法 */
function toAliasEntries(alias: AliasOptions | undefined): readonly Alias[] {
  if (!alias) return []
  if (Array.isArray(alias)) return alias as readonly Alias[]
  return Object.entries(alias).map(([find, replacement]) => ({
    find,
    replacement: replacement as string,
  }))
}

/** 单条 alias 是否命中 specifier(语义对齐 vite / @rollup/plugin-alias:精确或 `find/` 前缀) */
function aliasMatches(find: string | RegExp, specifier: string): boolean {
  if (find instanceof RegExp) return find.test(specifier)
  if (specifier.length < find.length) return false
  return specifier === find || specifier.startsWith(`${find}/`)
}

/**
 * 用 vite 的 `resolve.alias` 把 specifier 映射为绝对路径。
 * 返回 null 表示「没命中」或「映射结果不是文件系统路径」(例如映射到裸包名)——
 * 后者交给 vite 自己解析,插件不猜。
 */
function resolveAliasPath(
  alias: AliasOptions | undefined,
  specifier: string,
  root: string,
): string | null {
  for (const entry of toAliasEntries(alias)) {
    if (!aliasMatches(entry.find, specifier)) continue
    const replaced = specifier.replace(entry.find, entry.replacement)
    if (path.isAbsolute(replaced)) return normalizePath(replaced)
    if (/^\.{1,2}\//.test(replaced)) return normalizePath(path.resolve(root, replaced))
    return null
  }
  return null
}

function parserPluginsFor(filename: string): Array<'typescript' | 'jsx'> {
  if (/\.tsx?$/i.test(filename)) return ['typescript', 'jsx']
  if (/\.md$/i.test(filename)) return ['typescript', 'jsx'] // md 生成的 TSX 默认按 TSX 解析
  return ['jsx']
}

function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error))
}

function isEnoent(error: unknown): boolean {
  return (error as { code?: string })?.code === 'ENOENT'
}

function pushMap(map: Map<string, string[]>, key: string, value: string): void {
  const list = map.get(key)
  if (list) {
    list.push(value)
  } else {
    map.set(key, [value])
  }
}

/**
 * Vite 插件内部使用的转换器。
 *
 * 不对外导出：只负责在插件生命周期内完成 JSX 转换、虚拟 CSS 加载、HMR 失效
 * 和预处理。需要脱离 Vite 自行编排时，直接组合 Babel / PostCSS 两个包。
 */
export class JsxScopedPipeline {
  readonly options: JsxScopedViteOptions
  /** 插件实例私有的会话状态 */
  private readonly state: ScopedState

  private config: ResolvedConfig | undefined

  constructor(options: JsxScopedViteOptions = {}) {
    this.options = options
    this.state = createScopedState()
  }

  /** Vite 插件在 configResolved 时调用,用于 css 预处理器上下文与日志 */
  bindViteConfig(config: ResolvedConfig): void {
    this.config = config
  }

  private printWarn(message: string): void {
    if (this.config?.logger) {
      this.config.logger.warn(message)
    } else {
      console.warn(message)
    }
  }

  /** 收集一条提示:去重 + 写入返回结果,并(若绑定 vite config)打印 */
  private collectWarn(warnings: string[], dedupeKey: string, message: string): void {
    if (this.state.warnedKeys.has(dedupeKey)) return
    this.state.warnedKeys.add(dedupeKey)
    warnings.push(message)
    this.printWarn(message)
  }

  private preprocessorContext(lang: 'scss' | 'sass' | 'less'): {
    additionalData?: AdditionalData
    loadPaths?: string[]
  } {
    const pre = this.config?.css?.preprocessorOptions?.[lang]
    if (!pre || typeof pre !== 'object') return {}
    const record = pre as {
      additionalData?: AdditionalData
      loadPaths?: string[]
      includePaths?: string[]
    }
    return {
      additionalData: record.additionalData,
      loadPaths: [...(record.loadPaths ?? []), ...(record.includePaths ?? [])],
    }
  }

  /** 清理某组件的会话级登记(组件不再命中/解析失败时避免残留) */
  private clearComponentRegistrations(componentFilePath: string): void {
    const key = normalizePath(componentFilePath.split('?')[0] ?? componentFilePath)
    this.state.inlineModulesByComponent.delete(key)
    this.state.inlineSourcesByComponent.delete(key)
  }

  /**
   * 解析组件里的 scoped 样式导入 → 磁盘真实路径。
   * 解析顺序与 vite 一致:先 `resolve.alias`,再相对/绝对路径;其余(裸包名等)
   * 返回 `unsupported`,调用方降级为警告并跳过 scoped 化。
   */
  private resolveScopedCssRealPath(
    componentFilePath: string,
    specifier: string,
  ): ScopedCssResolution {
    const clean = specifier.split('?')[0] ?? specifier
    if (!clean) return { kind: 'unsupported' }

    const viaAlias = resolveAliasPath(
      this.config?.resolve?.alias,
      clean,
      this.config?.root ?? process.cwd(),
    )
    if (viaAlias) {
      return existsSync(viaAlias)
        ? { kind: 'resolved', realPath: viaAlias }
        : { kind: 'missing', attempted: viaAlias }
    }

    if (/^\.{1,2}\//.test(clean)) {
      return {
        kind: 'resolved',
        realPath: normalizePath(path.resolve(path.dirname(componentFilePath), clean)),
      }
    }
    if (path.isAbsolute(clean)) {
      return { kind: 'resolved', realPath: normalizePath(clean) }
    }
    return { kind: 'unsupported' }
  }

  /**
   * 核心转换:注入 scope 属性 + 改写 scoped import + 提取内联 <style scoped>。
   * @param code              tsx/jsx 源码
   * @param componentFilePath scope 种子与相对导入解析基准(可非真实 JSX 文件)
   * @param parserFilename    参与 TS/JSX 语法判定与 sourcemap 命名的文件名;
   *                          缺省用 componentFilePath(若为 .md 会自动按 TSX 解析)
   */
  transform(
    code: string,
    componentFilePath: string,
    parserFilename?: string,
  ): TransformScopedResult {
    const analyzeFile = parserFilename ?? componentFilePath
    const normalizedComponent = normalizePath(
      componentFilePath.split('?')[0] ?? componentFilePath,
    )
    const warnings: string[] = []

    const analysis = analyzeScopedUsage(
      code,
      /\.md$/i.test(analyzeFile) ? `${analyzeFile}.tsx` : analyzeFile,
    )
    if (analysis.parseError) {
      const message =
        `[@10coding/vite-plugin-jsx-scoped] 解析失败,已跳过 scoped 处理: ` +
        `${componentFilePath}\n${analysis.parseError}`
      this.collectWarn(warnings, `parse|${normalizedComponent}`, message)
      this.clearComponentRegistrations(normalizedComponent)
      return {
        enabled: false,
        code,
        map: null,
        warnings,
        parseError: analysis.parseError,
        virtualIds: [],
      }
    }
    if (!analysis.enabled) {
      // 组件不再含任何 scoped 标记:清理旧登记,避免陈旧内联 css 残留
      this.clearComponentRegistrations(normalizedComponent)
      return { enabled: false, code, map: null, warnings, virtualIds: [] }
    }

    // 每个组件只允许一个外部 *.scoped.* 文件；内联样式不参与此限制
    if (analysis.externalImports.length > 1) {
      throw new Error(
        `[@10coding/vite-plugin-jsx-scoped] 构建错误:组件 ${normalizedComponent} 导入了 ` +
          `${analysis.externalImports.length} 个 scoped 样式文件;每个组件只允许导入一个 ` +
          `*.scoped.{css,scss,sass,less} 文件。`,
      )
    }

    const root = this.config?.root ?? process.cwd()
    const scopeHash = generateScopeHash(normalizedComponent, root)
    const scopeAttr = createScopeAttr(scopeHash)

    // ---- 1) 外部 *.scoped.* 导入:解析真实路径 + 多组件共享校验 ----
    const scopedImportMap = new Map<string, string>()
    const virtualIds: string[] = []
    for (const external of analysis.externalImports) {
      const resolution = this.resolveScopedCssRealPath(normalizedComponent, external.specifier)
      if (resolution.kind !== 'resolved') {
        const detail =
          resolution.kind === 'missing'
            ? `vite resolve.alias 解析到不存在的文件(${resolution.attempted})`
            : `仅支持相对/绝对路径或 vite resolve.alias 的 scoped 样式导入`
        this.collectWarn(
          warnings,
          `spec|${normalizedComponent}|${external.specifier}`,
          `[@10coding/vite-plugin-jsx-scoped] ${detail}(已跳过 scoped 化): ` +
            `${normalizedComponent} -> ${external.specifier}`,
        )
        continue
      }
      const cssRealPath = resolution.realPath
      const previousOwner = this.state.cssOwners.get(cssRealPath)
      if (previousOwner && previousOwner !== normalizedComponent) {
        throw new Error(
          `[@10coding/vite-plugin-jsx-scoped] 构建错误:scoped 样式文件被多个组件共享。\n` +
            `  样式文件: ${cssRealPath}\n` +
            `  已属于组件: ${previousOwner}\n` +
            `  又被组件: ${normalizedComponent} 导入\n` +
            `规则:*.scoped.{css,scss,sass,less} 是组件私有资源,同一文件只允许被一个组件导入。`,
        )
      }
      this.state.cssOwners.set(cssRealPath, normalizedComponent)

      // 该 css 归属唯一组件:每次重跑 transform 都重建失效映射,避免重复 id
      this.state.virtualModulesByCss.delete(cssRealPath)
      const virtual = makeFileVirtual(cssRealPath, normalizedComponent)
      scopedImportMap.set(external.specifier, virtual)
      virtualIds.push(virtual)
      pushMap(this.state.virtualModulesByCss, cssRealPath, `\0${virtual}`)
    }

    // ---- 2) 登记内联样式(虚拟 css load 优先取此,不重读磁盘) ----
    if (analysis.inlineStyles.length > 0) {
      this.state.inlineSourcesByComponent.set(normalizedComponent, analysis.inlineStyles)
    } else {
      this.state.inlineSourcesByComponent.delete(normalizedComponent)
    }

    // ---- 3) babel:注入属性 + 改写导入 + 提取内联 style ----
    try {
      const result = transformSync(code, {
        filename: normalizedComponent,
        babelrc: false,
        configFile: false,
        sourceMaps: true,
        parserOpts: { plugins: parserPluginsFor(analyzeFile), sourceType: 'module' },
        plugins: [
          [
            jsxScopedBabelPlugin,
            {
              componentFilePath: normalizedComponent,
              root,
              scopeHash,
              scopeAttr,
              scopedAttr: this.options.scopedAttr,
              directAttr: this.options.directAttr,
            },
          ],
          [
            buildExtractor,
            {
              scopedImportMap,
              inlineStyleCount: analysis.inlineStyles.length,
              makeInlineVirtual: (index: number) =>
                makeInlineVirtual(normalizedComponent, index),
            },
          ],
        ] as PluginItem[],
      })
      if (!result?.code) {
        return { enabled: true, code, map: null, warnings, scopeAttr, virtualIds }
      }

      const inlineVirtualIds: string[] = []
      for (let i = 0; i < analysis.inlineStyles.length; i++) {
        const vid = makeInlineVirtual(normalizedComponent, i)
        inlineVirtualIds.push(`\0${vid}`)
        virtualIds.push(vid)
      }
      if (inlineVirtualIds.length > 0) {
        this.state.inlineModulesByComponent.set(normalizedComponent, inlineVirtualIds)
      } else {
        this.state.inlineModulesByComponent.delete(normalizedComponent)
      }

      return {
        enabled: true,
        code: result.code,
        map: (result.map as unknown as SourceMapLike | null | undefined) ?? null,
        warnings,
        scopeAttr,
        scopeHash,
        virtualIds,
      }
    } catch (error) {
      const err = asError(error)
      throw new Error(
        `[@10coding/vite-plugin-jsx-scoped] 转换失败 ${normalizedComponent}: ${err.message}`,
      )
    }
  }

  /** 返回虚拟 css specifier 对应的 \0id,没有则返回 null */
  resolveId(source: string): string | null {
    if (source.startsWith(VIRT_FILE_PREFIX) || source.startsWith(VIRT_INLINE_PREFIX)) {
      return `\0${source}`
    }
    return null
  }

  /**
   * 加载虚拟 css 模块(入参为去掉 \0 的原始虚拟 id)。
   * 内联样式优先使用 transform 时登记的内容;找不到时回退为读取磁盘组件文件。
   */
  async load(rawId: string): Promise<string | null> {
    const parsed = parseVirtualId(rawId)
    if (!parsed) return null

    const scopeHash = generateScopeHash(
      parsed.componentFilePath,
      this.config?.root ?? process.cwd(),
    )
    const scopeAttr = createScopeAttr(scopeHash)

    if (parsed.kind === 'file') {
      const raw = await fs.readFile(parsed.cssRealPath, 'utf8')
      const lang = langFromFilename(parsed.cssRealPath)
      const plain = await compileCssToPlain({
        lang,
        source: raw,
        filename: parsed.cssRealPath,
        ...(lang === 'scss'
          ? this.preprocessorContext('scss')
          : lang === 'sass'
            ? this.preprocessorContext('sass')
            : lang === 'less'
              ? this.preprocessorContext('less')
              : {}),
      })
      return transformScopedCss(plain, scopeAttr, { from: parsed.cssRealPath })
    }

    // 内联样式:先查 transform 登记表,回退到读磁盘组件文件实时提取
    let style: ScopedInlineStyle | undefined
    const registered = this.state.inlineSourcesByComponent.get(parsed.componentFilePath)
    if (registered) {
      style = registered[parsed.index]
    }
    if (!style) {
      let componentSource: string
      try {
        componentSource = await fs.readFile(parsed.componentFilePath, 'utf8')
      } catch (error) {
        if (isEnoent(error)) {
          throw new Error(
            `[@10coding/vite-plugin-jsx-scoped] 内联样式 ${rawId} 未命中 transform 登记,` +
              `且组件文件不存在: ${parsed.componentFilePath}。` +
              `非磁盘来源的调用方请确保先对同一插件实例执行过包含 <style scoped> 的 transform。`,
          )
        }
        throw error
      }
      const analysis = analyzeScopedUsage(componentSource, parsed.componentFilePath)
      style = analysis.inlineStyles[parsed.index]
    }
    if (!style) {
      throw new Error(
        `[@10coding/vite-plugin-jsx-scoped] 找不到组件 ${parsed.componentFilePath} 的第 ${parsed.index} 个 <style scoped>(内容或顺序已变化?)`,
      )
    }
    const plain = await compileCssToPlain({
      lang: style.lang,
      source: style.content,
      filename: parsed.componentFilePath,
      ...(style.lang === 'scss'
        ? this.preprocessorContext('scss')
        : style.lang === 'sass'
          ? this.preprocessorContext('sass')
          : style.lang === 'less'
            ? this.preprocessorContext('less')
            : {}),
    })
    return transformScopedCss(plain, scopeAttr, { from: parsed.componentFilePath })
  }

  /** 返回某个文件变更时应失效的 \0 虚拟模块 id 列表 */
  invalidationIds(file: string): string[] {
    const normalized = normalizePath(file)
    return [
      ...(this.state.virtualModulesByCss.get(normalized) ?? []),
      ...(this.state.inlineModulesByComponent.get(normalized) ?? []),
    ]
  }
}
