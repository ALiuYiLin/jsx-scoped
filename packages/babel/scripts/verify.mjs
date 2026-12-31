// @10coding/plugin-jsx-scoped 冒烟验证
// 用法：pnpm test（= build + node scripts/verify.mjs）
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { transformSync } from '@babel/core'
import jsxScopedPlugin, {
  computeScopeAttr,
  generateScopeHash,
  analyzeScopedUsage,
} from '../dist/index.js'

const ROOT = 'E:/proj'
const FILE = 'E:/proj/src/demo.tsx'

function transform(code, options = {}, filename = FILE) {
  return transformSync(code, {
    filename,
    babelrc: false,
    configFile: false,
    parserOpts: { plugins: ['typescript', 'jsx'] },
    plugins: [[jsxScopedPlugin, { componentFilePath: filename, root: ROOT, ...options }]],
  }).code
}

// ---------- 1. 基础注入：DOM 与自定义组件都默认注入 data-v；style/Fragment/文本跳过 ----------
const code1 = `
export function Demo(props: { title: string }) {
  return (
    <section className="demo">
      <h2 className="title">{props.title}</h2>
      <Widget><span className="child" /></Widget>
      <UI.Button>action</UI.Button>
      <style scoped>{'h2 { color: red; }'}</style>
      <>plain fragment text</>
    </section>
  )
}
`
const scopeHash = generateScopeHash(FILE, ROOT)
const scopeAttr = computeScopeAttr(FILE, ROOT)
const out1 = transform(code1)
assert.equal(out1.includes(scopeAttr), true, '输出中应包含 scope 属性')
assert.match(out1, /<section [^>]*data-v-[0-9a-f]{8}/, 'section 应注入')
assert.match(out1, /<h2 [^>]*data-v-[0-9a-f]{8}/, 'h2 应注入')
assert.match(out1, /<span [^>]*data-v-[0-9a-f]{8}/, 'span（组件内嵌 DOM）应注入')
assert.match(out1, /<style scoped>/, '<style scoped> 应原样保留、不注入')
assert.match(
  out1,
  new RegExp(`<Widget [^>]*${scopeAttr}=""`),
  '自定义组件默认直接注入 data-v-{hash}=""',
)
assert.doesNotMatch(out1, /<Widget [^>]*scopedId=/, '默认不再注入 scopedId')
assert.match(
  out1,
  new RegExp(`<UI\\.Button [^>]*${scopeAttr}=""`),
  '成员表达式组件同样默认注入 data-v-{hash}=""',
)

// ---------- 2. scopedAttr：自定义组件可换成任意属性对；DOM 不受影响 ----------
const out2 = transform(code1, {
  scopedAttr: (hash) => ['scopedId', hash],
})
assert.match(
  out2,
  new RegExp(`<Widget [^>]*scopedId="${scopeHash}"`),
  'scopedAttr 回调只作用于自定义组件，并收到原始 hash',
)
assert.doesNotMatch(
  out2,
  /<Widget [^>]*data-v-[0-9a-f]{8}/,
  '配置 scopedAttr 后自定义组件不再注入默认 data-v 属性',
)
assert.match(
  out2,
  new RegExp(`<section [^>]*${scopeAttr}=""`),
  'scopedAttr 不影响 DOM 元素',
)
assert.match(
  out2,
  new RegExp(`<UI\\.Button [^>]*scopedId="${scopeHash}"`),
  '成员表达式组件同样走 scopedAttr',
)

// ---------- 3. hash 确定性 & 路径唯一性 ----------
assert.equal(generateScopeHash(FILE, ROOT), scopeHash)
assert.equal(scopeHash.length, 8)
assert.equal(
  scopeHash,
  createHash('sha256').update('src/demo.tsx').digest('hex').slice(0, 8),
  'filepath 模式：sha256(相对项目根的路径) 前 8 位',
)
assert.notEqual(scopeHash, generateScopeHash('E:/proj/src/other.tsx', ROOT))
assert.notEqual(scopeHash, generateScopeHash(FILE, 'E:/other-root'), 'root 改变时相对路径改变')
assert.ok(/^data-v-[0-9a-f]{8}$/.test(computeScopeAttr(FILE, ROOT)))

// ---------- 4. 同名属性覆盖（值被重置、且不重复添加） ----------
const out4 = transform(`const a = <div ${scopeAttr}="old" className="x" />`)
assert.equal(
  out4.split(scopeAttr).length - 1,
  1,
  '已存在同名 scope 属性时不应重复添加',
)
assert.match(out4, new RegExp(`${scopeAttr}=""`), '同名属性值应以空串覆盖')

