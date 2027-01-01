/**
 * «رجّع الإعدادات» (النطاق الكامل) لازم تمسح كل ملف بيسجّله المستخدم.
 *
 * التكبير (zoom.json) كان بيتفلت من القايمة، فالمستخدم يعمل إعادة ضبط شاملة
 * والواجهة تفضل مكبّرة. الاختبار بيثبّت القايمة كلها.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const SRC = readFileSync(new URL('../src/main/index.ts', import.meta.url), 'utf8')

test('إعادة الضبط الشاملة بتشمل ملفات المستخدم كلها', () => {
  const at = SRC.indexOf('const targets = [')
  assert.ok(at > 0, 'مفيش قايمة targets')
  const block = SRC.slice(at, SRC.indexOf(']', at))
  const expected = [
    'settingsFile()',
    'mushafFile()',
    'khatmaFile()',
    'wirdLogFile()',
    'positionsFile()',
    'reflectionsFile()',
    'playlistsFile()',
    'channelsFile()',
    'lessonsSeenFile()',
    'zoomFile()'
  ]
  const missing = expected.filter((name) => !block.includes(name))
  assert.deepEqual(missing, [], `ناقص من إعادة الضبط: ${missing.join(', ')}`)
})
