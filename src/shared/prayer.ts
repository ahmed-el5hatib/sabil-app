/**
 * 100% offline astronomical Prayer Times engine (zero GPS, zero network, zero dependencies).
 *
 * Uses Jean Meeus solar coordinates (declination + equation of time) and standard Islamic
 * calculation conventions (Egyptian General Authority of Survey, Umm al-Qura, MWL, Karachi).
 */
import { countPhrase, HOUR_FORMS, MINUTE_FORMS, toArabicDigits } from './numerals.js'
import type { CustomLocation, PrayerOffsets, Settings } from './types.js'

export type PrayerMethodId = 'egypt' | 'makkah' | 'mwl' | 'karachi'
export type PrayerMadhhab = 'shafi' | 'hanafi'
export type PrayerKey = 'fajr' | 'sunrise' | 'dhuhr' | 'asr' | 'maghrib' | 'isha'
export type FardKey = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha'

export interface PrayerCity {
  id: string
  name: string
  country: string
  lat: number
  lng: number
  method: PrayerMethodId
  /** المنطقة الزمنية بتاعة المدينة نفسها، عشان التوقيت يتبع المدينة مش توقيت الجهاز. */
  timeZone?: string
}

export const PRAYER_METHODS: Record<
  PrayerMethodId,
  { name: string; fajrAngle: number; ishaAngle?: number; ishaOffsetMin?: number }
> = {
  egypt: { name: 'الهيئة المصرية العامة للمساحة', fajrAngle: 19.5, ishaAngle: 17.5 },
  makkah: { name: 'أم القرى', fajrAngle: 18.5, ishaOffsetMin: 90 },
  mwl: { name: 'رابطة العالم الإسلامي', fajrAngle: 18, ishaAngle: 17 },
  karachi: { name: 'جامعة العلوم الإسلامية بكراتشي', fajrAngle: 18, ishaAngle: 18 }
}

