// @10coding/vite-plugin-jsx-scoped 冒烟验证
// 用法：pnpm test（= build + node test/verify.mjs）
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import jsxScopedVitePlugin from '../dist/index.js'

const tmp = await mkdtemp(path.join(tmpdir(), 'jsx-scoped-vite-'))
const component = path.join(tmp, 'Demo.tsx')
const cssFile = path.join(tmp, 'demo.scoped.scss')
const sharedCss = path.join(tmp, 'shared.scoped.css')

function sha256(text) {
  return createHash('sha256').update(text).digest('hex').slice(0, 8)
}

function createPlugin(options = {}, root = tmp) {
  const plugin = jsxScopedVitePlugin(options)
  plugin.configResolved({ root })
  return plugin
}

function virtualIdsFromCode(code) {
  return [
    ...new Set(
      [...code.matchAll(/["'](jsx-scoped-(?:file|inline):[^"']+\.css)["']/g)].map(
        (match) => match[1],
      ),
    ),
  ]
}

try {
  await writeFile(cssFile, '$color: red;\n.card { color: $color; }\n', 'utf8')
  await writeFile(sharedCss, '.shared { color: blue; }\n', 'utf8')

  const plugin = createPlugin()
  const source = `
import './demo.scoped.scss'
import Child from './Child'

export default function Demo() {
  return (
    <section className="card">
      <Child className="abc" />
      <style scoped>{\`.a { color: red; }\`}</style>
      <style scoped lang="scss">{\`.b { .c { color: blue; } }\`}</style>
    </section>
  )
}
`

  // ---------- 1. 默认组件注入 + 一个外部 scoped 文件可配多个内联块 ----------
  const transformed = plugin.transform(source, component)
  assert.ok(transformed, '命中的组件应返回转换结果')
  assert.doesNotMatch(transformed.code, /<style scoped/, '内联 scoped 标签应被移除')
  assert.match(transformed.code, /<Child [^>]*data-v-[0-9a-f]{8}=""/, '自定义组件默认注入 data-v')
  assert.doesNotMatch(transformed.code, /<Child [^>]*scopedId=/, '默认不再注入 scopedId')

  const expectedHash = sha256('Demo.tsx')
  const expectedAttr = `data-v-${expectedHash}`
  assert.match(transformed.code, new RegExp(`<section [^>]*${expectedAttr}`), 'DOM 注入 data-v')
  assert.match(transformed.code, /jsx-scoped-file:/, '外部导入改写到虚拟 CSS 模块')

  const virtualIds = virtualIdsFromCode(transformed.code)
  assert.equal(virtualIds.length, 3, '1 个外部 + 2 个内联虚拟模块')
  assert.equal(
    virtualIds.filter((id) => id.startsWith('jsx-scoped-inline:')).length,
    2,
    '两个内联块各自一个虚拟模块',
  )

  // ---------- 2. resolveId / load：外部 SCSS 预处理 + PostCSS scoped ----------
  const fileVirtual = virtualIds.find((id) => id.startsWith('jsx-scoped-file:'))
  assert.ok(fileVirtual, '应生成外部 scoped CSS 的虚拟模块')
  const resolvedFile = plugin.resolveId(fileVirtual)
  assert.equal(resolvedFile, `\0${fileVirtual}`, 'resolveId 返回内部虚拟 id')
  const css = await plugin.load(resolvedFile)
  assert.match(css, new RegExp(`\\.card\\[${expectedAttr}\\]`), 'SCSS 编译后应追加 scope 属性')
  assert.doesNotMatch(css, /\$color/, '应完成 SCSS 变量编译')

  // ---------- 3. 内联样式 load：预处理后同样追加 scope 属性 ----------
  const inlineVirtualIds = virtualIds.filter((id) => id.startsWith('jsx-scoped-inline:'))
  for (const virtualId of inlineVirtualIds) {
    const resolved = plugin.resolveId(virtualId)
    const inlineCss = await plugin.load(resolved)
    assert.ok(inlineCss.includes(expectedAttr), '内联样式的 CSS 应追加 scope 属性')
  }
  const firstInlineCss = await plugin.load(plugin.resolveId(inlineVirtualIds[0]))
  assert.ok(firstInlineCss.includes('.a'), '内联 CSS 样式应被保留')
  assert.ok(
    (await plugin.load(plugin.resolveId(inlineVirtualIds[1]))).includes('.b .c'),
    '内联 SCSS 应先编译再追加',
  )

  // ---------- 4. scopedAttr 回调 ----------
  const customPlugin = createPlugin({
    scopedAttr: (hash) => ['scopedId', hash],
  })
  const customized = customPlugin.transform(source, component)
  assert.match(
    customized.code,
    new RegExp(`<Child [^>]*scopedId="${expectedHash}"`),
    'scopedAttr 回调应作用于自定义组件',
  )
  assert.match(
    customized.code,
    new RegExp(`<section [^>]*${expectedAttr}`),
    'scopedAttr 不影响 DOM 元素',
  )

  // ---------- 5. direct-scoped 在自定义 scopedAttr 下仍强制默认 data-v ----------
  const directSource = `import './demo.scoped.scss'\nexport default () => <Comp direct-scoped />`
  const direct = customPlugin.transform(directSource, component)
  assert.match(direct.code, /<Comp [^>]*data-v-[0-9a-f]{8}/, '带 marker 的组件强制注入 data-v')
  assert.doesNotMatch(direct.code, /direct-scoped/, 'marker 从产物移除')

  // ---------- 6. 一个组件只允许一个外部 scoped 文件；内联不计入 ----------
  const multiExternal = `
import './demo.scoped.scss'
import './shared.scoped.css'
export default () => <div />
`
  assert.throws(
    () => plugin.transform(multiExternal, component),
    /每个组件只允许导入一个/,
    '多个外部 scoped 导入应直接报错',
  )

  // ---------- 7. 同一份外部 scoped 文件不能被多个组件导入 ----------
  const ownerPlugin = createPlugin()
  ownerPlugin.transform(
    `import './shared.scoped.css'\nexport default () => <div />`,
    path.join(tmp, 'A.tsx'),
  )
  assert.throws(
    () =>
      ownerPlugin.transform(
        `import './shared.scoped.css'\nexport default () => <div />`,
        path.join(tmp, 'B.tsx'),
      ),
    /被多个组件共享/,
    '同一份 scoped 文件被多个组件导入应报错',
  )

  // ---------- 8. filepath hash 只依赖 root 相对路径，不依赖源码内容 ----------
  const samePathAnotherSource = plugin.transform(
    `import './demo.scoped.scss'\nexport default () => <main>changed</main>`,
    component,
  )
  assert.ok(
    samePathAnotherSource.code.includes(expectedAttr),
    '源码变化不影响 dev/build 的 filepath hash',
  )

  const nestedComponent = path.join(tmp, 'src', 'deep', 'Nested.tsx')
  const nested = plugin.transform(
    `import './shared.scoped.scss'\nexport default () => <div />`,
    nestedComponent,
  )
  const nestedHash = sha256('src/deep/Nested.tsx')
  assert.ok(
    nested.code.includes(`data-v-${nestedHash}`),
    'hash 使用相对 root 的路径并按 / 归一化',
  )

  // ---------- 9. HMR：按文件变更失效对应虚拟模块 ----------
  {
    const hmrPlugin = createPlugin()
    hmrPlugin.transform(source, component)
    const invalidated = []
    const moduleGraph = {
      getModuleById(id) {
        return { id }
      },
      invalidateModule(mod) {
        invalidated.push(mod.id)
      },
    }
    hmrPlugin.handleHotUpdate({
      file: cssFile,
      modules: [],
      server: { moduleGraph },
    })
    assert.ok(
      invalidated.some((id) => id.includes('jsx-scoped-file:')),
      '外部 scoped CSS 变更应失效对应虚拟模块',
    )

    invalidated.length = 0
    hmrPlugin.handleHotUpdate({
      file: component,
      modules: [],
      server: { moduleGraph },
    })
    assert.ok(
      invalidated.some((id) => id.includes('jsx-scoped-inline:')),
      '组件变更应失效内联样式虚拟模块',
    )
  }

  console.log('✓ verify passed')
  console.log('  default component attr:', transformed.code.match(/<Child [^>]+>/)?.[0])
  console.log('  scoped css:', css.trim())
} finally {
  await rm(tmp, { recursive: true, force: true })
}
