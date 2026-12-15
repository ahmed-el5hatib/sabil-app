/**
 * Formatting that people read: sizes, durations, numerals, and counts.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  clockTime,
  count,
  countSentence,
  countWords,
  formatDecimal,
  humanBytes,
  humanDuration,
  humanSpeed,
  isDigitRun,
  percentLabel,
  speedLabel
} from '../src/renderer/src/lib/format.ts'

test('durations are minutes and hours, in Arabic digits like the rest of the app', () => {
  assert.equal(humanDuration(37), '٠:٣٧')
  assert.equal(humanDuration(757), '١٢:٣٧')
  assert.equal(humanDuration(4549), '١:١٥:٤٩')
  assert.equal(humanDuration(null), '')
  assert.equal(humanDuration(0), '')
})

test('clockTime always shows Arabic-Indic digits including hours', () => {
  assert.equal(clockTime(0), '٠:٠٠')
  assert.equal(clockTime(65), '١:٠٥')
  assert.equal(clockTime(3661), '١:٠١:٠١')
})

test('sizes use Arabic-Indic digits, Arabic decimal separator, and no trailing zeros', () => {
  assert.equal(humanBytes(512), '٥١٢ بايت')
  assert.equal(humanBytes(1024 * 1024 * 3), '٣ ميجا')
  assert.equal(humanBytes(Math.round(1024 * 1024 * 1.5)), '١٫٥ ميجا')
  assert.equal(humanBytes(null), '')
})

test('decimals, speeds, and percentages follow docs/arabic-numbers.md', () => {
  assert.equal(formatDecimal(3.0), '٣')
  assert.equal(formatDecimal(0.75), '٠٫٧٥')
  assert.equal(speedLabel(1.25), '١٫٢٥')
  assert.equal(speedLabel(1), '١')
  assert.equal(percentLabel(42), '٤٢٪')
  assert.equal(isDigitRun('١٢:٣٧'), true)
  assert.equal(isDigitRun('خمسة وعشرون'), false)
})

test('speed reads as a rate', () => {
  assert.equal(humanSpeed(2048).endsWith('/ث'), true)
  assert.equal(humanSpeed(0), '')
})

test('a count with a thousand in it reads as Arabic words, not Latin digits', () => {
  assert.equal(countWords(7589), 'سبعة آلاف وخمسمئة وتسعة وثمانون')
  assert.equal(countWords(2000), 'ألفان')
  assert.equal(countWords(11000), 'أحد عشر ألفًا')
})

test('countSentence enforces one style per sentence and gender agreement', () => {
  assert.deepEqual(
    countSentence([
      { value: 246, feminine: true },
      { value: 5, feminine: true }
    ]),
    ['مئتان وستة وأربعون', 'خمسة']
  )
  assert.deepEqual(
    countSentence([
      { value: 3, feminine: true },
      { value: 12, feminine: true }
    ]),
    ['٣', '١٢']
  )
  assert.equal(count(15, true), 'خمسة عشر')
  assert.equal(count(30, true), '٣٠')
})
