/**
 * مفضلة الإذاعة بتعكس فعل المستخدم: مفيش حفظ = مفيش مفضلة.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseFavouriteRadioIds } from '../src/shared/radio.ts'

test('أول تشغيل: مفيش مفضلة بدل ما نضيف واحدة من عندنا', () => {
  assert.deepEqual(parseFavouriteRadioIds(null), [])
  assert.deepEqual(parseFavouriteRadioIds(''), [])
})

test('اللي المستخدم حفظه بيرجع زي ما هو', () => {
  assert.deepEqual(parseFavouriteRadioIds('["cairo-quran","makkah"]'), ['cairo-quran', 'makkah'])
})

test('الحفظ البايظ بيرجع فاضي بدل ما يرمي', () => {
  assert.deepEqual(parseFavouriteRadioIds('{ مش json'), [])
  assert.deepEqual(parseFavouriteRadioIds('{"a":1}'), [])
  assert.deepEqual(parseFavouriteRadioIds('[1,"ok",null]'), ['ok'])
})