export const PRAYER_CITIES: PrayerCity[] = [
  { id: 'cairo', name: 'القاهرة', country: 'مصر', lat: 30.0444, lng: 31.2357, method: 'egypt', timeZone: 'Africa/Cairo' },
  { id: 'alexandria', name: 'الإسكندرية', country: 'مصر', lat: 31.2001, lng: 29.9187, method: 'egypt', timeZone: 'Africa/Cairo' },
  { id: 'giza', name: 'الجيزة', country: 'مصر', lat: 30.0131, lng: 31.2089, method: 'egypt', timeZone: 'Africa/Cairo' },
  { id: 'mansoura', name: 'المنصورة', country: 'مصر', lat: 31.0409, lng: 31.3785, method: 'egypt', timeZone: 'Africa/Cairo' },
  { id: 'tanta', name: 'طنطا', country: 'مصر', lat: 30.7865, lng: 31.0004, method: 'egypt', timeZone: 'Africa/Cairo' },
  { id: 'zagazig', name: 'الزقازيق', country: 'مصر', lat: 30.5877, lng: 31.502, method: 'egypt', timeZone: 'Africa/Cairo' },
  { id: 'assiut', name: 'أسيوط', country: 'مصر', lat: 27.1809, lng: 31.1837, method: 'egypt', timeZone: 'Africa/Cairo' },
  { id: 'aswan', name: 'أسوان', country: 'مصر', lat: 24.0889, lng: 32.8998, method: 'egypt', timeZone: 'Africa/Cairo' },
  { id: 'makkah', name: 'مكة المكرمة', country: 'السعودية', lat: 21.4225, lng: 39.8262, method: 'makkah', timeZone: 'Asia/Riyadh' },
  { id: 'madinah', name: 'المدينة المنورة', country: 'السعودية', lat: 24.4672, lng: 39.6112, method: 'makkah', timeZone: 'Asia/Riyadh' },
  { id: 'riyadh', name: 'الرياض', country: 'السعودية', lat: 24.7136, lng: 46.6753, method: 'makkah', timeZone: 'Asia/Riyadh' },
  { id: 'jeddah', name: 'جدة', country: 'السعودية', lat: 21.5433, lng: 39.1728, method: 'makkah', timeZone: 'Asia/Riyadh' },
  { id: 'dammam', name: 'الدمام', country: 'السعودية', lat: 26.4207, lng: 50.0888, method: 'makkah', timeZone: 'Asia/Riyadh' },
  { id: 'quds', name: 'القدس', country: 'فلسطين', lat: 31.7683, lng: 35.2137, method: 'egypt', timeZone: 'Asia/Jerusalem' },
  { id: 'gaza', name: 'غزة', country: 'فلسطين', lat: 31.5017, lng: 34.4668, method: 'egypt', timeZone: 'Asia/Gaza' },
  { id: 'amman', name: 'عمّان', country: 'الأردن', lat: 31.9454, lng: 35.9284, method: 'egypt', timeZone: 'Asia/Amman' },
  { id: 'damascus', name: 'دمشق', country: 'سوريا', lat: 33.5138, lng: 36.2765, method: 'egypt', timeZone: 'Asia/Damascus' },
  { id: 'beirut', name: 'بيروت', country: 'لبنان', lat: 33.8938, lng: 35.5018, method: 'egypt', timeZone: 'Asia/Beirut' },
  { id: 'baghdad', name: 'بغداد', country: 'العراق', lat: 33.3152, lng: 44.3661, method: 'mwl', timeZone: 'Asia/Baghdad' },
  { id: 'kuwait', name: 'الكويت', country: 'الكويت', lat: 29.3759, lng: 47.9774, method: 'makkah', timeZone: 'Asia/Kuwait' },
  { id: 'doha', name: 'الدوحة', country: 'قطر', lat: 25.2854, lng: 51.531, method: 'makkah', timeZone: 'Asia/Qatar' },
  { id: 'dubai', name: 'دبي', country: 'الإمارات', lat: 25.2048, lng: 55.2708, method: 'makkah', timeZone: 'Asia/Dubai' },
  { id: 'abudhabi', name: 'أبوظبي', country: 'الإمارات', lat: 24.4539, lng: 54.3773, method: 'makkah', timeZone: 'Asia/Dubai' },
  { id: 'manama', name: 'المنامة', country: 'البحرين', lat: 26.2285, lng: 50.586, method: 'makkah', timeZone: 'Asia/Bahrain' },
  { id: 'muscat', name: 'مسقط', country: 'عُمان', lat: 23.588, lng: 58.3829, method: 'makkah', timeZone: 'Asia/Muscat' },
  { id: 'sanaa', name: 'صنعاء', country: 'اليمن', lat: 15.3694, lng: 44.191, method: 'makkah', timeZone: 'Asia/Aden' },
  { id: 'khartoum', name: 'الخرطوم', country: 'السودان', lat: 15.5007, lng: 32.5599, method: 'egypt', timeZone: 'Africa/Khartoum' },
  { id: 'tripoli', name: 'طرابلس', country: 'ليبيا', lat: 32.8872, lng: 13.1913, method: 'egypt', timeZone: 'Africa/Tripoli' },
  { id: 'tunis', name: 'تونس', country: 'تونس', lat: 36.8065, lng: 10.1815, method: 'mwl', timeZone: 'Africa/Tunis' },
  { id: 'algiers', name: 'الجزائر', country: 'الجزائر', lat: 36.7538, lng: 3.0588, method: 'mwl', timeZone: 'Africa/Algiers' },
  { id: 'rabat', name: 'الرباط', country: 'المغرب', lat: 34.0209, lng: -6.8416, method: 'mwl', timeZone: 'Africa/Casablanca' },
  { id: 'casablanca', name: 'الدار البيضاء', country: 'المغرب', lat: 33.5731, lng: -7.5898, method: 'mwl', timeZone: 'Africa/Casablanca' },
  { id: 'istanbul', name: 'إسطنبول', country: 'تركيا', lat: 41.0082, lng: 28.9784, method: 'mwl', timeZone: 'Europe/Istanbul' },
  { id: 'london', name: 'لندن', country: 'بريطانيا', lat: 51.5072, lng: -0.1276, method: 'mwl', timeZone: 'Europe/London' },
  { id: 'paris', name: 'باريس', country: 'فرنسا', lat: 48.8566, lng: 2.3522, method: 'mwl', timeZone: 'Europe/Paris' },
  { id: 'newyork', name: 'نيويورك', country: 'أمريكا', lat: 40.7128, lng: -74.006, method: 'mwl', timeZone: 'America/New_York' }
]

