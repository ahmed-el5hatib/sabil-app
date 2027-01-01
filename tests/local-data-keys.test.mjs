/**
 * النسخة الاحتياطية وإعادة الضبط لازم يغطّوا كل مفتاح بيسجّله المستخدم في
 * الواجهة — مش بعضه.
 *
 * اللي كان بيحصل: حجم خط المصحف والتشكيل ووضع الصفحتين وفوائد الدروس بيتحفظوا
 * في الـlocalStorage بره قايمة المفاتيح، فـ«احفظ نسخة» بيطلع ناقص، و«مسح السجل
 * والبيانات» بيسيبهم زي ما هم. الاختبار بيثبّت القايمة وبيقرا الكود نفسه عشان
 * أي مفتاح جديد يفتح موضوع بدل ما يفلت.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  DISPLAY_KEYS,
  LOCAL_DATA_KEYS,
  clearDisplayPrefs,
  clearLocalData,
  collectLocalData,
  localInventory
} from '../src/renderer/src/lib/local-data.ts'

/** مفاتيح مش بيانات مستخدم: حالة داخلية أو إخفاء عرض، مش حاجة هو كتبها. */
const NOT_USER_DATA = new Set([
  'sabil.adhan.fired.v1', // منع تكرار أذان الصلاة الواحدة في نفس اليوم
  'sabil.radio.last.v1', // آخر إذاعة اتفتحت
  'sabil.home.resume-dismissed.v1' // إخفاء كارت «كمّل سماعك» من الرئيسية
])

class MemoryStorage {
  constructor() {
    this.map = new Map()
  }
  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null
  }
  setItem(key, value) {
    this.map.set(key, String(value))
  }
  removeItem(key) {
    this.map.delete(key)
  }
  clear() {
    this.map.clear()
  }
  keys() {
    return [...this.map.keys()]
  }
}

const storage = new MemoryStorage()
globalThis.window = { localStorage: storage }

const seed = () => {
  storage.clear()
  for (const key of Object.values(LOCAL_DATA_KEYS)) storage.setItem(key, '{"x":1}')
  storage.setItem('sabil.adhan.fired.v1', '{}')
  storage.setItem('sabil.radio.last.v1', 'quran')
  storage.setItem('sabil.home.resume-dismissed.v1', '1')
}

test('النسخة الاحتياطية بتاخد كل مفتاح بيسجّله المستخدم', () => {
  seed()
  const collected = collectLocalData()
  const missing = Object.values(LOCAL_DATA_KEYS).filter((key) => !(key in collected))
  assert.deepEqual(missing, [], `مش داخل في النسخة الاحتياطية: ${missing.join(', ')}`)
  // فوائد الدروس مكتوبة بإيده — ضياعها في النسخة أسوأ من ضياع الإعدادات.
  assert.ok('sabil.lesson-notes.v1' in collected, 'فوائد الدروس مش في النسخة')
})

test('«مسح السجل والبيانات» بيمسح بيانات المستخدم كلها ويسيب الحالة الداخلية', () => {
  seed()
  clearLocalData()
  const left = storage.keys().filter((key) => !NOT_USER_DATA.has(key))
  assert.deepEqual(left, [], `فضل بعد المسح: ${left.join(', ')}`)
})

test('«إرجاع الإعدادات» بيرجّع إعدادات الشكل بس، ومبيمسحش سجل ولا ورد ولا فوائد', () => {
  seed()
  clearDisplayPrefs()
  for (const key of DISPLAY_KEYS) {
    assert.equal(storage.getItem(key), null, `${key} كان لازم يتمسح`)
  }
  const kept = [
    LOCAL_DATA_KEYS.worship,
    LOCAL_DATA_KEYS.activity,
    LOCAL_DATA_KEYS.adhkar,
    LOCAL_DATA_KEYS.tasbih,
    LOCAL_DATA_KEYS.lessonNotes,
    LOCAL_DATA_KEYS.radioFavs,
    LOCAL_DATA_KEYS.volume
  ]
  for (const key of kept) {
    assert.ok(storage.getItem(key) !== null, `${key} متمسحش بالغلط`)
  }
})

test('إعدادات المصحف الشكلية جزء من الإرجاع، مش بتفلت', () => {
  for (const key of ['sabil.mushaf.font-scale.v1', 'sabil.mushaf.tashkeel.v1', 'sabil.mushaf.spread.v1']) {
    assert.ok(DISPLAY_KEYS.includes(key), `${key} مش في إعدادات الإرجاع`)
  }
})

test('الفوائد بتتحسب في الأعداد اللي بتظهر قبل المسح', () => {
  seed()
  storage.setItem(
    'sabil.lesson-notes.v1',
    JSON.stringify([
      { id: 'n1', videoId: 'v1', title: 'درس', text: 'فايدة', seconds: 30, createdAt: 1 },
      { id: 'n2', videoId: 'v2', title: 'درس', text: 'فايدة تانية', seconds: 60, createdAt: 2 }
    ])
  )
  assert.equal(localInventory().lessonNotes, 2)
  storage.setItem('sabil.lesson-notes.v1', '{ مش json')
  assert.equal(localInventory().lessonNotes, 0)
})

test('أي مفتاح sabil جديد في الواجهة لازم يتحسب هنا', () => {
  const root = fileURLToPath(new URL('../src/renderer/src/', import.meta.url))
  const files = []
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry)
      if (statSync(full).isDirectory()) walk(full)
      else if (/\.(ts|tsx)$/.test(entry)) files.push(full)
    }
  }
  walk(root)

  const known = new Set([...Object.values(LOCAL_DATA_KEYS), ...NOT_USER_DATA])
  const found = new Map()
  for (const file of files) {
    const text = readFileSync(file, 'utf8')
    for (const match of text.matchAll(/'sabil\.[a-zA-Z0-9._-]+'/g)) {
      const key = match[0].slice(1, -1)
      if (!found.has(key)) found.set(key, file.slice(root.length))
    }
  }

  assert.ok(found.size >= 12, 'القارئ مالقاش مفاتيح — يمكن المسار اتغيّر')
  const unhandled = [...found.entries()]
    .filter(([key]) => !known.has(key))
    .map(([key, file]) => `${key} (${file})`)
  assert.deepEqual(
    unhandled,
    [],
    `مفاتيح بتتحفظ في الواجهة ومش داخلة في النسخة الاحتياطية ولا في المسح: ${unhandled.join(', ')}`
  )
})
