/**
 * بوابة فحص التحديث: مفيش فحص جديد وهو شغّال أو مستني إعادة تشغيل.
 *
 * من غير البوابة دي، الفحص الدوري (كل ٤ ساعات) بيكتب فوق حالة «تحديث جاهز»
 * ويمسح سطر «تحديث جاهز — أعد التشغيل» من الشاشة.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { checkBlocked } from '../src/main/engine/update-gate.ts'

test('الفحص بيتوقف وهو شغّال أو بينزّل أو مستني إعادة تشغيل', () => {
  assert.equal(checkBlocked('checking'), true)
  assert.equal(checkBlocked('downloading'), true)
  assert.equal(checkBlocked('ready'), true)
})

test('الفحص بيمشي في الحالات العادية', () => {
  assert.equal(checkBlocked('idle'), false)
  assert.equal(checkBlocked('error'), false)
  assert.equal(checkBlocked('portable'), false)
  assert.equal(checkBlocked('dev'), false)
})

test('الفحص الدوري بيمر على نفس البوابة', () => {
  const src = readFileSync(new URL('../src/main/engine/updates.ts', import.meta.url), 'utf8')
  const at = src.indexOf('const check = (): void => {')
  assert.ok(at > 0, 'مفيش فحص دوري في updates.ts')
  assert.match(src.slice(at, at + 220), /checkBlocked\(state\.status\)/)
})