const out4b = transform(`const a = <Child scopedId="data-v-00000000" />`, {
  scopedAttr: (hash) => ['scopedId', hash],
})
assert.equal(
  (out4b.match(/scopedId=/g) ?? []).length,
  1,
  'scopedAttr 返回同名属性时只保留一个',
)
assert.match(out4b, new RegExp(`scopedId="${scopeHash}"`), 'scopedId 值应被覆盖')
assert.doesNotMatch(out4b, /data-v-00000000/, '旧的 scopedId 值应被替换')

// ---------- 5. direct-scoped：变量组件始终按普通 DOM 标签处理 ----------
const directCode = `
const CompLink: any = tag || (href ? 'a' : 'button')
export default function Demo() {
  return (
    <div>
      <CompLink direct-scoped className="btn" />
      <UI.Btn direct-scoped />
      <Comp />
      <div direct-scoped>marker on native tag</div>
    </div>
  )
}
`
// 默认情况下 marker 仍然摘掉、属性仍然注入（默认本就是 data-v，行为更直观）
const out5 = transform(directCode)
assert.match(out5, /<CompLink [^>]*data-v-[0-9a-f]{8}/, '带 marker 的变量组件注入 data-v')
assert.match(out5, /<UI\.Btn [^>]*data-v-[0-9a-f]{8}/, '成员表达式组件加 marker 同样处理')
assert.doesNotMatch(out5, /direct-scoped/, 'marker 从产物移除（不泄漏为 prop/属性）')
assert.match(out5, /<div [^>]*data-v-[0-9a-f]{8}/, 'DOM 元素照常注入')

// 自定义 scopedAttr 时，marker 强制该组件走默认 data-v 属性
const out5b = transform(directCode, {
  scopedAttr: (hash) => ['scopedId', hash],
})
assert.match(out5b, /<CompLink [^>]*data-v-[0-9a-f]{8}/, 'marker 组件强制注入 data-v')
assert.doesNotMatch(out5b, /<CompLink [^>]*scopedId/, 'marker 组件不注入 scopedAttr')
assert.match(out5b, new RegExp(`<Comp [^>]*scopedId="${scopeHash}"`), '无 marker 的组件走 scopedAttr')
assert.doesNotMatch(out5b, /direct-scoped/, 'marker 从产物移除')

// ---------- 6. directAttr 可自定义 ----------
const out6 = transform(
  `<><CompLink direct-scoped /><Other as-native /></>`,
  { directAttr: 'as-native' },
)
assert.match(out6, /<CompLink [^>]*data-v-[0-9a-f]{8}/, '默认 marker 不再被识别，按普通组件注入')
assert.match(out6, /<Other [^>]*data-v-[0-9a-f]{8}/, '自定义 marker 名生效')
assert.doesNotMatch(out6, /as-native/, '自定义 marker 同样被移除')
assert.match(out6, /direct-scoped/, '默认 marker 名作为普通属性保留')

// ---------- 7. 显式 scopeAttr / scopeHash 优先 ----------
const out7 = transform(`const a = <div />`, { scopeAttr: 'data-v-custom' })
assert.match(out7, /data-v-custom/, '显式 scopeAttr 应生效')
const out7b = transform(`const a = <div />`, { scopeAttr: 'data-custom' })
assert.match(out7b, /data-custom/, '显式非 data-v 前缀的 scopeAttr 也应生效')
const out8 = transform(`const a = <div />`, { scopeHash: 'aabbccdd' })
assert.match(out8, /data-v-aabbccdd/, 'scopeHash 自动补 data-v- 前缀')

// ---------- 8. 缺少配置时报错 ----------
assert.throws(
  () => transformSync(`const a = <div />`, { babelrc: false, configFile: false, plugins: [jsxScopedPlugin] }),
  /缺少必要配置/,
)

// ---------- 9. analyzeScopedUsage：收集 scoped 开启标记 ----------
const srcWithMarkers = `
import './demo.scoped.scss'
import React from 'react'
export function Demo() {
  return (
    <section>
      <style scoped lang="less">{'.x { color: #333; }'}</style>
      <span />
    </section>
  )
}
`
const analysis = analyzeScopedUsage(srcWithMarkers, FILE)
assert.equal(analysis.enabled, true)
assert.deepEqual(
  analysis.externalImports.map((i) => i.specifier),
  ['./demo.scoped.scss'],
)
assert.equal(analysis.inlineStyles.length, 1)
assert.equal(analysis.inlineStyles[0].lang, 'less')
assert.ok(analysis.inlineStyles[0].content.includes('.x'))

const plain = analyzeScopedUsage(`export const a = <div />`, FILE)
assert.equal(plain.enabled, false)

console.log('✓ verify passed')
console.log('  scopeAttr for', FILE, '=', scopeAttr)
console.log('  sample output:', out1.replace(/\n\s*/g, ' ').slice(0, 220), '…')
