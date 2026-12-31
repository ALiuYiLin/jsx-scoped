// @10coding/vite-plugin-jsx-scoped 编排层冒烟验证
// 用法：pnpm test（= build + node scripts/verify.mjs）
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import {
  createJsxScopedPipeline,
  createJsxScopedRegistry,
  parseVirtualId,
} from '../dist/index.js'

const tmp = await mkdtemp(path.join(tmpdir(), 'jsx-scoped-vite-'))
const component = path.join(tmp, 'Demo.tsx')
const cssFile = path.join(tmp, 'demo.scoped.scss')
const sharedCss = path.join(tmp, 'shared.scoped.css')

function pipelineAtRoot(options = {}, root = tmp) {
  const pipeline = createJsxScopedPipeline({ isolated: true, ...options })
  pipeline.bindViteConfig({ root })
  return pipeline
}

try {
  await writeFile(cssFile, '$color: red;\n.card { color: $color; }\n', 'utf8')
  await writeFile(sharedCss, '.shared { color: blue; }\n', 'utf8')

  const pipeline = pipelineAtRoot()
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
  const result = pipeline.transform(source, component)
  assert.equal(result.enabled, true)
  assert.equal(result.warnings.length, 0, '一个外部文件 + 多个内联块不应再产生多资源警告')
  assert.equal(result.virtualIds.length, 3, '1 个外部 + 2 个内联虚拟模块')
  assert.equal(
    result.scopeHash,
    createHash('sha256').update('Demo.tsx').digest('hex').slice(0, 8),
    'filepath 模式：sha256(相对 Vite root 的路径) 前 8 位',
  )
  assert.match(result.code, /<section [^>]*data-v-[0-9a-f]{8}/, 'DOM 注入 data-v')
  assert.match(result.code, /<Child [^>]*data-v-[0-9a-f]{8}=""/, '自定义组件默认注入 data-v')
  assert.doesNotMatch(result.code, /<Child [^>]*scopedId=/, '默认不再注入 scopedId')
  assert.doesNotMatch(result.code, /<style scoped/, '内联 scoped 标签应被移除')
  assert.match(result.code, /jsx-scoped-file:/, '外部导入改写到虚拟 CSS 模块')
  assert.equal(
    result.virtualIds.filter((id) => id.startsWith('jsx-scoped-inline:')).length,
    2,
    '两个内联块各自一个虚拟模块',
  )

  const parsed = parseVirtualId(result.virtualIds[0])
  assert.deepEqual(parsed, {
    kind: 'file',
    cssRealPath: cssFile.replaceAll('\\', '/'),
    componentFilePath: component.replaceAll('\\', '/'),
  })

  // ---------- 2. load：scss 预处理 → postcss 追加 scope 属性 ----------
  const css = await pipeline.load(result.virtualIds[0])
  assert.match(css, /\.card\[data-v-[0-9a-f]{8}\]/, 'scss 编译后应追加 scope 属性')
  assert.doesNotMatch(css, /\$color/, '应完成 scss 变量编译')

  // ---------- 3. 组件样式修改：transform 后内联 load 也生效 ----------
  const inlineCss = await pipeline.load(result.virtualIds[1])
  assert.match(inlineCss, /\.a\[data-v-[0-9a-f]{8}\]/, '内联 css 应追加 scope 属性')
  const inlineScss = await pipeline.load(result.virtualIds[2])
  assert.match(inlineScss, /\.b \.c\[data-v-[0-9a-f]{8}\]/, '内联 scss 先编译再追加')

  // ---------- 4. scopedAttr 回调 ----------
  const custom = pipelineAtRoot({
    scopedAttr: (hash) => ['scopedId', hash],
  })
  const customized = custom.transform(source, component)
  assert.match(
    customized.code,
    new RegExp(`<Child [^>]*scopedId="${customized.scopeHash}"`),
    'scopedAttr 回调应作用于自定义组件',
  )
  assert.match(
    customized.code,
    new RegExp(`<section [^>]*${customized.scopeAttr}`),
    'scopedAttr 不影响 DOM 元素',
  )

  // ---------- 5. direct-scoped 在自定义 scopedAttr 下仍强制默认 data-v ----------
  const directSource = `import './demo.scoped.scss'\nexport default () => <Comp direct-scoped />`
  const direct = custom.transform(directSource, component)
  assert.match(direct.code, /<Comp [^>]*data-v-[0-9a-f]{8}/, '带 marker 的组件强制注入 data-v')
  assert.doesNotMatch(direct.code, /direct-scoped/, 'marker 从产物移除')

  // ---------- 6. 一个组件只允许一个外部 scoped 文件；内联不计入 ----------
  const multiExternal = `
import './demo.scoped.scss'
import './shared.scoped.css'
export default () => <div />
`
  assert.throws(
    () => pipeline.transform(multiExternal, component),
    /每个组件只允许导入一个/,
    '多个外部 scoped 导入应直接报错',
  )

  // ---------- 7. 同一份外部 scoped 文件不能被多个组件导入 ----------
  const ownerA = pipelineAtRoot()
  ownerA.transform(`import './shared.scoped.css'\nexport default () => <div />`, path.join(tmp, 'A.tsx'))
  assert.throws(
    () => ownerA.transform(`import './shared.scoped.css'\nexport default () => <div />`, path.join(tmp, 'B.tsx')),
    /被多个组件共享/,
    '同一份 scoped 文件被多个组件导入应报错',
  )

  // ---------- 8. filepath hash 只依赖 root 相对路径，不依赖源码内容 ----------
  const samePathAnotherSource = pipeline.transform(
    `import './demo.scoped.scss'\nexport default () => <main>changed</main>`,
    component,
  )
  assert.equal(samePathAnotherSource.scopeHash, result.scopeHash, '源码变化不影响 dev/build 的 filepath hash')

  const nestedComponent = path.join(tmp, 'src', 'deep', 'Nested.tsx')
  const nested = pipeline.transform(
    `import './demo.scoped.scss'\nexport default () => <div />`,
    nestedComponent,
  )
  assert.equal(
    nested.scopeHash,
    createHash('sha256').update('src/deep/Nested.tsx').digest('hex').slice(0, 8),
    'hash 使用相对 root 的路径并按 / 归一化',
  )

  // ---------- 9. 跨实例 load：即使 root 不同，也沿用 transform 时登记的 hash ----------
  const sharedRegistry = createJsxScopedRegistry()
  const producer = createJsxScopedPipeline({ registry: sharedRegistry })
  producer.bindViteConfig({ root: tmp })
  const consumer = createJsxScopedPipeline({ registry: sharedRegistry })
  consumer.bindViteConfig({ root: path.dirname(tmp) })
  const produced = producer.transform(source, component)
  const crossRootCss = await consumer.load(produced.virtualIds[0])
  assert.ok(
    crossRootCss.includes(`[${produced.scopeAttr}]`),
    '不同 root 的 pipeline 通过共享 registry 加载时，应使用 transform 时的 hash',
  )

  console.log('✓ verify passed')
  console.log('  default component attr:', result.code.match(/<Child [^>]+>/)?.[0])
  console.log('  scoped css:', css.trim())
} finally {
  await rm(tmp, { recursive: true, force: true })
}
