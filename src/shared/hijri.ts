/**
 * 100% offline Hijri calendar converter & contextual daily Ibadah advisor.
 *
 * Uses the standard Kuwaiti / arithmetic Islamic calendar conversion (zero network,
 * zero external dependencies) and combines Hijri date + weekday + city prayer schedule
 * to surface calm, actionable Sunnah reminders with direct in-app jumps.
 */
import { toArabicDigits } from './numerals.js'
import type { PrayerSchedule } from './prayer.js'

export interface HijriDate {
  year: number
  month: number // 1..12
  day: number // 1..30
  monthName: string
  weekdayName: string
  formatted: string
  shortFormatted: string
}

export const HIJRI_MONTHS = [
  'محرّم',
  'صفر',
  'ربيع الأول',
  'ربيع الآخر',
  'جمادى الأولى',
  'جمادى الآخرة',
  'رجب',
  'شعبان',
  'رمضان',
  'شوّال',
  'ذو القعدة',
  'ذو الحجة'
] as const

const ARABIC_WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] as const

/** Convert Gregorian calendar date to Julian Day Number (integer noon JD). */
function gregorianToJdn(year: number, month: number, day: number): number {
  const a = Math.floor((14 - month) / 12)
  const y = year + 4800 - a
  const m = month + 12 * a - 3
  return (
    day +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045
  )
}

/**
 * Convert a JS Date (local calendar day) to Hijri date.
 * Uses the widely adopted tabular Islamic (Kuwaiti) epoch offset.
 */
export function toHijriDate(date: Date = new Date()): HijriDate {
  const jd = gregorianToJdn(date.getFullYear(), date.getMonth() + 1, date.getDate())
  const l0 = jd - 1948440 + 10632
  const n = Math.floor((l0 - 1) / 10631)
  let l = l0 - 10631 * n + 354
  const j =
    Math.floor((10985 - l) / 5316) * Math.floor((50 * l) / 17719) +
    Math.floor(l / 5670) * Math.floor((43 * l) / 15238)
  l =
    l -
    Math.floor((30 - j) / 15) * Math.floor((17719 * j) / 50) -
    Math.floor(j / 16) * Math.floor((15238 * j) / 43) +
    29
  const month = Math.max(1, Math.min(12, Math.floor((24 * l) / 709)))
  const day = Math.max(1, Math.min(30, l - Math.floor((709 * month) / 24)))
  const year = 30 * n + j - 30
  const monthName = HIJRI_MONTHS[month - 1] ?? ''
  const weekdayName = ARABIC_WEEKDAYS[date.getDay()] ?? ''
  const shortFormatted = `${toArabicDigits(day)} ${monthName} ${toArabicDigits(year)} هـ`
  return {
    year,
    month,
    day,
    monthName,
    weekdayName,
    shortFormatted,
    formatted: `${weekdayName} · ${shortFormatted}`
  }
}

export type IbadahActionKind =
  | { kind: 'mushaf'; page: number; label: string }
  | { kind: 'adhkar'; categoryId?: string; label: string }
  | { kind: 'duas'; label: string }

export interface IbadahNudge {
  id: string
  badge: string
  title: string
  detail: string
  action?: IbadahActionKind
}

/**
 * Generate calm, time-and-date-aware Sunnah reminders for today.
 * Returns at most 2 concise, genuinely relevant reminders (never spammy).
 */
