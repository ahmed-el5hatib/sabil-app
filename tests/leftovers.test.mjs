/**
 * «شيل من القائمة» بيمسح السجل، والملف اللي المستخدم طلبه بيفضل في مجلده.
 * اللي بيتنضّف هو بس الملف المؤقت الناقص بتاع مهمة فشلت أو اتوقفت — ده ملف
 * التطبيق مش ملفه.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cleanupFailedLeftovers } from '../src/main/engine/downloads/leftovers.ts'
import { licensedTargetPath, licensedTempPath } from '../src/main/engine/downloads/licensed.ts'

const job = (patch) => ({
  id: 'j1',
  url: 'https://server.mp3quran.net/audio/001.mp3',
  title: 'سورة الفاتحة',
  status: 'failed',
  sourceKind: 'licensed',
  ...patch
})

const dir = () => mkdtempSync(join(tmpdir(), 'sabil-leftovers-'))

test('المهمة اللي فشلت: الملف المؤقت بتاعها بيتمسح', () => {
  const dest = dir()
  try {
    const target = licensedTargetPath(job({}), dest)
    const temp = licensedTempPath(job({}), dest)
    assert.ok(temp.endsWith('.part'))
    writeFileSync(temp, 'نص ناقص')
    const { removed } = cleanupFailedLeftovers(job({}), dest)
    assert.deepEqual(removed, [temp])
    assert.equal(existsSync(temp), false)
    assert.equal(existsSync(target), false)
  } finally {
    rmSync(dest, { recursive: true, force: true })
  }
})

test('المهمة اللي لسه بتشتغل: ملفها مش بيتلمس', () => {
  const dest = dir()
  try {
    for (const status of ['running', 'queued']) {
      const temp = licensedTempPath(job({ status }), dest)
      writeFileSync(temp, 'نص بينكتب دلوقتي')
      const { removed } = cleanupFailedLeftovers(job({ status }), dest)
      assert.deepEqual(removed, [], `${status}: اتمسح ملف تحت إيد التنزيل`)
      assert.equal(existsSync(temp), true)
    }
  } finally {
    rmSync(dest, { recursive: true, force: true })
  }
})

test('المهمة اللي خلصت: الملف النهائي مش بيتلمس', () => {
  const dest = dir()
  try {
    const target = licensedTargetPath(job({ status: 'done' }), dest)
    writeFileSync(target, 'الملف كامل')
    writeFileSync(`${target}.part`, 'بقايا قديمة')
    const { removed } = cleanupFailedLeftovers(job({ status: 'done' }), dest)
    assert.deepEqual(removed, [])
    assert.equal(existsSync(target), true)
  } finally {
    rmSync(dest, { recursive: true, force: true })
  }
})

test('يوتيوب: أجزاء الفيديو ده بس اللي بتتمسح، والملف الكامل بيبقى', () => {
  const dest = dir()
  try {
    const videoId = 'abc123XYZ'
    const partialA = join(dest, `درس [${videoId}].webm.part`)
    const partialB = join(dest, `درس [${videoId}].f137.mp4.part`)
    const other = join(dest, 'درس [other999].webm.part')
    const complete = join(dest, `درس [${videoId}].webm`)
    mkdirSync(dest, { recursive: true })
    for (const file of [partialA, partialB, other, complete]) writeFileSync(file, 'x')

    const { removed } = cleanupFailedLeftovers(job({ sourceKind: 'youtube', videoId }), dest)
    assert.deepEqual(removed.sort(), [partialA, partialB].sort())
    assert.equal(existsSync(other), true, 'جزء فيديو تاني متمسحش')
    assert.equal(existsSync(complete), true, 'الملف الكامل متمسحش')
  } finally {
    rmSync(dest, { recursive: true, force: true })
  }
})

test('يوتيوب من غير معرّف فيديو: مفيش حاجة بتتمسح بالغلط', () => {
  const dest = dir()
  try {
    const somePart = join(dest, 'درس [abc].webm.part')
    writeFileSync(somePart, 'x')
    const { removed } = cleanupFailedLeftovers(job({ sourceKind: 'youtube' }), dest)
    assert.deepEqual(removed, [])
    assert.equal(existsSync(somePart), true)
  } finally {
    rmSync(dest, { recursive: true, force: true })
  }
})
