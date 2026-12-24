/**
 * سجل العبادة: نفس اللي التطبيق بيسجّله فعلاً، معروض كتاريخ.
 *
 * مفيش دفتر تاني هنا. المصادر هي:
 *  - `WorshipStore.days`  (الفرائض، السنن، الصيام) من `sabil.worship.v1`
 *  - `ActivityStore.days` (صفحات المصحف، الأذكار، التسبيح) من `sabil.activity.v1`
 *  - `WirdLog`            (ورد اليوم) من `sabil.wird.v1`
 *  - `WorshipStore.qadaQueue` (القضاء المتبقّي)
 *
 * الأيام اللي قبل ما يبدأ يستخدم التطبيق مالهاش سجل، فمش بتظهر كأصفار — السجل
 * بيبدأ من أول يوم فيه أي أثر، والإحصاء بيقيس على الأيام اللي فيها أثر بس.
 */
import { toHijriDate } from './hijri.js'
import { count, toArabicDigits } from './numerals.js'
import type { ActivityStore } from './stats.js'
import type { FardKey } from './prayer.js'
import { FARD_PRAYERS, type PrayerStatus, type WorshipStore } from './worship.js'
import { dateKey, WIRD_ITEMS } from './wird.js'

export interface HistoryDay {
  dateKey: string
  weekday: string
  gregorianLabel: string
  hijriLabel: string
  fard: Record<FardKey, PrayerStatus>
  fardMarked: number
  fardDone: number
  jamaah: number
  late: number
  missed: number
  sunnah: number
  fasted: boolean
  wirdDone: number
  pages: number
  adhkar: number
  tasbih: number
  listenMinutes: number
}

export interface HistorySummary {
  /** الأيام اللي فيها أي أثر. */
  recordedDays: number
  /** فرائض اتسجّلت بحالة (مش فاضية). */
  fardMarked: number
  fardDone: number
  /** نسبة اللي اتصلّى في وقته أو جماعة من الفرائض المسجّلة. */
  onTimeRate: number
  jamaah: number
  late: number
  missed: number
  sunnah: number
  fastedDays: number
  wirdFullDays: number
  pages: number
  adhkar: number
  tasbih: number
  qadaPending: number
}

const MONTHS_AR = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر'
]

const WEEKDAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']

function parseKey(key: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key)
  if (!m) return null
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
}

/** اليوم ده فيه أي أثر؟ لو لأ، مش بنعرضه ومش بنحسبه. */
/**
 * صياغة عنوان سجل العبادة: «٧ أيام فيها سجل · آخر شهر».
 *
 * النص القديم كان «٧ يوم فيه سجل · آخر الكل» — «آخر الكل» مش عربي، والعدد
 * كان دايمًا بالمفرد. الاتنين بيتصلحوا هنا وبيتقفلوا باختبار.
 */
export function historyDaysLabel(days: number): string {
  const n = Math.max(0, Math.round(Number(days) || 0))
  if (n === 0) return 'مفيش أيام'
  if (n === 1) return 'يوم واحد فيه سجل'
  if (n === 2) return 'يومين فيهم سجل'
  const digits = count(n)
  if (n <= 10) return `${digits} أيام فيهم سجل`
  return `${digits} يومًا فيهم سجل`
}

/** وصف الفترة المختارة في نفس العنوان. */
export function historyPeriodLabel(period: number): string {
  switch (Math.round(Number(period) || 0)) {
    case 7:
      return 'آخر أسبوع'
    case 30:
      return 'آخر شهر'
    case 90:
      return 'آخر ٣ أشهر'
    default:
      return 'كل الفترة'
  }
}

export function dayHasRecord(
  key: string,
  worship: WorshipStore,
  activity: ActivityStore,
  wirdDays: Record<string, string[]>
): boolean {
  const day = worship.days[key]
  if (day) {
    if (Object.values(day.fard).some((status) => status !== 'none')) return true
    if (day.sunnah.length > 0) return true
    if (day.fasted) return true
  }
  const act = activity.days[key]
  if (act && (act.pages.length > 0 || act.adhkarDone > 0 || act.tasbih > 0 || act.listenSeconds > 0)) return true
  if ((wirdDays[key]?.length ?? 0) > 0) return true
  return false
}

