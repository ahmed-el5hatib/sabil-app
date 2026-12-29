/**
 * 100% offline Daily Worship Tracker, Qada Queue, End-of-Day Muhasabah Report,
 * Weekly Friday Report, and 48-hour Adhan / Reminder Alarm Schedule Builder.
 *
 * Shared single-source between Desktop (Electron) and Android (AlarmManager + AdhanService).
 */
import { toHijriDate } from './hijri.js'
import { countPhrase, MINUTE_FORMS, toArabicDigits } from './numerals.js'
import {
  computePrayerScheduleForDate,
  formatPrayerClock,
  type FardKey,
  type PrayerSchedule,
  cityNowMinutes,
  cityOffsetHours,
  cityWallDate
} from './prayer.js'
import type { ActivityStore } from './stats.js'
import type { Settings } from './types.js'
import { dateKey, WIRD_ITEMS } from './wird.js'

export const WORSHIP_STORE_KEY = 'sabil.worship.v1'

export type PrayerStatus = 'none' | 'jamaah' | 'ontime' | 'late' | 'missed'
export type SunnahKey = 'rawatib' | 'duha' | 'witr' | 'qiyam'
export type MuezzinId = 'basrawi' | 'khouj' | 'zaubaidi' | 'rais'
export type PrayerAlertMode = 'adhan' | 'silent' | 'off'

export interface FardMeta {
  key: FardKey
  name: string
  defaultIqamaMin: number
}

export const FARD_PRAYERS: FardMeta[] = [
  { key: 'fajr', name: 'الفجر', defaultIqamaMin: 20 },
  { key: 'dhuhr', name: 'الظهر', defaultIqamaMin: 15 },
  { key: 'asr', name: 'العصر', defaultIqamaMin: 15 },
  { key: 'maghrib', name: 'المغرب', defaultIqamaMin: 10 },
  { key: 'isha', name: 'العشاء', defaultIqamaMin: 15 }
]

export const SUNNAH_ITEMS: Array<{ key: SunnahKey; name: string; note: string }> = [
  { key: 'rawatib', name: 'السنن الرواتب', note: 'اثنتا عشرة ركعة في اليوم والليلة' },
  { key: 'duha', name: 'صلاة الضحى', note: 'ركعتان فأكثر من بعد الشروق بـ ٢٠ دقيقة' },
  { key: 'witr', name: 'صلاة الوتر', note: 'ختام صلاة الليل ولو بركعة' },
  { key: 'qiyam', name: 'قيام الليل', note: 'ركعتان في جوف الليل أو الثلث الأخير' }
]

/**
 * أصوات الأذان.
 *
 * كل صوت منسوب بالاسم اللي ناشره IslamHouse في مجموعة «الأذان بأصوات متعددة»
 * (islamhouse.com/ar/audios/808260)، وكلهم مؤذنو المسجد الحرام. مفيش صوت
 * هنا منسوب بالظن: الملف اللي مالوش مصدر مكتوب عليه «غير منسوب».
 */
export const MUEZZIN_OPTIONS: Array<{ id: MuezzinId; label: string; file: string; note: string }> = [
  { id: 'basrawi', label: 'أحمد عبد الله بصراوي', file: 'basrawi.mp3', note: 'المسجد الحرام' },
  { id: 'khouj', label: 'توفيق عبد الحفيظ خوج', file: 'khouj.mp3', note: 'المسجد الحرام' },
  { id: 'zaubaidi', label: 'حسان رشاد زبيدي', file: 'zaubaidi.mp3', note: 'المسجد الحرام' },
  { id: 'rais', label: 'عبد العزيز أسعد ريس', file: 'rais.mp3', note: 'المسجد الحرام' },
]

export const POST_ADHAN_DUA = {
  text: 'اللَّهُمَّ رَبَّ هَذِهِ الدَّعْوَةِ التَّامَّةِ، وَالصَّلَاةِ الْقَائِمَةِ، آتِ مُحَمَّدًا الْوَسِيلَةَ وَالْفَضِيلَةَ، وَابْعَثْهُ مَقَامًا مَحْمُودًا الَّذِي وَعَدْتَهُ.',
  ref: 'رواه البخاري — حلت له شفاعتي يوم القيامة'
}

export interface AdhanPrefs {
  enabled: boolean
  muezzin: MuezzinId
  perPrayer: Record<FardKey, PrayerAlertMode>
  preReminderMin: 0 | 5 | 10 | 15
  missedReminderMin: 0 | 20 | 30
  eodEnabled: boolean
  /** 24h HH:MM string, e.g. '22:30'. */
  eodReportTime: string
  iqamaMin: Record<FardKey, number>
  /** Start Adhan gently and fade volume up over 5s so Fajr never startles. */
  fadeIn: boolean
  /** Press side Volume Up/Down button on Android to stop ringing Adhan immediately. */
  volumeButtonStop: boolean
  /** Optional flip phone face-down while Adhan is ringing to silence it. */
  flipToSilence: boolean
  /** Automatic local reminder 30m after Fajr for Morning Adhkar. */
  morningAdhkarReminder: boolean
  /** Automatic local reminder 30m after Asr for Evening Adhkar. */
  eveningAdhkarReminder: boolean
  /** Automatic Friday morning reminder for Surah Al-Kahf. */
  fridayKahfReminder: boolean
  /** Optional night-before reminder for Hijri White Days (13, 14, 15). */
  whiteDaysSuhoorReminder: boolean
  /** Daily nudge for the wird he already records, at a time he picks. */
  wirdReminder: boolean
  /** 24h HH:MM, e.g. '20:00'. */
  wirdReminderTime: string
}

