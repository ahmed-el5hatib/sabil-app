/**
 * كود المشاركة بيتفكّ حتى لو المستخدم لزق الرسالة كلها، أو البادئة اتكتبت غلط،
 * أو الكود اتقسم على سطرين.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createKhatma, decodePart, encodePart, listKhatmas } from '../src/main/engine/khatma.ts'
import { createPlaylist, encodePlaylist, importPlaylist, listPlaylists } from '../src/main/engine/playlists.ts'
import { extractShareCodePayload } from '../src/shared/share-code.ts'

const file = (name) => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sabil-code-')), name)

test('استخراج الكود بيتجاهل الكلام اللي حواليه والبادئة الغلط', () => {
  const payload = 'AbCdEfGhIjKlMnOpQrStUvWx'
  assert.equal(extractShareCodePayload(`سبيل:${payload}`), payload)
  assert.equal(extractShareCodePayload(`خد الكود ده: سبيل-ختمه : ${payload} — وابعته لصاحبك`), payload)
  assert.equal(extractShareCodePayload(`سبيل:${payload.slice(0, 12)}\n${payload.slice(12)}`), payload)
  assert.equal(extractShareCodePayload('مفيش كود هنا'), null)
})

test('كود الختمة بيرجع زي ما هو بعد اللف والدوران', () => {
  const f = file('khatma.json')
  createKhatma(f, 'ختمة رمضان', 3, [])
  const khatma = listKhatmas(f)[0]
  const part = khatma.parts[1]
  const code = encodePart(khatma, part)
  assert.equal(decodePart(code)?.fromPage, part.fromPage)
  assert.equal(decodePart(`الكود: ${code} — بالتوفيق`)?.toPage, part.toPage)
  assert.equal(decodePart('كود غلط خالص'), null)
})

test('كود القائمة بيرجع زي ما هو بعد اللف والدوران', () => {
  const f = file('playlists.json')
  createPlaylist(f, 'دروس التفسير')
  const list = listPlaylists(f)[0]
  const code = encodePlaylist(list)
  const direct = importPlaylist(file('import1.json'), code)
  assert.equal(direct.error, null)
  assert.equal(direct.playlist?.name, 'دروس التفسير')
  const wrapped = importPlaylist(file('import2.json'), `خد القائمة دي:\n${code}\nوهاتها عندك`)
  assert.equal(wrapped.error, null)
  assert.equal(wrapped.playlist?.name, 'دروس التفسير')
  assert.notEqual(importPlaylist(file('import3.json'), 'مش كود').error, null)
})

// حروف لاتينية قصيرة حوالين الكود مابتتلزقش بيه لما نشيل المسافات.
test('الكود بيتاخد لوحده حتى لو حواليه حروف لاتينية', () => {
  const code = 'B'.repeat(30)
  assert.equal(extractShareCodePayload(`x ${code} y`), code)
  assert.equal(extractShareCodePayload(`id=${code}`), code)
})

test('الكود اللي اتقسم على سطرين بيتلزق تاني', () => {
  const first = 'A'.repeat(12)
  const second = 'c'.repeat(12)
  assert.equal(extractShareCodePayload(`سبيل-ختمة:${first}\n${second}`), `${first}${second}`)
})
