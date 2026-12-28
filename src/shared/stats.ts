/**
 * 100% local offline Worship & Learning Activity Tracker.
 *
 * Stores daily Mushaf pages read, Adhkar completed, Tasbih counts, and Lesson
 * listening minutes on-device only — powers the 28-day heatmap & personal
 * progress dashboard across both Desktop and Android.
 */
import { toArabicDigits } from './numerals.js'
import { WIRD_ITEMS } from './wird.js'
import { dateKey } from './wird.js'
import { QCF_PAGE_COUNT } from './qcf4.js'
import { cityDayKey, cityWallDate } from './prayer.js'

export const ACTIVITY_STORE_KEY = 'sabil.activity.v1'

export interface DailyActivity {
  pages: number[]
  adhkarDone: number
  tasbih: number
  listenSeconds: number
}

export interface ActivityStore {
  version: 1
  dailyPageGoal: number
  days: Record<string, DailyActivity>
}

export function emptyActivityStore(): ActivityStore {
  return { version: 1, dailyPageGoal: 4, days: {} }
}

export function normalizeActivityStore(raw: unknown): ActivityStore {
  if (!raw || typeof raw !== 'object') return emptyActivityStore()
  const obj = raw as Partial<ActivityStore>
  const goal =
    typeof obj.dailyPageGoal === 'number' && Number.isFinite(obj.dailyPageGoal)
      ? Math.max(1, Math.min(40, Math.round(obj.dailyPageGoal)))
      : 4
  const days: Record<string, DailyActivity> = {}
  if (obj.days && typeof obj.days === 'object') {
    for (const [k, v] of Object.entries(obj.days)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !v || typeof v !== 'object') continue
      const entry = v as Partial<DailyActivity>
      const pages = Array.isArray(entry.pages)
        ? [...new Set(entry.pages.filter((p): p is number => typeof p === 'number' && p >= 1 && p <= QCF_PAGE_COUNT))]
        : []
      days[k] = {
        pages,
        adhkarDone: typeof entry.adhkarDone === 'number' && entry.adhkarDone > 0 ? Math.round(entry.adhkarDone) : 0,
        tasbih: typeof entry.tasbih === 'number' && entry.tasbih > 0 ? Math.round(entry.tasbih) : 0,
        listenSeconds:
          typeof entry.listenSeconds === 'number' && entry.listenSeconds > 0 ? Math.round(entry.listenSeconds) : 0
      }
    }
  }
  return { version: 1, dailyPageGoal: goal, days }
}

export function loadActivityStore(): ActivityStore {
  try {
    const raw = window.localStorage.getItem(ACTIVITY_STORE_KEY)
    if (!raw) return emptyActivityStore()
    return normalizeActivityStore(JSON.parse(raw))
  } catch {
    return emptyActivityStore()
  }
}

export function saveActivityStore(store: ActivityStore): void {
  try {
    // Prune older than 365 days to keep localStorage lean
    const keys = Object.keys(store.days).sort()
    const pruned: Record<string, DailyActivity> = {}
    for (const k of keys.slice(-365)) pruned[k] = store.days[k]
    window.localStorage.setItem(ACTIVITY_STORE_KEY, JSON.stringify({ ...store, days: pruned }))
  } catch {
    // ignore storage quota edge cases
  }
}

function getDay(store: ActivityStore, day: string): DailyActivity {
  return store.days[day] ?? { pages: [], adhkarDone: 0, tasbih: 0, listenSeconds: 0 }
}

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/

/**
 * يوم الكتابة بيتحسب عند المتصل بساعة المدينة، وبيتمرّر هنا صريح.
 *
 * مفيش قيمة افتراضية بقصد: أي default هنا معناه `dateKey()`، و`dateKey()` من غير
 * توقيت معناها يوم الجهاز — وده اللي كان بيكتب تسبيحة أو صفحة بعد نص ليل المدينة
 * على اليوم اللي فات، والرقم يختفي ويرجع لما القراءة تتحسب بساعة المدينة.
 * المدخل الغلط بيرمي بدل ما يكتب في يوم غلط في صمت.
 */
function requireDay(day: string): string {
  if (typeof day !== 'string' || !DAY_KEY.test(day)) {
    throw new Error(`stats: يوم غير صالح (${String(day)}) — لازم YYYY-MM-DD محسوب بـ dateKey(الآن، توقيت المدينة)`)
  }
  return day
}

export function recordPageReadData(store: ActivityStore, page: number, day: string): ActivityStore {
  if (page < 1 || page > QCF_PAGE_COUNT) return store
  const key = requireDay(day)
  const cur = getDay(store, key)
  if (cur.pages.includes(page)) return store
  return {
    ...store,
    days: { ...store.days, [key]: { ...cur, pages: [...cur.pages, page].sort((a, b) => a - b) } }
  }
}

export function recordAdhkarTickData(store: ActivityStore, delta: number, day: string): ActivityStore {
  const key = requireDay(day)
  const cur = getDay(store, key)
  return {
    ...store,
    days: { ...store.days, [key]: { ...cur, adhkarDone: Math.max(0, cur.adhkarDone + delta) } }
  }
}

export function recordTasbihTickData(store: ActivityStore, delta: number, day: string): ActivityStore {
  const key = requireDay(day)
  const cur = getDay(store, key)
  return {
    ...store,
    days: { ...store.days, [key]: { ...cur, tasbih: Math.max(0, cur.tasbih + delta) } }
  }
}