export interface DayWorshipRecord {
  fard: Record<FardKey, PrayerStatus>
  sunnah: SunnahKey[]
  fasted?: boolean
}

export interface QadaEntry {
  id: string
  dateKey: string
  prayer: FardKey
  createdAt: number
}

export interface WorshipStore {
  version: 1
  prefs: AdhanPrefs
  days: Record<string, DayWorshipRecord>
  qadaQueue: QadaEntry[]
}

export function defaultAdhanPrefs(): AdhanPrefs {
  return {
    enabled: true,
    muezzin: 'basrawi',
    perPrayer: {
      fajr: 'adhan',
      dhuhr: 'adhan',
      asr: 'adhan',
      maghrib: 'adhan',
      isha: 'adhan'
    },
    preReminderMin: 10,
    missedReminderMin: 20,
    eodEnabled: true,
    eodReportTime: '22:30',
    iqamaMin: {
      fajr: 20,
      dhuhr: 15,
      asr: 15,
      maghrib: 10,
      isha: 15
    },
    fadeIn: true,
    volumeButtonStop: true,
    flipToSilence: false,
    morningAdhkarReminder: true,
    eveningAdhkarReminder: true,
    fridayKahfReminder: true,
    whiteDaysSuhoorReminder: false,
    wirdReminder: false,
    wirdReminderTime: '20:00'
  }
}

export function emptyDayRecord(): DayWorshipRecord {
  return {
    fard: { fajr: 'none', dhuhr: 'none', asr: 'none', maghrib: 'none', isha: 'none' },
    sunnah: [],
    fasted: false
  }
}

export function emptyWorshipStore(): WorshipStore {
  return {
    version: 1,
    prefs: { ...defaultAdhanPrefs(), missedReminderMin: 20 },
    days: {},
    qadaQueue: []
  }
}

const VALID_STATUS = new Set<PrayerStatus>(['none', 'jamaah', 'ontime', 'late', 'missed'])
const VALID_SUNNAH = new Set<SunnahKey>(['rawatib', 'duha', 'witr', 'qiyam'])
const VALID_MUEZZIN = new Set<MuezzinId>(['basrawi', 'khouj', 'zaubaidi', 'rais'])

/** الأصوات القديمة كانت بأسماء محطات مش أشخاص؛ بنحوّلها لأول صوت منسوب. */
const LEGACY_MUEZZIN: Record<string, MuezzinId> = {
  makkah: 'basrawi',
  madinah: 'khouj',
  calm: 'zaubaidi'
}
const VALID_ALERT = new Set<PrayerAlertMode>(['adhan', 'silent', 'off'])

export function normalizeWorshipStore(raw: unknown): WorshipStore {
  const base = emptyWorshipStore()
  if (!raw || typeof raw !== 'object') return base
  const obj = raw as Partial<WorshipStore>

  // Prefs
  const rp = (obj.prefs ?? {}) as Partial<AdhanPrefs>
  const perPrayer: Record<FardKey, PrayerAlertMode> = { ...base.prefs.perPrayer }
  const iqamaMin: Record<FardKey, number> = { ...base.prefs.iqamaMin }
  for (const p of FARD_PRAYERS) {
    const mode = rp.perPrayer?.[p.key]
    if (mode && VALID_ALERT.has(mode)) perPrayer[p.key] = mode
    const iq = Number(rp.iqamaMin?.[p.key])
    if (Number.isFinite(iq) && iq >= 5 && iq <= 45) iqamaMin[p.key] = Math.round(iq)
  }
  const preRaw = Number(rp.preReminderMin)
  const preReminderMin = (preRaw === 0 || preRaw === 5 || preRaw === 10 || preRaw === 15 ? preRaw : 10) as 0 | 5 | 10 | 15
  const missRaw = Number(rp.missedReminderMin)
  const missedReminderMin = (missRaw === 0 || missRaw === 20 || missRaw === 30 ? missRaw : 20) as 0 | 20 | 30
  const eodTime =
    typeof rp.eodReportTime === 'string' && /^\d{2}:\d{2}$/.test(rp.eodReportTime) ? rp.eodReportTime : '22:30'

  const prefs: AdhanPrefs = {
    enabled: rp.enabled !== false,
    muezzin: (() => {
      const value = String(rp.muezzin ?? '')
      if (VALID_MUEZZIN.has(value as MuezzinId)) return value as MuezzinId
      return LEGACY_MUEZZIN[value] ?? 'basrawi'
    })(),
    perPrayer,
    preReminderMin,
    missedReminderMin,
    eodEnabled: rp.eodEnabled !== false,
    eodReportTime: eodTime,
    iqamaMin,
    fadeIn: rp.fadeIn !== false,
    volumeButtonStop: rp.volumeButtonStop !== false,
    flipToSilence: rp.flipToSilence === true,
    morningAdhkarReminder: rp.morningAdhkarReminder !== false,
    eveningAdhkarReminder: rp.eveningAdhkarReminder !== false,
    fridayKahfReminder: rp.fridayKahfReminder !== false,
    whiteDaysSuhoorReminder: rp.whiteDaysSuhoorReminder === true,
    wirdReminder: rp.wirdReminder === true,
    wirdReminderTime: /^\d{1,2}:\d{2}$/.test(String(rp.wirdReminderTime ?? '')) ? String(rp.wirdReminderTime) : '20:00'
  }

  // Days
  const days: Record<string, DayWorshipRecord> = {}
  if (obj.days && typeof obj.days === 'object') {
    for (const [k, v] of Object.entries(obj.days)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !v || typeof v !== 'object') continue
      const dv = v as Partial<DayWorshipRecord>
      const fard: Record<FardKey, PrayerStatus> = { fajr: 'none', dhuhr: 'none', asr: 'none', maghrib: 'none', isha: 'none' }
      for (const p of FARD_PRAYERS) {
        const st = dv.fard?.[p.key]
        if (st && VALID_STATUS.has(st)) fard[p.key] = st
      }
      const sunnah = Array.isArray(dv.sunnah)
        ? [...new Set(dv.sunnah.filter((s): s is SunnahKey => VALID_SUNNAH.has(s as SunnahKey)))]
        : []
      days[k] = { fard, sunnah, fasted: dv.fasted === true }
    }
  }

  // Qada queue
  const qadaQueue: QadaEntry[] = []
  if (Array.isArray(obj.qadaQueue)) {
    const seen = new Set<string>()
    for (const q of obj.qadaQueue) {
      if (!q || typeof q !== 'object') continue
      const item = q as Partial<QadaEntry>
      if (
        typeof item.dateKey === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(item.dateKey) &&
        FARD_PRAYERS.some((p) => p.key === item.prayer)
      ) {
        const key = `${item.dateKey}:${item.prayer}`
        if (seen.has(key)) continue
        seen.add(key)
        qadaQueue.push({
          id: typeof item.id === 'string' ? item.id : key,
          dateKey: item.dateKey,
          prayer: item.prayer as FardKey,
          createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now()
        })
      }
    }
  }

  return { version: 1, prefs, days, qadaQueue }
}

