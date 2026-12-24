/**
 * النسخة الاحتياطية: اللي بيتصدّر لازم يرجع زي ما هو، والملف الغلط بيترفض
 * برسالة مفهومة بدل ما يمسح بيانات المستخدم.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildBackupPayload, parseBackupJson } from '../src/shared/backup.ts'

const sample = {
  settings: { theme: 'cream', prayerCity: 'cairo' },
  khatmas: { khatmas: [{ id: 'k1', name: 'ختمة رمضان', totalPages: 604, parts: [] }] },
  playlists: { version: 1, playlists: [], favorites: [{ videoId: 'abc' }] },
  wirdLog: { days: { '2026-12-24': ['verse', 'dhikr', 'dua'] } },
  worship: { days: { '2026-12-24': { fard: { fajr: 'ontime' } } } },
  lessonNotes: [{ videoId: 'abc', text: 'فايدة' }]
}

test('النسخة اللي بتتصدّر بترجع زي ما هي بالحرف', () => {
  const payload = buildBackupPayload(sample)
  const parsed = parseBackupJson(JSON.stringify(payload))
  assert.equal(parsed.ok, true)
  assert.deepEqual(parsed.backup.data, sample)
  assert.equal(parsed.backup.app, 'sabil')
  assert.equal(parsed.backup.version, 1)
  assert.equal(typeof parsed.backup.exportedAt, 'string')
})

test('الملف الفاضي أو المش ولّي بيترفض برسالة', () => {
  assert.equal(parseBackupJson('').ok, false)
  assert.equal(parseBackupJson('   ').ok, false)
  assert.equal(parseBackupJson('{ مش json').ok, false)
  assert.equal(parseBackupJson('{}').ok, false)
  assert.equal(parseBackupJson('{"app":"other","version":1,"data":{}}').ok, false)
  assert.equal(parseBackupJson('{"app":"sabil","version":2,"data":{}}').ok, false)
  assert.equal(parseBackupJson('{"app":"sabil","version":1}').ok, false)
})

test('الملف الصالح اللي جواه بيانات فاضية مقبول', () => {
  const parsed = parseBackupJson(JSON.stringify(buildBackupPayload({})))
  assert.equal(parsed.ok, true)
  assert.deepEqual(parsed.backup.data, {})
})
