/**
 * «يوم ورد كامل» في سجل العبادة لازم يتحدد بعدد عناصر الورد نفسه.
 *
 * الرقم كان مكتوب في الإحصاء كـ`>= 3`، وعناصر الورد معرّفة في `WIRD_ITEMS`.
 * الاختبار ده بيمسك أي يوم فيه كل العناصر — وبيمنع رجوع الرقم الثابت.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { summariseHistory } from '../src/shared/history.ts'
import { WIRD_ITEMS } from '../src/shared/wird.ts'

function day(wirdDone) {
  return {
    dateKey: '2026-12-20',
    weekday: 'الأحد',
    gregorianLabel: '٢٠ ديسمبر ٢٠٢٦',
    hijriLabel: '',
    fard: { fajr: 'ontime', dhuhr: 'ontime', asr: 'ontime', maghrib: 'ontime', isha: 'ontime' },
    fardMarked: 5,
    fardDone: 5,
    jamaah: 0,
    late: 0,
    missed: 0,
    sunnah: 0,
    fasted: false,
    wirdDone,
    pages: 0,
    adhkar: 0,
    tasbih: 0,
    listenMinutes: 0
  }
}

test('اليوم اللي فيه كل عناصر الورد بيتحسب ورد كامل', () => {
  assert.equal(summariseHistory([day(WIRD_ITEMS.length)]).wirdFullDays, 1)
})

test('اليوم الناقص عنصر مش بيتحسب', () => {
  assert.equal(summariseHistory([day(WIRD_ITEMS.length - 1)]).wirdFullDays, 0)
  assert.equal(summariseHistory([day(0)]).wirdFullDays, 0)
})

test('الإحصاء بيجمع الأيام الكاملة بس', () => {
  const entries = [day(WIRD_ITEMS.length), day(1), day(WIRD_ITEMS.length)]
  assert.equal(summariseHistory(entries).wirdFullDays, 2)
})