export function loadWorshipStore(): WorshipStore {
  try {
    const raw = window.localStorage.getItem(WORSHIP_STORE_KEY)
    if (!raw) return emptyWorshipStore()
    return normalizeWorshipStore(JSON.parse(raw))
  } catch {
    return emptyWorshipStore()
  }
}

export function saveWorshipStore(store: WorshipStore): WorshipStore {
  const clean = normalizeWorshipStore(store)
  // Keep last 365 days
  const keys = Object.keys(clean.days).sort()
  const pruned: Record<string, DayWorshipRecord> = {}
  for (const k of keys.slice(-365)) pruned[k] = clean.days[k]
  const out: WorshipStore = { ...clean, days: pruned }
  try {
    window.localStorage.setItem(WORSHIP_STORE_KEY, JSON.stringify(out))
  } catch {
    // ignore
  }
  return out
}

export function prayerNameAr(key: FardKey): string {
  return FARD_PRAYERS.find((p) => p.key === key)?.name ?? key
}

export function setPrayerStatusData(
  store: WorshipStore,
  day: string,
  prayer: FardKey,
  status: PrayerStatus
): WorshipStore {
  const curDay = store.days[day] ?? emptyDayRecord()
  const nextDay: DayWorshipRecord = {
    ...curDay,
    fard: { ...curDay.fard, [prayer]: status }
  }
  const qadaId = `${day}:${prayer}`
  let nextQada = store.qadaQueue.filter((q) => q.id !== qadaId)
  if (status === 'missed') {
    nextQada = [{ id: qadaId, dateKey: day, prayer, createdAt: Date.now() }, ...nextQada]
  }
  return {
    ...store,
    days: { ...store.days, [day]: nextDay },
    qadaQueue: nextQada
  }
}

export function toggleSunnahData(store: WorshipStore, day: string, sunnah: SunnahKey): WorshipStore {
  const curDay = store.days[day] ?? emptyDayRecord()
  const exists = curDay.sunnah.includes(sunnah)
  const nextSunnah = exists ? curDay.sunnah.filter((s) => s !== sunnah) : [...curDay.sunnah, sunnah]
  return {
    ...store,
    days: { ...store.days, [day]: { ...curDay, sunnah: nextSunnah } }
  }
}

export function toggleFastingData(store: WorshipStore, day: string): WorshipStore {
  const curDay = store.days[day] ?? emptyDayRecord()
  return {
    ...store,
    days: { ...store.days, [day]: { ...curDay, fasted: !curDay.fasted } }
  }
}

export interface FastingRecommendation {
  isRecommended: boolean
  label: string
  detail: string
}

export function fastingRecommendationForDate(date: Date): FastingRecommendation {
  const hijri = toHijriDate(date)
  const dow = date.getDay()
  if (hijri.day === 13 || hijri.day === 14 || hijri.day === 15) {
    return {
      isRecommended: true,
      label: `اليوم ${toArabicDigits(hijri.day)} ${hijri.monthName} — من الأيام البيض`,
      detail: 'صيام ثلاثة أيام من كل شهر كصيام الدهر.'
    }
  }
  if (dow === 1) {
    return {
      isRecommended: true,
      label: 'سُنّة صيام يوم الإثنين',
      detail: 'تُعرض الأعمال يوم الإثنين والخميس — فأحبَّ النبي ﷺ أن يُعرض عمله وهو صائم.'
    }
  }
  if (dow === 4) {
    return {
      isRecommended: true,
      label: 'سُنّة صيام يوم الخميس',
      detail: 'تُعرض الأعمال يوم الإثنين والخميس — صيام تطوع مبارك.'
    }
  }
  return {
    isRecommended: false,
    label: 'صيام التطوع',
    detail: 'يمكنك تسجيل أي يوم تصومه تطوعًا أو قضاءً في سجل هذا الشهر.'
  }
}