export function findPrayerCity(id: string | null | undefined): PrayerCity {
  return PRAYER_CITIES.find((c) => c.id === id) ?? PRAYER_CITIES[0]
}

/**
 * هل المعرّف ده مدينة من القايمة؟
 *
 * بنستخدمها وقت الحفظ مش وقت الحساب: القيمة المحفوظة لازم تطابق المدينة اللي
 * بتتحسب فعلًا، وإلا الإعدادات بتقول حاجة والتطبيق بيحسب حاجة تانية (القاهرة)
 * من غير ما حد يعرف.
 */
export function isKnownPrayerCityId(id: unknown): id is string {
  return typeof id === 'string' && PRAYER_CITIES.some((city) => city.id === id)
}

/** Infer the regional Islamic calculation method for any GPS lat/lng coordinate. */
export function inferMethodForLocation(lat: number, lng: number): PrayerMethodId {
  // Arabian Peninsula & Gulf (Saudi, UAE, Qatar, Kuwait, Bahrain, Oman, Yemen)
  if (lat >= 12 && lat <= 32.5 && lng >= 34.5 && lng <= 60) {
    // Egypt & Levant west of 36.2°E & north of 22°N -> Egypt Survey
    if (lng < 36.2 && lat >= 22) return 'egypt'
    return 'makkah'
  }
  // Egypt, Sudan, Libya, Levant
  if (lat >= 8 && lat <= 37.5 && lng >= 9 && lng <= 39.5) return 'egypt'
  // Pakistan, India, Bangladesh, Afghanistan
  if (lat >= 6 && lat <= 37 && lng >= 60.5 && lng <= 93) return 'karachi'
  return 'mwl'
}

/** Great-circle Haversine distance in km between two WGS84 points. */
export function distanceBetweenKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const r1 = lat1 * DEG
  const r2 = lat2 * DEG
  const dLat = (lat2 - lat1) * DEG
  const dLng = (lng2 - lng1) * DEG
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(r1) * Math.cos(r2) * Math.sin(dLng / 2) * Math.sin(dLng / 2)
  return Math.round(6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)))
}

/** Resolve the active PrayerCity (either device GPS/custom coordinates or preset city). */
export function resolveEffectiveLocation(
  settings?: Pick<Settings, 'prayerCityId' | 'prayerUseGps' | 'prayerCustomLocation'> | null
): PrayerCity & { isGps: boolean } {
  const custom: CustomLocation | null | undefined = settings?.prayerCustomLocation
  if (settings?.prayerUseGps && custom && Number.isFinite(custom.lat) && Number.isFinite(custom.lng)) {
    return {
      id: 'gps',
      name: custom.label || 'موقعك الحالي',
      country: 'GPS',
      lat: custom.lat,
      lng: custom.lng,
      method: inferMethodForLocation(custom.lat, custom.lng),
      isGps: true
    }
  }
  return { ...findPrayerCity(settings?.prayerCityId), isGps: false }
}

const DEG = Math.PI / 180
const RAD = 180 / Math.PI

function julianDay(year: number, month: number, day: number): number {
  let y = year
  let m = month
  if (m <= 2) {
    y -= 1
    m += 12
  }
  const a = Math.floor(y / 100)
  const b = 2 - a + Math.floor(a / 4)
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + day + b - 1524.5
}

