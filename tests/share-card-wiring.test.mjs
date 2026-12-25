/**
 * بطاقة المشاركة بتحط ختم تاريخ على الكارت. لو الشاشة مابعتتش `cityTimeZone`،
 * الختم بياخد يوم الجهاز — وده كان عيب في الرئيسية والمكتبة.
 *
 * الاختبار بيقرأ الكود نفسه، فلو حد ضاف `<ShareCard>` جديد من غير التوقيت
 * هيفشل قبل ما يوصل للمستخدم.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

const DIR = new URL('../src/renderer/src/components/', import.meta.url)

test('كل شاشة بتفتح ShareCard بتبعتلها توقيت المدينة', () => {
  const offenders = []
  for (const file of readdirSync(DIR)) {
    if (!file.endsWith('.tsx') || file === 'ShareCard.tsx') continue
    const src = readFileSync(new URL(file, DIR), 'utf8')
    for (const render of src.match(/<ShareCard\s[\s\S]*?\/>/g) ?? []) {
      if (!render.includes('cityTimeZone')) {
        offenders.push(`${file}: ${render.replace(/\s+/g, ' ').slice(0, 80)}`)
      }
    }
  }
  assert.deepEqual(offenders, [], `ShareCard من غير cityTimeZone في:\n${offenders.join('\n')}`)
})
