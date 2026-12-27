import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toHijriDate } from '../../../shared/hijri'
import {
  computeNightThirds,
  cityTimeZoneFor,
  computePrayerScheduleForDate,
  computeQibla,
  distanceBetweenKm,
  formatPrayerClock,
  nextPrayerInfo,
  postPrayerWindow,
  PRAYER_CITIES,
  prayerRows,
  type FardKey
} from '../../../shared/prayer'
import { loadActivityStore } from '../../../shared/stats'
import PrayerHistory from './PrayerHistory'
import type { Settings } from '../../../shared/types'
import { dateKey, WIRD_ITEMS } from '../../../shared/wird'
import {
  completeQadaData,
  computeActiveIqama,
  computeDailyReport,
  computeFastingSummary,
  computeWeeklyReport,
  detectPendingMissedPrayers,
  emptyDayRecord,
  FARD_PRAYERS,
  loadWorshipStore,
  MUEZZIN_OPTIONS,
  POST_ADHAN_DUA,
  prayerNameAr,
  saveWorshipStore,
  setPrayerStatusData,
  SUNNAH_ITEMS,
  toggleFastingData,
  toggleSunnahData,
  updateAdhanPrefsData,
  type MuezzinId,
  type PrayerAlertMode,
  type PrayerStatus,
  type WorshipStore
} from '../../../shared/worship'
import { playAdhanAudio, stopAdhanAudio, syncDeviceAlarms } from '../lib/adhan-engine'
import { countPhrase, MINUTE_FORMS, PAGE_FORMS, TASBIH_FORMS } from '../../../shared/numerals'
import { count, formatDecimal, percentLabel, toArabicDigits } from '../lib/format'
import { Ltr, Num } from './Num'
import ShareCard, { type ShareCardPayload } from './ShareCard'

interface Props {
  settings: Settings
  onSettings: (patch: Partial<Settings>) => Promise<void> | void
  onOpenMushaf?: () => void
  onOpenAdhkari?: (category?: string) => void
  onOpenWird?: () => void
  initialSubTab?: 'tracker' | 'qibla' | 'report' | 'history' | 'adhan'
  /** توقيت المدينة عشان بطاقة المشاركة تختم بتاريخ المدينة مش تاريخ الجهاز. */
  cityTimeZone?: string
}

type SubTab = 'tracker' | 'qibla' | 'report' | 'history' | 'adhan'

interface NativeBridgeExt {
  requestLocation?: () => void
  startCompass?: () => void
  stopCompass?: () => void
  stopAdhan?: () => void
  isAdhanRinging?: () => boolean
  consumeNativeMarkedPrayers?: () => string
  vibrateShort?: () => void
}

function getNative(): NativeBridgeExt | undefined {
  return (window as unknown as { SabilNative?: NativeBridgeExt }).SabilNative
}

const STATUS_OPTIONS: Array<{ id: PrayerStatus; label: string }> = [
  { id: 'jamaah', label: 'جماعة' },
  { id: 'ontime', label: 'أداء' },
  { id: 'late', label: 'قضاء' },
  { id: 'missed', label: 'فاتتني' }
]

const ALERT_MODES: Array<{ id: PrayerAlertMode; label: string }> = [
  { id: 'adhan', label: 'أذان كامل' },
  { id: 'silent', label: 'صامت' },
  { id: 'off', label: 'إيقاف' }
]

function alertModeLabel(mode: PrayerAlertMode): string {
  if (mode === 'adhan') return '🔔 أذان كامل'
  if (mode === 'silent') return '🔕 صامت'
  return 'التنبيه مقفول'
}

const EOD_TIMES = [
  { value: '21:30', label: '٩:٣٠ م' },
  { value: '22:00', label: '١٠:٠٠ م' },
  { value: '22:30', label: '١٠:٣٠ م' },
  { value: '23:00', label: '١١:٠٠ م' }
]

function shortestAngleDiff(targetDeg: number, currentDeg: number): number {
  let diff = ((targetDeg - currentDeg + 540) % 360) - 180
  if (diff < -180) diff += 360
  return diff
}

