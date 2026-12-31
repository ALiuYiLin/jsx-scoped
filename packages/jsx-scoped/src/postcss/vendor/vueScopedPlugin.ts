/**
 * 内置自 Vue 3.5.43 的 scoped PostCSS 插件源码：
 * packages/compiler-sfc/src/style/pluginScoped.ts
 *
 * Copyright (c) 2018-present, Yuxi (Evan) You
 * Licensed under the MIT License. See THIRD_PARTY_NOTICES.md.
 *
 * 选择器改写规则与 Vue 保持一致；这里只适配了类型标注与告警前缀。
 */
import postcss, { type AtRule, type Root, type Rule } from 'postcss'
import selectorParser from 'postcss-selector-parser'

const animationNameRE = /^(?:-\w+-)?animation-name$/
const animationRE = /^(?:-\w+-)?animation$/
const keyframesRE = /^(?:-\w+-)?keyframes$/

function warn(message: string): void {
  console.warn(`[@10coding/jsx-scoped/postcss] ${message}`)
}

export function vueScopedPlugin(id = '') {
  const keyframes: Record<string, string> = Object.create(null)
  const shortId = id.replace(/^data-v-/, '')

  return {
    postcssPlugin: 'vue-sfc-scoped',
    Rule(rule: Rule): void {
      processRule(id, rule)
    },
    AtRule(node: AtRule): void {
      if (keyframesRE.test(node.name) && !node.params.endsWith(`-${shortId}`)) {
        const next = node.params + '-' + shortId
        keyframes[node.params] = next
        node.params = next
      }
    },
    OnceExit(root: Root): void {
      if (Object.keys(keyframes).length) {
        root.walkDecls((decl) => {
          if (animationNameRE.test(decl.prop)) {
            decl.value = decl.value
              .split(',')
              .map((v) => keyframes[v.trim()] || v.trim())
              .join(',')
          }
          if (animationRE.test(decl.prop)) {
            decl.value = decl.value
              .split(',')
              .map((v) => {
                const vals = v.trim().split(/\s+/)
                const i = vals.findIndex((val) => keyframes[val])
                if (i !== -1) {
                  const name = vals[i] as string
                  const replacement = keyframes[name]
                  if (replacement) vals.splice(i, 1, replacement)
                  return vals.join(' ')
                }
                return v
              })
              .join(',')
          }
        })
      }
    },
  }
}

const processedRules = new WeakSet<Rule>()

function processRule(id: string, rule: Rule): void {
  if (
    processedRules.has(rule) ||
    (rule.parent &&
      rule.parent.type === 'atrule' &&
      keyframesRE.test((rule.parent as AtRule).name))
  ) {
    return
  }
  processedRules.add(rule)
  let deep = false
  let parent: any = rule.parent
  while (parent && parent.type !== 'root') {
    if (parent.__deep) {
      deep = true
      break
    }
    parent = parent.parent
  }
  rule.selector = selectorParser((selectorRoot) => {
    selectorRoot.each((selector) => {
      rewriteSelector(id, rule, selector, selectorRoot, deep)
    })
  }).processSync(rule.selector)
}