function fixAngle(a: number): number {
  let out = a % 360
  if (out < 0) out += 360
  return out
}

function solarPosition(jd: number): { decl: number; eqTimeHours: number } {
  const d = jd - 2451545.0
  const g = fixAngle(357.529 + 0.98560028 * d)
  const q = fixAngle(280.459 + 0.98564736 * d)
  const l = fixAngle(q + 1.915 * Math.sin(g * DEG) + 0.02 * Math.sin(2 * g * DEG))
  const e = 23.439 - 0.00000036 * d
  const ra = (Math.atan2(Math.cos(e * DEG) * Math.sin(l * DEG), Math.cos(l * DEG)) * RAD) / 15
  const eqTimeHours = q / 15 - (ra < 0 ? ra + 24 : ra % 24)
  // Wrap equation of time cleanly around [-0.5, +0.5] hours
  let eqt = eqTimeHours
  if (eqt > 12) eqt -= 24
  if (eqt < -12) eqt += 24
  const decl = Math.asin(Math.sin(e * DEG) * Math.sin(l * DEG)) * RAD
  return { decl, eqTimeHours: eqt }
}

function hourAngleForElevation(lat: number, decl: number, elevationDeg: number): number | null {
  const num = Math.sin(elevationDeg * DEG) - Math.sin(lat * DEG) * Math.sin(decl * DEG)
  const den = Math.cos(lat * DEG) * Math.cos(decl * DEG)
  const cosH = num / den
  if (cosH < -1 || cosH > 1) return null
  return (Math.acos(cosH) * RAD) / 15
}

export interface PrayerSchedule {
  city: PrayerCity
  method: PrayerMethodId
  /** Minutes from local midnight (0..1439) */
  fajr: number
  sunrise: number
  dhuhr: number
  asr: number
  maghrib: number
  isha: number
}

function normMin(hours: number): number {
  const total = Math.round(hours * 60)
  return ((total % 1440) + 1440) % 1440
}

/**
 * فرق توقيت المدينة عن UTC في اللحظة دي، بالساعات، ومعاه التوقيت الصيفي.
 *
 * اللي بيختار القاهرة لازم يشوف توقيت القاهرة: لابتوب على UTC، أو مسافر، أو
 * جهاز بإعداد غلط — كلهم كانوا بياخدوا توقيت الجهاز فتطلع الصلوات غلط بساعات.
 */
export function cityOffsetHours(timeZone: string | undefined, date: Date): number {
  if (!timeZone) return -date.getTimezoneOffset() / 60
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    }).formatToParts(date)
    const part = (type: string): number => Number(parts.find((entry) => entry.type === type)?.value ?? 0)
    const asUtc = Date.UTC(part('year'), part('month') - 1, part('day'), part('hour') % 24, part('minute'), part('second'))
    const diffMinutes = (asUtc - date.getTime()) / 60000
    return Math.round(diffMinutes / 15) / 4
  } catch {
    return -date.getTimezoneOffset() / 60
  }
}

/**
 * Compute daily prayer times for a city's own calendar day and timezone
 * (an explicit `tzOffsetHours` still wins, for tests and offsets).
 */
