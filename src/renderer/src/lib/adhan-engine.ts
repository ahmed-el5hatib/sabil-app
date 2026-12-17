/**
 * Offline Adhan audio playback & 48-hour Alarm synchronization bridge.
 *
 * - Plays bundled offline MP3s cleanly without overlapping.
 * - Syncs exact 48h alarms to Android's native AlarmManager when running on Android.
 * - Fires local Desktop notifications + Adhan playback on Electron without any server.
 */
import makkahMp3 from '../assets/adhan/makkah.mp3'
import madinahMp3 from '../assets/adhan/madinah.mp3'
import calmMp3 from '../assets/adhan/calm.mp3'
import takbirMp3 from '../assets/adhan/takbir.mp3'
import type { Settings } from '../../../shared/types'
import { buildUpcomingAlarms, type ScheduledAlarm, type WorshipStore } from '../../../shared/worship'

const FIRED_KEY = 'sabil.adhan.fired.v1'

const ADHAN_URLS: Record<string, string> = {
  'makkah.mp3': makkahMp3,
  'madinah.mp3': madinahMp3,
  'calm.mp3': calmMp3,
  'takbir.mp3': takbirMp3
}

let activeAudio: HTMLAudioElement | null = null
let activeFile: string | null = null

export function adhanAssetUrl(file: string): string {
  return ADHAN_URLS[file] ?? makkahMp3
}

export function stopAdhanAudio(): void {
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

export function playAdhanAudio(file: string, onEnded?: () => void): boolean {
  stopAdhanAudio()
  try {
    const audio = new Audio(adhanAssetUrl(file))
    activeAudio = audio
    activeFile = file
    audio.onended = () => {
      if (activeAudio === audio) {
        activeAudio = null
        activeFile = null
      }
      onEnded?.()
    }
    audio.onerror = () => {
      if (activeAudio === audio) {
        activeAudio = null
        activeFile = null
      }
      onEnded?.()
    }
    void audio.play().catch(() => {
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
 * Push the next 48h schedule to Android's native AlarmManager (when on Android)
 * and return the scheduled alarms.
 */
export function syncDeviceAlarms(settings: Settings | null | undefined, worship: WorshipStore): ScheduledAlarm[] {
  const alarms = buildUpcomingAlarms(new Date(), settings, worship)
  try {
    const bridge = (window as unknown as { SabilNative?: { scheduleAlarms?: (json: string) => void } }).SabilNative
    bridge?.scheduleAlarms?.(JSON.stringify(alarms))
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
  worship: WorshipStore
): ScheduledAlarm | null {
  // Look back 90 seconds so an alarm at minute boundary is never skipped
  const lookback = new Date(Date.now() - 95_000)
  const alarms = buildUpcomingAlarms(lookback, settings, worship)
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