export interface FastingSummary {
  fastedToday: boolean
  fastedThisMonth: number
  fastedTotal: number
  recommendation: FastingRecommendation
}

export function computeFastingSummary(now: Date, store: WorshipStore, timeZone?: string): FastingSummary {
  const today = dateKey(now, timeZone)
  const monthPrefix = today.slice(0, 7)
  let fastedThisMonth = 0
  let fastedTotal = 0
  for (const [k, rec] of Object.entries(store.days)) {
    if (rec.fasted) {
      fastedTotal++
      if (k.startsWith(monthPrefix)) fastedThisMonth++
    }
  }
  return {
    fastedToday: store.days[today]?.fasted === true,
    fastedThisMonth,
    fastedTotal,
    recommendation: fastingRecommendationForDate(now)
  }
}

export function completeQadaData(store: WorshipStore, qadaId: string): WorshipStore {
  const entry = store.qadaQueue.find((q) => q.id === qadaId)
  const nextQada = store.qadaQueue.filter((q) => q.id !== qadaId)
  if (!entry) return { ...store, qadaQueue: nextQada }
  const curDay = store.days[entry.dateKey] ?? emptyDayRecord()
  const nextDay: DayWorshipRecord = {
    ...curDay,
    fard: { ...curDay.fard, [entry.prayer]: 'late' }
  }
  return {
    ...store,
    days: { ...store.days, [entry.dateKey]: nextDay },
    qadaQueue: nextQada
  }
}

export function updateAdhanPrefsData(store: WorshipStore, patch: Partial<AdhanPrefs>): WorshipStore {
  return normalizeWorshipStore({
    ...store,
    prefs: {
      ...store.prefs,
      ...patch,
      perPrayer: { ...store.prefs.perPrayer, ...(patch.perPrayer ?? {}) },
      iqamaMin: { ...store.prefs.iqamaMin, ...(patch.iqamaMin ?? {}) }
    }
  })
}

export interface PendingPrayerNudge {
  prayer: FardKey
  name: string
  kind: 'expiring' | 'passed'
  message: string
}

/**
 * Detect any prayers today that have already passed (or whose window is about to expire)
 * and haven't been marked yet by the user.
 */
export function detectPendingMissedPrayers(
  now: Date,
  schedule: PrayerSchedule,
  todayRecord: DayWorshipRecord,
  expiringLeadMin = 25
): PendingPrayerNudge[] {
  const nowMin = cityNowMinutes(now, schedule.city?.timeZone)
  const windows: Array<{ key: FardKey; start: number; end: number; nextName: string }> = [
    { key: 'fajr', start: schedule.fajr, end: schedule.sunrise, nextName: 'الشروق' },
    { key: 'dhuhr', start: schedule.dhuhr, end: schedule.asr, nextName: 'العصر' },
    { key: 'asr', start: schedule.asr, end: schedule.maghrib, nextName: 'المغرب' },
    { key: 'maghrib', start: schedule.maghrib, end: schedule.isha, nextName: 'العشاء' },
    { key: 'isha', start: schedule.isha, end: 1439, nextName: 'منتصف الليل' }
  ]

  const nudges: PendingPrayerNudge[] = []
  for (const w of windows) {
    if (todayRecord.fard[w.key] !== 'none') continue
    if (nowMin >= w.end) {
      nudges.push({
        prayer: w.key,
        name: prayerNameAr(w.key),
        kind: 'passed',
        message: `عدّى وقت صلاة ${prayerNameAr(w.key)} ولم تُسجَّل بعد — هل صليتها؟`
      })
    } else if (expiringLeadMin > 0 && nowMin >= w.start && w.end - nowMin <= expiringLeadMin) {
      const left = Math.max(1, w.end - nowMin)
      nudges.push({
        prayer: w.key,
        name: prayerNameAr(w.key),
        kind: 'expiring',
        message: `باقي ${countPhrase(left, MINUTE_FORMS)} على ${w.nextName} — بادر بصلاة ${prayerNameAr(w.key)}.`
      })
    }
  }
  return nudges
}

export interface ActiveIqamaInfo {
  prayer: FardKey
  name: string
  remainingMin: number
  elapsedMin: number
}

/** Returns live Iqama countdown right after a prayer's Adhan time. */
export function computeActiveIqama(now: Date, schedule: PrayerSchedule, prefs: AdhanPrefs): ActiveIqamaInfo | null {
  const nowMin = cityNowMinutes(now, schedule.city?.timeZone)
  for (const p of FARD_PRAYERS) {
    const start = schedule[p.key]
    const iq = prefs.iqamaMin[p.key] ?? p.defaultIqamaMin
    if (nowMin >= start && nowMin < start + iq) {
      return {
        prayer: p.key,
        name: p.name,
        elapsedMin: nowMin - start,
        remainingMin: start + iq - nowMin
      }
    }
  }
  return null
}

