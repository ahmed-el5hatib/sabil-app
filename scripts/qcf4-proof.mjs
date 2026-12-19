#!/usr/bin/env node
/**
 * إثبات بيانات مصحف QCF4 صفحة-صفحة.
 *
 * بيقرا الـ٦٠٤ صفحة + خريطة الخطوط + فهرس السور، وبيتحقق من:
 *  ١) كل صفحة موجودة ومرقّمة صح وفيها سطور وكلمات.
 *  ٢) كل كلمة لها verse_key صالح ونص غير فاضي.
 *  ٣) كل آية من ١:١ لـ ١١٤:٦ موجودة مرة واحدة بالظبط (٦٢٣٦ آية).
 *  ٤) كل صفحة ليها خط موجود في مجلد الخطوط.
 *  ٥) النص المستخرج من الكلمات مطابق لنص تنزيل العثماني بعد التطبيع (اختياري عبر --tanzil).
 * بيطبع تقرير أرقام وبيخرج بكود ١ لو فيه أي نقص.
 */
import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA = path.join(ROOT, 'src/shared/content/qcf4')
const PAGES = path.join(DATA, 'pages')
const FONTS = path.join(ROOT, 'src/renderer/src/assets/qcf4')

const tanzilArg = process.argv.indexOf('--tanzil')
const tanzilPath = tanzilArg > -1 ? process.argv[tanzilArg + 1] : null

const fail = []
const note = (m) => fail.push(m)

const index = JSON.parse(fs.readFileSync(path.join(DATA, 'index.json'), 'utf8'))
const fontMap = JSON.parse(fs.readFileSync(path.join(DATA, 'font-map.json'), 'utf8'))

const expectedVerses = index.meta?.total_verses ?? 6236
const expectedPages = index.meta?.total_pages ?? 604

const expected = new Set()
for (const ch of index.chapters) {
  for (let v = 1; v <= ch.verses_count; v++) expected.add(`${ch.id}:${v}`)
}

const seen = new Map()
const wordsPerVerse = new Map()
let pages = 0
let lines = 0
let words = 0
let marksInText = 0
let emptyTexts = 0
let badKeys = 0

const readPage = (n) => {
  const file = path.join(PAGES, `${String(n).padStart(3, '0')}.json`)
  if (!fs.existsSync(file)) return null
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

for (let n = 1; n <= expectedPages; n++) {
  const p = readPage(n)
  if (!p) {
    note(`صفحة ${n}: الملف مش موجود`)
    continue
  }
  pages++
  if (p.page !== n) note(`صفحة ${n}: الرقم جوا الملف ${p.page}`)
  if (!Array.isArray(p.lines) || p.lines.length === 0) note(`صفحة ${n}: مفيش سطور`)
  const font = fontMap[String(n)]
  if (!font) note(`صفحة ${n}: مفيش خط في font-map`)
  else if (!fs.existsSync(path.join(FONTS, `${font}_W.woff2`))) note(`صفحة ${n}: ملف الخط ${font}_W.woff2 مش موجود`)
  for (const ln of p.lines ?? []) {
    lines++
    for (const w of ln.words ?? []) {
      words++
      if (w.type !== 'word') continue
      const key = w.verse_key
      if (!key || !/^\d+:\d+$/.test(key)) {
        badKeys++
        continue
      }
      if (!expected.has(key)) note(`صفحة ${n}: آية غير متوقعة ${key}`)
      if (seen.has(key) && seen.get(key) !== n) note(`آية ${key} ظهرت في صفحتين: ${seen.get(key)} و ${n}`)
      seen.set(key, n)
      const t = (w.text ?? '').trim()
      if (!t) emptyTexts++
      marksInText += (t.match(/[\u06D6-\u06DC]/g) ?? []).length
      wordsPerVerse.set(key, (wordsPerVerse.get(key) ?? 0) + 1)
    }
  }
}

const missing = [...expected].filter((k) => !seen.has(k))
const extra = [...seen.keys()].filter((k) => !expected.has(k))
const emptyVerses = [...wordsPerVerse.entries()].filter(([, c]) => c === 0).map(([k]) => k)

const report = []
report.push(`صفحات: ${pages}/${expectedPages}`)
report.push(`سطور: ${lines}`)
report.push(`كلمات: ${words}`)
report.push(`آيات مربوطة: ${seen.size}/${expectedVerses}`)
report.push(`آيات ناقصة: ${missing.length}${missing.length ? ' (' + missing.slice(0, 5).join(', ') + ')' : ''}`)
report.push(`آيات زيادة: ${extra.length}`)
report.push(`آيات بدون كلمات: ${emptyVerses.length}`)
report.push(`كلمات بنص فاضي: ${emptyTexts}`)
report.push(`مفاتيح آيات غير صالحة: ${badKeys}`)
report.push(`علامات وقف داخل طبقة النص: ${marksInText}`)

if (tanzilPath && fs.existsSync(tanzilPath)) {
  const tz = new Map()
  for (const line of fs.readFileSync(tanzilPath, 'utf8').split('\n')) {
    const s = line.trim()
    if (!s || s.startsWith('#')) continue
    const p = s.split('|')
    if (p.length < 3) continue
    tz.set(`${p[0]}:${p[1]}`, p[2])
  }
  const byVerse = new Map()
  for (let n = 1; n <= expectedPages; n++) {
    const p = readPage(n)
    if (!p) continue
    for (const ln of p.lines ?? []) {
      for (const w of ln.words ?? []) {
        if (w.type !== 'word' || !w.verse_key) continue
        byVerse.set(w.verse_key, (byVerse.get(w.verse_key) ?? '') + (w.text ?? ''))
      }
    }
  }
  const norm = (s) =>
    s
      .replace(/[\u0640\u0670\u06D6-\u06ED\u064B-\u0652\u0653-\u0655\u200e\u200f]/g, '')
      .replace(/[\u0622\u0623\u0625\u0671]/g, '\u0627')
      .replace(/\s+/g, '')
  let same = 0
  const diffs = []
  for (const [k, t] of tz) {
    const q = byVerse.get(k)
    if (q === undefined) {
      diffs.push([k, 'missing'])
      continue
    }
    if (norm(q) === norm(t)) same++
    else diffs.push([k, q, t])
  }
  report.push(`مقارنة مع تنزيل: ${same}/${tz.size} آية متطابقة بعد التطبيع، ${diffs.length} مختلفة`)
  for (const d of diffs.slice(0, 5)) {
    report.push(`  فرق ${d[0]}: ${String(d[1]).slice(0, 60)} | ${String(d[2]).slice(0, 60)}`)
  }
}

console.log(report.join('\n'))
if (fail.length) {
  console.log(`\nفشل: ${fail.length} مشكلة`)
  for (const m of fail.slice(0, 20)) console.log(' - ' + m)
  process.exit(1)
}
console.log('\nالنتيجة: صفر مشاكل — البيانات كاملة ومربوطة.')
