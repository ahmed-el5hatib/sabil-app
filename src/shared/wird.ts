/**
 * The daily wird: which three items a day carries, and whether they were done.
 *
 * Pure functions only, so the desktop main process and the mobile app answer
 * the same question the same way using the user's local calendar day.
 */
import { cityDayKey, cityWallDate } from './prayer.js'
import type { WirdDay, WirdItem } from './types.js'

export interface WirdLog {
  /** dateKey (YYYY-MM-DD in local time) -> the item keys ticked that day. */
  days: Record<string, string[]>
}

export const WIRD_ITEMS = ['verse', 'dhikr', 'dua'] as const
export type WirdItemKey = (typeof WIRD_ITEMS)[number]

const MS_PER_DAY = 86_400_000

/** The day the cycle is counted from; the same anchor on every platform. */
export const WIRD_ANCHOR = Date.UTC(2026, 0, 1)

/**
 * يوم المدينة YYYY-MM-DD، عشان اليوم يتقلب على نص ليل المدينة مش نص ليل الجهاز.
 * من غير منطقة زمنية بيرجع لتوقيت الجهاز زي الأول.
 */
export function dateKey(now = new Date(), timeZone?: string): string {
  return cityDayKey(now, timeZone)
}

export function dayNumber(now = new Date(), timeZone?: string): number {
  const wall = cityWallDate(now, timeZone)
  const today = Date.UTC(wall.getFullYear(), wall.getMonth(), wall.getDate())
  return Math.floor((today - WIRD_ANCHOR) / MS_PER_DAY)
}

export function pick<T>(list: T[], index: number): T {
  const at = ((index % list.length) + list.length) % list.length
  return list[at]
}

export interface WirdContent {
  verses: WirdItem[]
  adhkar: WirdItem[]
  duas: WirdItem[]
}

/** Today's three items, from the shipped content. */
export function wirdFor(content: WirdContent, now = new Date()): WirdDay {
  const day = dayNumber(now)
  return {
    dateKey: dateKey(now),
    verse: pick(content.verses, day),
    dhikr: pick(content.adhkar, day),
    dua: pick(content.duas, Math.floor(day / 2))
  }
}

/**
 * How many days in a row are complete, counting back from `today` (YYYY-MM-DD).
 *
 * اليوم اللي لسه ما خلصش مش بيكسر السلسلة. قبل كده كان العد بيبدأ من النهارده،
 * فالصبح قبل ما يخلّص ورده الرقم كان بيرجع صفر بعد أربعين يوم متواصلين ويرجع
 * تاني بعد ما يخلّص. دلوقتي: لو النهارده ناقص بيبدأ العد من إمبارح، ولو خلص
 * بيكمّل عليه. اليوم اللي فات وناقص هو اللي بيكسر السلسلة فعلًا.
 */
/** هل اتعملت عناصر الورد التلاتة كلها؟ */
export function isWirdComplete(done: readonly string[]): boolean {
  return WIRD_ITEMS.every((item) => done.includes(item))
}

export function streak(data: WirdLog, today: string): number {
  let total = 0
  const cursor = new Date(`${today}T00:00:00Z`)
  if (Number.isNaN(cursor.getTime())) return 0
  const complete = (key: string): boolean =>
    WIRD_ITEMS.every((item) => (data.days[key] ?? []).includes(item))
  if (!complete(today)) cursor.setUTCDate(cursor.getUTCDate() - 1)
  for (;;) {
    const key = cursor.toISOString().slice(0, 10)
    if (!complete(key)) break
    total += 1
    cursor.setUTCDate(cursor.getUTCDate() - 1)
  }
  return total
}

/** Pure log transition after one tick. */
export function toggleWirdItem(data: WirdLog, day: string, item: WirdItemKey, done: boolean): WirdLog {
  const days = { ...data.days }
  const current = new Set(days[day] ?? [])
  if (done) current.add(item)
  else current.delete(item)
  const next = [...current].filter((entry): entry is WirdItemKey => (WIRD_ITEMS as readonly string[]).includes(entry))
  if (next.length === 0) delete days[day]
  else days[day] = next
  return { days }
}