export interface DailyWorshipReport {
  dayKey: string
  prayersDone: number
  jamaahCount: number
  ontimeCount: number
  lateCount: number
  missedCount: number
  unmarkedCount: number
  sunnahCount: number
  pagesRead: number
  pagesGoal: number
  wirdDone: number
  adhkarDone: number
  tasbihCount: number
  listenMinutes: number
  fastedToday: boolean
  scorePercent: number
  headline: string
  reflection: string
}

export function computeDailyReport(
  day: string,
  worship: WorshipStore,
  activity: ActivityStore,
  wirdDays: Record<string, string[]> = {}
): DailyWorshipReport {
  const rec = worship.days[day] ?? emptyDayRecord()
  let jamaahCount = 0
  let ontimeCount = 0
  let lateCount = 0
  let missedCount = 0
  let unmarkedCount = 0
  for (const p of FARD_PRAYERS) {
    const st = rec.fard[p.key]
    if (st === 'jamaah') jamaahCount++
    else if (st === 'ontime') ontimeCount++
    else if (st === 'late') lateCount++
    else if (st === 'missed') missedCount++
    else unmarkedCount++
  }
  const prayersDone = jamaahCount + ontimeCount + lateCount
  const sunnahCount = rec.sunnah.length
  const act = activity.days[day]
  const pagesRead = act?.pages.length ?? 0
  const pagesGoal = activity.dailyPageGoal || 4
  const wirdDone = wirdDays[day]?.length ?? 0
  const adhkarDone = act?.adhkarDone ?? 0
  const tasbihCount = act?.tasbih ?? 0
  const listenMinutes = Math.floor((act?.listenSeconds ?? 0) / 60)

  // Weighted calm worship score (out of 100): Prayers 60%, Quran 15%, Wird 15%, Adhkar/Sunnah 10%
  const prayerPts = jamaahCount * 12 + ontimeCount * 11 + lateCount * 8
  const quranPts = Math.min(1, pagesRead / Math.max(1, pagesGoal)) * 15
  // نسبة الورد من عدد عناصره الحقيقي، عشان لو زاد عنصر أو نقص النسبة تفضل صح.
  const wirdPts = Math.min(1, wirdDone / Math.max(1, WIRD_ITEMS.length)) * 15
  const extraPts = Math.min(1, (sunnahCount + (adhkarDone > 0 ? 1 : 0) + (tasbihCount >= 33 ? 1 : 0)) / 3) * 10
  const scorePercent = Math.min(100, Math.round(prayerPts + quranPts + wirdPts + extraPts))

  let headline = 'يوم مبارك — خطوة جميلة نحو الثبات'
  let reflection = 'أحبّ الأعمال إلى الله أدومها وإن قلّ. جدّد نيتك واستعن بالله في الغد.'
  if (prayersDone === 5 && missedCount === 0 && jamaahCount >= 3) {
    headline = 'ما شاء الله! يوم عامر بالصلاة والذكر'
    reflection = 'ثبّتك الله على طاعته، وبارك لك في وقتك وقلبك. اختم يومك بسورة الملك وأذكار النوم.'
  } else if (prayersDone === 5) {
    headline = 'أتممت الصلوات الخمس اليوم — الحمد لله'
    reflection = 'المحافظة على الفرائض رأس الأمر كلّه. زِد عليها سنّة خفيفة أو صفحة قرآن.'
  } else if (missedCount > 0) {
    headline = 'بادر بقضاء ما فاتك قبل النوم'
    reflection = 'كلنا نُقصّر أحيانًا، والجميل أننا ننتبه ونستدرك. ابدأ بقضاء الصلاة الفائتة وادعُ الله بالتوفيق.'
  } else if (unmarkedCount > 0 && prayersDone > 0) {
    headline = 'بقي صلوات لم تُسجَّل في يومك'
    reflection = 'راجع جدول صلواتك فوق وعلّم على اللي صليته عشان يكتمل تقرير يومك.'
  }

  return {
    dayKey: day,
    prayersDone,
    jamaahCount,
    ontimeCount,
    lateCount,
    missedCount,
    unmarkedCount,
    sunnahCount,
    pagesRead,
    pagesGoal,
    wirdDone,
    adhkarDone,
    tasbihCount,
    listenMinutes,
    fastedToday: rec.fasted === true,
    scorePercent,
    headline,
    reflection
  }
}

export interface WeeklyWorshipReport {
  days: Array<{
    dateKey: string
    dayNum: string
    prayersDone: number
    ontimeOrJamaah: number
    pages: number
  }>
  totalPrayersDone: number
  totalOntimeOrJamaah: number
  ontimePercent: number
  totalPages: number
  totalTasbih: number
  weakestPrayer: { key: FardKey; name: string; doneCount: number } | null
  advice: string
}

