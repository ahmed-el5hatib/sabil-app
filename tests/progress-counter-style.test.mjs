/**
 * عدّادات التقدّم بتتكتب «٣ من ٥» مش «٣/٥».
 *
 * الشرطة في وسط جملة عربية بتتقري غلط («٠/٥» تتلخبط مع كسر أو تاريخ)، والقاعدة
 * دي اتفقت عليها من v0.49.65 ولسه فيه عدّادات بتتسلل. الاختبار بيمنع رجوعها.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

const DIR = new URL('../src/renderer/src/components/', import.meta.url)

test('مفيش عدّاد تقدّم بالشرطة في الواجهة', () => {
  const offenders = []
  for (const file of readdirSync(DIR)) {
    if (!file.endsWith('.tsx')) continue
    const lines = readFileSync(new URL(file, DIR), 'utf8').split('\n')
    lines.forEach((line, index) => {
      if (/<\/Num>\s*\/|>\s*\/\s*<Num>|}\s*\/\s*[٠-٩]/.test(line)) {
        offenders.push(`${file}:${index + 1} ${line.trim().slice(0, 90)}`)
      }
    })
  }
  assert.deepEqual(offenders, [], `عدّادات بالشرطة:\n${offenders.join('\n')}`)
})