export function computePrayerTimes(
  date: Date,
  city: PrayerCity,
  options?: {
    method?: PrayerMethodId | 'auto'
    madhhab?: PrayerMadhhab
    tzOffsetHours?: number
    offsets?: PrayerOffsets
  }
): PrayerSchedule {
  const methodId: PrayerMethodId =
    options?.method && options.method !== 'auto' ? options.method : city.method
  const method = PRAYER_METHODS[methodId] ?? PRAYER_METHODS.egypt
  const madhhab: PrayerMadhhab = options?.madhhab ?? 'shafi'
  const tz =
    typeof options?.tzOffsetHours === 'number' ? options.tzOffsetHours : cityOffsetHours(city.timeZone, date)
  const off = options?.offsets ?? {}

  const jd = julianDay(date.getFullYear(), date.getMonth() + 1, date.getDate()) - city.lng / (15 * 24)
  const { decl, eqTimeHours } = solarPosition(jd + 0.5)

  const solarNoon = 12 + tz - city.lng / 15 - eqTimeHours
  const sunriseHa = hourAngleForElevation(city.lat, decl, -0.8333) ?? 6
  const fajrHa = hourAngleForElevation(city.lat, decl, -method.fajrAngle) ?? sunriseHa + 1.25

  const shadowFactor = madhhab === 'hanafi' ? 2 : 1
  const asrElev = Math.atan(1 / (shadowFactor + Math.tan(Math.abs(city.lat - decl) * DEG))) * RAD
  const asrHa = hourAngleForElevation(city.lat, decl, asrElev) ?? 3.5

  const dhuhrH = solarNoon + 1 / 60 // 1 min safety past zenith
  const sunriseH = solarNoon - sunriseHa
  const maghribH = solarNoon + sunriseHa
  const fajrH = solarNoon - fajrHa
  const asrH = solarNoon + asrHa

  let ishaH: number
  if (typeof method.ishaOffsetMin === 'number') {
    ishaH = maghribH + method.ishaOffsetMin / 60
  } else {
    const ishaHa = hourAngleForElevation(city.lat, decl, -(method.ishaAngle ?? 17.5)) ?? sunriseHa + 1.3
    ishaH = solarNoon + ishaHa
  }

  return {
    city,
    method: methodId,
    fajr: normMin(fajrH + (off.fajr ?? 0) / 60),
    sunrise: normMin(sunriseH + (off.sunrise ?? 0) / 60),
    dhuhr: normMin(dhuhrH + (off.dhuhr ?? 0) / 60),
    asr: normMin(asrH + (off.asr ?? 0) / 60),
    maghrib: normMin(maghribH + (off.maghrib ?? 0) / 60),
    isha: normMin(ishaH + (off.isha ?? 0) / 60)
  }
}

/** Single-entry schedule helper respecting GPS/custom location, method, madhhab, and minute offsets. */
export function computePrayerScheduleForDate(
  date: Date,
  settings?: Pick<
    Settings,
    'prayerCityId' | 'prayerUseGps' | 'prayerCustomLocation' | 'prayerMethod' | 'prayerMadhhab' | 'prayerOffsets'
  > | null
): PrayerSchedule & { isGps: boolean } {
  const loc = resolveEffectiveLocation(settings)
  const sched = computePrayerTimes(date, loc, {
    method: settings?.prayerMethod ?? 'auto',
    madhhab: settings?.prayerMadhhab ?? 'shafi',
    offsets: settings?.prayerOffsets
  })
  return { ...sched, isGps: loc.isGps }
}

export function formatPrayerClock(minutesFromMidnight: number): string {
  const m = ((Math.round(minutesFromMidnight) % 1440) + 1440) % 1440
  const h24 = Math.floor(m / 60)
  const min = m % 60
  const period = h24 < 12 ? 'ص' : 'م'
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12
  return `${toArabicDigits(h12)}:${toArabicDigits(String(min).padStart(2, '0'))} ${period}`
}

export interface NextPrayerInfo {
  key: 'fajr' | 'sunrise' | 'dhuhr' | 'asr' | 'maghrib' | 'isha'
  name: string
  timeLabel: string
  remainingMinutes: number
  remainingLabel: string
}

const PRAYER_NAMES: Array<{ key: NextPrayerInfo['key']; name: string }> = [
  { key: 'fajr', name: 'الفجر' },
  { key: 'sunrise', name: 'الشروق' },
  { key: 'dhuhr', name: 'الظهر' },
  { key: 'asr', name: 'العصر' },
  { key: 'maghrib', name: 'المغرب' },
  { key: 'isha', name: 'العشاء' }
]