export function computeWeeklyReport(
  now: Date,
  worship: WorshipStore,
  activity: ActivityStore,
  timeZone?: string
): WeeklyWorshipReport {
  const cityNow = cityWallDate(now, timeZone)
  const days: WeeklyWorshipReport['days'] = []
  const perPrayerDone: Record<FardKey, number> = { fajr: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0 }
  let totalPrayersDone = 0
  let totalOntimeOrJamaah = 0
  let totalPages = 0
  let totalTasbih = 0

  for (let offset = 6; offset >= 0; offset--) {
    const dt = new Date(cityNow.getFullYear(), cityNow.getMonth(), cityNow.getDate() - offset)
    const k = dateKey(dt)
    const rec = worship.days[k] ?? emptyDayRecord()
    let done = 0
    let ontime = 0
    for (const p of FARD_PRAYERS) {
      const st = rec.fard[p.key]
      if (st === 'jamaah' || st === 'ontime') {
        done++
        ontime++
        perPrayerDone[p.key]++
      } else if (st === 'late') {
        done++
      }
    }
    const act = activity.days[k]
    const pages = act?.pages.length ?? 0
    totalPages += pages
    totalTasbih += act?.tasbih ?? 0
    totalPrayersDone += done
    totalOntimeOrJamaah += ontime
    days.push({
      dateKey: k,
      dayNum: toArabicDigits(dt.getDate()),
      prayersDone: done,
      ontimeOrJamaah: ontime,
      pages
    })
  }

  const ontimePercent = Math.round((totalOntimeOrJamaah / 35) * 100)
  // من غير أي صلاة مسجّلة، كل الصلوات صفر — فاختيار «أقل صلاة» بيختار الفجر
  // ويقول للمستخدم إنه مقصّر فيها وهو لسه ما سجّلش حاجة أصلًا. التقرير مابيشاورش
  // على صلاة إلا لما يبقى فيه بيانات حقيقية.
  const anyLogged = totalPrayersDone > 0
  let weakest: { key: FardKey; name: string; doneCount: number } | null = null
  if (anyLogged) {
    for (const p of FARD_PRAYERS) {
      if (!weakest || perPrayerDone[p.key] < weakest.doneCount) {
        weakest = { key: p.key, name: p.name, doneCount: perPrayerDone[p.key] }
      }
    }
    if (weakest && weakest.doneCount === 7) weakest = null
  }

  const advice = !anyLogged
    ? 'لسه مفيش صلوات مسجّلة الأسبوع ده — علّم على صلاة بعد ما تصليها، والتقرير هيتظبط على طول.'
    : weakest
      ? `أكثر صلاة تحتاج منك عناية هذا الأسبوع هي صلاة ${weakest.name} (${toArabicDigits(weakest.doneCount)} من ٧ في وقتها) — جرّب تفعيل التذكير قبل الأذان بـ ١٥ دقيقة.`
      : totalOntimeOrJamaah === 35
        ? 'ما شاء الله! حافظت على الصلوات الخمس في وقتها طوال الأسبوع — ثبّتك الله وزادك هدى.'
        : 'استمر في تسجيل صلواتك يوميًا؛ المداومة تصنع الفرق بإذن الله.'

  return {
    days,
    totalPrayersDone,
    totalOntimeOrJamaah,
    ontimePercent,
    totalPages,
    totalTasbih,
    weakestPrayer: weakest,
    advice
  }
}

export interface ScheduledAlarm {
  /** Stable integer requestCode for Android PendingIntent. */
  id: number
  kind:
    | 'adhan'
    | 'pre'
    | 'missed'
    | 'eod'
    | 'adhkar-morning'
    | 'adhkar-evening'
    | 'friday-kahf'
    | 'white-days'
    | 'wird'
  prayer?: FardKey
  dayKey: string
  triggerAtMs: number
  title: string
  body: string
  /** اسم ملف الأذان (basrawi.mp3 …) أو 'silent' */
  sound: string
  /** Optional Adhan UX flags carried to Android AdhanService. */
  fadeIn?: boolean
  volumeButtonStop?: boolean
  flipToSilence?: boolean
}

/**
 * Build the next 48 hours of exact local alarms (Adhan, Pre-Adhan, Missed-Prayer Nudge,
 * End-of-Day Muhasabah Report, Morning/Evening Adhkar, Friday Al-Kahf, and White Days)
 * for BOTH Android AlarmManager and Desktop notifications.
 */
/**
 * بداية يوم المدينة كلحظة مطلقة (UTC ms).
 *
 * جدول الصلاة محسوب بساعة المدينة، فلازم وقت الأذان يتحسب من نص ليل المدينة
 * مش نص ليل الجهاز. لو الجهاز على توقيت تاني (سفر، أو UTC) الأذان كان بيضرب
 * متأخر/مقدّم بفرق التوقيت.
 */
export function cityDayStartMs(cityDay: Date, timeZone?: string): number {
  const y = cityDay.getFullYear()
  const m = cityDay.getMonth()
  const d = cityDay.getDate()
  if (!timeZone) return new Date(y, m, d, 0, 0, 0, 0).getTime()
  // التوقيت اللي بيحكم نص الليل هو توقيت نص الليل، مش توقيت الضهر: يوم بداية
  // التوقيت الصيفي ساعة الصفر لسه على التوقيت القديم (لندن ٢٨ مارس ٢٠٢٧:
  // نص الليل GMT، والضهر BST). الحل بالتكرار: خمّن بالفرق عند نص الليل، وبعدين
  // صحّح بالفرق عند اللحظة اللي طلعت، لحد ما تستقر.
  const wall = Date.UTC(y, m, d)
  let ms = wall - Math.round(cityOffsetHours(timeZone, new Date(wall)) * 3600000)
  for (let i = 0; i < 3; i++) {
    const next = wall - Math.round(cityOffsetHours(timeZone, new Date(ms)) * 3600000)
    if (next === ms) break
    ms = next
  }
  return ms
}