function rewriteSelector(
  id: string,
  rule: Rule,
  selector: any,
  selectorRoot: any,
  deep: boolean,
  slotted = false,
): void {
  let node: any = null
  let shouldInject = !deep
  let hasNestedDeep = false
  let splitForNestedDeep = false

  selector.each((n: any) => {
    if (n.type === 'combinator' && (n.value === '>>>' || n.value === '/deep/')) {
      n.value = ' '
      n.spaces.before = n.spaces.after = ''
      warn('the >>> and /deep/ combinators have been deprecated. Use :deep() instead.')
      return false
    }
    if (n.type === 'pseudo') {
      const { value } = n
      if (isDeepContainerPseudo(n)) {
        const hasDeepSelectors = n.nodes.some((selector2: any) => selector2.some(isDeepSelector))
        if (hasDeepSelectors) {
          const hasScopeAnchor = !!node
          const hasMixedSelectors = n.nodes.some(
            (selector2: any) => !selector2.some(isDeepSelector),
          )
          const hasTrailingNodes = selector.index(n) < selector.length - 1
          if (
            canSplitDeepContainerPseudo(n) &&
            !deep &&
            !hasScopeAnchor &&
            hasMixedSelectors &&
            hasTrailingNodes
          ) {
            splitSelectorForNestedDeep(
              id,
              rule,
              selector,
              selectorRoot,
              n,
              deep,
              slotted,
            )
            splitForNestedDeep = true
            return false
          }
          if (value === ':not' && !deep && !hasScopeAnchor && hasMixedSelectors && hasTrailingNodes) {
            return
          }
          n.nodes.forEach((selector2: any) =>
            rewriteSelector(
              id,
              rule,
              selector2,
              selectorRoot,
              deep || hasScopeAnchor,
              slotted,
            ),
          )
          if (!hasScopeAnchor) {
            node = n
            shouldInject = false
          }
          hasNestedDeep = true
        }
      }
      if (value === ':deep' || value === '::v-deep') {
        ;(rule as any).__deep = true
        if (n.nodes.length) {
          let last = n
          n.nodes[0].each((ss: any) => {
            selector.insertAfter(last, ss)
            last = ss
          })
          const prev = selector.at(selector.index(n) - 1)
          if (!prev || !isSpaceCombinator(prev)) {
            selector.insertAfter(n, selectorParser.combinator({ value: ' ' }))
          }
          selector.removeChild(n)
        } else {
          warn(
            `${value} usage as a combinator has been deprecated. Use :deep(<inner-selector>) instead of ${value} <inner-selector>.`,
          )
          const prev = selector.at(selector.index(n) - 1)
          if (prev && isSpaceCombinator(prev)) {
            selector.removeChild(prev)
          }
          selector.removeChild(n)
        }
        return false
      }
      if (value === ':slotted' || value === '::v-slotted') {
        rewriteSelector(id, rule, n.nodes[0], selectorRoot, deep, true)
        let last = n
        n.nodes[0].each((ss: any) => {
          selector.insertAfter(last, ss)
          last = ss
        })
        selector.removeChild(n)
        shouldInject = false
        return false
      }
      if (value === ':global' || value === '::v-global') {
        selector.replaceWith(n.nodes[0])
        return false
      }
    }
    if (n.type === 'universal') {
      const prev = selector.at(selector.index(n) - 1)
      const next = selector.at(selector.index(n) + 1)
      if (!prev) {
        if (next) {
          if (next.type === 'combinator' && next.value === ' ') {
            selector.removeChild(next)
          }
          selector.removeChild(n)
          return
        } else {
          node = selectorParser.combinator({ value: '' })
          selector.insertBefore(n, node)
          selector.removeChild(n)
          return false
        }
      }
      if (node) return
    }
    if (
      !hasNestedDeep &&
      ((n.type !== 'pseudo' && n.type !== 'combinator') ||
        (n.type === 'pseudo' && (n.value === ':is' || n.value === ':where') && !node))
    ) {
      node = n
    }
  })

  if (splitForNestedDeep) return

  if (rule.nodes.some((node2) => node2.type === 'rule')) {
    const deep2 = (rule as any).__deep
    if (!deep2) {
      extractAndWrapNodes(rule)
      const atruleNodes = rule.nodes.filter((node2) => node2.type === 'atrule')
      for (const atnode of atruleNodes) {
        extractAndWrapNodes(atnode)
      }
    }
    shouldInject = deep2
  }

  if (node && !hasNestedDeep) {
    const { type, value } = node
    if (type === 'pseudo' && (value === ':is' || value === ':where')) {
      node.nodes.forEach((value2: any) =>
        rewriteSelector(id, rule, value2, selectorRoot, deep, slotted),
      )
      shouldInject = false
    }
  }

  if (node) {
    node.spaces.after = ''
  } else {
    selector.first.spaces.before = ''
  }

  if (shouldInject) {
    const idToAdd = slotted ? id + '-s' : id
    selector.insertAfter(
      node,
      selectorParser.attribute({
        attribute: idToAdd,
        value: idToAdd,
        raws: {},
        quoteMark: '"',
      }),
    )
  }
}

function isSpaceCombinator(node: any): boolean {
  return node.type === 'combinator' && /^\s+$/.test(node.value)
}

function isDeepSelector(node: any): boolean {
  if (node.type === 'pseudo' && (node.value === ':deep' || node.value === '::v-deep')) {
    return true
  }
  return !!node.nodes?.some((child: any) => isDeepSelector(child))
}

function isDeepContainerPseudo(node: any): boolean {
  return (
    node.type === 'pseudo' &&
    (node.value === ':is' ||
      node.value === ':where' ||
      node.value === ':has' ||
      node.value === ':not')
  )
}

function canSplitDeepContainerPseudo(node: any): boolean {
  return node.value === ':is' || node.value === ':where' || node.value === ':has'
}

function splitSelectorForNestedDeep(
  id: string,
  rule: Rule,
  selector: any,
  selectorRoot: any,
  pseudo: any,
  deep: boolean,
  slotted: boolean,
): void {
  const pseudoIndex = selector.index(pseudo)
  const selectors = pseudo.nodes.map((branch: any, index: number) => {
    const branchSelector = selector.clone()
    if (branchSelector.first) {
      branchSelector.first.spaces.before = index === 0 ? selector.first.spaces.before : ' '
    }
    const branchPseudo = branchSelector.at(pseudoIndex)
    const branchClone = branch.clone()
    if (branchClone.first) {
      branchClone.first.spaces.before = ''
    }
    branchPseudo.removeAll()
    branchPseudo.append(branchClone)
    rewriteSelector(id, rule, branchSelector, selectorRoot, deep, slotted)
    return branchSelector
  })
  selector.replaceWith(...selectors)
}

function extractAndWrapNodes(parentNode: any): void {
  if (!parentNode.nodes) return
  const nodes = parentNode.nodes.filter(
    (node: any) => node.type === 'decl' || node.type === 'comment',
  )
  if (nodes.length) {
    for (const node of nodes) {
      parentNode.removeChild(node)
    }
    const wrappedRule = new postcss.Rule({
      nodes,
      selector: '&',
    })
    parentNode.prepend(wrappedRule)
  }
}
