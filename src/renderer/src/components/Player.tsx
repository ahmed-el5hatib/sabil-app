import { useCallback, useEffect, useRef, useState } from 'react'
import {
  addLessonNote,
  deleteLessonNote,
  loadLessonNotes,
  type LessonNote
} from '../../../shared/lesson-notes'
import { recordListenSeconds } from '../../../shared/stats'
import { dateKey } from '../../../shared/wird'
import { arabicError, clockTime, count, percentLabel, speedLabel, toArabicDigits } from '../lib/format'
import { Num } from './Num'
import Thumb from './Thumb'

export interface Track {
  videoId: string
  /** Optional YouTube playlist id when playing a whole series in the player. */
  playlistId?: string | null
  /** A file on this machine (downloaded lesson or test check). */
  localPath?: string | null
  /** Direct licensed audio URL (e.g. mp3quran.net or podcast RSS). */
  audioUrl?: string | null
  /** Optional resume position in seconds (e.g. from «كمّل اللي بدأته»). */
  startSeconds?: number | null
  title: string
  channel: string | null
  durationSeconds: number | null
  kind: 'audio' | 'video'
}

interface Props {
  track: Track
  queue: Track[]
  queueIndex: number
  cookiesFromBrowser: string | null
  volume?: number
  favored: boolean
  onToggleFavorite: () => void
  onSelectIndex: (index: number) => void
  onNext: () => void
  onPrev: () => void
  onCookiesChange: (browser: string | null) => Promise<void>
  onVolumeChange?: (volume: number) => void
  /** توقيت مدينة المستخدم: دقايق السماع بتتسجّل على يوم المدينة مش يوم الجهاز */
  cityTimeZone?: string
  onClose: () => void
}

interface WebviewElement extends HTMLElement {
  executeJavaScript: (code: string) => Promise<unknown>
  reload: () => void
  src: string
}

const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2]
const SLEEP_OPTIONS = [15, 30, 45, 60]
const BROWSERS = [
  { id: 'chrome', label: 'كروم' },
  { id: 'edge', label: 'إيدج' },
  { id: 'firefox', label: 'فايرفوكس' },
  { id: 'brave', label: 'بريف' },
  { id: 'chromium', label: 'كروميوم' },
  { id: 'opera', label: 'أوبرا' },
  { id: 'vivaldi', label: 'فيفالدي' }
]

const YT_PARTITION = 'persist:sabil-yt'

/** The longest whole-word prefix of `text` that fits `width` pixels in `font`. */
function fitToWidth(text: string, width: number, font: string): string {
  if (!Number.isFinite(width) || width <= 0) return text
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return text
  ctx.font = font
  if (ctx.measureText(text).width <= width) return text
  const words = text.trim().split(/\s+/)
  let kept = ''
  for (const word of words) {
    const next = kept ? `${kept} ${word}` : word
    if (ctx.measureText(`${next}…`).width > width) break
    kept = next
  }
  return kept ? `${kept}…` : words[0] ?? text
}

/**
 * Sabil's unified in-app player.
 *
 * - Downloaded/local files and licensed audio URLs play directly via native
 *   <audio>/<video> (100% offline for downloaded files).
 * - Live YouTube lessons/series play through a headless YouTube embed
 *   (controls=0) inside an isolated <webview> behind Sabil's own chrome.
 * - If YouTube challenges the embed, an in-app remedy bar offers browser
 *   cookies and in-app YouTube sign-in directly inside the player.
 * - Fixed-height bottom bar; nothing clips at 940×640 or any supported height.
 */