/**
 * نفس الحاجة بس من لحظة عادية: «إحنا في يوم المدينة الكذا، وبادي إمتى، واللي بعده إمتى».
 *
 * المتصل اللي معاه `now` والتوقيت (زي سجل الأذان على سطح المكتب) مش لازم يعمل عكس
 * لـ cityWallDate بنفسه. اللي بعده بيتحسب من يوم المدينة اللي بعده مش بـ +٢٤ ساعة،
 * عشان يوم التوقيت الصيفي بيبقى ٢٣ أو ٢٥ ساعة.
 */
export function cityDayStartInstant(
  now: Date,
  timeZone?: string
): { dayKey: string; dayStartMs: number; nextDayStartMs: number } {
  const wall = cityWallDate(now, timeZone)
  const nextWall = new Date(wall.getFullYear(), wall.getMonth(), wall.getDate() + 1)
  return {
    // من غير تمرير التوقيت تاني: cityWallDate زحّ الساعة خلاص، والتمرير تاني بيزحّها تاني.
    dayKey: dateKey(wall),
    dayStartMs: cityDayStartMs(wall, timeZone),
    nextDayStartMs: cityDayStartMs(nextWall, timeZone)
  }
}

export function buildUpcomingAlarms(
  now: Date,
  settings: Settings | null | undefined,
  worship: WorshipStore,
  /** How many wird items are done per dayKey, from the wird log. */
  wirdDone?: Record<string, number>
): ScheduledAlarm[] {
  const prefs = worship.prefs
  const anyActive =
    prefs.enabled ||
    prefs.eodEnabled ||
    prefs.morningAdhkarReminder ||
    prefs.eveningAdhkarReminder ||
    prefs.fridayKahfReminder ||
    prefs.whiteDaysSuhoorReminder ||
    prefs.wirdReminder
  if (!anyActive) return []

  const nowMs = now.getTime()
  const out: ScheduledAlarm[] = []
  const muezzinFile = MUEZZIN_OPTIONS.find((m) => m.id === prefs.muezzin)?.file ?? 'basrawi.mp3'
  const timeZone = computePrayerScheduleForDate(now, settings).city?.timeZone
  const cityToday = cityWallDate(now, timeZone)

  for (let dayOffset = 0; dayOffset <= 1; dayOffset++) {
    const dt = new Date(cityToday.getFullYear(), cityToday.getMonth(), cityToday.getDate() + dayOffset)
    const dk = dateKey(dt)
    const sched = computePrayerScheduleForDate(dt, settings)
    const dayStartMs = cityDayStartMs(dt, timeZone)
    const rec = worship.days[dk] ?? emptyDayRecord()

    const ends: Record<FardKey, { min: number; label: string }> = {
      fajr: { min: sched.sunrise, label: 'الشروق' },
      dhuhr: { min: sched.asr, label: 'العصر' },
      asr: { min: sched.maghrib, label: 'المغرب' },
      maghrib: { min: sched.isha, label: 'العشاء' },
      isha: { min: 1410, label: 'آخر الليل' }
    }

    if (prefs.enabled) {
      FARD_PRAYERS.forEach((p, idx) => {
        const mode = prefs.perPrayer[p.key] ?? 'adhan'
        if (mode === 'off') return
        const prayerMin = sched[p.key]
        const prayerAtMs = dayStartMs + prayerMin * 60_000
        const clock = formatPrayerClock(prayerMin)

        // 1. Pre-Adhan reminder
        if (prefs.preReminderMin > 0) {
          const preAt = prayerAtMs - prefs.preReminderMin * 60_000
          if (preAt > nowMs + 15_000) {
            out.push({
              id: 1000 + dayOffset * 100 + idx * 10 + 1,
              kind: 'pre',
              prayer: p.key,
              dayKey: dk,
              triggerAtMs: preAt,
              title: `قرب أذان ${p.name}`,
              body: `باقي ${countPhrase(prefs.preReminderMin, MINUTE_FORMS)} على صلاة ${p.name} (${clock}) — استعدّ وتوضّأ.`,
              sound: 'silent'
            })
          }
        }

        // 2. Exact Adhan alarm
        if (prayerAtMs > nowMs + 5_000) {
          const sound = mode === 'adhan' ? muezzinFile : 'silent'
          out.push({
            id: 1000 + dayOffset * 100 + idx * 10 + 2,
            kind: 'adhan',
            prayer: p.key,
            dayKey: dk,
            triggerAtMs: prayerAtMs,
            title: `حان الآن موعد أذان ${p.name}`,
            body: `الصلاة خير من النوم — ${sched.city.name} (${clock})`.replace(
              'الصلاة خير من النوم — ',
              p.key === 'fajr' ? 'الصلاة خير من النوم · ' : 'حيّ على الصلاة · '
            ),
            sound,
            fadeIn: prefs.fadeIn,
            volumeButtonStop: prefs.volumeButtonStop,
            flipToSilence: prefs.flipToSilence
          })
        }

        // 3. Gentle missed/expiring prayer reminder (only if still unmarked for today, or scheduled for tomorrow)
        if (prefs.missedReminderMin > 0 && rec.fard[p.key] === 'none') {
          const endInfo = ends[p.key]
          const nudgeMin = endInfo.min - prefs.missedReminderMin
          if (nudgeMin > prayerMin + 10) {
            const nudgeAt = dayStartMs + nudgeMin * 60_000
            if (nudgeAt > nowMs + 15_000) {
              out.push({
                id: 1000 + dayOffset * 100 + idx * 10 + 3,
                kind: 'missed',
                prayer: p.key,
                dayKey: dk,
                triggerAtMs: nudgeAt,
                title: `هل صليت ${p.name}؟`,
                body: `باقي ${countPhrase(prefs.missedReminderMin, MINUTE_FORMS)} على ${endInfo.label} — علّم عليها لو صليتها أو بادر بها الآن.`,
                sound: 'silent'
              })
            }
          }
        }
      })
    }

    // 4. End-of-Day Muhasabah Report notification
    if (prefs.eodEnabled) {
      const [hh, mm] = prefs.eodReportTime.split(':').map((n) => parseInt(n, 10) || 0)
      const eodAt = dayStartMs + (hh * 60 + mm) * 60_000
      if (eodAt > nowMs + 15_000) {
        out.push({
          id: 2000 + dayOffset,
          kind: 'eod',
          dayKey: dk,
          triggerAtMs: eodAt,
          title: 'تقرير يومك في سبيل',
          body: 'راجع صلواتك وأذكارك ووردك قبل النوم واختم يومك بسورة الملك.',
          sound: 'silent'
        })
      }
    }

    // 5. Morning Adhkar reminder (30 min after Fajr)
    if (prefs.morningAdhkarReminder) {
      const morningAt = dayStartMs + (sched.fajr + 30) * 60_000
      if (morningAt > nowMs + 15_000) {
        out.push({
          id: 2100 + dayOffset,
          kind: 'adhkar-morning',
          dayKey: dk,
          triggerAtMs: morningAt,
          title: 'أذكار الصباح',
          body: 'حصّن يومك بأذكار الصباح ووردك اليومي في سبيل.',
          sound: 'silent'
        })
      }
    }

    // 6. Evening Adhkar reminder (30 min after Asr)
    if (prefs.eveningAdhkarReminder) {
      const eveningAt = dayStartMs + (sched.asr + 30) * 60_000
      if (eveningAt > nowMs + 15_000) {
        out.push({
          id: 2200 + dayOffset,
          kind: 'adhkar-evening',
          dayKey: dk,
          triggerAtMs: eveningAt,
          title: 'أذكار المساء',
          body: 'وقت أذكار المساء — طمأنينة لقلبك وحفظ لليلتك.',
          sound: 'silent'
        })
      }
    }

    // 7. Friday Surah Al-Kahf reminder (09:00 AM on Fridays)
    if (prefs.fridayKahfReminder && dt.getDay() === 5) {
      const kahfAt = dayStartMs + 9 * 60 * 60_000
      if (kahfAt > nowMs + 15_000) {
        out.push({
          id: 2300 + dayOffset,
          kind: 'friday-kahf',
          dayKey: dk,
          triggerAtMs: kahfAt,
          title: 'جمعة مباركة · سورة الكهف',
          body: 'نور ما بين الجمعتين — افتح سورة الكهف وأكثر من الصلاة على النبي ﷺ.',
          sound: 'silent'
        })
      }
    }

    // 8. White Days (Hijri 13/14/15) night-before reminder at 21:00
    if (prefs.whiteDaysSuhoorReminder) {
      const tomorrow = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + 1)
      const tHijri = toHijriDate(tomorrow)
      if (tHijri.day === 13 || tHijri.day === 14 || tHijri.day === 15) {
        const suhoorReminderAt = dayStartMs + 21 * 60 * 60_000
        if (suhoorReminderAt > nowMs + 15_000) {
          out.push({
            id: 2400 + dayOffset,
            kind: 'white-days',
            dayKey: dk,
            triggerAtMs: suhoorReminderAt,
            title: `غدًا ${toArabicDigits(tHijri.day)} ${tHijri.monthName} · من الأيام البيض`,
            body: 'انْوِ صيام غدٍ واستعدّ للسحور — صيام ثلاثة أيام من كل شهر كصيام الدهر.',
            sound: 'silent'
          })
        }
      }
    }

    // 9. The wird he already records: one nudge a day, only if it is not done.
    if (prefs.wirdReminder) {
      const [wh, wm] = prefs.wirdReminderTime.split(':').map((n) => parseInt(n, 10) || 0)
      const wirdAt = dayStartMs + (wh * 60 + wm) * 60_000
      const done = wirdDone?.[dk] ?? 0
      if (wirdAt > nowMs + 15_000 && done < 3) {
        out.push({
          id: 2300 + dayOffset,
          kind: 'wird',
          dayKey: dk,
          triggerAtMs: wirdAt,
          title: 'وردك النهارده مستنيك',
          body: done === 0 ? 'لسه ما قرأتش وردك. افتح سبيل واقرأ ورد اليوم.' : 'بدأت وردك ولسه ما خلصتوش — باقي شوية.',
          sound: 'silent'
        })
      }
    }
  }

  return out.sort((a, b) => a.triggerAtMs - b.triggerAtMs)
}
