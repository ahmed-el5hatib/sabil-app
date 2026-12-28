import { cityTimeZoneFor } from '../../shared/prayer'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PlaylistItem } from '../../shared/playlists'
import type { AdhkarCategory, AppState, DownloadJob, DuaCategory, PlaybackPosition, Settings, WirdDay } from '../../shared/types'
import {
  loadWorshipStore,
  POST_ADHAN_DUA,
  saveWorshipStore,
  setPrayerStatusData,
  type ScheduledAlarm
} from '../../shared/worship'
import { playAdhanAudio, pollDueAlarms, stopAdhanAudio } from './lib/adhan-engine'
import { arabicError } from './lib/format'
import Adhkari from './components/Adhkari'
import DownloadTray from './components/DownloadTray'
import Duas from './components/Duas'
import ErrorBoundary from './components/ErrorBoundary'
import Home from './components/Home'
import Ibtihalat from './components/Ibtihalat'
import KhatmaScreen from './components/Khatma'
import Landing from './components/Landing'
import Lessons from './components/Lessons'
import Library from './components/Library'
import Logo from './components/Logo'
import Mushaf from './components/Mushaf'
import { Ltr } from './components/Num'
import Player, { type Track } from './components/Player'
import LiveRegion, { announce } from './components/LiveRegion'
import { installDialogFocusTrap } from './lib/dialog-focus'
import Playlists from './components/Playlists'
import Radio from './components/Radio'
import Salati from './components/Salati'
import Search from './components/Search'
import SettingsPanel from './components/Settings'
import ShareCard from './components/ShareCard'
import Sources from './components/Sources'
import Tilawat from './components/Tilawat'
import UpdateLine, { SidebarUpdate } from './components/UpdateLine'

type Tab =
  | 'home'
  | 'salati'
  | 'mushaf'
  | 'tilawat'
  | 'radio'
  | 'ibtihalat'
  | 'lessons'
  | 'wird'
  | 'adhkar'
  | 'playlists'
  | 'khatma'
  | 'duas'
  | 'library'
  | 'sources'
  | 'settings'

const TABS: Array<{ id: Tab; label: string }> = [
  // البودكاست أول القائمة: هو أول حاجة بيفتحها.
  { id: 'lessons', label: 'بودكاست' },
  { id: 'home', label: 'الرئيسية' },
  { id: 'salati', label: 'صلاتي' },
  { id: 'mushaf', label: 'المصحف' },
  { id: 'tilawat', label: 'التلاوات' },
  { id: 'radio', label: 'إذاعة القرآن' },
  { id: 'ibtihalat', label: 'ابتهالات' },
  { id: 'wird', label: 'وردي' },
  { id: 'adhkar', label: 'أذكاري' },
  { id: 'playlists', label: 'قوائمي' },
  { id: 'khatma', label: 'ختمة' },
  { id: 'duas', label: 'دعاء' },
  { id: 'library', label: 'المكتبة' },
  { id: 'sources', label: 'المصادر' },
  { id: 'settings', label: 'الإعدادات' }
]

const VALID_TABS = new Set<string>(TABS.map((t) => t.id))