export function prayerRows(schedule: PrayerSchedule): Array<{ key: NextPrayerInfo['key']; name: string; minutes: number; timeLabel: string }> {
  return PRAYER_NAMES.map((entry) => ({
    key: entry.key,
    name: entry.name,
    minutes: schedule[entry.key],
    timeLabel: formatPrayerClock(schedule[entry.key])
  }))
}

/**
 * The prayer whose time has just passed, while the window for its post-prayer
 * adhkar is still open.
 *
 * The adhkar of «أذكار بعد الصلاة» belong to the minutes right after the
 * salam, not to the whole day, so the app offers them only in that window.
 * Sunrise is not a prayer and is skipped.
 */
/**
 * الدقايق من نص الليل في توقيت المدينة نفسها.
 *
 * جدول الصلاة محسوب بتوقيت المدينة (cityOffsetHours)، فلازم «دلوقتي» يتحسب
 * بنفس التوقيت. من غير كده، لو توقيت الجهاز مختلف عن توقيت المدينة (سفر، أو
 * اختيار مدينة تانية من القايمة)، العدّاد و«الصلاة القادمة» يطلعوا غلط.
 * من غير منطقة زمنية بنرجع لتوقيت الجهاز زي الأول.
 */
export function cityNowMinutes(date: Date, timeZone?: string): number {
  const utcMinutes = date.getUTCHours() * 60 + date.getUTCMinutes()
  const offsetMinutes = Math.round(cityOffsetHours(timeZone, date) * 60)
  return (((utcMinutes + offsetMinutes) % 1440) + 1440) % 1440
}

/**
 * نفس اللحظة، لكن بأرقام ساعة المدينة: getHours/getDay/getDate بترجّع توقيت
 * المدينة مش توقيت الجهاز. مفيدة لأي حاجة بتسأل «إحنا في أنهي يوم؟».
 */
export function cityWallDate(date: Date, timeZone?: string): Date {
  if (!timeZone) return date
  const shiftMinutes = Math.round(cityOffsetHours(timeZone, date) * 60) + date.getTimezoneOffset()
  return new Date(date.getTime() + shiftMinutes * 60000)
}

/**
 * يوم المدينة بصيغة YYYY-MM-DD.
 *
 * كل حاجة بتتسجّل «في يوم كذا» (صلوات، ورد، أذكار، صفحات مصحف، صيام) لازم
 * تستخدم الدالة دي بتوقيت المدينة، مش يوم الجهاز. الفرق بيبان بعد نص الليل:
 * جهاز على UTC ومستخدم في القاهرة بيبقى يومه لسه النهارده والمدينة بكرة.
 */
export function cityDayKey(date: Date, timeZone?: string): string {
  const wall = cityWallDate(date, timeZone)
  return `${wall.getFullYear()}-${String(wall.getMonth() + 1).padStart(2, '0')}-${String(wall.getDate()).padStart(2, '0')}`
}

/**
 * منطقة توقيت المكان الفعّال (GPS أو المدينة المختارة) من الإعدادات.
 * بتقبل إعدادات جزئية، عشان أي شاشة عندها جزء من الإعدادات تقدر تسأل عن اليوم.
 */
export function cityTimeZoneFor(
  settings?: Partial<Pick<Settings, 'prayerCityId' | 'prayerUseGps' | 'prayerCustomLocation'>> | null
): string | undefined {
  return resolveEffectiveLocation(settings as Pick<Settings, 'prayerCityId' | 'prayerUseGps' | 'prayerCustomLocation'> | null).timeZone
}

