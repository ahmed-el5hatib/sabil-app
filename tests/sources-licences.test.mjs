/**
 * صفحة «المصادر والتراخيص» لازم تقول نفس اللي السجل الرسمي بيقوله.
 *
 * اللي كان بيحصل: الكتب الستة كانوا مسطرين تحت `fawazahmed0/hadith-api` برخصة
 * Unlicense، وأربعة منهم أصلهم من `AhmedBaset/hadith-json` اللي مفيهوش ملف
 * ترخيص خالص — يعني الصفحة كانت بتدّي رخصة مش موجودة، وبتنسب كتب لمستودع مش
 * بتاعها. القاعدة: مفيش رخصة بتتخترع، والكتب ما بتتشالش.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SOURCES } from '../src/shared/sources.ts'

const canon = JSON.parse(readFileSync(new URL('../docs/third-party-sources.json', import.meta.url), 'utf8'))
const component = (id) => {
  const found = canon.components.find((entry) => entry.id === id)
  assert.ok(found, `مفيش مكوّن ${id} في السجل الرسمي`)
  return found
}

const FOUR_BOOKS = ['رياض الصالحين', 'بلوغ المرام', 'الأدب المفرد', 'الأربعون النووية']

test('البخاري ومسلم على مستودعهم وبرخصتهم', () => {
  const official = component('hadith-bukhari-muslim')
  const rows = SOURCES.filter((entry) => entry.url.includes('fawazahmed0/hadith-api'))
  assert.equal(rows.length, 1, 'لازم سطر واحد بس لـfawazahmed0')
  assert.equal(rows[0].licence, official.licence)
  const text = `${rows[0].title} ${rows[0].use}`
  for (const book of FOUR_BOOKS) {
    assert.ok(!text.includes(book), `${book} لسه منسوب لـfawazahmed0/hadith-api`)
  }
})

test('الأربعة الباقيين على مستودعهم ومكتوب إن مفيهوش ترخيص', () => {
  const official = component('hadith-other-four')
  const rows = SOURCES.filter((entry) => entry.url.includes('AhmedBaset/hadith-json'))
  assert.equal(rows.length, 1, 'لازم سطر واحد بس لـAhmedBaset')
  assert.equal(rows[0].licence, official.licence)
  assert.ok(rows[0].licence.includes('UNVERIFIED'), 'السطر لازم يقول UNVERIFIED')
  assert.ok(!/unlicense/i.test(rows[0].licence), 'مينفعش ننسّب لهم ملك عام')
  const text = `${rows[0].title} ${rows[0].use}`
  for (const book of FOUR_BOOKS) {
    assert.ok(text.includes(book), `${book} ناقص من سطر المصدر بتاعه`)
  }
})

test('كل سطر في صفحة المصادر ليه ترخيص مكتوب', () => {
  for (const entry of SOURCES) {
    assert.ok(entry.licence.trim().length > 0, `السطر «${entry.title}» من غير ترخيص`)
    assert.ok(entry.url.startsWith('https://'), `السطر «${entry.title}» من غير رابط مصدر`)
  }
})