export default function Salati({
  settings,
  onSettings,
  onOpenMushaf,
  onOpenAdhkari,
  onOpenWird,
  initialSubTab,
  cityTimeZone
}: Props): React.JSX.Element {
  const [subTab, setSubTab] = useState<SubTab>(initialSubTab ?? 'tracker')
  const [worship, setWorship] = useState<WorshipStore>(() => loadWorshipStore())
  const [now, setNow] = useState(() => new Date())
  const [wirdDays, setWirdDays] = useState<Record<string, string[]>>({})
  const [previewPlaying, setPreviewPlaying] = useState<MuezzinId | null>(null)
  const [locBusy, setLocBusy] = useState(false)
  const [locNote, setLocNote] = useState<string | null>(null)
  const [travelAlertKm, setTravelAlertKm] = useState<number | null>(null)
  const [manualCoordsOpen, setManualCoordsOpen] = useState(false)
  const [latDraft, setLatDraft] = useState(() => String(settings.prayerCustomLocation?.lat ?? ''))
  const [lngDraft, setLngDraft] = useState(() => String(settings.prayerCustomLocation?.lng ?? ''))
  const [labelDraft, setLabelDraft] = useState(() => settings.prayerCustomLocation?.label ?? '')
  const [showPostDua, setShowPostDua] = useState(false)
  const [cardPayload, setCardPayload] = useState<ShareCardPayload | null>(null)
  const [nativeRinging, setNativeRinging] = useState(() => Boolean(getNative()?.isAdhanRinging?.()))

  useEffect(() => {
    const check = (): void => setNativeRinging(Boolean(getNative()?.isAdhanRinging?.()))
    const id = window.setInterval(check, 2000)
    return () => window.clearInterval(id)
  }, [])

  // Live compass heading (0..359 deg from True North) when available on Android or mobile browser
  const [compassHeading, setCompassHeading] = useState<number | null>(null)
  const [compassAccuracy, setCompassAccuracy] = useState<number>(3)
  const alignedHapticFiredRef = useRef(false)

  useEffect(() => {
    if (initialSubTab) setSubTab(initialSubTab)
  }, [initialSubTab])

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 20_000)
    return () => window.clearInterval(id)
  }, [])

  // Merge any prayers marked directly from Android notification action buttons ("تمت الصلاة ✓")
  useEffect(() => {
    try {
      const raw = getNative()?.consumeNativeMarkedPrayers?.()
      if (raw) {
        const items = JSON.parse(raw) as Array<{ dayKey?: string; prayer?: FardKey }>
        if (Array.isArray(items) && items.length > 0) {
          setWorship((prev) => {
            let next = prev
            for (const it of items) {
              if (it.dayKey && it.prayer) {
                next = setPrayerStatusData(next, it.dayKey, it.prayer, 'ontime')
              }
            }
            return saveWorshipStore(next)
          })
        }
      }
    } catch {
      // ignore
    }
  }, [])

  // Load Wird log for unified daily report
  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const log = (await window.sabil.wirdLog()) as { days?: Record<string, string[]> }
        if (alive && log?.days) setWirdDays(log.days)
      } catch {
        // non-blocking
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  // Keep Android / Desktop alarm schedule synced whenever settings or worship prefs change
  useEffect(() => {
    syncDeviceAlarms(settings, worship)
  }, [settings, worship])

  // Cleanup any preview Adhan audio on unmount
  useEffect(() => {
    return () => {
      stopAdhanAudio()
    }
  }, [])

  const applyWorship = useCallback((updater: (prev: WorshipStore) => WorshipStore) => {
    setWorship((prev) => saveWorshipStore(updater(prev)))
  }, [])

  // يوم المدينة مش يوم الجهاز: التسجيل بيتقلب على نص ليل المدينة
  const cityTz = cityTimeZoneFor(settings)
  const todayKey = dateKey(now, cityTz)
  const todayRec = worship.days[todayKey] ?? emptyDayRecord()
  const schedule = useMemo(() => computePrayerScheduleForDate(now, settings), [now, settings])
  const nextPrayer = useMemo(() => nextPrayerInfo(now, schedule), [now, schedule])
  // أذكار ما بعد الصلاة بتظهر في وقتها بس: من بعد الأذان لتلات ساعات
  const postPrayer = useMemo(() => postPrayerWindow(now, schedule), [now, schedule])
  const allRows = useMemo(() => prayerRows(schedule), [schedule])
  const qibla = useMemo(() => computeQibla(schedule.city), [schedule.city])
  const nightThirds = useMemo(() => computeNightThirds(schedule), [schedule])
  // كل صلاة ليها إعداد تنبيه لوحدها. لو الخمسة على نفس الإعداد بنقوله مرة واحدة
  // في رأس القسم، ولو مختلفين بنسيب السطر يبان جنب كل صلاة عشان يبقى واضح
  // أنهي واحدة على إيه. السطر المتكرر على الخمسة كان ضوضاء من غير معلومة.
  const alertModes = useMemo(
    () => FARD_PRAYERS.map((prayer) => worship.prefs.perPrayer[prayer.key] ?? 'adhan'),
    [worship.prefs.perPrayer]
  )
  const alertsUniform = alertModes.every((mode) => mode === alertModes[0])
  const hijriToday = useMemo(() => toHijriDate(now, cityTz), [now, cityTz])
  const iqama = useMemo(() => computeActiveIqama(now, schedule, worship.prefs), [now, schedule, worship.prefs])
  const pendingNudges = useMemo(
    () => detectPendingMissedPrayers(now, schedule, todayRec, worship.prefs.missedReminderMin || 25),
    [now, schedule, todayRec, worship.prefs.missedReminderMin]
  )
  const activity = useMemo(() => loadActivityStore(), [subTab, todayKey])
  const dailyReport = useMemo(
    () => computeDailyReport(todayKey, worship, activity, wirdDays),
    [todayKey, worship, activity, wirdDays]
  )
  const weeklyReport = useMemo(() => computeWeeklyReport(now, worship, activity, cityTz), [now, worship, activity, cityTz])
  const fasting = useMemo(() => computeFastingSummary(now, worship, cityTz), [now, worship, cityTz])

  // Receive GPS coordinates back from Android native LocationManager
  useEffect(() => {
    const win = window as unknown as {
      __sabilLocationResult?: ((json: string) => void) | null
    }
    win.__sabilLocationResult = (rawJson: string) => {
      setLocBusy(false)
      try {
        const res = JSON.parse(rawJson) as {
          ok?: boolean
          lat?: number
          lng?: number
          label?: string
          error?: string
        }
        if (res.ok && typeof res.lat === 'number' && typeof res.lng === 'number') {
          const prevLat = schedule.city.lat
          const prevLng = schedule.city.lng
          const movedKm = distanceBetweenKm(prevLat, prevLng, res.lat, res.lng)
          if (movedKm >= 80) setTravelAlertKm(movedKm)
          else setTravelAlertKm(null)
          const label = res.label?.trim() || 'موقعك الحالي (GPS)'
          void onSettings({
            prayerUseGps: true,
            prayerCustomLocation: { lat: res.lat, lng: res.lng, label, updatedAt: Date.now() }
          })
          setLatDraft(String(Number(res.lat.toFixed(4))))
          setLngDraft(String(Number(res.lng.toFixed(4))))
          setLabelDraft(label)
          setLocNote(`✓ تم تحديد موقعك محليًا (${label}) — المواقيت والقبلة محدثة أوفلاين.`)
        } else {
          setLocNote(res.error || 'تعذر تحديد الموقع عبر GPS — اختار مدينتك يدويًا أو فعّل الموقع.')
        }
      } catch {
        setLocNote('تعذر قراءة بيانات الموقع.')
      }
    }
    return () => {
      win.__sabilLocationResult = null
    }
  }, [onSettings, schedule.city.lat, schedule.city.lng])

  // Live magnetic compass sensor lifecycle (ONLY active while Qibla tab is open -> 0% idle battery drain!)
  useEffect(() => {
    if (subTab !== 'qibla') {
      setCompassHeading(null)
      return
    }
    const native = getNative()
    const win = window as unknown as {
      __sabilCompassHeading?: ((deg: number, acc?: number) => void) | null
    }
    if (native?.startCompass) {
      win.__sabilCompassHeading = (deg: number, acc = 3) => {
        if (Number.isFinite(deg)) {
          setCompassHeading(((deg % 360) + 360) % 360)
          setCompassAccuracy(acc)
        }
      }
      native.startCompass()
      return () => {
        native.stopCompass?.()
        win.__sabilCompassHeading = null
      }
    }
    // Web DeviceOrientation fallback (when available)
    const onOrient = (event: DeviceOrientationEvent): void => {
      const webkit = (event as unknown as { webkitCompassHeading?: number }).webkitCompassHeading
      if (typeof webkit === 'number' && Number.isFinite(webkit)) {
        setCompassHeading(((webkit % 360) + 360) % 360)
      } else if (typeof event.alpha === 'number' && Number.isFinite(event.alpha)) {
        setCompassHeading((360 - event.alpha) % 360)
      }
    }
    window.addEventListener('deviceorientation', onOrient)
    return () => window.removeEventListener('deviceorientation', onOrient)
  }, [subTab])

  const qiblaDelta = compassHeading !== null ? shortestAngleDiff(qibla.bearingDeg, compassHeading) : null
  const qiblaAligned = qiblaDelta !== null && Math.abs(qiblaDelta) <= 5

  // Tactile haptic confirmation the moment phone aligns with Kaaba!
  useEffect(() => {
    if (qiblaAligned && !alignedHapticFiredRef.current) {
      alignedHapticFiredRef.current = true
      try {
        getNative()?.vibrateShort?.()
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(25)
      } catch {
        // ignore
      }
    } else if (!qiblaAligned) {
      alignedHapticFiredRef.current = false
    }
  }, [qiblaAligned])

  const requestGpsLocation = (): void => {
    setLocNote(null)
    const native = getNative()
    if (native?.requestLocation) {
      setLocBusy(true)
      native.requestLocation()
      return
    }
    // Browser / Desktop fallback: Geolocation API or manual coordinates prompt
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      setLocBusy(true)
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setLocBusy(false)
          const lat = pos.coords.latitude
          const lng = pos.coords.longitude
          const movedKm = distanceBetweenKm(schedule.city.lat, schedule.city.lng, lat, lng)
          if (movedKm >= 80) setTravelAlertKm(movedKm)
          void onSettings({
            prayerUseGps: true,
            prayerCustomLocation: { lat, lng, label: 'موقعك الحالي (GPS)', updatedAt: Date.now() }
          })
          setLocNote('✓ تم تحديد إحداثياتك محليًا وتحديث المواقيت والقبلة.')
        },
        () => {
          setLocBusy(false)
          setManualCoordsOpen(true)
          setLocNote('تحديد الموقع التلقائي غير متاح على الكمبيوتر — اختار مدينتك أو أدخل خط الطول والعرض يدويًا.')
        },
        { enableHighAccuracy: false, timeout: 7000 }
      )
      return
    }
    setManualCoordsOpen(true)
    setLocNote('اختار مدينتك من القائمة أو أدخل إحداثياتك يدويًا.')
  }

  const saveManualCoords = (): void => {
    const lat = Number(latDraft.trim())
    const lng = Number(lngDraft.trim())
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      setLocNote('الإحداثيات غير صحيحة (خط العرض بين −٩٠ و ٩٠، وخط الطول بين −١٨٠ و ١٨٠).')
      return
    }
    const label = labelDraft.trim() || 'موقع مخصّص'
    void onSettings({
      prayerUseGps: true,
      prayerCustomLocation: { lat, lng, label, updatedAt: Date.now() }
    })
    setManualCoordsOpen(false)
    setLocNote(`✓ تم حفظ إحداثيات «${label}» وتحديث المواقيت والقبلة أوفلاين.`)
  }

  const togglePreviewVoice = (id: MuezzinId): void => {
    if (previewPlaying === id) {
      stopAdhanAudio()
      setPreviewPlaying(null)
      return
    }
    const file = MUEZZIN_OPTIONS.find((m) => m.id === id)?.file ?? 'basrawi.mp3'
    setPreviewPlaying(id)
    playAdhanAudio(file, () => setPreviewPlaying((cur) => (cur === id ? null : cur)))
  }

  const adjustOffset = (key: FardKey, delta: number): void => {
    const cur = settings.prayerOffsets?.[key] ?? 0
    const nextVal = Math.max(-15, Math.min(15, cur + delta))
    void onSettings({
      prayerOffsets: { ...(settings.prayerOffsets ?? {}), [key]: nextVal }
    })
  }

  const dialRotation = compassHeading !== null ? -compassHeading : 0
  const needleRotation = compassHeading !== null ? qibla.bearingDeg - compassHeading : qibla.bearingDeg

  return (
    <section className="page salati">
      <header className="page-head">
        <div>
          <div className="hijri-kicker">{hijriToday.formatted}</div>
          <h1 className="display">صلاتي ويومي</h1>
          <p className="muted">
            {schedule.city.name}
            {schedule.isGps ? ' · GPS محلي' : ''} · متابعة صلواتك، الأذان الأوفلاين، القبلة الحية، وتقرير يومك.
          </p>
        </div>
        <div className="chips" role="tablist" aria-label="أقسام صلاتي">
          {(
            [
              ['tracker', 'صلاتي'],
              ['qibla', 'القبلة الحية'],
              ['report', 'التقرير'],
              ['history', 'السجل'],
              ['adhan', 'الأذان والمواقيت']
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={subTab === id}
              className={`chip${subTab === id ? ' active' : ''}`}
              onClick={() => setSubTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {locNote ? <p className="notice">{locNote}</p> : null}

      {nativeRinging ? (
        <div className="adhan-live-banner" role="alert">
          <div className="adhan-live-text">
            <strong>الأذان يعمل الآن</strong>
            <span className="muted small">اضغط لإيقاف الصوت فورًا أو استخدم زر الصوت في جانب الهاتف.</span>
          </div>
          <button
            type="button"
            className="primary small"
            onClick={() => {
              getNative()?.stopAdhan?.()
              stopAdhanAudio()
              setNativeRinging(false)
            }}
          >
            ⏹ إيقاف الأذان
          </button>
        </div>
      ) : null}

      {travelAlertKm !== null ? (
        <article className="card ibadah-nudge-card">
          <div className="ibadah-nudge-text">
            <span className="ibadah-badge">تنبيه السفر</span>
            <strong className="ibadah-title">
              انتقلت لمسافة <Num>{count(travelAlertKm, true)}</Num> كم — تم تحديث المواقيت واتجاه القبلة
            </strong>
            <p className="muted small" style={{ margin: 0 }}>
              تذكّر رخصة القصر والجمع للمسافر إن انطبقت عليك شروط السفر.
            </p>
          </div>
          <button type="button" className="ghost-button small" onClick={() => setTravelAlertKm(null)}>
            حسناً
          </button>
        </article>
      ) : null}

      {/* ============================== 1) DAILY TRACKER ============================== */}
      {subTab === 'tracker' ? (
        <>
          <article className="card salati-hero">
            <div className="salati-hero-top">
              <div>
                <span className="prayer-kicker">
                  الصلاة القادمة · {schedule.city.name}
                </span>
                <div className="prayer-main-line">
                  <strong className="prayer-name" style={{ fontSize: 22 }}>
                    {nextPrayer.name}
                  </strong>
                  <span className="prayer-clock" style={{ fontSize: 20 }}>
                    <Num>{nextPrayer.timeLabel}</Num>
                  </span>
                  <span className="muted small">
                    باقي <Num>{nextPrayer.remainingLabel}</Num>
                  </span>
                </div>
              </div>
              <div className="row" style={{ flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="ghost-button small"
                  disabled={locBusy}
                  onClick={requestGpsLocation}
                >
                  {locBusy ? 'بيحدد موقعك…' : 'تحديد موقعي (GPS)'}
                </button>
                <button
                  type="button"
                  className="ghost-button small"
                  onClick={() => setShowPostDua((v) => !v)}
                >
                  {showPostDua ? 'إخفاء الدعاء' : 'دعاء بعد الأذان'}
                </button>
              </div>
            </div>

            {iqama ? (
              <div className="iqama-banner">
                <strong>
                  إقامة صلاة {iqama.name} بعد {countPhrase(iqama.remainingMin, MINUTE_FORMS)}
                </strong>
                <span className="muted small">الدعاء بين الأذان والإقامة لا يُردّ</span>
              </div>
            ) : null}

            {showPostDua ? (
              <div className="post-adhan-box">
                <p className="card-body" style={{ margin: 0 }}>
                  {POST_ADHAN_DUA.text}
                </p>
                <span className="muted small">{POST_ADHAN_DUA.ref}</span>
              </div>
            ) : null}

            <div className="salati-hero-foot muted small">
              <span>
                اليوم: <Num>{toArabicDigits(dailyReport.prayersDone)}</Num> من <Num>٥</Num> فرائض
              </span>
              <span>·</span>
              <span>
                القبلة: {qibla.directionLabel} (<Num>{`${toArabicDigits(qibla.bearingDeg)}°`}</Num>)
              </span>
              <span>·</span>
              <span>
                الثلث الأخير: <Num>{nightThirds.lastThirdLabel}</Num>
              </span>
            </div>
          </article>

          {postPrayer ? (
            <article className="card post-prayer-card">
              <div className="post-prayer-head">
                <div>
                  <span className="ibadah-badge">بعد الصلاة</span>
                  <h2 className="card-title" style={{ margin: '2px 0 0' }}>
                    أذكار ما بعد صلاة {postPrayer.name}
                  </h2>
                  <p className="muted small" style={{ margin: '4px 0 0' }}>
                    {postPrayer.name} كانت <Num>{postPrayer.timeLabel}</Num> — الأذكار دي بتتقال بعد السلام
                    من الفريضة.
                  </p>
                </div>
                <button
                  type="button"
                  className="ghost-button small post-prayer-btn"
                  onClick={() => onOpenAdhkari?.('after-prayer')}
                >
                  افتح الأذكار
                </button>
              </div>
            </article>
          ) : null}

          {pendingNudges.length > 0 ? (
            <div className="salati-nudges">
              {pendingNudges.map((nudge) => (
                <article key={nudge.prayer} className={`card salati-nudge${nudge.kind === 'expiring' ? ' urgent' : ''}`}>
                  <div className="ibadah-nudge-text">
                    <span className="ibadah-badge">
                      {nudge.kind === 'expiring' ? 'قبل خروج الوقت' : 'تذكير لطيف'}
                    </span>
                    <strong className="ibadah-title">{nudge.message}</strong>
                  </div>
                  <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
                    <button
                      type="button"
                      className="primary small"
                      onClick={() =>
                        applyWorship((prev) => setPrayerStatusData(prev, todayKey, nudge.prayer, 'ontime'))
                      }
                    >
                      ✓ صليتها
                    </button>
                    <button
                      type="button"
                      className="ghost-button small"
                      onClick={() =>
                        applyWorship((prev) => setPrayerStatusData(prev, todayKey, nudge.prayer, 'missed'))
                      }
                    >
                      سجّلها للقضاء
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : null}

          <article className="card">
            <div className="insights-head">
              <div>
                <h2 className="card-title" style={{ margin: 0 }}>
                  الصلوات الخمس اليوم
                </h2>
                <p className="muted small" style={{ margin: '2px 0 0' }}>
                  علّم على كل صلاة بعد أدائها — ولو فاتتك صلاة سجّلها «فاتتني» عشان تفضل في سجل القضاء لحد ما تقضيها.
                </p>
                <p className="muted small" style={{ margin: '2px 0 0' }}>
                  {!worship.prefs.enabled
                    ? 'التنبيهات مقفولة من الإعدادات'
                    : alertsUniform
                      ? `التنبيه: ${alertModeLabel(alertModes[0])}`
                      : 'التنبيه مختلف لكل صلاة — التفاصيل جنب كل صلاة'}
                </p>
              </div>
              <span className="count-pill">
                <Num>{toArabicDigits(dailyReport.prayersDone)}</Num> من <Num>٥</Num>
              </span>
            </div>

            <ul className="salati-prayer-list">
              {FARD_PRAYERS.map((p) => {
                const status = todayRec.fard[p.key]
                const clock = formatPrayerClock(schedule[p.key])
                const isNext = nextPrayer.key === p.key
                const alertMode = worship.prefs.perPrayer[p.key] ?? 'adhan'
                return (
                  <li key={p.key} className={`salati-prayer-row${isNext ? ' is-next' : ''}${status === 'jamaah' || status === 'ontime' ? ' is-done' : ''}`}>
                    <div className="salati-prayer-meta">
                      <div className="salati-prayer-name-line">
                        <strong>{p.name}</strong>
                        <span className="salati-prayer-clock">
                          <Num>{clock}</Num>
                        </span>
                        {isNext ? <span className="ibadah-badge">القادمة</span> : null}
                      </div>
                      {worship.prefs.enabled && !alertsUniform ? (
                        <span className="muted small">{alertModeLabel(alertMode)}</span>
                      ) : null}
                    </div>
                    <div className="salati-status-pills" role="group" aria-label={`حالة صلاة ${p.name}`}>
                      {STATUS_OPTIONS.map((opt) => {
                        const active = status === opt.id
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            className={`salati-pill${active ? ` active st-${opt.id}` : ''}`}
                            onClick={() =>
                              applyWorship((prev) =>
                                setPrayerStatusData(prev, todayKey, p.key, active ? 'none' : opt.id)
                              )
                            }
                          >
                            {active ? '✓ ' : ''}
                            {opt.label}
                          </button>
                        )
                      })}
                    </div>
                  </li>
                )
              })}
            </ul>
          </article>

          <article className="card">
            <h2 className="card-title">السنن وعبادات اليوم</h2>
            <div className="salati-sunnah-grid">
              {SUNNAH_ITEMS.map((item) => {
                const checked = todayRec.sunnah.includes(item.key)
                return (
                  <button
                    key={item.key}
                    type="button"
                    className={`salati-sunnah-btn${checked ? ' done' : ''}`}
                    onClick={() => applyWorship((prev) => toggleSunnahData(prev, todayKey, item.key))}
                  >
                    <span className="salati-sunnah-title">
                      {checked ? '✓ ' : '○ '}
                      {item.name}
                    </span>
                    <span className="muted small">{item.note}</span>
                  </button>
                )
              })}
            </div>

            <div className="salati-synced-row">
              <button type="button" className="chip" onClick={() => onOpenMushaf?.()}>
                المصحف اليوم: <Num>{toArabicDigits(dailyReport.pagesRead)}</Num> من{' '}
                <Num>{toArabicDigits(dailyReport.pagesGoal)}</Num> صفحات
              </button>
              <button type="button" className="chip" onClick={() => onOpenWird?.()}>
                ورد اليوم: <Num>{toArabicDigits(dailyReport.wirdDone)}</Num> من{' '}
                <Num>{toArabicDigits(WIRD_ITEMS.length)}</Num>
              </button>
              <button type="button" className="chip" onClick={() => onOpenAdhkari?.()}>
                التسبيح اليوم: <Num>{toArabicDigits(dailyReport.tasbihCount)}</Num>
              </button>
            </div>
          </article>

          <article className="card fasting-card">
            <div className="fasting-head">
              <div>
                <span className="ibadah-badge">
                  {fasting.recommendation.isRecommended ? 'سُنّة صيام اليوم' : 'صيام التطوع'}
                </span>
                <h2 className="card-title" style={{ margin: '2px 0 0' }}>
                  {fasting.recommendation.label}
                </h2>
                <p className="muted small" style={{ margin: '2px 0 0' }}>
                  {fasting.recommendation.detail}
                </p>
              </div>
              <button
                type="button"
                className={fasting.fastedToday ? 'primary small' : 'ghost-button small'}
                onClick={() => applyWorship((prev) => toggleFastingData(prev, todayKey))}
              >
                {fasting.fastedToday ? '✓ صائم اليوم' : 'تسجيل صيام اليوم'}
              </button>
            </div>
            <div className="salati-hero-foot muted small">
              <span>
                أيام الصيام هذا الشهر: <Num>{toArabicDigits(fasting.fastedThisMonth)}</Num>
              </span>
              <span>·</span>
              <span>
                الإجمالي المسجّل: <Num>{toArabicDigits(fasting.fastedTotal)}</Num>
              </span>
            </div>
          </article>

          {worship.qadaQueue.length > 0 ? (
            <article className="card qada-card">
              <div className="insights-head">
                <div>
                  <h2 className="card-title" style={{ margin: 0 }}>
                    سجل القضاء (<Num>{toArabicDigits(worship.qadaQueue.length)}</Num>)
                  </h2>
                  <p className="muted small" style={{ margin: '2px 0 0' }}>
                    صلوات فاتتك سابقًا — أول ما تقضيها اضغط «قضيتها ✓» عشان تتشال من القائمة.
                  </p>
                </div>
              </div>
              <ul className="salati-qada-list">
                {worship.qadaQueue.map((entry) => (
                  <li key={entry.id} className="salati-qada-row">
                    <span>
                      <strong>صلاة {prayerNameAr(entry.prayer)}</strong>{' '}
                      <span className="muted small">
                        (<Ltr>{entry.dateKey}</Ltr>)
                      </span>
                    </span>
                    <button
                      type="button"
                      className="primary small"
                      onClick={() => applyWorship((prev) => completeQadaData(prev, entry.id))}
                    >
                      قضيتها ✓
                    </button>
                  </li>
                ))}
              </ul>
            </article>
          ) : null}
        </>
      ) : null}

      {/* ============================== 2) LIVE QIBLA COMPASS ============================== */}
      {subTab === 'qibla' ? (
        <article className="card qibla-full-card">
          <div className="insights-head" style={{ width: '100%' }}>
            <div>
              <h2 className="card-title" style={{ margin: 0 }}>
                بوصلة القبلة · {schedule.city.name}
              </h2>
              <p className="muted small" style={{ margin: '2px 0 0' }}>
                {compassHeading !== null
                  ? 'البوصلة الحية شغّالة — وجّه أعلى الهاتف حتى يتطابق السهم الذهبي مع الكعبة.'
                  : 'اتجاه القبلة محسوب فلكيًا من إحداثياتك (البوصلة الحية تتحرك تلقائيًا على الموبايل).'}
              </p>
            </div>
            <button type="button" className="ghost-button small" disabled={locBusy} onClick={requestGpsLocation}>
              {locBusy ? 'بيحدد…' : 'تحديث موقعي (GPS)'}
            </button>
          </div>

          <div className={`qibla-dial-wrap${qiblaAligned ? ' aligned' : ''}`}>
            <svg className="qibla-big-svg" viewBox="0 0 260 260" role="img" aria-label="بوصلة اتجاه القبلة">
              {/* Outer fixed alignment tick at top of phone */}
              <polygon points="130,6 136,18 124,18" fill={qiblaAligned ? '#2e9e66' : 'var(--bronze)'} />

              {/* Rotating compass dial (North/East/South/West) */}
              <g transform={`rotate(${dialRotation} 130 130)`}>
                <circle cx="130" cy="130" r="106" fill="none" stroke="currentColor" strokeOpacity="0.18" strokeWidth="2" />
                <circle cx="130" cy="130" r="88" fill="none" stroke="currentColor" strokeOpacity="0.1" strokeWidth="1" strokeDasharray="3 5" />
                <text x="130" y="42" textAnchor="middle" fontSize="14" fontWeight="700" fill="var(--bronze)">ش</text>
                <text x="218" y="135" textAnchor="middle" fontSize="13" fill="currentColor" opacity="0.65">ق</text>
                <text x="130" y="226" textAnchor="middle" fontSize="13" fill="currentColor" opacity="0.65">ج</text>
                <text x="42" y="135" textAnchor="middle" fontSize="13" fill="currentColor" opacity="0.65">غ</text>
              </g>

              {/* Qibla pointer needle pointing toward Makkah */}
              <g transform={`rotate(${needleRotation} 130 130)`}>
                <line x1="130" y1="130" x2="130" y2="48" stroke={qiblaAligned ? '#2e9e66' : '#C9A227'} strokeWidth="4" strokeLinecap="round" />
                <polygon points="130,34 139,54 121,54" fill={qiblaAligned ? '#2e9e66' : '#C9A227'} />
                {/* Miniature stylized Kaaba square at needle tip */}
                <rect x="122" y="56" width="16" height="16" rx="2" fill="#14213D" stroke="#C9A227" strokeWidth="1.8" />
                <line x1="122" y1="62" x2="138" y2="62" stroke="#C9A227" strokeWidth="1.5" />
              </g>
              <circle cx="130" cy="130" r="7" fill="var(--navy-fixed)" stroke="#C9A227" strokeWidth="2" />
            </svg>
          </div>

          {qiblaAligned ? (
            <div className="qibla-aligned-badge">✓ أنت الآن في اتجاه القبلة تمامًا</div>
          ) : compassHeading !== null && qiblaDelta !== null ? (
            <p className="muted small" style={{ margin: 0 }}>
              لف الهاتف {qiblaDelta > 0 ? 'يمينًا' : 'يسارًا'} بمقدار{' '}
              <Num>{`${toArabicDigits(Math.abs(Math.round(qiblaDelta)))}°`}</Num>
            </p>
          ) : null}

          <div className="insights-kpis" style={{ width: '100%' }}>
            <div className="insights-kpi">
              <strong className="insights-kpi-val">
                <Num>{`${toArabicDigits(qibla.bearingDeg)}°`}</Num>
              </strong>
              <span className="muted small">{qibla.directionLabel} من الشمال</span>
            </div>
            <div className="insights-kpi">
              <strong className="insights-kpi-val">
                <Num>{count(qibla.distanceKm, true)}</Num> كم
              </strong>
              <span className="muted small">المسافة لمكة المكرمة</span>
            </div>
            <div className="insights-kpi">
              <strong className="insights-kpi-val">
                <Num>{formatDecimal(schedule.city.lat, 2)}</Num>
              </strong>
              <span className="muted small">خط العرض</span>
            </div>
            <div className="insights-kpi">
              <strong className="insights-kpi-val">
                <Num>{formatDecimal(schedule.city.lng, 2)}</Num>
              </strong>
              <span className="muted small">خط الطول</span>
            </div>
          </div>

          {compassHeading !== null && compassAccuracy <= 1 ? (
            <p className="muted small" style={{ margin: 0 }}>
              دقة الحساس منخفضة حاليًا — حرّك الهاتف في الهواء بشكل رقم ٨ لمعايرة البوصلة المغناطيسية.
            </p>
          ) : null}
        </article>
      ) : null}

      {/* ============================== 3) DAILY & WEEKLY REPORT ============================== */}
      {subTab === 'history' ? (
        <PrayerHistory worship={worship} activity={activity} wirdDays={wirdDays} cityTimeZone={cityTz} />
      ) : null}

      {subTab === 'report' ? (
        <>
          <article className="card report-card">
            <div className="insights-head">
              <div>
                <span className="ibadah-badge">تقرير نهاية اليوم · {hijriToday.shortFormatted}</span>
                <h2 className="card-title" style={{ margin: '2px 0 0' }}>
                  {dailyReport.headline}
                </h2>
              </div>
              <div className="row">
                <span className="report-score-pill">
                  <Num>{percentLabel(dailyReport.scorePercent)}</Num>
                </span>
                <button
                  type="button"
                  className="ghost-button small"
                  onClick={() =>
                    setCardPayload({
                      kind: 'dhikr',
                      text: `الحمد لله — أنجزت اليوم ${toArabicDigits(dailyReport.prayersDone)} من ٥ صلوات، وقرأت ${countPhrase(dailyReport.pagesRead, PAGE_FORMS)} من المصحف، وسبّحت ${countPhrase(dailyReport.tasbihCount, TASBIH_FORMS)}.`,
                      reference: `تقرير يومي · ${hijriToday.formatted}`,
                      subtitle: dailyReport.reflection
                    })
                  }
                >
                  بطاقة إنجاز
                </button>
              </div>
            </div>

            <p className="muted small" style={{ margin: 0 }}>
              {dailyReport.reflection}
            </p>

            <div className="part-bar">
              <span style={{ width: `${dailyReport.scorePercent}%` }} />
            </div>

            <div className="insights-kpis">
              <div className="insights-kpi">
                <strong className="insights-kpi-val">
                  <Num>{toArabicDigits(dailyReport.prayersDone)}</Num> من <Num>٥</Num>
                </strong>
                <span className="muted small">
                  الصلوات (جماعة: <Num>{toArabicDigits(dailyReport.jamaahCount)}</Num>)
                </span>
              </div>
              <div className="insights-kpi">
                <strong className="insights-kpi-val">
                  <Num>{toArabicDigits(dailyReport.sunnahCount)}</Num> من <Num>٤</Num>
                </strong>
                <span className="muted small">السنن والقيام</span>
              </div>
              <div className="insights-kpi">
                <strong className="insights-kpi-val">
                  <Num>{toArabicDigits(dailyReport.pagesRead)}</Num> من <Num>{toArabicDigits(dailyReport.pagesGoal)}</Num>
                </strong>
                <span className="muted small">صفحات المصحف</span>
              </div>
              <div className="insights-kpi">
                <strong className="insights-kpi-val">
                  <Num>{toArabicDigits(dailyReport.tasbihCount)}</Num>
                </strong>
                <span className="muted small">تسبيحة اليوم</span>
              </div>
              <div className="insights-kpi">
                <strong className="insights-kpi-val">
                  <Num>{toArabicDigits(dailyReport.wirdDone)}</Num> من <Num>٣</Num>
                </strong>
                <span className="muted small">ورد اليوم</span>
              </div>
              <div className="insights-kpi">
                <strong className="insights-kpi-val">
                  <Num>{toArabicDigits(dailyReport.listenMinutes)}</Num> د
                </strong>
                <span className="muted small">استماع للدروس</span>
              </div>
            </div>
          </article>

          <article className="card report-card">
            <div className="insights-head">
              <div>
                <h2 className="card-title" style={{ margin: 0 }}>
                  ملخص آخر ٧ أيام (التقرير الأسبوعي)
                </h2>
                <p className="muted small" style={{ margin: '2px 0 0' }}>
                  {weeklyReport.advice}
                </p>
              </div>
              <span className="count-pill">
                <Num>{percentLabel(weeklyReport.ontimePercent)}</Num> في وقتها
              </span>
            </div>

            <div className="weekly-bars">
              {weeklyReport.days.map((d) => {
                const h = Math.round((d.prayersDone / 5) * 100)
                return (
                  <div key={d.dateKey} className="weekly-col">
                    <div className="weekly-bar-track">
                      <div className="weekly-bar-fill" style={{ height: `${h}%` }} />
                    </div>
                    <span className="muted small">
                      <Num>{toArabicDigits(d.prayersDone)}</Num> من <Num>٥</Num>
                    </span>
                    <span className="muted small">
                      <Num>{d.dayNum}</Num>
                    </span>
                  </div>
                )
              })}
            </div>

            <div className="salati-hero-foot muted small">
              <span>
                إجمالي الصلوات: <Num>{toArabicDigits(weeklyReport.totalPrayersDone)}</Num> من <Num>٣٥</Num>
              </span>
              <span>·</span>
              <span>
                صفحات القرآن: <Num>{toArabicDigits(weeklyReport.totalPages)}</Num>
              </span>
              <span>·</span>
              <span>
                التسبيح: <Num>{toArabicDigits(weeklyReport.totalTasbih)}</Num>
              </span>
            </div>
          </article>
        </>
      ) : null}

      {/* ============================== 4) ADHAN & SCHEDULE SETTINGS ============================== */}
      {subTab === 'adhan' ? (
        <>
          <article className="card">
            <h2 className="card-title">الأذان والتنبيهات (أوفلاين)</h2>

            <div className="setting-row">
              <div>
                <div>تفعيل الأذان وتنبيهات الصلوات</div>
                <div className="muted small">
                  يعمل محليًا بدون إنترنت — على الأندرويد يشتغل حتى والشاشة مقفولة وبعد إعادة تشغيل الجهاز.
                </div>
              </div>
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={worship.prefs.enabled}
                  onChange={(e) => applyWorship((prev) => updateAdhanPrefsData(prev, { enabled: e.target.checked }))}
                />
                {worship.prefs.enabled ? 'مفعّل' : 'مقفول'}
              </label>
            </div>

            <div className="setting-row">
              <div>
                <div>صوت الأذان (محفوظ جوه التطبيق)</div>
                <div className="muted small">اختار صوت المؤذن وجرّبه فورًا.</div>
              </div>
              <div className="muezzin-list">
                {MUEZZIN_OPTIONS.map((opt) => (
                  <div key={opt.id} className="muezzin-row">
                    <button
                      type="button"
                      className={`chip${worship.prefs.muezzin === opt.id ? ' active' : ''}`}
                      onClick={() => applyWorship((prev) => updateAdhanPrefsData(prev, { muezzin: opt.id }))}
                    >
                      {opt.label}
                      <span className="muted small" style={{ marginInlineStart: 6 }}>
                        {opt.note}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="ghost-button small"
                      onClick={() => togglePreviewVoice(opt.id)}
                      aria-label={`استماع ${opt.label}`}
                    >
                      {previewPlaying === opt.id ? '⏹ إيقاف' : '▶ جرّب'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="setting-row" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
              <div>تنبيه كل صلاة على حدة</div>
              <div className="per-prayer-grid">
                {FARD_PRAYERS.map((p) => {
                  const cur = worship.prefs.perPrayer[p.key] ?? 'adhan'
                  return (
                    <div key={p.key} className="per-prayer-row">
                      <strong>{p.name}</strong>
                      <div className="chips">
                        {ALERT_MODES.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            className={`chip${cur === m.id ? ' active' : ''}`}
                            onClick={() =>
                              applyWorship((prev) =>
                                updateAdhanPrefsData(prev, {
                                  perPrayer: { ...prev.prefs.perPrayer, [p.key]: m.id }
                                })
                              )
                            }
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            <div className="setting-row">
              <div>
                <div>تذكير قبل الأذان (للاستعداد والوضوء)</div>
              </div>
              <div className="chips">
                {([0, 5, 10, 15] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`chip${worship.prefs.preReminderMin === m ? ' active' : ''}`}
                    onClick={() => applyWorship((prev) => updateAdhanPrefsData(prev, { preReminderMin: m }))}
                  >
                    {m === 0 ? 'مقفول' : <><Num>{toArabicDigits(m)}</Num> د</>}
                  </button>
                ))}
              </div>
            </div>

            <div className="setting-row">
              <div>
                <div>تذكير لو الصلاة ما اتعلّمش عليها قبل خروج وقتها</div>
              </div>
              <div className="chips">
                {([0, 20, 30] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`chip${worship.prefs.missedReminderMin === m ? ' active' : ''}`}
                    onClick={() => applyWorship((prev) => updateAdhanPrefsData(prev, { missedReminderMin: m }))}
                  >
                    {m === 0 ? 'مقفول' : <>قبلها بـ <Num>{toArabicDigits(m)}</Num> د</>}
                  </button>
                ))}
              </div>
            </div>

            <div className="setting-row">
              <div>
                <div>تدرّج صوت الأذان (Fade-In)</div>
                <div className="muted small">يبدأ الأذان هادئًا ويعلى تدريجيًا خلال ٥ ثواني عشان ميفزّعش وقت الفجر.</div>
              </div>
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={worship.prefs.fadeIn}
                  onChange={(e) => applyWorship((prev) => updateAdhanPrefsData(prev, { fadeIn: e.target.checked }))}
                />
                {worship.prefs.fadeIn ? 'مفعّل' : 'مقفول'}
              </label>
            </div>

            <div className="setting-row">
              <div>
                <div>إيقاف الأذان بزر الصوت الجانبي</div>
                <div className="muted small">
                  ضغطة واحدة على زر تعلية أو توطية الصوت في جنب الموبايل توقّف الأذان فورًا حتى والشاشة مقفولة.
                </div>
              </div>
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={worship.prefs.volumeButtonStop}
                  onChange={(e) =>
                    applyWorship((prev) => updateAdhanPrefsData(prev, { volumeButtonStop: e.target.checked }))
                  }
                />
                {worship.prefs.volumeButtonStop ? 'مفعّل' : 'مقفول'}
              </label>
            </div>

            <div className="setting-row">
              <div>
                <div>إيقاف الأذان بقلب الهاتف على وجهه</div>
                <div className="muted small">
                  اقلب الموبايل على وجهه لإسكات الأذان بهدوء (الحساس يعمل فقط وقت الأذان ولا يستهلك بطارية).
                </div>
              </div>
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={worship.prefs.flipToSilence}
                  onChange={(e) =>
                    applyWorship((prev) => updateAdhanPrefsData(prev, { flipToSilence: e.target.checked }))
                  }
                />
                {worship.prefs.flipToSilence ? 'مفعّل' : 'مقفول'}
              </label>
            </div>

            <div className="setting-row">
              <div>
                <div>تقرير نهاية اليوم</div>
                <div className="muted small">إشعار لطيف لمراجعة صلواتك وأذكارك قبل النوم.</div>
              </div>
              <div className="row" style={{ flexWrap: 'wrap' }}>
                <label className="toggle">
                  <input
                    type="checkbox"
                    checked={worship.prefs.eodEnabled}
                    onChange={(e) => applyWorship((prev) => updateAdhanPrefsData(prev, { eodEnabled: e.target.checked }))}
                  />
                  {worship.prefs.eodEnabled ? 'مفعّل' : 'مقفول'}
                </label>
                {worship.prefs.eodEnabled ? (
                  <div className="chips">
                    {EOD_TIMES.map((t) => (
                      <button
                        key={t.value}
                        type="button"
                        className={`chip${worship.prefs.eodReportTime === t.value ? ' active' : ''}`}
                        onClick={() => applyWorship((prev) => updateAdhanPrefsData(prev, { eodReportTime: t.value }))}
                      >
                        <Num>{t.label}</Num>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>

            <div className="setting-row">
              <div>
                <div>تذكير أذكار الصباح والمساء</div>
                <div className="muted small">إشعار هادئ بعد الفجر بـ ٣٠ دقيقة لأذكار الصباح، وبعد العصر بـ ٣٠ دقيقة للمساء.</div>
              </div>
              <div className="row" style={{ flexWrap: 'wrap' }}>
                <label className="toggle">
                  <input
                    type="checkbox"
                    checked={worship.prefs.morningAdhkarReminder}
                    onChange={(e) =>
                      applyWorship((prev) => updateAdhanPrefsData(prev, { morningAdhkarReminder: e.target.checked }))
                    }
                  />
                  الصباح
                </label>
                <label className="toggle">
                  <input
                    type="checkbox"
                    checked={worship.prefs.eveningAdhkarReminder}
                    onChange={(e) =>
                      applyWorship((prev) => updateAdhanPrefsData(prev, { eveningAdhkarReminder: e.target.checked }))
                    }
                  />
                  المساء
                </label>
              </div>
            </div>

            <div className="setting-row">
              <div>
                <div>تذكير سورة الكهف يوم الجمعة</div>
                <div className="muted small">إشعار لطيف صباح كل جمعة (٩:٠٠ ص) يفتح مباشرة على سورة الكهف.</div>
              </div>
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={worship.prefs.fridayKahfReminder}
                  onChange={(e) =>
                    applyWorship((prev) => updateAdhanPrefsData(prev, { fridayKahfReminder: e.target.checked }))
                  }
                />
                {worship.prefs.fridayKahfReminder ? 'مفعّل' : 'مقفول'}
              </label>
            </div>

            <div className="setting-row">
              <div>
                <div>تذكير الورد اليومي</div>
                <div className="muted small">
                  إشعار يومي في الوقت اللي تختاره، وما بيجيش إلا لو وردك لسه ما خلصش.
                </div>
              </div>
              <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                <input
                  type="time"
                  className="input"
                  style={{ width: 110 }}
                  value={worship.prefs.wirdReminderTime}
                  disabled={!worship.prefs.wirdReminder}
                  onChange={(e) =>
                    applyWorship((prev) => updateAdhanPrefsData(prev, { wirdReminderTime: e.target.value }))
                  }
                />
                <label className="toggle">
                  <input
                    type="checkbox"
                    checked={worship.prefs.wirdReminder}
                    onChange={(e) => applyWorship((prev) => updateAdhanPrefsData(prev, { wirdReminder: e.target.checked }))}
                  />
                  {worship.prefs.wirdReminder ? 'مفعّل' : 'مقفول'}
                </label>
              </div>
            </div>

            <div className="setting-row">
              <div>
                <div>تذكير صيام الأيام البيض قبل السحور</div>
                <div className="muted small">إشعار الساعة ٩:٠٠ مساءً ليلة ١٣ و ١٤ و ١٥ من كل شهر هجري.</div>
              </div>
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={worship.prefs.whiteDaysSuhoorReminder}
                  onChange={(e) =>
                    applyWorship((prev) => updateAdhanPrefsData(prev, { whiteDaysSuhoorReminder: e.target.checked }))
                  }
                />
                {worship.prefs.whiteDaysSuhoorReminder ? 'مفعّل' : 'مقفول'}
              </label>
            </div>
          </article>

          <article className="card">
            <h2 className="card-title">الموقع الجغرافي والتصحيح الدقيق للمواقيت</h2>

            <div className="setting-row">
              <div>
                <div>الموقع الحالي</div>
                <div className="muted small">
                  {schedule.isGps
                    ? `يعتمد على GPS محلي (${schedule.city.name}) — بياناتك لا تغادر جهازك أبدًا.`
                    : `المدينة المختارة: ${schedule.city.name}`}
                </div>
              </div>
              <div className="row" style={{ flexWrap: 'wrap' }}>
                <button type="button" className="primary small" disabled={locBusy} onClick={requestGpsLocation}>
                  {locBusy ? 'بيحدد…' : 'تحديد بالـ GPS'}
                </button>
                <button
                  type="button"
                  className="ghost-button small"
                  onClick={() => setManualCoordsOpen((v) => !v)}
                >
                  إحداثيات يدوية
                </button>
              </div>
            </div>

            {manualCoordsOpen ? (
              <div className="manual-coords-box">
                <input
                  className="input"
                  value={labelDraft}
                  placeholder="اسم المكان (مثلًا: المنصورة)"
                  onChange={(e) => setLabelDraft(e.target.value)}
                />
                <input
                  className="input"
                  value={latDraft}
                  placeholder="خط العرض (مثلًا 30.0444)"
                  onChange={(e) => setLatDraft(e.target.value)}
                />
                <input
                  className="input"
                  value={lngDraft}
                  placeholder="خط الطول (مثلًا 31.2357)"
                  onChange={(e) => setLngDraft(e.target.value)}
                />
                <button type="button" className="primary small" onClick={saveManualCoords}>
                  حفظ الإحداثيات
                </button>
              </div>
            ) : null}

            <div className="setting-row">
              <div>أو اختار مدينة من القائمة</div>
              <select
                className="input"
                value={settings.prayerCityId}
                onChange={(e) => void onSettings({ prayerCityId: e.target.value, prayerUseGps: false })}
                aria-label="المدينة"
              >
                {PRAYER_CITIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} — {c.country}
                  </option>
                ))}
              </select>
            </div>

            <div className="setting-row" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
              <div>
                <div>تصحيح دقائق المواقيت (± دقائق لمطابقة مسجد منطقتك)</div>
                <div className="muted small">اضغط + أو − لو مسجدك بيأذن بفرق دقيقة أو دقيقتين.</div>
              </div>
              <div className="offset-grid">
                {allRows
                  .filter((r): r is typeof r & { key: FardKey } => r.key !== 'sunrise')
                  .map((row) => {
                    const off = settings.prayerOffsets?.[row.key] ?? 0
                    return (
                      <div key={row.key} className="offset-cell">
                        <strong>{row.name}</strong>
                        <span className="muted small">
                          <Num>{row.timeLabel}</Num>
                        </span>
                        <div className="row" style={{ gap: 4 }}>
                          <button type="button" className="ghost-button small" onClick={() => adjustOffset(row.key, -1)}>
                            −
                          </button>
                          <span className="offset-val">
                            <Num>{off > 0 ? `+${toArabicDigits(off)}` : toArabicDigits(off)}</Num> د
                          </span>
                          <button type="button" className="ghost-button small" onClick={() => adjustOffset(row.key, 1)}>
                            +
                          </button>
                        </div>
                      </div>
                    )
                  })}
              </div>
            </div>
          </article>
        </>
      ) : null}

      {cardPayload ? <ShareCard payload={cardPayload} cityTimeZone={cityTimeZone} onClose={() => setCardPayload(null)} /> : null}
    </section>
  )
}
