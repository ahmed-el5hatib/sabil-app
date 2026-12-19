import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const css = readFileSync(new URL('../src/renderer/src/styles.css', import.meta.url), 'utf8')
const rootBlock = css.slice(css.indexOf(':root {'), css.indexOf('\n}', css.indexOf(':root {')))

test('no custom property refers to itself', () => {
  const circular = [...css.matchAll(/^\s*(--[\w-]+)\s*:\s*var\(\1\)\s*;/gm)].map((m) => m[1])
  assert.deepEqual(circular, [], `custom properties that only point at themselves: ${circular.join(', ')}`)
})

test('every design role used in the file is defined in :root', () => {
  const defined = new Set([...css.matchAll(/^\s*(--[\w-]+)\s*:/gm)].map((m) => m[1]))
  const used = new Set([...css.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]))
  const missing = [...used].filter((name) => !defined.has(name))
  assert.deepEqual(missing, [], `roles used but never defined: ${missing.join(', ')}`)
})

test('the gold pair that colours buttons is defined in the base theme', () => {
  for (const name of ['--gold-on-navy', '--ink-on-gold']) {
    assert.match(rootBlock, new RegExp(`${name}:\\s*#`), `${name} must be a real colour in :root`)
  }
})

test('radii come from the shape scale, not loose pixels', () => {
  const raw = [...css.matchAll(/border-radius:\s*([0-9]+px)/g)].map((m) => m[0])
  assert.deepEqual(raw, [], `raw pixel radii left in the stylesheet: ${raw.join(', ')}`)
})

test('elevation comes from the three roles, not loose shadows', () => {
  const loose = [...css.matchAll(/box-shadow:\s*([^;]+);/g)]
    .map((m) => m[1].trim())
    .filter((v) => !v.includes('var(--elev'))
    // rings, glows and inset edges are states, not depth
    .filter((v) => !/(^|,\s*)(inset\s+)?0 0 /.test(v))
  assert.deepEqual(loose, [], `shadows that should use --elev-1/2/3: ${loose.join(' | ')}`)
})