export function postPrayerWindow(
  now: Date,
  schedule: PrayerSchedule,
  windowMinutes = 180
): { key: NextPrayerInfo['key']; name: string; minutesAgo: number; timeLabel: string } | null {
  const nowMin = cityNowMinutes(now, schedule.city?.timeZone)
  const passed = prayerRows(schedule)
    .filter((row) => row.key !== 'sunrise' && row.minutes <= nowMin)
    .sort((a, b) => b.minutes - a.minutes)
  const last = passed[0]
  if (!last) return null
  const minutesAgo = nowMin - last.minutes
  if (minutesAgo > windowMinutes) return null
  return { key: last.key, name: last.name, minutesAgo, timeLabel: last.timeLabel }
}

export function nextPrayerInfo(now: Date, schedule: PrayerSchedule): NextPrayerInfo {
  const nowMin = cityNowMinutes(now, schedule.city?.timeZone)
  const rows = prayerRows(schedule)
  const upcoming = rows.find((r) => r.minutes > nowMin)
  const target = upcoming ?? rows[0]
  const diffMin = upcoming ? target.minutes - nowMin : 1440 - nowMin + target.minutes
  const hrs = Math.floor(diffMin / 60)
  const mins = diffMin % 60
  let remainingLabel: string
  if (hrs > 0 && mins > 0) {
    remainingLabel = `${toArabicDigits(hrs)} س و${toArabicDigits(mins)} د`
  } else if (hrs > 0) {
    remainingLabel = countPhrase(hrs, HOUR_FORMS)
  } else {
    remainingLabel = countPhrase(Math.max(1, mins), MINUTE_FORMS)
  }
  return {
    key: target.key,
    name: target.name,
    timeLabel: target.timeLabel,
    remainingMinutes: diffMin,
    remainingLabel
  }
}

export interface QiblaInfo {
  /** Clockwise bearing from True North in degrees (0..359). */
  bearingDeg: number
  /** Arabic compass quadrant label (e.g. 'جنوب شرق'). */
  directionLabel: string
  /** Great-circle distance to the Kaaba in km. */
  distanceKm: number
}

const KAABA_LAT = 21.4225
const KAABA_LNG = 39.8262

/** Compute exact Qibla bearing & distance from any city (100% offline spherical trigonometry). */
export function computeQibla(city: PrayerCity): QiblaInfo {
  const lat1 = city.lat * DEG
  const lng1 = city.lng * DEG
  const lat2 = KAABA_LAT * DEG
  const lng2 = KAABA_LNG * DEG
  const dLng = lng2 - lng1

  const y = Math.sin(dLng)
  const x = Math.cos(lat1) * Math.tan(lat2) - Math.sin(lat1) * Math.cos(dLng)
  let bearing = Math.atan2(y, x) * RAD
  bearing = ((bearing % 360) + 360) % 360
  const bearingDeg = Math.round(bearing) % 360

  // Haversine great-circle distance to Makkah (km)
  const dLat = lat2 - lat1
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2)
  const distanceKm = Math.round(6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)))

  const sectors = ['شمال', 'شمال شرق', 'شرق', 'جنوب شرق', 'جنوب', 'جنوب غرب', 'غرب', 'شمال غرب']
  const directionLabel = sectors[Math.round(bearing / 45) % 8] ?? 'جنوب شرق'

  return { bearingDeg, directionLabel, distanceKm }
}

export interface NightThirds {
  midnightMinutes: number
  midnightLabel: string
  lastThirdMinutes: number
  lastThirdLabel: string
}

/** Exact Islamic midnight & start of the last third of the night (between Maghrib and Fajr). */
export function computeNightThirds(schedule: PrayerSchedule): NightThirds {
  const nightDuration = 1440 - schedule.maghrib + schedule.fajr
  const midnightMinutes = (schedule.maghrib + Math.round(nightDuration / 2)) % 1440
  const lastThirdMinutes = (schedule.maghrib + Math.round((nightDuration * 2) / 3)) % 1440
  return {
    midnightMinutes,
    midnightLabel: formatPrayerClock(midnightMinutes),
    lastThirdMinutes,
    lastThirdLabel: formatPrayerClock(lastThirdMinutes)
  }
}
