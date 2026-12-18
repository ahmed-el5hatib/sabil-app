/**
 * Offline Adhan audio playback & 48-hour Alarm synchronization bridge.
 *
 * - Plays bundled offline MP3s cleanly without overlapping.
 * - Syncs exact 48h alarms to Android's native AlarmManager when running on Android.
 * - Fires local Desktop notifications + Adhan playback on Electron without any server.
 */
import basrawiMp3 from '../assets/adhan/basrawi.mp3'
import khoujMp3 from '../assets/adhan/khouj.mp3'
import zaubaidiMp3 from '../assets/adhan/zaubaidi.mp3'
import raisMp3 from '../assets/adhan/rais.mp3'
import takbirMp3 from '../assets/adhan/takbir.mp3'
import { toHijriDate } from '../../../shared/hijri'
import { computePrayerScheduleForDate, formatPrayerClock } from '../../../shared/prayer'
import type { Settings } from '../../../shared/types'
import { dateKey } from '../../../shared/wird'
import { buildUpcomingAlarms, emptyDayRecord, FARD_PRAYERS, type ScheduledAlarm, type WorshipStore } from '../../../shared/worship'

const FIRED_KEY = 'sabil.adhan.fired.v1'

const ADHAN_URLS: Record<string, string> = {
  'basrawi.mp3': basrawiMp3,
  'khouj.mp3': khoujMp3,
  'zaubaidi.mp3': zaubaidiMp3,
  'rais.mp3': raisMp3,
  'takbir.mp3': takbirMp3
}

let activeAudio: HTMLAudioElement | null = null
let activeFile: string | null = null
let fadeTimer: number | null = null

function clearFadeTimer(): void {
  if (fadeTimer !== null) {
    window.clearInterval(fadeTimer)
    fadeTimer = null
  }
}

export function adhanAssetUrl(file: string): string {
  return ADHAN_URLS[file] ?? basrawiMp3
}

export function stopAdhanAudio(): void {
  clearFadeTimer()
  if (activeAudio) {
    try {
      activeAudio.pause()
      activeAudio.currentTime = 0
    } catch {
      // ignore
    }
    activeAudio = null
  }
  activeFile = null
}

export function activeAdhanFile(): string | null {
  return activeFile
}

export function playAdhanAudio(
  file: string,
  onEnded?: () => void,
  options?: { fadeIn?: boolean }
): boolean {
  stopAdhanAudio()
  try {
    const audio = new Audio(adhanAssetUrl(file))
    activeAudio = audio
    activeFile = file
    const useFade = options?.fadeIn === true
    audio.volume = useFade ? 0.08 : 1
    audio.onended = () => {
      clearFadeTimer()
      if (activeAudio === audio) {
        activeAudio = null
        activeFile = null
      }
      onEnded?.()
    }
    audio.onerror = () => {
      clearFadeTimer()
      if (activeAudio === audio) {
        activeAudio = null
        activeFile = null
      }
      onEnded?.()
    }
    void audio
      .play()
      .then(() => {
        if (useFade && activeAudio === audio) {
          const startedAt = Date.now()
          const durationMs = 5000
          fadeTimer = window.setInterval(() => {
            if (activeAudio !== audio) {
              clearFadeTimer()
              return
            }
            const t = Math.min(1, (Date.now() - startedAt) / durationMs)
            audio.volume = Math.min(1, 0.08 + t * 0.92)
            if (t >= 1) clearFadeTimer()
          }, 120)
        }
      })
      .catch(() => {
        clearFadeTimer()
        if (activeAudio === audio) {
          activeAudio = null
          activeFile = null
        }
        onEnded?.()
      })
    return true
  } catch {
    return false
  }
}

function loadFiredMap(): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(FIRED_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Record<string, number>
    const cutoff = Date.now() - 48 * 3600_000
    const clean: Record<string, number> = {}
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && v >= cutoff) clean[k] = v
    }
    return clean
  } catch {
    return {}
  }
}

function markFired(key: string): void {
  try {
    const map = loadFiredMap()
    map[key] = Date.now()
    window.localStorage.setItem(FIRED_KEY, JSON.stringify(map))
  } catch {
    // ignore
  }
}

export function alarmDedupeKey(alarm: ScheduledAlarm): string {
  return `${alarm.dayKey}:${alarm.kind}:${alarm.prayer ?? 'all'}`
}

/**
 * Push the next 48h schedule + Home Screen Widget snapshot to Android native
 * (when on Android) and return the scheduled alarms.
 */
export function syncDeviceAlarms(settings: Settings | null | undefined, worship: WorshipStore): ScheduledAlarm[] {
  const now = new Date()
  const alarms = buildUpcomingAlarms(now, settings, worship)
  try {
    const bridge = (
      window as unknown as {
        SabilNative?: {
          scheduleAlarms?: (json: string) => void
          updateWidgetSummary?: (json: string) => void
        }
      }
    ).SabilNative
    bridge?.scheduleAlarms?.(JSON.stringify(alarms))
    if (bridge?.updateWidgetSummary) {
      const todayKey = dateKey(now)
      const sched = computePrayerScheduleForDate(now, settings)
      const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
      const tomorrowSched = computePrayerScheduleForDate(tomorrow, settings)
      const dayStartMs = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime()
      const tomorrowStartMs = new Date(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate(), 0, 0, 0, 0).getTime()
      const rec = worship.days[todayKey] ?? emptyDayRecord()
      const prayersDone = FARD_PRAYERS.filter((p) => {
        const st = rec.fard[p.key]
        return st === 'jamaah' || st === 'ontime' || st === 'late'
      }).length
      const items = [
        ...FARD_PRAYERS.map((p) => ({
          key: p.key,
          name: p.name,
          clock: formatPrayerClock(sched[p.key]),
          atMs: dayStartMs + sched[p.key] * 60_000
        })),
        {
          key: 'fajr',
          name: 'الفجر',
          clock: formatPrayerClock(tomorrowSched.fajr),
          atMs: tomorrowStartMs + tomorrowSched.fajr * 60_000
        }
      ]
      const payload = {
        dayKey: todayKey,
        city: sched.city.name,
        hijri: toHijriDate(now).shortFormatted,
        prayersDone,
        items
      }
      bridge.updateWidgetSummary(JSON.stringify(payload))
    }
  } catch {
    // non-blocking on desktop
  }
  return alarms
}

/**
 * Check if any alarm became due within the last 90 seconds (used by Desktop foreground/tray watcher).
 */
export function pollDueAlarms(
  settings: Settings | null | undefined,
  worship: WorshipStore,
  wirdDone?: Record<string, number>
): ScheduledAlarm | null {
  // Look back 90 seconds so an alarm at minute boundary is never skipped
  const lookback = new Date(Date.now() - 95_000)
  const alarms = buildUpcomingAlarms(lookback, settings, worship, wirdDone)
  const nowMs = Date.now()
  const fired = loadFiredMap()
  for (const alarm of alarms) {
    if (alarm.triggerAtMs <= nowMs && nowMs - alarm.triggerAtMs <= 90_000) {
      const key = alarmDedupeKey(alarm)
      if (!fired[key]) {
        markFired(key)
        return alarm
      }
    }
  }
  return null
}
