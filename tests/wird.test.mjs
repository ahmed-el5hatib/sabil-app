import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { logFor, streak, toggleItem } from '../src/main/engine/wird.ts'
import { isWirdComplete } from '../src/shared/wird.ts'

const file = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sabil-wird-')), 'wird-log.json')

test('a day is complete only when all three items are ticked', () => {
  const f = file()
  toggleItem(f, '2026-12-15', 'verse', true)
  toggleItem(f, '2026-12-15', 'dhikr', true)
  assert.equal(streak(logFor(f), '2026-12-15'), 0)
  toggleItem(f, '2026-12-15', 'dua', true)
  assert.equal(streak(logFor(f), '2026-12-15'), 1)
  // un-ticking one drops the day
  toggleItem(f, '2026-12-15', 'dua', false)
  assert.equal(streak(logFor(f), '2026-12-15'), 0)
})

test('a streak counts consecutive complete days back from today', () => {
  const f = file()
  for (const day of ['2026-12-13', '2026-12-14', '2026-12-15']) {
    for (const item of ['verse', 'dhikr', 'dua']) toggleItem(f, day, item, true)
  }
  assert.equal(streak(logFor(f), '2026-12-15'), 3)
  // a gap yesterday stops the count
  for (const item of ['verse', 'dhikr', 'dua']) toggleItem(f, '2026-12-14', item, false)
  assert.equal(streak(logFor(f), '2026-12-15'), 1)
})

test('اليوم اللي لسه ما خلصش مش بيكسر السلسلة', () => {
  const f = file()
  for (const day of ['2026-12-13', '2026-12-14']) {
    for (const item of ['verse', 'dhikr', 'dua']) toggleItem(f, day, item, true)
  }
  // النهارده لسه فيه ولا حاجة: السلسلة لسه ٢ مش صفر
  assert.equal(streak(logFor(f), '2026-12-15'), 2)
  // خلّص النهارده: بقت ٣
  for (const item of ['verse', 'dhikr', 'dua']) toggleItem(f, '2026-12-15', item, true)
  assert.equal(streak(logFor(f), '2026-12-15'), 3)
})

test('اليوم اللي فات وناقص هو اللي بيكسر السلسلة', () => {
  const f = file()
  for (const day of ['2026-12-12', '2026-12-13']) {
    for (const item of ['verse', 'dhikr', 'dua']) toggleItem(f, day, item, true)
  }
  // إمبارح (١٤) فاضي، النهارده (١٥) لسه: مفيش سلسلة
  assert.equal(streak(logFor(f), '2026-12-15'), 0)
})

test('سجل فاضي = صفر', () => {
  assert.equal(streak({ days: {} }, '2026-12-15'), 0)
})

// إتمام ورد اليوم: لازم التلاتة كلهم.
test('الورد ما يتمش غير بالتلاتة', () => {
  assert.equal(isWirdComplete([]), false)
  assert.equal(isWirdComplete(['verse', 'dhikr']), false)
  assert.equal(isWirdComplete(['verse', 'dhikr', 'dua']), true)
  assert.equal(isWirdComplete(['dua', 'verse', 'dhikr']), true)
})
