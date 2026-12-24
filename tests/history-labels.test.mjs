/**
 * عنوان سجل العبادة: عربي سليم وقاعدة الخمسة زي باقي التطبيق.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { historyDaysLabel, historyPeriodLabel } from '../src/shared/history.ts'

test('عدد الأيام بصيغة عربية صح', () => {
  assert.equal(historyDaysLabel(0), 'مفيش أيام')
  assert.equal(historyDaysLabel(1), 'يوم واحد فيه سجل')
  assert.equal(historyDaysLabel(2), 'يومين فيهم سجل')
  assert.equal(historyDaysLabel(7), '٧ أيام فيهم سجل')
  assert.equal(historyDaysLabel(30), '٣٠ يومًا فيهم سجل')
})

test('الرقم اللي فيه خمسة بيتكتب بالحروف', () => {
  assert.equal(historyDaysLabel(5), 'خمسة أيام فيهم سجل')
  assert.equal(historyDaysLabel(15), 'خمسة عشر يومًا فيهم سجل')
})

test('وصف الفترة', () => {
  assert.equal(historyPeriodLabel(7), 'آخر أسبوع')
  assert.equal(historyPeriodLabel(30), 'آخر شهر')
  assert.equal(historyPeriodLabel(90), 'آخر ٣ أشهر')
  assert.equal(historyPeriodLabel(0), 'كل الفترة')
})