export function historyDay(
  key: string,
  worship: WorshipStore,
  activity: ActivityStore,
  wirdDays: Record<string, string[]>
): HistoryDay | null {
  if (!dayHasRecord(key, worship, activity, wirdDays)) return null
  const date = parseKey(key)
  if (!date) return null
  const rec = worship.days[key]
  const fard: Record<FardKey, PrayerStatus> = {
    fajr: rec?.fard.fajr ?? 'none',
    dhuhr: rec?.fard.dhuhr ?? 'none',
    asr: rec?.fard.asr ?? 'none',
    maghrib: rec?.fard.maghrib ?? 'none',
    isha: rec?.fard.isha ?? 'none'
  }
  let fardMarked = 0
  let fardDone = 0
  let jamaah = 0
  let late = 0
  let missed = 0
  for (const prayer of FARD_PRAYERS) {
    const status = fard[prayer.key]
    if (status === 'none') continue
    fardMarked++
    if (status === 'jamaah') jamaah++
    else if (status === 'late') late++
    else if (status === 'missed') missed++
    if (status === 'jamaah' || status === 'ontime' || status === 'late') fardDone++
  }
  const act = activity.days[key]
  const hijri = toHijriDate(date)
  return {
    dateKey: key,
    weekday: WEEKDAYS_AR[date.getDay()] ?? '',
    gregorianLabel: `${toArabicDigits(date.getDate())} ${MONTHS_AR[date.getMonth()]} ${toArabicDigits(date.getFullYear())}`,
    hijriLabel: hijri.shortFormatted,
    fard,
    fardMarked,
    fardDone,
    jamaah,
    late,
    missed,
    sunnah: rec?.sunnah.length ?? 0,
    fasted: Boolean(rec?.fasted),
    wirdDone: wirdDays[key]?.length ?? 0,
    pages: act?.pages.length ?? 0,
    adhkar: act?.adhkarDone ?? 0,
    tasbih: act?.tasbih ?? 0,
    listenMinutes: Math.floor((act?.listenSeconds ?? 0) / 60)
  }
}

/**
 * آخر `days` يوم، من الأحدث للأقدم، مع الأيام اللي فيها أثر بس.
 * `days = 0` يعني السجل كله من غير حد.
 */
export function buildHistory(
  worship: WorshipStore,
  activity: ActivityStore,
  wirdDays: Record<string, string[]>,
  now: Date = new Date(),
  days = 30
): HistoryDay[] {
  const out: HistoryDay[] = []
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const oldest = days > 0 ? days : oldestRecordedSpan(worship, activity, wirdDays, today)
  for (let offset = 0; offset < oldest; offset++) {
    const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset)
    const key = dateKey(dt)
    const entry = historyDay(key, worship, activity, wirdDays)
    if (entry) out.push(entry)
  }
  return out
}

/** أقدم يوم فيه أثر، محسوب بالأيام من النهارده (لحد سنة). */
function oldestRecordedSpan(
  worship: WorshipStore,
  activity: ActivityStore,
  wirdDays: Record<string, string[]>,
  today: Date
): number {
  const keys = new Set<string>([
    ...Object.keys(worship.days),
    ...Object.keys(activity.days),
    ...Object.keys(wirdDays)
  ])
  let oldest = 0
  for (const key of keys) {
    const date = parseKey(key)
    if (!date) continue
    const diff = Math.round((today.getTime() - date.getTime()) / 86_400_000)
    if (diff > oldest) oldest = diff
  }
  return Math.max(1, oldest + 1)
}

export function summariseHistory(entries: HistoryDay[], qadaPending = 0): HistorySummary {
  let fardMarked = 0
  let fardDone = 0
  let onTime = 0
  let jamaah = 0
  let late = 0
  let missed = 0
  let sunnah = 0
  let fastedDays = 0
  let wirdFullDays = 0
  let pages = 0
  let adhkar = 0
  let tasbih = 0
  for (const day of entries) {
    fardMarked += day.fardMarked
    fardDone += day.fardDone
    jamaah += day.jamaah
    late += day.late
    missed += day.missed
    onTime += day.jamaah + (day.fardDone - day.jamaah - day.late)
    sunnah += day.sunnah
    if (day.fasted) fastedDays++
    // عدد عناصر الورد مصدره `WIRD_ITEMS` نفسه: لو زاد عنصر رابع يوم،
    // الإحصاء بيمشي معاه بدل ما يفضل مربوط برقم ٣.
    if (day.wirdDone >= WIRD_ITEMS.length) wirdFullDays++
    pages += day.pages
    adhkar += day.adhkar
    tasbih += day.tasbih
  }
  return {
    recordedDays: entries.length,
    fardMarked,
    fardDone,
    onTimeRate: fardMarked > 0 ? Math.round((onTime / fardMarked) * 100) : 0,
    jamaah,
    late,
    missed,
    sunnah,
    fastedDays,
    wirdFullDays,
    pages,
    adhkar,
    tasbih,
    qadaPending
  }
}
