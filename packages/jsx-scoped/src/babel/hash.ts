import { createHash } from 'node:crypto'
import path from 'node:path'

/** 属性前缀，与 Vue SFC scoped 的 data-v- 保持一致 */
export const SCOPE_ATTR_PREFIX = 'data-v-'

/** scope id 固定为 8 位（Vue 官方插件同款长度） */
export const DEFAULT_HASH_LENGTH = 8

/**
 * 归一化组件文件路径：统一为正斜杠，保证跨平台 hash 结果一致。
 * 例如 Windows 的 `E:\a\b.tsx` 会归一化为 `E:/a/b.tsx`。
 */
export function normalizeComponentPath(componentFilePath: string): string {
  return componentFilePath.replace(/\\/g, '/')
}

/**
 * 与 Vue 官方 `@vitejs/plugin-vue` 的 `componentIdGenerator: 'filepath'` 模式一致：
 *
 * ```ts
 * const normalizedPath = normalizePath(path.relative(root, filename))
 * const id = getHash(normalizedPath)
 * // getHash(text) = sha256(text).slice(0, 8)
 * ```
 *
 * 返回 8 位十六进制 hash；不包含组件源码，开发与生产结果一致。
 */
export function generateScopeHash(
  componentFilePath: string,
  root: string = process.cwd(),
): string {
  const relativePath = path.relative(root, componentFilePath)
  return createHash('sha256')
    .update(normalizeComponentPath(relativePath), 'utf8')
    .digest('hex')
    .slice(0, DEFAULT_HASH_LENGTH)
}

/** 由 hash 拼出完整属性名，如 data-v-3f2a9c1d */
export function createScopeAttr(scopeHash: string): string {
  return `${SCOPE_ATTR_PREFIX}${scopeHash}`
}

/**
 * 一步到位：给定组件文件路径，得到根目录相对路径 hash 对应的 scope 属性。
 * 例：computeScopeAttr('/project/src/demo.tsx', '/project') === 'data-v-xxxxxxxx'
 */
export function computeScopeAttr(
  componentFilePath: string,
  root: string = process.cwd(),
): string {
  return createScopeAttr(generateScopeHash(componentFilePath, root))
}