export default function App(): React.JSX.Element {
  const [state, setState] = useState<AppState | null>(null)
  const [bootError, setBootError] = useState<string | null>(null)
  const [wird, setWird] = useState<WirdDay | null>(null)
  const [duas, setDuas] = useState<DuaCategory[]>([])
  const [adhkar, setAdhkar] = useState<AdhkarCategory[]>([])
  const [jobs, setJobs] = useState<DownloadJob[]>([])
  const [favorites, setFavorites] = useState<PlaylistItem[]>([])
  const [tab, setTabState] = useState<Tab>(() => {
    const initial = window.sabil.initialTab
    return initial && VALID_TABS.has(initial) ? (initial as Tab) : 'home'
  })
  /**
   * The pages he came through, newest last.
   *
   * Back used to reach Chromium, which had nothing to go back to and closed the
   * window. Now it walks this stack, and overlays close before a page does.
   */
  const trailRef = useRef<Tab[]>([])
  const tabRef = useRef<Tab>(tab)
  tabRef.current = tab
  const navigate = useCallback((next: Tab) => {
    if (next === tabRef.current) return
    trailRef.current = [...trailRef.current, tabRef.current].slice(-50)
    setTabState(next)
    announce(TABS.find((entry) => entry.id === next)?.label ?? next)
  }, [])

  // مصيدة التركيز للحوارات: مرة واحدة للتطبيق كله.
  useEffect(() => installDialogFocusTrap(), [])

  const [queue, setQueue] = useState<Track[]>([])
  const [queueIndex, setQueueIndex] = useState(0)
  const [recent, setRecent] = useState<PlaybackPosition[]>([])
  const [sharing, setSharing] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [focusChannel, setFocusChannel] = useState<string | null>(null)
  const [focusDuaCategory, setFocusDuaCategory] = useState<string | null>(null)
  const [startPage, setStartPage] = useState<number | null>(null)
  const [salatiSubTab, setSalatiSubTab] = useState<'tracker' | 'qibla' | 'report' | 'adhan' | undefined>(undefined)
  // الفئة اللي تتفتح في الأذكار لما تيجي من تاب تاني (بعد الصلاة من صلاتي)
  const [adhkarCategory, setAdhkarCategory] = useState<string | null>(null)
  const [activeAlarm, setActiveAlarm] = useState<ScheduledAlarm | null>(null)
  const [adhanPlayingNow, setAdhanPlayingNow] = useState(false)
  // How much of each day's wird is done, so the wird reminder only fires when
  // something is still unread.
  const [wirdDoneByDay, setWirdDoneByDay] = useState<Record<string, number>>({})

  // Back: close what is open first, then step to the page he came from. With
  // nothing left it stays put instead of closing the app.
  useEffect(() => {
    const off = window.sabil.onGoBack?.(() => {
      if (searchOpen) {
        setSearchOpen(false)
        return
      }
      if (sharing) {
        setSharing(false)
        return
      }
      const previous = trailRef.current[trailRef.current.length - 1]
      if (!previous) return
      trailRef.current = trailRef.current.slice(0, -1)
      setTabState(previous)
    })
    return () => off?.()
  }, [searchOpen, sharing])


  useEffect(() => {
    void window.sabil
      .wirdLog()
      .then((payload) => {
        const days = (payload as { days?: Record<string, string[]> })?.days ?? {}
        const counts: Record<string, number> = {}
        for (const [key, list] of Object.entries(days)) counts[key] = Array.isArray(list) ? list.length : 0
        setWirdDoneByDay(counts)
      })
      .catch(() => undefined)
  }, [wird])

  // Local 15-second Adhan & Worship Reminder scheduler (100% offline, native Windows notifications)
  useEffect(() => {
    if (!state?.settings) return
    const check = (): void => {
      const due = pollDueAlarms(state.settings, loadWorshipStore(), wirdDoneByDay)
      if (!due) return
      setActiveAlarm(due)
      const hasSound = due.sound !== 'silent'
      void window.sabil.notify?.(due.title, due.body, hasSound)
      if (hasSound) {
        setAdhanPlayingNow(true)
        playAdhanAudio(due.sound, () => setAdhanPlayingNow(false), { fadeIn: due.fadeIn !== false })
      }
    }
    const id = window.setInterval(check, 15_000)
    return () => window.clearInterval(id)
    // `wirdDoneByDay` لازم يكون هنا: الفحص بيقراه، ومن غيره الجدولة كانت
    // بتفضل شغالة بنسخة قديمة من ورد اليوم لحد ما الإعدادات تتغيّر.
  }, [state?.settings, wirdDoneByDay])

  const track = queue[queueIndex] ?? null

  const loadBoot = useCallback(async () => {
    setBootError(null)
    try {
      const [next, day, categories, adhkarCats, list, places, favs] = await Promise.all([
        window.sabil.state(),
        window.sabil.wird(),
        window.sabil.duas(),
        window.sabil.adhkar(),
        window.sabil.jobs(),
        window.sabil.positions(),
        window.sabil.favorites() as Promise<PlaylistItem[]>
      ])
      setState(next)
      setWird(day)
      setDuas(categories)
      setAdhkar(adhkarCats ?? [])
      setJobs(list)
      setRecent(places)
      setFavorites(favs ?? [])
    } catch (err) {
      setBootError(arabicError(String(err)))
    }
  }, [])

  useEffect(() => {
    void loadBoot()
    const offJobs = window.sabil.onJobs(setJobs)
    const offTools = window.sabil.onTools((tools) => setState((prev) => (prev ? { ...prev, tools } : prev)))
    return () => {
      offJobs()
      offTools()
    }
  }, [loadBoot])

  // Sync theme attribute on <html> for instant live switching without restart.
  useEffect(() => {
    const theme = state?.settings.theme ?? 'cream'
    if (theme === 'system') {
      document.documentElement.removeAttribute('data-theme')
    } else {
      document.documentElement.setAttribute('data-theme', theme)
    }
  }, [state?.settings.theme])

  // Ctrl+K / Cmd+K opens global search; Ctrl+1..9 switches main tabs; Esc/Space stops live Adhan.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (adhanPlayingNow && (event.key === 'Escape' || event.code === 'Space')) {
        const tag = (event.target as HTMLElement | null)?.tagName
        if (event.key === 'Escape' || (tag !== 'INPUT' && tag !== 'TEXTAREA')) {
          event.preventDefault()
          stopAdhanAudio()
          setAdhanPlayingNow(false)
          return
        }
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearchOpen((open) => !open)
        return
      }
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && /^[1-9]$/.test(event.key)) {
        const idx = Number(event.key) - 1
        if (TABS[idx]) {
          event.preventDefault()
          navigate(TABS[idx].id)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [adhanPlayingNow])

  const patchSettings = useCallback(async (patch: Partial<Settings>) => {
    const next = await window.sabil.updateSettings(patch)
    setState((prev) => (prev ? { ...prev, settings: next } : prev))
  }, [])

  const setChannels = useCallback((channels: AppState['channels']) => {
    setState((prev) => (prev ? { ...prev, channels } : prev))
  }, [])

  const refreshRecent = useCallback(() => {
    void window.sabil
      .positions()
      .then(setRecent)
      .catch(() => undefined)
  }, [])

  const playQueue = useCallback(
    (tracks: Track[], at = 0) => {
      if (tracks.length === 0) return
      setQueue(tracks)
      setQueueIndex(Math.max(0, Math.min(at, tracks.length - 1)))
      window.setTimeout(refreshRecent, 3000)
    },
    [refreshRecent]
  )

  const play = useCallback(
    (next: Track) => {
      setQueue((prev) => {
        const existingIndex = prev.findIndex((item) => item.videoId === next.videoId)
        if (existingIndex !== -1) {
          setQueueIndex(existingIndex)
          return prev
        }
        setQueueIndex(0)
        return [next, ...prev]
      })
      window.setTimeout(refreshRecent, 3000)
    },
    [refreshRecent]
  )

  const nextTrack = useCallback(() => {
    setQueueIndex((idx) => (idx + 1 < queue.length ? idx + 1 : idx))
  }, [queue.length])

  const prevTrack = useCallback(() => {
    setQueueIndex((idx) => (idx > 0 ? idx - 1 : 0))
  }, [])

  const favIds = useMemo(() => new Set(favorites.map((item) => item.videoId)), [favorites])

  const toggleFavorite = useCallback(async (item: PlaylistItem) => {
    try {
      const res = (await window.sabil.favoriteToggle(item)) as { favorites: PlaylistItem[] }
      setFavorites(res.favorites ?? [])
    } catch {
      // ignore
    }
  }, [])

  useEffect(() => {
    const auto = window.sabil.autoPlay
    if (!auto) return
    playQueue(
      [
        {
          videoId: auto,
          title: 'درس تجريبي للتأكد من المشغل في شريط سبيل الموحّد',
          channel: 'مصطفى حسني',
          durationSeconds: 757,
          kind: 'audio',
          localPath: window.sabil.localTest ?? null
        }
      ],
      0
    )
  }, [playQueue])

  if (bootError) {
    return (
      <div className="boot">
        <div className="card" style={{ maxWidth: 420, textAlign: 'center' }}>
          <Logo size={56} />
          <h1 className="card-title" style={{ marginTop: 14 }}>
            مش قادرين نفتح سبيل دلوقتي
          </h1>
          <p className="muted small">{bootError}</p>
          <button type="button" className="primary small" style={{ marginTop: 14 }} onClick={() => void loadBoot()}>
            جرّب تاني
          </button>
        </div>
      </div>
    )
  }

  if (!state) {
    return (
      <div className="boot">
        <Logo size={64} />
      </div>
    )
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <Logo size={44} />
          <div>
            <div className="brand-name">سبيل</div>
            <div className="brand-sub">ورد ودروس</div>
          </div>
        </div>

        <button type="button" className="sidebar-search" onClick={() => setSearchOpen(true)}>
          <span>دوّر في التطبيق…</span>
        </button>

        <nav className="nav">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`nav-item${tab === item.id ? ' active' : ''}`}
              onClick={() => navigate(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="sidebar-foot">
          <SidebarUpdate />
          <span>
            نسخة <Ltr>{state.version}</Ltr>
          </span>
        </div>
      </aside>

      <LiveRegion />
      <main className="main">
        {activeAlarm ? (
          <div className="adhan-live-banner" role="alert">
            <div className="adhan-live-text">
              <strong>{activeAlarm.title}</strong>
              <span className="muted small">{activeAlarm.body}</span>
              {activeAlarm.kind === 'adhan' ? (
                <span className="muted small">{POST_ADHAN_DUA.text}</span>
              ) : null}
            </div>
            <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
              {adhanPlayingNow ? (
                <button
                  type="button"
                  className="ghost-button small"
                  onClick={() => {
                    stopAdhanAudio()
                    setAdhanPlayingNow(false)
                  }}
                >
                  ⏹ إيقاف الأذان (<Ltr>Esc</Ltr>)
                </button>
              ) : null}
              {activeAlarm.prayer ? (
                <button
                  type="button"
                  className="primary small"
                  onClick={() => {
                    stopAdhanAudio()
                    setAdhanPlayingNow(false)
                    const next = setPrayerStatusData(loadWorshipStore(), activeAlarm.dayKey, activeAlarm.prayer!, 'ontime')
                    saveWorshipStore(next)
                    setActiveAlarm(null)
                  }}
                >
                  ✓ تمت الصلاة
                </button>
              ) : null}
              {activeAlarm.kind === 'eod' ? (
                <button
                  type="button"
                  className="primary small"
                  onClick={() => {
                    setSalatiSubTab('report')
                    navigate('salati')
                    setActiveAlarm(null)
                  }}
                >
                  افتح تقرير اليوم
                </button>
              ) : null}
              {activeAlarm.kind === 'adhkar-morning' || activeAlarm.kind === 'adhkar-evening' ? (
                <button
                  type="button"
                  className="primary small"
                  onClick={() => {
                    navigate('adhkar')
                    setActiveAlarm(null)
                  }}
                >
                  افتح أذكاري
                </button>
              ) : null}
              {activeAlarm.kind === 'friday-kahf' ? (
                <button
                  type="button"
                  className="primary small"
                  onClick={() => {
                    setStartPage(293)
                    navigate('mushaf')
                    setActiveAlarm(null)
                  }}
                >
                  افتح سورة الكهف
                </button>
              ) : null}
              <button
                type="button"
                className="ghost-button small"
                onClick={() => {
                  stopAdhanAudio()
                  setAdhanPlayingNow(false)
                  setActiveAlarm(null)
                }}
              >
                إغلاق
              </button>
            </div>
          </div>
        ) : null}
        <ErrorBoundary key={tab}>
          {tab === 'home' ? (
            <>
              <Landing
                wird={wird}
                recent={recent}
                settings={state.settings}
                favIds={favIds}
                onToggleFavorite={(item) => void toggleFavorite(item)}
                onSettings={(patch) => void patchSettings(patch)}
                onOpenWird={() => navigate('wird')}
                onOpenAdhkari={(category) => {
                  setAdhkarCategory(category ?? null)
                  navigate('adhkar')
                }}
                onOpenSalati={(sub) => {
                  setSalatiSubTab(sub)
                  navigate('salati')
                }}
                onOpenMushafPage={(page) => {
                  setStartPage(page)
                  navigate('mushaf')
                }}
                onOpenDuas={() => navigate('duas')}
                onPlay={play}
                onPlayQueue={playQueue}
              />
              <UpdateLine />
            </>
          ) : null}
          {tab === 'salati' ? (
            <Salati
              settings={state.settings}
              onSettings={patchSettings}
              cityTimeZone={cityTimeZoneFor(state.settings)}
              initialSubTab={salatiSubTab}
              onOpenMushaf={() => navigate('mushaf')}
              onOpenAdhkari={(category) => {
                setAdhkarCategory(category ?? null)
                navigate('adhkar')
              }}
              onOpenWird={() => navigate('wird')}
            />
          ) : null}
          {tab === 'radio' ? (
            <Radio activeTrackId={track?.videoId ?? null} onPlayQueue={playQueue} />
          ) : null}
          {tab === 'ibtihalat' ? (
            <Ibtihalat
              activeTrackId={track?.videoId ?? null}
              favIds={favIds}
              onToggleFavorite={(item) => void toggleFavorite(item)}
              onPlayQueue={playQueue}
            />
          ) : null}
          {tab === 'wird' ? (
            <>
              <Home
                wird={wird}
                recent={recent}
                audioOnly={state.settings.audioOnly}
                onShare={() => setSharing(true)}
                onPlay={play}
                cityTimeZone={cityTimeZoneFor(state.settings)}
              />
              <UpdateLine />
            </>
          ) : null}
          {tab === 'adhkar' ? <Adhkari categories={adhkar} initialCategory={adhkarCategory ?? undefined} cityTimeZone={cityTimeZoneFor(state.settings)} /> : null}
          {tab === 'mushaf' ? (
            <Mushaf settings={state.settings} onSettings={patchSettings} startPage={startPage} onPlay={play} cityTimeZone={cityTimeZoneFor(state.settings)} />
          ) : null}
          {tab === 'lessons' ? (
            <Lessons
              channels={state.channels}
              settings={state.settings}
              tools={state.tools}
              favIds={favIds}
              onToggleFavorite={(item) => void toggleFavorite(item)}
              onChannels={setChannels}
              onSettings={patchSettings}
              onOpenSettings={() => navigate('settings')}
              focusChannel={focusChannel}
              onPlay={play}
              onPlayQueue={playQueue}
            />
          ) : null}
          {tab === 'playlists' ? (
            <Playlists
              channels={state.channels.map((entry) => entry.name)}
              audioOnly={state.settings.audioOnly}
              favorites={favorites}
              onFavoritesChange={setFavorites}
              onPlay={play}
              onPlayAll={(tracks) => playQueue(tracks, 0)}
            />
          ) : null}
          {tab === 'khatma' ? (
            <KhatmaScreen
              onOpenPage={(page) => {
                setStartPage(page)
                navigate('mushaf')
              }}
            />
          ) : null}
          {tab === 'duas' ? <Duas categories={duas} initialCategory={focusDuaCategory} cityTimeZone={cityTimeZoneFor(state.settings)} /> : null}
          {tab === 'library' ? <Library cityTimeZone={cityTimeZoneFor(state.settings)} /> : null}
          {tab === 'tilawat' ? <Tilawat onPlay={play} /> : null}
          {tab === 'sources' ? <Sources /> : null}
          {tab === 'settings' ? (
            <SettingsPanel
              state={state}
              onSettings={patchSettings}
              onTools={(tools) => setState((prev) => (prev ? { ...prev, tools } : prev))}
              onRestored={() => void loadBoot()}
            />
          ) : null}
        </ErrorBoundary>
      </main>

      {track ? (
        <Player
          track={track}
          queue={queue}
          queueIndex={queueIndex}
          cookiesFromBrowser={state.settings.cookiesFromBrowser}
          volume={state.settings.volume}
          favored={favIds.has(track.videoId)}
          onToggleFavorite={() =>
            void toggleFavorite({
              videoId: track.videoId,
              title: track.title,
              channel: track.channel ?? '',
              durationSeconds: track.durationSeconds ?? 0,
              audioUrl: track.audioUrl ?? null,
              playlistId: track.playlistId ?? null
            })
          }
          onSelectIndex={setQueueIndex}
          onNext={nextTrack}
          onPrev={prevTrack}
          onCookiesChange={(browser) => patchSettings({ cookiesFromBrowser: browser })}
          onVolumeChange={(volume) => void patchSettings({ volume })}
          cityTimeZone={cityTimeZoneFor(state.settings)}
          onClose={() => {
            setQueue([])
            setQueueIndex(0)
            refreshRecent()
          }}
        />
      ) : null}

      {searchOpen ? (
        <Search
          channels={state.channels}
          duas={duas}
          audioOnly={state.settings.audioOnly}
          onClose={() => setSearchOpen(false)}
          onPlay={play}
          onPlayQueue={playQueue}
          onOpenChannel={(id) => {
            setFocusChannel(id)
            navigate('lessons')
          }}
          onOpenPage={(page) => {
            setStartPage(page)
            navigate('mushaf')
          }}
          onOpenDuas={(catId) => {
            setFocusDuaCategory(catId ?? null)
            navigate('duas')
          }}
          onOpenAdhkari={() => navigate('adhkar')}
        />
      ) : null}

      {sharing ? (
        <ShareCard
          payload={
            wird
              ? { kind: 'verse', text: wird.verse.text, reference: wird.verse.ref }
              : undefined
          }
          onClose={() => setSharing(false)}
        />
      ) : null}
      <DownloadTray
        jobs={jobs}
        onPlayJob={(job) => {
          if (!job.filePath) return
          playQueue(
            [
              {
                videoId: job.videoId || `file:${job.id}`,
                localPath: job.filePath,
                title: job.title,
                channel: job.channel ?? 'من التنزيلات',
                durationSeconds: null,
                kind: job.audioOnly ? 'audio' : 'video'
              }
            ],
            0
          )
        }}
      />
    </div>
  )
}
