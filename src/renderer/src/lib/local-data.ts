/**
 * اللي التطبيق بيحفظه في الواجهة نفسها (localStorage) مش في ملفات.
 *
 * النسخة الاحتياطية وإعادة الضبط لازم يغطّوا ده كمان، وإلا المستخدم يفتكر إنه
 * حفظ نسخة كاملة وهو لسه ضايع منه سجل العبادة والورد.
 *
 * فوائد الدروس بتتحفظ في نفس الـlocalStorage بمفتاح من shared، فبناخده من هناك
 * بدل ما نكتبه تاني — لو اتغيّر في مكانه، القايمة دي بتتغيّر معاه.
 */
import { LESSON_NOTES_KEY } from '../../../shared/lesson-notes'

export const LOCAL_DATA_KEYS = {
  worship: 'sabil.worship.v1',
  activity: 'sabil.activity.v1',
  adhkar: 'sabil.adhkar.log.v1',
  tasbih: 'sabil.tasbih.v1',
  lessonNotes: LESSON_NOTES_KEY,
  radioFavs: 'sabil.radio.favs.v1',
  volume: 'sabil.volume',
  paper: 'sabil.mushaf.paper.v1',
  fullMode: 'sabil.mushaf.full.v1',
  fontScale: 'sabil.mushaf.font-scale.v1',
  tashkeel: 'sabil.mushaf.tashkeel.v1',
  spread: 'sabil.mushaf.spread.v1'
} as const

export type LocalDataKey = (typeof LOCAL_DATA_KEYS)[keyof typeof LOCAL_DATA_KEYS]

/**
 * إعدادات الشكل اللي «إرجاع الإعدادات» بيرجّعها لأول مرة.
 *
 * دي مش سجل ولا علامات: مفيش صلاة ولا ورد ولا فايدة بتتمسح هنا. بس حجم خط
 * المصحف والتشكيل ووضع الصفحتين ولون الورقة كانوا بيفلتوا من الإرجاع، فالمستخدم
 * يرجّع الإعدادات والخط يفضل مكبّر زي ما هو.
 */
export const DISPLAY_KEYS = [
  LOCAL_DATA_KEYS.paper,
  LOCAL_DATA_KEYS.fullMode,
  LOCAL_DATA_KEYS.fontScale,
  LOCAL_DATA_KEYS.tashkeel,
  LOCAL_DATA_KEYS.spread
] as const

/** يرجّع إعدادات الشكل بس لأول مرة، ويسيب السجل والعلامات والفوائد في حالهم. */
export function clearDisplayPrefs(): void {
  for (const key of DISPLAY_KEYS) {
    try {
      window.localStorage.removeItem(key)
    } catch {
      // ignore
    }
  }
}

/** يقرا كل مفاتيح البيانات من الـlocalStorage زي ما هي (نص JSON). */
export function collectLocalData(): Record<string, string> {
  const out: Record<string, string> = {}
  for (const key of Object.values(LOCAL_DATA_KEYS)) {
    try {
      const value = window.localStorage.getItem(key)
      if (value !== null) out[key] = value
    } catch {
      // ignore
    }
  }
  return out
}

/** يرجّع البيانات المحفوظة في النسخة الاحتياطية لمكانها. */
export function applyLocalData(data: Record<string, unknown> | null | undefined): void {
  if (!data || typeof data !== 'object') return
  for (const [key, value] of Object.entries(data)) {
    if (!(Object.values(LOCAL_DATA_KEYS) as string[]).includes(key)) continue
    try {
      window.localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value))
    } catch {
      // ignore
    }
  }
}

/** يمسح كل بيانات المستخدم المحفوظة في الواجهة. */
export function clearLocalData(): void {
  for (const key of Object.values(LOCAL_DATA_KEYS)) {
    try {
      window.localStorage.removeItem(key)
    } catch {
      // ignore
    }
  }
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export interface LocalInventory {
  /** أيام فيها صلاة أو سنة أو صيام مسجّل. */
  worshipDays: number
  /** أيام فيها صفحات مصحف أو أذكار أو تسبيح أو سماع. */
  activityDays: number
  adhkarDays: number
  tasbihTotal: number
  prayerMarks: number
  /** فوائد الدروس اللي كتبها بنفسه. */
  lessonNotes: number
}

export function localInventory(): LocalInventory {
  const worship = readJson<{ days?: Record<string, { fard?: Record<string, string>; sunnah?: unknown[]; fasted?: boolean }> }>(
    LOCAL_DATA_KEYS.worship,
    {}
  )
  const activity = readJson<{
    days?: Record<string, { pages?: unknown[]; adhkarDone?: number; tasbih?: number; listenSeconds?: number }>
  }>(LOCAL_DATA_KEYS.activity, {})
  const adhkar = readJson<{ day?: string; counts?: Record<string, number> }>(LOCAL_DATA_KEYS.adhkar, {})
  const tasbih = readJson<{ totalToday?: number; counts?: Record<string, number> }>(LOCAL_DATA_KEYS.tasbih, {})

  let worshipDays = 0
  let prayerMarks = 0
  for (const day of Object.values(worship.days ?? {})) {
    const statuses = Object.values(day?.fard ?? {}).filter((status) => status && status !== 'none')
    prayerMarks += statuses.length
    if (statuses.length > 0 || (day?.sunnah?.length ?? 0) > 0 || day?.fasted) worshipDays++
  }

  let activityDays = 0
  for (const day of Object.values(activity.days ?? {})) {
    const touched =
      (day?.pages?.length ?? 0) > 0 || (day?.adhkarDone ?? 0) > 0 || (day?.tasbih ?? 0) > 0 || (day?.listenSeconds ?? 0) > 0
    if (touched) activityDays++
  }

  const tasbihTotal = Object.values(tasbih.counts ?? {}).reduce((sum, value) => sum + (Number(value) || 0), 0)
  const notes = readJson<unknown>(LOCAL_DATA_KEYS.lessonNotes, [])

  return {
    worshipDays,
    activityDays,
    adhkarDays: Object.keys(adhkar.counts ?? {}).length > 0 ? 1 : 0,
    tasbihTotal: tasbihTotal || (Number(tasbih.totalToday) || 0),
    prayerMarks,
    lessonNotes: Array.isArray(notes) ? notes.length : 0
  }
}
