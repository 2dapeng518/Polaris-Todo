// 字阶不变量自检：globals.css 里的 font-size 只能引用 --type-* token，
// 字重只能是 400/500/600，token 必须覆盖固定的 14 档。
// 用法：node scripts/verify-typography.mjs
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const css = readFileSync(join(root, 'src/renderer/src/styles/globals.css'), 'utf8')
let fail = 0
const assert = (cond, msg) => {
  if (!cond) {
    fail++
    console.log('  FAIL ' + msg)
  } else {
    console.log('  PASS ' + msg)
  }
}

// 唯一允许的字阶（px）。改这里等于改设计系统，必须同步 DESIGN.md。
const RAMP = {
  '--type-2xs': '9px',
  '--type-xs': '10px',
  '--type-sm': '11px',
  '--type-compact': '12px',
  '--type-body-sm': '13px',
  '--type-body': '14px',
  '--type-lead': '15px',
  '--type-title': '16px',
  '--type-subhead': '18px',
  '--type-page': '20px',
  '--type-heading': '24px',
  '--type-display-sm': '28px',
  '--type-metric': '30px',
  '--type-display': '34px',
}

console.log('=== 字阶 token ===')
const defined = new Map()
for (const m of css.matchAll(/^\s*(--type-[\w-]+):\s*([^;]+);/gm)) defined.set(m[1], m[2].trim())
assert(defined.size === Object.keys(RAMP).length, `定义 ${Object.keys(RAMP).length} 个字阶 token（实际 ${defined.size}）`)
for (const [name, value] of Object.entries(RAMP)) {
  assert(defined.get(name) === value, `${name} = ${value}（实际 ${defined.get(name) ?? '未定义'}）`)
}

console.log('=== font-size 引用 ===')
const sizes = [...css.matchAll(/font-size:\s*([^;]+);/g)].map((m) => m[1].trim())
assert(sizes.length > 0, 'globals.css 含 font-size 声明')
const raw = sizes.filter((v) => v !== 'inherit' && !/^var\(--type-[\w-]+\)$/.test(v))
assert(raw.length === 0, 'font-size 全部走 --type-* token' + (raw.length ? `（裸值：${[...new Set(raw)].join(', ')}）` : ''))
const refs = [...new Set(sizes.map((v) => v.match(/var\((--type-[\w-]+)\)/)?.[1]).filter(Boolean))]
const undef = refs.filter((r) => !defined.has(r))
assert(undef.length === 0, `${refs.length} 个被引用的字阶 token 都有定义` + (undef.length ? `（未定义：${undef.join(', ')}）` : ''))

console.log('=== 字重 ===')
const weights = [...css.matchAll(/font-weight:\s*([^;]+);/g)].map((m) => m[1].trim())
const allowedWeights = new Set(['400', '500', '600'])
const badWeights = weights.filter((w) => !allowedWeights.has(w))
assert(badWeights.length === 0, '字重只有 400 / 500 / 600' + (badWeights.length ? `（越界：${[...new Set(badWeights)].join(', ')}）` : ''))

console.log('=== 内联字号 ===')
function walk(dir) {
  const out = []
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (name === 'node_modules' || name.startsWith('.')) continue
    try {
      if (readdirSync(path)) out.push(...walk(path))
    } catch {
      if (/\.(tsx?|jsx?)$/.test(name)) out.push(path)
    }
  }
  return out
}
const inline = walk(join(root, 'src/renderer/src')).filter((file) => /\bfontSize\s*:/.test(readFileSync(file, 'utf8')))
assert(inline.length === 0, '渲染层不写内联 fontSize（统一走 CSS 字阶）' + (inline.length ? `（${inline.join(', ')}）` : ''))

console.log('=== 用量分布 ===')
const usage = new Map()
for (const v of sizes) {
  const token = v.match(/var\((--type-[\w-]+)\)/)?.[1]
  if (token) usage.set(token, (usage.get(token) ?? 0) + 1)
}
for (const name of Object.keys(RAMP)) {
  console.log(`  ${String(usage.get(name) ?? 0).padStart(3)}× ${name} (${RAMP[name]})`)
}

console.log('\n' + (fail === 0 ? '字阶不变量成立 ✓' : fail + ' 项失败 ✗'))
process.exit(fail === 0 ? 0 : 1)