export function recordListenSecondsData(store: ActivityStore, seconds: number, day: string): ActivityStore {
  if (!Number.isFinite(seconds) || seconds <= 0) return store
  const key = requireDay(day)
  const cur = getDay(store, key)
  return {
    ...store,
    days: { ...store.days, [key]: { ...cur, listenSeconds: cur.listenSeconds + Math.round(seconds) } }
  }
}

export function recordPageRead(day: string, page: number): ActivityStore {
  const next = recordPageReadData(loadActivityStore(), page, day)
  saveActivityStore(next)
  return next
}

export function recordAdhkarCompleted(day: string): void {
  const next = recordAdhkarTickData(loadActivityStore(), 1, day)
  saveActivityStore(next)
}

export function recordTasbihTick(day: string): void {
  const next = recordTasbihTickData(loadActivityStore(), 1, day)
  saveActivityStore(next)
}

export function recordListenSeconds(day: string, seconds: number): void {
  const next = recordListenSecondsData(loadActivityStore(), seconds, day)
  saveActivityStore(next)
}

export function setDailyPageGoal(goal: number): ActivityStore {
  const cur = loadActivityStore()
  const next: ActivityStore = { ...cur, dailyPageGoal: Math.max(1, Math.min(40, Math.round(goal))) }
  saveActivityStore(next)
  return next
}

export interface HeatmapCell {
  dateKey: string
  dayNum: string
  level: 0 | 1 | 2 | 3 | 4
  pages: number
  adhkar: number
  tasbih: number
  listenMin: number
  wirdDone: number
}

export interface WorshipSummary {
  pagesToday: number
  dailyPageGoal: number
  pagesWeek: number
  pagesTotal: number
  tasbihTotal: number
  adhkarTotal: number
  listenMinutesTotal: number
  activeDays28: number
  heatmap: HeatmapCell[]
}

export function computeWorshipSummary(
  store: ActivityStore,
  wirdDays: Record<string, string[]> = {},
  timeZone: string | undefined,
  now: Date = new Date()
): WorshipSummary {
  // «النهارده» وكل خانة في الخريطة بيتحسبوا بيوم المدينة، زي الكتابة بالظبط.
  // قبل كده كانوا بيوم الجهاز، فالسجل والأذكار كانوا بيقلبوا على نص ليل المدينة
  // والخريطة و«صفحات النهارده» بيقلبوا على نص ليل الجهاز — رقمين مختلفين لنفس اليوم.
  const todayKey = dateKey(now, timeZone)
  const today = store.days[todayKey]
  const pagesToday = today?.pages.length ?? 0

  let pagesTotal = 0
  let tasbihTotal = 0
  let adhkarTotal = 0
  let listenSecTotal = 0
  for (const d of Object.values(store.days)) {
    pagesTotal += d.pages.length
    tasbihTotal += d.tasbih
    adhkarTotal += d.adhkarDone
    listenSecTotal += d.listenSeconds
  }

  let pagesWeek = 0
  let activeDays28 = 0
  const heatmap: HeatmapCell[] = []

  // نافذة ٢٨ يوم على تقويم المدينة: نبني الأيام من ساعة المدينة مرة واحدة، وبعدها
  // مفتاح كل يوم من مكوّناته المحلية. ما ينفعش نمرّر التوقيت تاني لـ dateKey هنا،
  // لأن cityWallDate بيزحّ الساعة تاني فالنتيجة تطلع يوم تالت.
  const wall = cityWallDate(now, timeZone)
  for (let offset = 27; offset >= 0; offset--) {
    const dt = new Date(wall.getFullYear(), wall.getMonth(), wall.getDate() - offset)
    const key = cityDayKey(dt)
    const entry = store.days[key]
    const pages = entry?.pages.length ?? 0
    const adhkar = entry?.adhkarDone ?? 0
    const tasbih = entry?.tasbih ?? 0
    const listenMin = Math.floor((entry?.listenSeconds ?? 0) / 60)
    const wirdDone = wirdDays[key]?.length ?? 0

    if (offset < 7) pagesWeek += pages

    // Score 0..4 combining Quran pages, Wird, Adhkar, Tasbih, and Listening
    let points = 0
    if (pages >= store.dailyPageGoal) points += 2
    else if (pages > 0) points += 1
    // عدد عناصر الورد مصدره `WIRD_ITEMS`، مش رقم ٣ مكتوب هنا.
    if (wirdDone >= WIRD_ITEMS.length) points += 2
    else if (wirdDone > 0) points += 1
    if (adhkar >= 3 || tasbih >= 33) points += 1
    if (listenMin >= 5) points += 1

    const level = Math.min(4, points) as 0 | 1 | 2 | 3 | 4
    if (level > 0) activeDays28 += 1

    heatmap.push({
      dateKey: key,
      dayNum: toArabicDigits(dt.getDate()),
      level,
      pages,
      adhkar,
      tasbih,
      listenMin,
      wirdDone
    })
  }

  return {
    pagesToday,
    dailyPageGoal: store.dailyPageGoal,
    pagesWeek,
    pagesTotal,
    tasbihTotal,
    adhkarTotal,
    listenMinutesTotal: Math.floor(listenSecTotal / 60),
    activeDays28,
    heatmap
  }
}
