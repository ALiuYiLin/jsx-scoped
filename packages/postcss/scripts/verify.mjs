// @10coding/postcss-jsx-scoped 测试
// 用法：pnpm test（= build + node scripts/verify.mjs）
import assert from 'node:assert/strict'
import postcss from 'postcss'
import postcssJsxScoped, { transformScopedCss } from '../dist/index.js'

const ATTR = 'data-v-3f2a9c1d'

async function run(css, options) {
  return transformScopedCss(css, ATTR, options)
}

/** 只取选择器部分（去掉声明块）便于断言 */
async function sel(selector) {
  const out = await run(`${selector} { color: red; }`)
  return out.replace(/\s*\{\s*color: red;?\s*\}/, '').trim()
}

let passed = 0
async function check(name, actual, expected) {
  assert.equal(actual, expected, `${name}\n  期望: ${expected}\n  实际: ${actual}`)
  passed++
}

// ---------------------------------------------------------------------------
// 1. 普通规则、列表、伪类 / 伪元素（行为对齐 Vue）
// ---------------------------------------------------------------------------
await check('后代选择器', await sel('.a .b'), `.a .b[${ATTR}]`)
await check('子代选择器', await sel('.a > .b'), `.a > .b[${ATTR}]`)
await check('选择器列表', await sel('h1, h2'), `h1[${ATTR}], h2[${ATTR}]`)
await check('伪类', await sel('.a:hover'), `.a[${ATTR}]:hover`)
await check('双冒号伪元素', await sel('.a::before'), `.a[${ATTR}]::before`)
await check('单冒号旧伪元素', await sel('.a:before'), `.a[${ATTR}]:before`)

{
  const out = await run(`
.demo .title { color: red; }
@media (max-width: 640px) {
  .demo { padding: 8px; }
  .nested > .deep { display: none; }
}
@keyframes spin {
  from { transform: rotate(0deg); }
  50% { opacity: .5; }
  to { transform: rotate(360deg); }
}
`)
  assert.ok(out.includes(`.demo .title[${ATTR}]`), '后代选择器追加属性')
  assert.ok(out.includes(`.demo[${ATTR}] { padding: 8px; }`), '@media 内规则追加属性')
  assert.ok(out.includes(`.nested > .deep[${ATTR}]`), '@media 内子代选择器追加属性')
  assert.ok(out.includes('from { transform: rotate(0deg); }'), 'keyframes from 不动')
  assert.ok(out.includes('50% { opacity: .5; }'), 'keyframes 百分比不动')
  assert.ok(out.includes('to { transform: rotate(360deg); }'), 'keyframes to 不动')
  passed += 5
}

// ---------------------------------------------------------------------------
// 2. 通配符与伪元素边界（Vue 会优化 * 并挂到前面的复合选择器上）
// ---------------------------------------------------------------------------
await check('单独 *', await sel('*'), `[${ATTR}]`)
await check('.a *', await sel('.a *'), `.a[${ATTR}] *`)
await check('* .a', await sel('* .a'), `.a[${ATTR}]`)
await check('.a ::before', await sel('.a ::before'), `.a[${ATTR}] ::before`)
await check('.a > ::after', await sel('.a > ::after'), `.a[${ATTR}] > ::after`)
await check('.a + *', await sel('.a + *'), `.a[${ATTR}] + *`)

// ---------------------------------------------------------------------------
// 3. 容器伪类：:is / :where / :not / :has
// ---------------------------------------------------------------------------
await check('.a:is(...)', await sel('.a:is(.b, .c)'), `.a[${ATTR}]:is(.b, .c)`)
await check(':is(...)', await sel(':is(.a, .b)'), `:is(.a[${ATTR}], .b[${ATTR}])`)
await check(':where(...)', await sel(':where(.a, .b)'), `:where(.a[${ATTR}], .b[${ATTR}])`)
await check('.a:not(...)', await sel('.a:not(.b)'), `.a[${ATTR}]:not(.b)`)
await check(':not(...)', await sel(':not(.a, .b)'), `[${ATTR}]:not(.a, .b)`)
await check(':has(...)', await sel('.a:has(> .b)'), `.a[${ATTR}]:has(> .b)`)

// ---------------------------------------------------------------------------
// 4. :deep / ::v-deep / 旧组合器
// ---------------------------------------------------------------------------
await check('deep 有前缀', await sel('.x :deep(.a)'), `.x[${ATTR}] .a`)
await check('deep 无前缀', await sel(':deep(.a)'), `[${ATTR}] .a`)
await check('deep 紧连', await sel('.x:deep(.a)'), `.x[${ATTR}] .a`)
await check('deep 右侧不再追加', await sel(':deep(.a) .b'), `[${ATTR}] .a .b`)
await check('deep 只取第一段参数', await sel(':deep(.a, .b)'), `[${ATTR}] .a`)
await check('::v-deep 兼容', await sel('::v-deep(.a)'), `[${ATTR}] .a`)
await check('嵌套在 :is 中的 deep', await sel('.x:is(.a :deep(.b))'), `.x[${ATTR}]:is(.a .b)`)
await check('嵌套在 :where 中的 deep', await sel(':where(.a :deep(.b))'), `:where(.a[${ATTR}] .b)`)
await check(
  ':is 混合 deep 分支',
  await sel('.x :is(.a, :deep(.b))'),
  `.x[${ATTR}] :is(.a, .b)`,
)

