#!/usr/bin/env node
/**
 * إثبات إن كل خط في الـ٦٠٤ صفحة بيتحمّل فعلاً من المصدر المثبّت.
 *
 * بيمشي على كل صفحة، يطلع خطها، ويتأكد إن الملف موجود على المصدر (200 وحجم
 * أكبر من صفر). بيرجّع تقرير بالأرقام وكود خروج غير صفري لو فيه أي فشل.
 *
 *   node scripts/qcf4-font-proof.mjs
 */
import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PAGES = path.join(ROOT, 'src/shared/content/qcf4/pages')
const PIN = '5130511027e769f0a8f4eeb7f00f46bde3788d60'
const SOURCES = [
  `https://cdn.jsdelivr.net/gh/MohamadHajjRabee/quran-qcf4@${PIN}/fonts-woff2`,
  `https://raw.githubusercontent.com/MohamadHajjRabee/quran-qcf4/${PIN}/fonts-woff2`
]

const fileFor = (family) => (family === 'QCF4_QBSML' ? 'QCF4_QBSML.woff2' : `${family}_W.woff2`)

const files = fs.readdirSync(PAGES).filter((f) => f.endsWith('.json')).sort()
const pageFonts = new Map()
const families = new Set()
for (const f of files) {
  const page = JSON.parse(fs.readFileSync(path.join(PAGES, f), 'utf8'))
  const set = new Set([page.font])
  for (const line of page.lines) for (const w of line.words) if (w.font) set.add(w.font)
  const n = Number(page.page)
  pageFonts.set(n, set)
  for (const fam of set) families.add(fam)
}

console.log(`صفحات: ${files.length}`)
console.log(`خطوط مختلفة: ${families.size}`)

const results = new Map()
for (const fam of [...families].sort()) {
  const file = fileFor(fam)
  let ok = false
  let detail = ''
  for (const base of SOURCES) {
    try {
      const res = await fetch(`${base}/${file}`, { method: 'GET' })
      if (!res.ok) {
        detail = `${res.status} من ${new URL(base).host}`
        continue
      }
      const buf = await res.arrayBuffer()
      if (buf.byteLength > 0) {
        ok = true
        detail = `${buf.byteLength} بايت من ${new URL(base).host}`
        break
      }
      detail = `ملف فاضي من ${new URL(base).host}`
    } catch (error) {
      detail = `شبكة: ${error instanceof Error ? error.message : String(error)}`
    }
  }
  results.set(fam, { ok, detail })
  console.log(`${ok ? '✔' : '✘'} ${fam.padEnd(16)} ${detail}`)
}

const bad = [...families].filter((f) => !results.get(f).ok)
const badPages = [...pageFonts.entries()]
  .filter(([, set]) => [...set].some((f) => !results.get(f).ok))
  .map(([p]) => p)

console.log('')
console.log(`خطوط اتحمّلت: ${families.size - bad.length}/${families.size}`)
console.log(`صفحات خطها كله موجود: ${files.length - badPages.length}/${files.length}`)
if (bad.length) console.log(`خطوط فاشلة: ${bad.join(', ')}`)
if (badPages.length) console.log(`صفحات هتقف: ${badPages.join(', ')}`)
console.log(bad.length || badPages.length ? 'النتيجة: فيه مشاكل' : 'النتيجة: صفر مشاكل')
process.exit(bad.length || badPages.length ? 1 : 0)