export default function Player({
  track,
  queue,
  queueIndex,
  cookiesFromBrowser,
  volume: initialVolume,
  favored,
  onToggleFavorite,
  onSelectIndex,
  onNext,
  onPrev,
  onCookiesChange,
  onVolumeChange,
  cityTimeZone,
  onClose
}: Props): React.JSX.Element {
  const mediaRef = useRef<HTMLVideoElement | null>(null)
  const webviewRef = useRef<WebviewElement | null>(null)
  const titleRef = useRef<HTMLDivElement | null>(null)
  const lastSavedAtRef = useRef<number>(0)
  const resumedForRef = useRef<string>('')
  const savedTargetRef = useRef<number>(0)
  const volSaveTimerRef = useRef<number | null>(null)
  const lastNonZeroVolRef = useRef<number>(1)
  const userPausedRef = useRef<boolean>(false)
  const showVideoRef = useRef<boolean>(track.kind === 'video')
  const wvReadyRef = useRef<boolean>(false)

  const execWv = useCallback((code: string): Promise<unknown> => {
    const wv = webviewRef.current
    if (!wv || !wvReadyRef.current) return Promise.resolve(undefined)
    try {
      return Promise.resolve(wv.executeJavaScript(code)).catch(() => undefined)
    } catch {
      return Promise.resolve(undefined)
    }
  }, [])

  const [mode, setMode] = useState<'local' | 'embed'>('embed')
  const [localSrc, setLocalSrc] = useState<string | null>(null)
  const [isOfflineCopy, setIsOfflineCopy] = useState(false)
  const [showVideo, setShowVideo] = useState(track.kind === 'video')
  const [showQueue, setShowQueue] = useState(false)
  const [notesOpen, setNotesOpen] = useState(false)
  const [noteDraft, setNoteDraft] = useState('')
  const [noteStampSec, setNoteStampSec] = useState(0)
  const [trackNotes, setTrackNotes] = useState<LessonNote[]>(() =>
    loadLessonNotes().filter((n) => n.videoId === track.videoId)
  )

  useEffect(() => {
    setTrackNotes(loadLessonNotes().filter((n) => n.videoId === track.videoId))
    setNotesOpen(false)
    setNoteDraft('')
  }, [track.videoId])

  const [playing, setPlaying] = useState(false)
  // Record active listening time for the local 28-day Worship & Learning Insights dashboard.
  useEffect(() => {
    if (!playing) return
    const timer = window.setInterval(() => recordListenSeconds(dateKey(new Date(), cityTimeZone), 15), 15_000)
    return () => window.clearInterval(timer)
  }, [playing, cityTimeZone])
  const [loading, setLoading] = useState(true)
  const [position, setPosition] = useState(0)
  const [duration, setDuration] = useState(track.durationSeconds ?? 0)
  const [rate, setRate] = useState(1)
  const [vol, setVol] = useState<number>(() => {
    if (typeof initialVolume === 'number' && Number.isFinite(initialVolume)) {
      return Math.max(0, Math.min(1, initialVolume))
    }
    try {
      const saved = Number(window.localStorage.getItem('sabil.volume'))
      if (Number.isFinite(saved) && saved >= 0 && saved <= 1) return saved
    } catch {
      // ignore
    }
    return 1
  })
  const [muted, setMuted] = useState(false)
  const volRef = useRef({ vol: 1, muted: false })
  volRef.current = { vol, muted }
  if (vol > 0.05) lastNonZeroVolRef.current = vol
  const [sleepMinutes, setSleepMinutes] = useState<number | null>(null)
  const [sleepAt, setSleepAt] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [challenged, setChallenged] = useState(false)
  const [manualRemedy, setManualRemedy] = useState(false)
  const [remedyBrowser, setRemedyBrowser] = useState(cookiesFromBrowser || 'chrome')
  const [remedyBusy, setRemedyBusy] = useState(false)
  const [embedNonce, setEmbedNonce] = useState(0)
  const [viewWidth, setViewWidth] = useState(() => (typeof window === 'undefined' ? 1120 : window.innerWidth))
  const [barTitle, setBarTitle] = useState(track.title)

  useEffect(() => {
    const onResize = (): void => setViewWidth(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // Fit bar title cleanly on a word boundary so it never slices mid-word.
  useEffect(() => {
    const element = titleRef.current
    if (!element) {
      setBarTitle(track.title)
      return
    }
    const style = getComputedStyle(element)
    const font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    const fitted = fitToWidth(track.title, element.clientWidth, font)
    setBarTitle(fitted || track.title)
  }, [track.title, viewWidth, track.channel, queue.length])

  useEffect(() => {
    setShowVideo(track.kind === 'video')
  }, [track.videoId, track.playlistId, track.kind])

  useEffect(() => {
    showVideoRef.current = showVideo
    if (mode !== 'embed' || !wvReadyRef.current) return
    const q = showVideo ? `'small', 'hd720'` : `'tiny', 'small'`
    void execWv(
      `(() => { const p = document.getElementById('movie_player'); if (p && p.setPlaybackQualityRange) { try { p.setPlaybackQualityRange(${q}); } catch {} } })()`
    )
  }, [showVideo, mode, execWv])

  useEffect(() => {
    if (cookiesFromBrowser) setRemedyBrowser(cookiesFromBrowser)
  }, [cookiesFromBrowser])

  // Check local downloaded file / licensed audio URL FIRST (100% offline-first).
  useEffect(() => {
    let alive = true
    setError(null)
    setChallenged(false)
    setManualRemedy(false)
    setLoading(true)
    setPlaying(false)
    setPosition(0)
    setDuration(track.durationSeconds ?? 0)
    resumedForRef.current = ''
    userPausedRef.current = false
    savedTargetRef.current = track.startSeconds && track.startSeconds > 3 ? track.startSeconds : 0

    void (async () => {
      try {
        const list = await window.sabil.positions().catch(() => [])
        const saved = list.find((item) => item.videoId === track.videoId)
        if (alive && saved && saved.seconds > 3) {
          savedTargetRef.current = saved.seconds
        }
      } catch {
        // ignore
      }

      if (track.audioUrl) {
        if (!alive) return
        setMode('local')
        setLocalSrc(track.audioUrl)
        setIsOfflineCopy(track.audioUrl.startsWith('file://'))
        setLoading(false)
        return
      }

      try {
        const local = await window.sabil.localMedia({
          videoId: track.videoId,
          localPath: track.localPath ?? null,
          kind: track.kind
        })
        if (!alive) return
        if (local?.url) {
          setMode('local')
          setLocalSrc(local.url)
          setIsOfflineCopy(true)
          setLoading(false)
          return
        }
      } catch {
        // fall through to headless embed
      }

      if (!alive) return
      if (!navigator.onLine) {
        setMode('local')
        setLocalSrc(null)
        setIsOfflineCopy(false)
        setLoading(false)
        setError('مفيش اتصال بالإنترنت لتشغيل الدرس ده. نزّله وقت ما يكون فيه نت وهيشتغل أوفلاين.')
        return
      }
      setMode('embed')
      setLocalSrc(null)
      setIsOfflineCopy(false)
    })()

    return () => {
      alive = false
    }
  }, [track.videoId, track.playlistId, track.localPath, track.audioUrl, track.kind, track.durationSeconds])

  const savePositionNow = useCallback(
    (seconds: number, total: number, force = false) => {
      if (!track.videoId || track.videoId.startsWith('radio:') || !Number.isFinite(seconds) || seconds < 3) return
      const now = Date.now()
      if (!force && now - lastSavedAtRef.current < 5000) return
      lastSavedAtRef.current = now
      void window.sabil
        .savePosition({
          videoId: track.videoId,
          title: track.title,
          channel: track.channel,
          seconds: Math.floor(seconds),
          durationSeconds: Number.isFinite(total) && total > 0 ? Math.floor(total) : track.durationSeconds,
          at: now,
          playlistId: track.playlistId ?? null,
          audioUrl: track.audioUrl ?? null
        })
        .catch(() => undefined)
    },
    [track.videoId, track.title, track.channel, track.durationSeconds, track.playlistId, track.audioUrl]
  )

  const handleFinished = useCallback(() => {
    if (track.videoId) {
      void window.sabil.clearPosition(track.videoId).catch(() => undefined)
    }
    setPlaying(false)
    onNext()
  }, [track.videoId, onNext])

  const latestPosRef = useRef({ pos: 0, dur: 0 })
  latestPosRef.current = { pos: position, dur: duration }
  useEffect(() => {
    return () => {
      savePositionNow(latestPosRef.current.pos, latestPosRef.current.dur, true)
    }
  }, [savePositionNow])

  // Sleep timer checker.
  useEffect(() => {
    if (!sleepAt) return
    const id = window.setInterval(() => {
      if (Date.now() >= sleepAt) {
        setSleepAt(null)
        setSleepMinutes(null)
        if (mode === 'local') {
          mediaRef.current?.pause()
        } else {
          void execWv(`document.querySelector('video')?.pause()`)
        }
        setPlaying(false)
      }
    }, 1000)
    return () => window.clearInterval(id)
  }, [sleepAt, mode])

  // Local <video>/<audio> event wiring.
  useEffect(() => {
    if (mode !== 'local') return
    const element = mediaRef.current
    if (!element) return
    const onTime = (): void => {
      setPosition(element.currentTime)
      if (Number.isFinite(element.duration) && element.duration > 0) setDuration(element.duration)
      savePositionNow(element.currentTime, element.duration)
    }
    element.addEventListener('timeupdate', onTime)
    element.addEventListener('ended', handleFinished)
    return () => {
      element.removeEventListener('timeupdate', onTime)
      element.removeEventListener('ended', handleFinished)
    }
  }, [mode, localSrc, savePositionNow, handleFinished])

  // Headless YouTube <webview> controller (controls=0 behind Sabil chrome).
  const embedUrl =
    mode === 'embed'
      ? track.videoId && !track.videoId.startsWith('pl:')
        ? `https://www.youtube.com/embed/${encodeURIComponent(track.videoId)}?controls=0&rel=0&modestbranding=1&iv_load_policy=3&playsinline=1&autoplay=1&disablekb=1&fs=0${
            track.playlistId ? `&list=${encodeURIComponent(track.playlistId)}` : ''
          }&_n=${embedNonce}`
        : track.playlistId
          ? `https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(track.playlistId)}&controls=0&rel=0&modestbranding=1&iv_load_policy=3&playsinline=1&autoplay=1&disablekb=1&fs=0&_n=${embedNonce}`
          : null
      : null

  useEffect(() => {
    if (mode !== 'embed' || !embedUrl) return
    const wv = webviewRef.current
    if (!wv) return
    let alive = true

    const onFailLoad = (event: Event): void => {
      const detail = event as Event & { errorCode?: number; isMainFrame?: boolean }
      if (detail.isMainFrame === false || detail.errorCode === -3) return
      if (!alive) return
      setLoading(false)
      setError('مفيش اتصال بيوتيوب دلوقتي. اتأكد من النت أو نزّل الدرس عشان يشتغل أوفلاين.')
    }

    const startedAt = Date.now()
    let everReady = false
    let autoKickTries = 0
    wvReadyRef.current = false

    const onDomReady = (): void => {
      if (!alive) return
      wvReadyRef.current = true
      const curVol = volRef.current.muted ? 0 : volRef.current.vol
      const curMuted = volRef.current.muted
      const qRange = showVideoRef.current ? `'small', 'hd720'` : `'tiny', 'small'`
      void execWv(`(() => {
          const st = document.createElement('style');
          st.textContent = '.ytp-chrome-top,.ytp-chrome-bottom,.ytp-watermark,.ytp-pause-overlay,.ytp-gradient-top,.ytp-gradient-bottom{display:none!important;opacity:0!important;pointer-events:none!important;}';
          document.head && document.head.appendChild(st);
          const p = document.getElementById('movie_player');
          if (p && p.setPlaybackQualityRange) { try { p.setPlaybackQualityRange(${qRange}); } catch {} }
          const v = document.querySelector('video');
          if (v) { v.volume = ${curVol}; v.muted = ${curMuted}; v.play().catch(() => {}); }
        })()`)
    }

    wv.addEventListener('did-fail-load', onFailLoad)
    wv.addEventListener('dom-ready', onDomReady)

    const poll = window.setInterval(() => {
      if (!alive) return
      if (!everReady && Date.now() - startedAt > 12_000) {
        setLoading(false)
        setChallenged(true)
        setError('التشغيل بياخد وقت طويل. جرّب «جرّب تاني» أو شغّله بكوكيز المتصفح.')
        return
      }
      if (!wvReadyRef.current) return
      const shouldKick = !userPausedRef.current && autoKickTries < 14
      const qRange = showVideoRef.current ? `'small', 'hd720'` : `'tiny', 'small'`
      void execWv(`(() => {
          const errEl = document.querySelector('.ytp-error-content-wrap-reason, .ytp-error-content-wrap-subreason, .ytp-error');
          const errText = errEl ? (errEl.textContent || '').trim() : '';
          const p = document.getElementById('movie_player');
          const v = document.querySelector('video');
          if (!v) {
            if (${shouldKick}) {
              const btn = document.querySelector('.ytp-large-play-button');
              if (btn) btn.click();
            }
            return { ready: false, errText };
          }
          if (${shouldKick} && v.paused && !v.ended && v.currentTime < 1) {
            if (p && p.setPlaybackQualityRange) { try { p.setPlaybackQualityRange(${qRange}); } catch {} }
            v.play().catch(() => {
              const btn = document.querySelector('.ytp-large-play-button');
              if (btn) btn.click();
            });
          }
          return {
            ready: true,
            errText,
            paused: v.paused,
            ended: v.ended,
            currentTime: Number.isFinite(v.currentTime) ? v.currentTime : 0,
            duration: Number.isFinite(v.duration) ? v.duration : 0,
            playbackRate: v.playbackRate || 1
          };
        })()`)
        .then((res) => {
          if (!alive || !res || typeof res !== 'object') return
          const snap = res as {
            ready: boolean
            errText?: string
            paused?: boolean
            ended?: boolean
            currentTime?: number
            duration?: number
          }
          if (snap.errText) {
            setLoading(false)
            setPlaying(false)
            setChallenged(true)
            setError('يوتيوب وقف تشغيل التضمين للدرس ده (محتاج جلسة متصفح أو تسجيل دخول).')
            return
          }
          if (!snap.ready) {
            autoKickTries += 1
            return
          }
          everReady = true
          if (snap.paused && !snap.ended && (snap.currentTime ?? 0) < 1) autoKickTries += 1
          setLoading(false)
          setError(null)
          setChallenged(false)
          const dur = snap.duration ?? 0
          const pos = snap.currentTime ?? 0
          if (dur > 0) setDuration(dur)
          setPosition(pos)
          setPlaying(!snap.paused && !snap.ended)

          if (resumedForRef.current !== track.videoId && dur > 0) {
            resumedForRef.current = track.videoId
            const target = savedTargetRef.current
            if (target > 3 && target < dur - 5) {
              void execWv(`(() => { const v = document.querySelector('video'); if (v) v.currentTime = ${target}; })()`)
              setPosition(target)
            }
            void execWv(
              `(() => { const p = document.getElementById('movie_player'); if (p && p.setPlaybackQualityRange) { try { p.setPlaybackQualityRange(${qRange}); } catch {} } const v = document.querySelector('video'); if (v) { v.playbackRate = ${rate}; v.volume = ${volRef.current.muted ? 0 : volRef.current.vol}; v.muted = ${volRef.current.muted}; } })()`
            )
          }

          if (!snap.paused && pos > 3) savePositionNow(pos, dur)
          if (snap.ended) handleFinished()
        })
        .catch(() => undefined)
    }, 350)

    return () => {
      alive = false
      wvReadyRef.current = false
      window.clearInterval(poll)
      wv.removeEventListener('did-fail-load', onFailLoad)
      wv.removeEventListener('dom-ready', onDomReady)
    }
  }, [mode, embedUrl, track.videoId, rate, savePositionNow, handleFinished, execWv])

  const togglePlay = (): void => {
    if (mode === 'local') {
      const el = mediaRef.current
      if (!el) return
      if (el.paused) {
        void el.play().catch(() => setError('مش قادرين نشغّل الملف دلوقتي. جرّب تاني.'))
      } else {
        el.pause()
        savePositionNow(el.currentTime, el.duration, true)
      }
      return
    }
    void execWv(`(() => {
        const v = document.querySelector('video');
        if (!v) return false;
        if (v.paused) { v.play().catch(() => {}); return true; }
        v.pause();
        return false;
      })()`)
      .then((nextPlaying) => {
        if (typeof nextPlaying === 'boolean') {
          userPausedRef.current = !nextPlaying
          setPlaying(nextPlaying)
          if (!nextPlaying) savePositionNow(position, duration, true)
        }
      })
  }

  const seekTo = (value: number): void => {
    const clamped = Math.max(0, Math.min(duration || 1e9, value))
    setPosition(clamped)
    if (mode === 'local') {
      if (mediaRef.current) mediaRef.current.currentTime = clamped
    } else {
      void execWv(`(() => { const v = document.querySelector('video'); if (v) v.currentTime = ${clamped}; })()`)
    }
  }

  const skip = (bySeconds: number): void => seekTo(position + bySeconds)

  const changeRate = (value: number): void => {
    setRate(value)
    if (mode === 'local') {
      if (mediaRef.current) mediaRef.current.playbackRate = value
    } else {
      void execWv(`(() => { const v = document.querySelector('video'); if (v) v.playbackRate = ${value}; })()`)
    }
  }

  const applyCookiesRemedy = async (): Promise<void> => {
    setRemedyBusy(true)
    setError(null)
    try {
      await onCookiesChange(remedyBrowser)
      const source = await window.sabil.streamWithCookies({
        videoId: track.videoId,
        kind: showVideo ? 'video' : 'audio',
        browser: remedyBrowser
      })
      setMode('local')
      setLocalSrc(source.url)
      setIsOfflineCopy(source.local)
      setChallenged(false)
      setManualRemedy(false)
      setLoading(false)
    } catch (err) {
      setError(arabicError(String(err)))
      setChallenged(true)
    } finally {
      setRemedyBusy(false)
    }
  }

  const openInAppSignIn = async (): Promise<void> => {
    setRemedyBusy(true)
    try {
      await window.sabil.youtubeSignIn()
      setChallenged(false)
      setManualRemedy(false)
      setError(null)
      setLoading(true)
      setMode('embed')
      setEmbedNonce((n) => n + 1)
    } finally {
      setRemedyBusy(false)
    }
  }

  const applyVolume = useCallback(
    (nextVol: number, nextMuted: boolean) => {
      const clamped = Math.max(0, Math.min(1, nextVol))
      setVol(clamped)
      setMuted(nextMuted)
      const effective = nextMuted ? 0 : clamped
      if (mode === 'local') {
        const el = mediaRef.current
        if (el) {
          el.muted = nextMuted
          el.volume = effective
        }
      } else {
        void execWv(
          `(() => { const v = document.querySelector('video'); if (v) { v.muted = ${nextMuted}; v.volume = ${effective}; } })()`
        )
      }
      try {
        window.localStorage.setItem('sabil.volume', String(clamped))
      } catch {
        // ignore
      }
      if (onVolumeChange) {
        if (volSaveTimerRef.current) window.clearTimeout(volSaveTimerRef.current)
        volSaveTimerRef.current = window.setTimeout(() => {
          onVolumeChange(Number(clamped.toFixed(2)))
        }, 350)
      }
    },
    [mode, onVolumeChange]
  )

  const toggleMute = (): void => {
    if (muted || vol === 0) {
      applyVolume(vol === 0 ? lastNonZeroVolRef.current || 0.8 : vol, false)
    } else {
      applyVolume(vol, true)
    }
  }

  // Desktop media keyboard shortcuts (Space = play/pause, Arrows = seek/volume, M = mute, V = video/audio).
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (event.code === 'Space') {
        event.preventDefault()
        togglePlay()
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        skip(15)
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        skip(-15)
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        applyVolume(vol + 0.1, false)
      } else if (event.key === 'ArrowDown') {
        event.preventDefault()
        applyVolume(vol - 0.1, vol - 0.1 <= 0.01)
      } else if (event.key.toLowerCase() === 'm') {
        toggleMute()
      } else if (event.key.toLowerCase() === 'v') {
        setShowVideo((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // البث المباشر مالوش مدة ولا تقديم — الشريط بيبقى مضلّل
  const isLiveRadio = track.videoId.startsWith('radio:')
  const remaining = Math.max(0, duration - position)
  const hasPrev = queueIndex > 0
  const hasNext = queueIndex + 1 < queue.length

  return (
    <section className="player-shell" aria-label="المشغل">
      {notesOpen ? (
        <div className="player-queue-drawer player-notes-drawer" role="region" aria-label="فوائد الدرس">
          <div className="player-queue-head">
            <span className="card-title" style={{ margin: 0, fontSize: 16 }}>
              فوائد الدرس (<Num>{count(trackNotes.length)}</Num>) · عند <Num>{clockTime(noteStampSec)}</Num>
            </span>
            <button type="button" className="icon-button" onClick={() => setNotesOpen(false)} title="اقفل الفوائد">
              ✕
            </button>
          </div>
          <div className="player-note-compose">
            <input
              className="input"
              style={{ flex: 1 }}
              value={noteDraft}
              autoFocus
              placeholder="اكتب فائدة سمعتها في اللحظة دي…"
              onChange={(e) => setNoteDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && noteDraft.trim()) {
                  const all = addLessonNote({
                    videoId: track.videoId,
                    playlistId: track.playlistId ?? null,
                    audioUrl: track.audioUrl ?? null,
                    title: track.title,
                    channel: track.channel,
                    seconds: noteStampSec,
                    text: noteDraft
                  })
                  setTrackNotes(all.filter((n) => n.videoId === track.videoId))
                  setNoteDraft('')
                }
              }}
            />
            <button
              type="button"
              className="primary small"
              disabled={!noteDraft.trim()}
              onClick={() => {
                const all = addLessonNote({
                  videoId: track.videoId,
                  playlistId: track.playlistId ?? null,
                  audioUrl: track.audioUrl ?? null,
                  title: track.title,
                  channel: track.channel,
                  seconds: noteStampSec,
                  text: noteDraft
                })
                setTrackNotes(all.filter((n) => n.videoId === track.videoId))
                setNoteDraft('')
              }}
            >
              احفظ
            </button>
          </div>
          {trackNotes.length > 0 ? (
            <ul className="player-queue-list">
              {trackNotes.map((entry) => (
                <li key={entry.id} className="player-note-row">
                  <button
                    type="button"
                    className="player-note-jump"
                    onClick={() => seekTo(entry.seconds)}
                    title="ارجع للثانية دي"
                  >
                    <span className="player-badge">
                      <Num>{clockTime(entry.seconds)}</Num>
                    </span>
                    <span className="player-note-text">{entry.text}</span>
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => setTrackNotes(deleteLessonNote(entry.id).filter((n) => n.videoId === track.videoId))}
                    title="حذف الفائدة"
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {showQueue && queue.length > 1 ? (
        <div className="player-queue-drawer" role="region" aria-label="قائمة التشغيل الحالية">
          <div className="player-queue-head">
            <span className="card-title" style={{ margin: 0, fontSize: 16 }}>
              قائمة التشغيل (<Num>{count(queue.length)}</Num>)
            </span>
            <button type="button" className="icon-button" onClick={() => setShowQueue(false)} title="اقفل القائمة">
              ✕
            </button>
          </div>
          <ul className="player-queue-list">
            {queue.map((item, idx) => (
              <li key={`${item.videoId}-${idx}`} className={idx === queueIndex ? 'active' : ''}>
                <button type="button" className="player-queue-item" onClick={() => onSelectIndex(idx)}>
                  <Thumb videoId={item.videoId} playlistId={item.playlistId} title={item.title} subtitle={item.channel} size="sm" />
                  <span className="player-queue-text">
                    <span className="player-queue-title">{item.title}</span>
                    {item.channel ? <span className="muted small">{item.channel}</span> : null}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className={`player-stage${showVideo ? ' open' : ' hidden'}`}>
        {mode === 'local' ? (
          <video
            ref={mediaRef}
            className="player-media"
            src={localSrc ?? undefined}
            onLoadedMetadata={(event) => {
              const el = event.currentTarget
              if (Number.isFinite(el.duration) && el.duration > 0) setDuration(el.duration)
              el.playbackRate = rate
              el.muted = volRef.current.muted
              el.volume = volRef.current.muted ? 0 : volRef.current.vol
              setLoading(false)
              if (resumedForRef.current !== track.videoId) {
                resumedForRef.current = track.videoId
                const target = savedTargetRef.current
                if (target > 3 && target < (el.duration || Infinity) - 5) {
                  el.currentTime = target
                  setPosition(target)
                }
              }
              void el.play().catch(() => setError('مش قادرين نشغّل الملف دلوقتي. جرّب تاني.'))
            }}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onError={() => {
              setLoading(false)
              setPlaying(false)
              setError('الملف مش راضي يشتغل دلوقتي. جرّب تاني أو أعد تنزيله.')
            }}
          />
        ) : embedUrl ? (
          <div className="player-webview-wrap">
            <webview
              ref={webviewRef as unknown as React.RefObject<HTMLElement>}
              className="player-webview"
              src={embedUrl}
              partition={YT_PARTITION}
            />
            <button
              type="button"
              className="player-webview-shield"
              onClick={togglePlay}
              aria-label={playing ? 'وقف التشغيل' : 'شغّل الدرس'}
            />
          </div>
        ) : null}
      </div>

      {error || challenged || manualRemedy ? (
        <div className="player-remedy" role="alert">
          <span className="player-error-msg">
            {error ?? 'لو يوتيوب طلب تسجيل دخول أو تحقق، اختار المتصفح أو سجّل الدخول جوّه التطبيق.'}
          </span>
          {challenged || manualRemedy ? (
            <div className="player-remedy-actions">
              {track.videoId && !track.videoId.startsWith('pl:') ? (
                <>
                  <select
                    className="player-select"
                    value={remedyBrowser}
                    onChange={(e) => setRemedyBrowser(e.target.value)}
                    aria-label="اختار المتصفح لكوكيز يوتيوب"
                  >
                    {BROWSERS.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="player-remedy-btn"
                    disabled={remedyBusy}
                    onClick={() => void applyCookiesRemedy()}
                  >
                    {remedyBusy ? 'بيجرّب…' : 'شغّل بكوكيز المتصفح'}
                  </button>
                </>
              ) : null}
              <button
                type="button"
                className="player-remedy-btn ghost"
                disabled={remedyBusy}
                onClick={() => void openInAppSignIn()}
              >
                سجّل الدخول جوّه التطبيق
              </button>
              <button
                type="button"
                className="player-remedy-btn ghost"
                disabled={remedyBusy}
                onClick={() => {
                  setError(null)
                  setChallenged(false)
                  setManualRemedy(false)
                  setLoading(true)
                  setEmbedNonce((n) => n + 1)
                }}
              >
                جرّب تاني
              </button>
              {manualRemedy && !challenged ? (
                <button
                  type="button"
                  className="player-remedy-btn ghost"
                  onClick={() => setManualRemedy(false)}
                >
                  إخفاء
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="player-bar-global">
        {isLiveRadio ? (
          <div className="player-live-row">
            <span className="player-live-dot" aria-hidden="true" />
            <strong>مباشر</strong>
            <span className="muted small">بث مباشر — مفيش تقديم ولا تأخير</span>
          </div>
        ) : (
        <div className="player-seek">
          <span className="player-time">
            <Num>{clockTime(position)}</Num>
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(1, duration)}
            step={1}
            value={Math.min(position, duration || position)}
            onChange={(event) => seekTo(Number(event.target.value))}
            aria-label="موضع التشغيل"
          />
          <span className="player-time player-remaining">
            {duration > 0 ? (
              <>
                باقي <Num>{clockTime(remaining)}</Num>
              </>
            ) : loading ? (
              'بيجهّز…'
            ) : (
              <Num>٠:٠٠</Num>
            )}
          </span>
        </div>
        )}

        <div className="player-bottom-row">
          <div className="player-info">
            <Thumb videoId={track.videoId} playlistId={track.playlistId} title={track.title} subtitle={track.channel} size="cover" />
            <div className="player-text">
              <div className="player-title" ref={titleRef} title={track.title}>
                {barTitle}
              </div>
              <div className="player-sub">
                <span>{track.channel ?? ''}</span>
                {isOfflineCopy ? <span className="player-badge">أوفلاين</span> : null}
              </div>
            </div>
          </div>

          <div className="player-controls">
            {queue.length > 1 ? (
              <button type="button" className="icon-button" disabled={!hasPrev} onClick={onPrev} title="الدرس اللي قبله">
                ⏮
              </button>
            ) : null}
            <button type="button" className="icon-button" onClick={() => skip(-15)} title="ارجع ١٥ ثانية">
              ↺<Num>{toArabicDigits(15)}</Num>
            </button>
            <button type="button" className="play-button" onClick={togglePlay} title={playing ? 'وقف' : 'شغّل'}>
              {playing ? '❚❚' : '▶'}
            </button>
            <button type="button" className="icon-button" onClick={() => skip(15)} title="قدّم ١٥ ثانية">
              <Num>{toArabicDigits(15)}</Num>↻
            </button>
            {queue.length > 1 ? (
              <button type="button" className="icon-button" disabled={!hasNext} onClick={onNext} title="الدرس اللي بعده">
                ⏭
              </button>
            ) : null}

            <button
              type="button"
              className={`icon-button${favored ? ' active-gold' : ''}`}
              onClick={onToggleFavorite}
              title={favored ? 'شيل من المفضلة' : 'أضف للمفضلة'}
            >
              {favored ? '★' : '☆'}
            </button>

            <button
              type="button"
              className={`icon-button${notesOpen || trackNotes.length > 0 ? ' active-gold' : ''}`}
              onClick={() => {
                if (!notesOpen) setNoteStampSec(Math.floor(position))
                setNotesOpen((v) => !v)
              }}
              title="سجّل فائدة عند التوقيت الحالي"
            >
              + فائدة{trackNotes.length > 0 ? ` (${toArabicDigits(trackNotes.length)})` : ''}
            </button>

            <button
              type="button"
              className={`icon-button${showVideo ? ' active-gold' : ''}`}
              onClick={() => setShowVideo((v) => !v)}
              title={showVideo ? 'إخفاء الفيديو (صوت بس)' : 'إظهار الفيديو'}
            >
              {showVideo ? 'فيديو' : 'صوت'}
            </button>

            <div className="player-volume" role="group" aria-label="مستوى الصوت">
              <button
                type="button"
                className={`icon-button${muted || vol === 0 ? ' active-gold' : ''}`}
                onClick={toggleMute}
                title={muted || vol === 0 ? 'إلغاء الكتم (M)' : 'كتم الصوت (M)'}
                aria-label={muted || vol === 0 ? 'إلغاء الكتم' : 'كتم الصوت'}
              >
                {muted || vol === 0 ? '🔇' : vol < 0.5 ? '🔉' : '🔊'}
              </button>
              <input
                type="range"
                className="player-volume-slider"
                min={0}
                max={100}
                step={5}
                value={muted ? 0 : Math.round(vol * 100)}
                onChange={(e) => {
                  const pct = Number(e.target.value)
                  applyVolume(pct / 100, pct === 0)
                }}
                aria-label="مستوى الصوت"
                title={`الصوت ${percentLabel(muted ? 0 : Math.round(vol * 100))}`}
              />
            </div>

            <select
              className="player-select"
              value={rate}
              onChange={(event) => changeRate(Number(event.target.value))}
              aria-label="السرعة"
              title="السرعة"
            >
              {RATES.map((value) => (
                <option key={value} value={value}>
                  {speedLabel(value)}×
                </option>
              ))}
            </select>

            <select
              className="player-select"
              value={sleepMinutes ? String(sleepMinutes) : 'off'}
              onChange={(event) => {
                const val = event.target.value
                if (val === 'off') {
                  setSleepMinutes(null)
                  setSleepAt(null)
                } else {
                  const minutes = Number(val)
                  setSleepMinutes(minutes)
                  setSleepAt(Date.now() + minutes * 60_000)
                }
              }}
              aria-label="مؤقت النوم"
              title="مؤقت النوم"
            >
              <option value="off">مؤقت النوم: مقفول</option>
              {SLEEP_OPTIONS.map((minutes) => (
                <option key={minutes} value={String(minutes)}>
                  {count(minutes, true)} دقيقة
                </option>
              ))}
            </select>

            {queue.length > 1 ? (
              <button
                type="button"
                className={`icon-button${showQueue ? ' active-gold' : ''}`}
                onClick={() => setShowQueue((v) => !v)}
                title="قائمة التشغيل"
              >
                القائمة (<Num>{toArabicDigits(queue.length)}</Num>)
              </button>
            ) : null}

            {mode === 'embed' ? (
              <button
                type="button"
                className={`icon-button${manualRemedy || challenged ? ' active-gold' : ''}`}
                onClick={() => setManualRemedy((v) => !v)}
                title="لو يوتيوب طلب تسجيل دخول أو كوكيز"
              >
                كوكيز
              </button>
            ) : null}

            <button type="button" className="icon-button" onClick={onClose} title="اقفل المشغل">
              ✕
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