{
  const warnings = []
  const original = console.warn
  console.warn = (...args) => warnings.push(args.join(' '))
  try {
    await check('>>> 兼容', await sel('.a >>> .b'), `.a[${ATTR}] .b`)
    await check('/deep/ 兼容', await sel('.a /deep/ .b'), `.a[${ATTR}] .b`)
  } finally {
    console.warn = original
  }
  assert.ok(warnings.some((line) => line.includes('deprecated')), '旧 deep 写法应给出弃用警告')
  passed += 1
}

// ---------------------------------------------------------------------------
// 5. :global / ::v-global（Vue 会把整条选择器替换为括号内内容）
// ---------------------------------------------------------------------------
await check(':global(...)', await sel(':global(.a)'), '.a')
await check('.x :global(.a) .y', await sel('.x :global(.a) .y'), '.a')
await check(':global 多段只取第一段', await sel(':global(.a, .b)'), '.a')
await check('::v-global 兼容', await sel('::v-global(.a)'), '.a')

// ---------------------------------------------------------------------------
// 6. :slotted / ::v-slotted（CSS 侧使用 -s 属性）
// ---------------------------------------------------------------------------
await check(':slotted', await sel(':slotted(.a)'), `.a[${ATTR}-s]`)
await check('.x :slotted', await sel('.x :slotted(.a)'), `.x .a[${ATTR}-s]`)
await check('::v-slotted', await sel('::v-slotted(.a)'), `.a[${ATTR}-s]`)

// ---------------------------------------------------------------------------
// 7. scoped @keyframes 改名 + animation 引用同步（后缀是 shortId）
// ---------------------------------------------------------------------------
{
  const out = await run(`
@keyframes spin { from { opacity: 0; } to { opacity: 1; } }
@-webkit-keyframes spin { from { opacity: 0; } to { opacity: 1; } }
.card { animation: spin 2.4s ease-in-out infinite; }
.other { animation-name: spin; }
.combo { animation: spin 1s, fade 0.3s linear; }
@keyframes fade { from { opacity: 0; } to { opacity: 1; } }
`)
  assert.ok(out.includes('@keyframes spin-3f2a9c1d'), '@keyframes 名追加 shortId')
  assert.ok(out.includes('@-webkit-keyframes spin-3f2a9c1d'), '带厂商前缀的 keyframes 也改名')
  assert.ok(
    out.includes('animation: spin-3f2a9c1d 2.4s ease-in-out infinite'),
    'animation 简写引用同步',
  )
  assert.ok(out.includes('animation-name: spin-3f2a9c1d'), 'animation-name 引用同步')
  assert.ok(
    out.includes('animation: spin-3f2a9c1d 1s,fade-3f2a9c1d 0.3s linear'),
    '多个动画名都同步',
  )
  assert.ok(out.includes(`.card[${ATTR}]`), '动画规则本身仍追加属性')
  passed += 6
}

// ---------------------------------------------------------------------------
// 8. 原生 CSS nesting
// ---------------------------------------------------------------------------
{
  const nested = await run('.a { & .b { color: red; } }')
  assert.ok(nested.includes(`.a { & .b[${ATTR}] { color: red; } }`), 'CSS nesting 对齐 Vue')
  passed++
}

// ---------------------------------------------------------------------------
// 9. scope 解析方式：scopeAttr / scopeHash / resolveScope
// ---------------------------------------------------------------------------
assert.equal(await transformScopedCss('.x { color: red; }', undefined), '.x { color: red; }')
passed++

{
  const result = await postcss([
    postcssJsxScoped({ scopeHash: 'aabbccdd' }),
  ]).process('.x { color: red; }', { from: 'x.css' })
  assert.ok(result.css.includes('.x[data-v-aabbccdd]'), 'scopeHash 自动补 data-v- 前缀')
  passed++
}
{
  let fromSeen = ''
  const result = await postcss([
    postcssJsxScoped({
      resolveScope: (from) => {
        fromSeen = from ?? ''
        return 'data-v-from-file'
      },
    }),
  ]).process('.x { color: red; }', { from: '/tmp/x.css' })
  assert.equal(fromSeen, '/tmp/x.css', 'resolveScope 应拿到 from')
  assert.ok(result.css.includes('.x[data-v-from-file]'), 'resolveScope 结果生效')
  passed += 2
}

console.log(`✓ verify passed（${passed} 项断言）`)