export function dailyIbadahNudges(now: Date = new Date(), schedule?: PrayerSchedule | null): IbadahNudge[] {
  const hijri = toHijriDate(now)
  const weekday = now.getDay() // 0=Sun .. 5=Fri, 6=Sat
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const out: IbadahNudge[] = []

  // 1. Major Islamic seasons / days
  if (hijri.month === 9) {
    const lastTen = hijri.day >= 21
    out.push({
      id: 'ramadan',
      badge: lastTen ? 'العشر الأواخر' : 'رمضان المبارك',
      title: lastTen ? 'تحرَّ ليلة القدر وأكثر من الدعاء' : 'شهر القرآن والعتق من النار',
      detail: lastTen
        ? 'اللهم إنك عفوٌّ تحب العفو فاعفُ عنّا — حافظ على قيام الليل ووردك اليومي.'
        : 'أقبل على تلاوة كتاب الله وأذكارك وتدبّر آياته في هذا الشهر الكريم.',
      action: { kind: 'duas', label: 'افتح الأدعية' }
    })
  } else if (hijri.month === 12 && hijri.day === 9) {
    out.push({
      id: 'arafah',
      badge: 'يوم عرفة',
      title: 'خير الدعاء دعاء يوم عرفة',
      detail: 'صيامه يكفّر سنتين — أكثر من «لا إله إلا الله وحده لا شريك له».',
      action: { kind: 'duas', label: 'أدعية مأثورة' }
    })
  } else if (hijri.month === 12 && hijri.day <= 10) {
    out.push({
      id: 'dhul-hijjah',
      badge: 'عشر ذي الحجة',
      title: 'أحبّ الأيام إلى الله للعمل الصالح',
      detail: 'أكثر في هذه الأيام من التكبير والتهليل والتحميد والقرآن.',
      action: { kind: 'adhkar', label: 'افتح أذكاري' }
    })
  } else if (hijri.month === 1 && (hijri.day === 9 || hijri.day === 10)) {
    out.push({
      id: 'ashura',
      badge: hijri.day === 10 ? 'عاشوراء' : 'تاسوعاء',
      title: 'سنّة صيام عاشوراء',
      detail: 'احتسب أجر صيامه؛ يُرجى أن يكفّر السنة التي قبله.',
      action: { kind: 'adhkar', label: 'أذكار اليوم' }
    })
  } else if (weekday === 5) {
    // Friday — Surah Al-Kahf (Mushaf page 293)
    out.push({
      id: 'friday-kahf',
      badge: 'يوم الجمعة',
      title: 'نورٌ ما بين الجمعتين · سورة الكهف',
      detail: 'من سنن يوم الجمعة قراءة سورة الكهف والإكثار من الصلاة على النبي ﷺ وتحرّي ساعة الإجابة.',
      action: { kind: 'mushaf', page: 293, label: 'افتح سورة الكهف' }
    })
  } else if (hijri.day >= 13 && hijri.day <= 15) {
    out.push({
      id: 'white-days',
      badge: 'الأيام البيض',
      title: `اليوم ${toArabicDigits(hijri.day)} ${hijri.monthName} من الأيام البيض`,
      detail: 'صيام ثلاثة أيام من كل شهر كصيام الدهر كلّه.',
      action: { kind: 'adhkar', label: 'أذكار اليوم' }
    })
  } else if (weekday === 1 || weekday === 4) {
    out.push({
      id: 'mon-thu',
      badge: weekday === 1 ? 'يوم الاثنين' : 'يوم الخميس',
      title: 'تُعرض فيه الأعمال على الله',
      detail: 'من سنّة النبي ﷺ صيام الاثنين والخميس وتجديد النية.',
      action: { kind: 'adhkar', label: 'افتح أذكاري' }
    })
  }

  // 2. Time-of-day Sunnah (exact prayer schedule when available)
  const fajr = schedule?.fajr ?? 270
  const sunrise = schedule?.sunrise ?? 360
  const dhuhr = schedule?.dhuhr ?? 720
  const asr = schedule?.asr ?? 930
  const maghrib = schedule?.maghrib ?? 1080
  const isha = schedule?.isha ?? 1170

  // Compute last third of night between maghrib and next fajr
  const nightDuration = 1440 - maghrib + fajr
  const lastThirdStart = (maghrib + Math.round((nightDuration * 2) / 3)) % 1440
  const inLastThird =
    lastThirdStart > fajr ? nowMin >= lastThirdStart || nowMin < fajr : nowMin >= lastThirdStart && nowMin < fajr

  if (inLastThird) {
    out.push({
      id: 'last-third',
      badge: 'الثلث الأخير من الليل',
      title: 'وقت السحر والدعاء المستجاب',
      detail: 'ينزل ربنا إلى السماء الدنيا حين يبقى ثلث الليل الآخر — اغتنم ركعتين ودعوة صادقة.',
      action: { kind: 'duas', label: 'افتح الأدعية' }
    })
  } else if (nowMin >= fajr && nowMin < dhuhr) {
    const duha = nowMin >= sunrise + 20
    out.push({
      id: 'morning',
      badge: duha ? 'الصباح والضحى' : 'أذكار الصباح',
      title: duha ? 'وقت أذكار الصباح وصلاة الضحى' : 'ابدأ يومك بأذكار الصباح',
      detail: duha
        ? 'ركعتان للضحى تُجزئان عن ثلاثمائة وستين صدقة — وحصّن يومك بالأذكار.'
        : 'حصّن صباحك بأذكار الصباح وآية الكرسي والمعوذات.',
      action: { kind: 'adhkar', categoryId: 'morning-evening', label: 'أذكار الصباح' }
    })
  } else if (nowMin >= asr && nowMin < isha) {
    out.push({
      id: 'evening',
      badge: 'أذكار المساء',
      title: 'وقت أذكار المساء',
      detail: 'دقائق معدودة تملأ مساءك سكينة وحفظًا بإذن الله.',
      action: { kind: 'adhkar', categoryId: 'morning-evening', label: 'أذكار المساء' }
    })
  } else if (nowMin >= isha || nowMin < fajr) {
    // Night: Surah Al-Mulk (Mushaf page 562) + Sleep Adhkar
    out.push({
      id: 'night-mulk',
      badge: 'قبل النوم',
      title: 'سورة الملك وأذكار النوم',
      detail: 'سورة من القرآن ثلاثون آية شفعت لصاحبها — وأذكار النوم حفظٌ حتى تصبح.',
      action: { kind: 'mushaf', page: 562, label: 'افتح سورة الملك' }
    })
  }

  return out.slice(0, 2)
}
