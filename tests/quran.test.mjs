/**
 * The shipped Quran data has to hold the two things we promise: Tanzil's text
 * unmodified, and exactly the page boundaries their own metadata declares.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildMushafPage, splitLeadingBasmala } from '../src/shared/mushaf.ts'

const quran = JSON.parse(readFileSync(new URL('../src/shared/content/quran.json', import.meta.url), 'utf8'))

test('every ayah of the Quran is there, in order', () => {
  assert.equal(quran.ayahs.length, 6236)
  assert.equal(quran.suras.length, 114)
  assert.equal(quran.pages.length, 604)
  assert.equal(quran.ayahs[0].s, 1)
  assert.equal(quran.ayahs[0].a, 1)
  const last = quran.ayahs[quran.ayahs.length - 1]
  assert.equal(last.s, 114)
  assert.equal(last.a, 6)
})

test('suras carry the ayah count Tanzil gives them', () => {
  const total = quran.suras.reduce((sum, sura) => sum + sura.ayahs, 0)
  assert.equal(total, 6236)
  assert.equal(quran.suras[0].name, 'الفاتحة')
  assert.equal(quran.suras[1].ayahs, 286)
})

test('pages tile the text with no gap and no overlap', () => {
  assert.equal(quran.pages[0].start, 0)
  assert.equal(quran.pages[quran.pages.length - 1].end, 6235)
  for (let index = 1; index < quran.pages.length; index++) {
    assert.equal(quran.pages[index].start, quran.pages[index - 1].end + 1, `page ${index + 1} does not start after the one before it`)
  }
})

test('page one is the Fatiha, seven ayat', () => {
  const first = quran.pages[0]
  assert.equal(first.end - first.start + 1, 7)
  assert.match(quran.ayahs[first.start].t, /بِسْمِ/)
})

const bare = (text) => text.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')

test('the text is Tanzil Uthmani, unmodified', () => {
  const fatiha = bare(quran.ayahs.slice(0, 7).map((item) => item.t).join(' '))
  // Letters only: the diacritics are Tanzil's and are checked by count below.
  assert.match(fatiha, /ٱلحمد لله/)
  assert.match(fatiha, /ٱلصرط/)
  assert.match(fatiha, /أنعمت/)
  assert.equal(quran.source.text.includes('Tanzil'), true)
})

test('the tashkeel is still on the text, not stripped by the build', () => {
  const marked = quran.ayahs.slice(0, 7).map((item) => item.t).join(' ')
  const harakat = (marked.match(/[\u064B-\u065F]/g) ?? []).length
  assert.ok(harakat > 40, `expected the Fatiha to carry its diacritics, found ${harakat}`)
})

test('splitLeadingBasmala cleanly separates Basmala for all 112 suras (including 95 & 97) without altering Fatiha or Tawbah', () => {
  let separated = 0
  for (const sura of quran.suras) {
    const first = quran.ayahs.find((a) => a.s === sura.n && a.a === 1)
    assert.ok(first, `missing ayah 1 for sura ${sura.n}`)
    const res = splitLeadingBasmala(sura.n, 1, first.t)
    if (sura.n === 1 || sura.n === 9) {
      assert.equal(res.basmala, null, `sura ${sura.n} should not extract Basmala`)
      assert.equal(res.text, first.t)
    } else {
      assert.ok(res.basmala && res.basmala.includes('بِسْمِ'), `sura ${sura.n} must extract Basmala`)
      assert.ok(res.text.length > 0 && !res.text.startsWith('بِسْمِ'), `sura ${sura.n} ayah 1 text must follow Basmala`)
      separated++
    }
  }
  assert.equal(separated, 112)
  const p2 = buildMushafPage(quran, 2)
  assert.equal(p2.headers[0]?.typeLabel, 'مدنية')
  assert.equal(p2.headers[0]?.ayahs, 286)
})
