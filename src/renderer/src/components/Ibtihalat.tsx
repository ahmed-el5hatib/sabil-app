import { useEffect, useMemo, useState } from 'react'
import {
  BURDA_TITLE,
  BURDA_VIDEOS,
  IBTIHAL_CATEGORIES,
  IBTIHALAT,
  IBTIHAL_SOURCES,
  MUBTAHILIN,
  ibtihalAudioUrl,
  ibtihalOfTheDay,
  ibtihalatCountBySheikh,
  type IbtihalCategory,
  type IbtihalItem
} from '../../../shared/ibtihalat'
import type { PlaylistItem } from '../../../shared/playlists'
import { highlightSegments } from '../../../shared/library-core'
import { normaliseArabic } from '../lib/arabic'
import { arabicError, count, humanDuration, toArabicDigits } from '../lib/format'
import { Num } from './Num'
import EmptyState from './EmptyState'
import type { Track } from './Player'

interface Props {
  activeTrackId?: string | null
  favIds: Set<string>
  onToggleFavorite: (item: PlaylistItem) => void
  onPlayQueue: (tracks: Track[], at: number) => void
}

interface NativeDownloadBridge {
  downloadStartMeta?: (url: string, name: string, title: string, subtitle: string) => void
  downloadHas?: (name: string) => boolean
}

function getNativeBridge(): NativeDownloadBridge | null {
  if (typeof window === 'undefined') return null
  const win = window as unknown as { SabilNative?: NativeDownloadBridge }
  return win.SabilNative ?? null
}

function ibtihalFileName(item: IbtihalItem): string {
  return `${item.title} - ${item.sheikhName}.mp3`
}

function ibtihalTrackId(item: IbtihalItem): string {
  return `ibtihal:${item.id}`
}

function itemToTrack(item: IbtihalItem): Track {
  return {
    videoId: ibtihalTrackId(item),
    audioUrl: ibtihalAudioUrl(item),
    title: item.title,
    channel: item.sheikhName,
    durationSeconds: item.durationSeconds,
    kind: 'audio'
  }
}

function itemToPlaylistItem(item: IbtihalItem): PlaylistItem {
  return {
    videoId: ibtihalTrackId(item),
    title: item.title,
    channel: item.sheikhName,
    durationSeconds: item.durationSeconds,
    audioUrl: ibtihalAudioUrl(item)
  }
}

const CATEGORY_LABELS: Record<IbtihalCategory, string> = {
  fajr: 'ابتهال فجر',
  prophetic: 'مدح النبي ﷺ',
  munajah: 'مناجاة ودعاء',
  ramadan: 'رمضان',
  rare: 'نادر'
}

/**
 * ابتهالات الفجر والسكينة — صوت بشري خالص ١٠٠٪ (بدون موسيقى أو آلات).
 *
 * Shared single-source screen across Desktop and Android; every track streams
 * directly from audited archive.org MP3 recordings with full background playback
 * and one-tap offline downloads.
 */
export default function Ibtihalat({
  activeTrackId,
  favIds,
  onToggleFavorite,
  onPlayQueue
}: Props): React.JSX.Element {
  const [sheikhId, setSheikhId] = useState<string>('all')
  const [cat, setCat] = useState<IbtihalCategory | 'all' | 'fav'>('all')
  const [query, setQuery] = useState('')
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine))
  const [offlineWarn, setOfflineWarn] = useState(false)
  const [dlFeedback, setDlFeedback] = useState<Record<string, string>>({})

  useEffect(() => {
    const on = (): void => {
      setOnline(true)
      setOfflineWarn(false)
    }
    const off = (): void => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  const featured = useMemo(() => ibtihalOfTheDay(), [])
  const fajrQueue = useMemo(() => IBTIHALAT.filter((x) => x.category === 'fajr' || x.featured), [])

  const favCount = useMemo(
    () => IBTIHALAT.filter((item) => favIds.has(ibtihalTrackId(item))).length,
    [favIds]
  )

  const filtered = useMemo(() => {
    const needle = normaliseArabic(query.trim())
    return IBTIHALAT.filter((item) => {
      if (sheikhId !== 'all' && item.sheikhId !== sheikhId) return false
      if (cat === 'fav' && !favIds.has(ibtihalTrackId(item))) return false
      if (cat !== 'all' && cat !== 'fav' && item.category !== cat) return false
      if (!needle) return true
      return (
        normaliseArabic(item.title).includes(needle) ||
        normaliseArabic(item.sheikhName).includes(needle) ||
        normaliseArabic(item.subtitle).includes(needle)
      )
    })
  }, [sheikhId, cat, query, favIds])

  const isSavedOnAndroid = (item: IbtihalItem): boolean => {
    try {
      return Boolean(getNativeBridge()?.downloadHas?.(ibtihalFileName(item)))
    } catch {
      return false
    }
  }

  const startList = (list: IbtihalItem[], idx: number): void => {
    const chosen = list[idx]
    if (!online && chosen && !isSavedOnAndroid(chosen)) {
      setOfflineWarn(true)
      return
    }
    setOfflineWarn(false)
    onPlayQueue(list.map(itemToTrack), Math.max(0, idx))
  }

  // ابتهالات من قنوات: تُقرأ وقت الفتح، والاختيار هو اختياره هو.
  const [sourceId, setSourceId] = useState<string | null>(null)
  const [sourceItems, setSourceItems] = useState<Array<{ videoId: string; title: string; durationSeconds: number | null }>>([])
  const [sourceBusy, setSourceBusy] = useState(false)
  const [sourceError, setSourceError] = useState<string | null>(null)

  const loadSource = async (id: string): Promise<void> => {
    setSourceId(id)
    setSourceBusy(true)
    setSourceError(null)
    setSourceItems([])
    try {
      const list = (await window.sabil.ibtihalSource(id)) as Array<{ videoId: string; title: string; durationSeconds: number | null }>
      setSourceItems(Array.isArray(list) ? list : [])
    } catch (err) {
      setSourceError(arabicError(String(err)))
    } finally {
      setSourceBusy(false)
    }
  }

  const playBurda = (index: number): void => {
    const tracks: Track[] = BURDA_VIDEOS.map((entry) => ({
      videoId: entry.videoId,
      title: `${BURDA_TITLE} — ${entry.mubtahil}`,
      channel: entry.mubtahil,
      durationSeconds: null,
      kind: 'audio'
    }))
    onPlayQueue(tracks, Math.max(0, index))
  }

  const playSource = (index: number): void => {
    const chosen = IBTIHAL_SOURCES.find((entry) => entry.id === sourceId)
    const tracks: Track[] = sourceItems.map((entry) => ({
      videoId: entry.videoId,
      title: entry.title,
      channel: chosen?.name ?? 'ابتهالات',
      durationSeconds: entry.durationSeconds,
      kind: 'audio'
    }))
    onPlayQueue(tracks, Math.max(0, index))
  }

  const startDownload = (item: IbtihalItem): void => {
    const url = ibtihalAudioUrl(item)
    const native = getNativeBridge()
    if (native?.downloadStartMeta) {
      native.downloadStartMeta(url, ibtihalFileName(item), item.title, item.sheikhName)
      setDlFeedback((prev) => ({ ...prev, [item.id]: 'بينزّل…' }))
      return
    }
    const desktopStart = (
      window as unknown as {
        sabil?: {
          startDownload?: (req: {
            url: string
            videoId: string
            title: string
            channel: string
            scope: 'single'
            quality: 'audio'
            audioOnly: true
            sourceKind: 'licensed'
          }) => Promise<unknown>
        }
      }
    ).sabil?.startDownload
    if (desktopStart) {
      setDlFeedback((prev) => ({ ...prev, [item.id]: 'بينزّل…' }))
      void desktopStart({
        url,
        videoId: ibtihalTrackId(item),
        title: item.title,
        channel: item.sheikhName,
        scope: 'single',
        quality: 'audio',
        audioOnly: true,
        sourceKind: 'licensed'
      })
        .then(() => setDlFeedback((prev) => ({ ...prev, [item.id]: 'في التنزيلات' })))
        .catch(() => setDlFeedback((prev) => ({ ...prev, [item.id]: 'تعذر التنزيل' })))
    }
  }

  const activeSheikh = MUBTAHILIN.find((m) => m.id === sheikhId) ?? null

  return (
    <section className="page ibtihalat">
      <header className="page-head">
        <div>
          <h1 className="display">ابتهالات</h1>
          <p className="muted">
            مكتبة منتقاة من ابتهالات كبار مشايخ الإذاعة المصرية (<Num>{count(IBTIHALAT.length, true)}</Num> ابتهالاً) —
            صوت بشري خالص بدون أي موسيقى أو إيقاع.
          </p>
        </div>
      </header>

      {!online || offlineWarn ? (
        <p className="notice">
          تشغيل الابتهال أول مرة يحتاج اتصالًا بالإنترنت — وأي ابتهال تضغط عليه «نزّل» يُحفظ على جهازك ويشتغل أوفلاين
          بالكامل.
        </p>
      ) : null}

      <article className="card ibtihalat-hero">
        <div className="ibtihalat-pure-badge">
          <span aria-hidden="true">✦</span>
          <span>صوت بشري خالص ١٠٠٪ · بدون موسيقى ولا آلات</span>
        </div>
        <div className="ibtihalat-hero-top">
          <div>
            <span className="ibtihalat-hero-kicker">ابتهال اليوم · {featured.sheikhName}</span>
            <h2 className="display" style={{ margin: '2px 0 0', fontSize: 24, color: 'var(--on-navy)' }}>
              {featured.title}
            </h2>
            <p className="muted small" style={{ margin: '4px 0 0' }}>
              {featured.subtitle} · <Num>{humanDuration(featured.durationSeconds)}</Num>
            </p>
          </div>
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <button
              type="button"
              className="radio-hero-btn"
              onClick={() => {
                const at = IBTIHALAT.findIndex((x) => x.id === featured.id)
                startList(IBTIHALAT, at >= 0 ? at : 0)
              }}
            >
              {activeTrackId === ibtihalTrackId(featured) ? '● يعمل الآن' : '▶ استمع الآن'}
            </button>
            <button
              type="button"
              className="ibtihalat-hero-ghost"
              onClick={() => startList(fajrQueue, 0)}
            >
              ▶ باقة الفجر متواصلة
            </button>
          </div>
        </div>
      </article>

      {/* البردة: طلبها بالاسم، فبتتقري كحاجة قائمة بذاتها مش فيديو شارد. */}
      <article className="card ibtihal-feature">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <h2 className="card-title" style={{ margin: 0 }}>
            {BURDA_TITLE}
          </h2>
          <button type="button" className="primary small" onClick={() => playBurda(0)}>
            ▶ اسمع الخمسة
          </button>
        </div>
        <p className="muted small" style={{ margin: '4px 0 8px' }}>
          خمس تسجيلات بصوت ومجموعة، كل واحد باسم صاحبه — من غير آلات.
        </p>
        <ul className="ibtihal-source-list">
          {BURDA_VIDEOS.map((entry, index) => (
            <li key={entry.videoId}>
              <button type="button" className="link" onClick={() => playBurda(index)}>
                ▶ {entry.mubtahil}
              </button>
              <span className="muted small">{entry.note}</span>
            </li>
          ))}
        </ul>
      </article>

      <article className="card">
        <h2 className="card-title" style={{ margin: 0 }}>
          ابتهالات من قنوات
        </h2>
        <p className="muted small" style={{ margin: '4px 0 8px' }}>
          القنوات دي هو اللي اختارها؛ التطبيق بيعرض اللي فيها وقت الفتح ومش بيحكم بنفسه على الصوت.
        </p>
        <div className="chips" style={{ flexWrap: 'wrap' }}>
          {IBTIHAL_SOURCES.map((source) => (
            <button
              key={source.id}
              type="button"
              className={`chip${sourceId === source.id ? ' active' : ''}`}
              onClick={() => void loadSource(source.id)}
              title={source.bio}
            >
              {source.name}
            </button>
          ))}
        </div>
        {sourceBusy ? <p className="muted small">بيجيب الابتهالات…</p> : null}
        {sourceError ? <p className="notice error">{sourceError}</p> : null}
        {sourceItems.length > 0 ? (
          <ul className="ibtihal-source-list">
            {sourceItems.map((entry, index) => (
              <li key={entry.videoId}>
                <button type="button" className="link" onClick={() => playSource(index)}>
                  ▶ {entry.title}
                </button>
                <span className="muted small">{humanDuration(entry.durationSeconds)}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </article>

      <div className="ibtihalat-sheikhs" role="tablist" aria-label="المبتهلون">
        <button
          type="button"
          role="tab"
          aria-selected={sheikhId === 'all'}
          className={`ibtihalat-sheikh-card${sheikhId === 'all' ? ' active' : ''}`}
          onClick={() => setSheikhId('all')}
        >
          <span className="ibtihalat-sheikh-name">كل المبتهلين</span>
          <span className="ibtihalat-sheikh-meta">
            <Num>{toArabicDigits(IBTIHALAT.length)}</Num> ابتهالاً
          </span>
        </button>
        {MUBTAHILIN.map((m) => (
          <button
            key={m.id}
            type="button"
            role="tab"
            aria-selected={sheikhId === m.id}
            className={`ibtihalat-sheikh-card${sheikhId === m.id ? ' active' : ''}`}
            onClick={() => setSheikhId(m.id)}
          >
            <span className="ibtihalat-sheikh-name">{m.shortName}</span>
            <span className="ibtihalat-sheikh-meta">
              <Num>{toArabicDigits(ibtihalatCountBySheikh(m.id))}</Num>
            </span>
          </button>
        ))}
      </div>

      {activeSheikh ? (
        <div className="ibtihalat-sheikh-banner">
          <div>
            <strong>{activeSheikh.name}</strong>
            <div className="muted small">{activeSheikh.bio}</div>
          </div>
          {filtered.length > 0 ? (
            <button type="button" className="primary small" onClick={() => startList(filtered, 0)}>
              ▶ شغّل الكل (<Num>{toArabicDigits(filtered.length)}</Num>)
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
        <input
          className="input"
          style={{ flex: '1 1 220px' }}
          value={query}
          placeholder="دوّر باسم الشيخ أو مطلع الابتهال (مثل: جل المنادي، أغيب، البردة)…"
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="chips">
          {IBTIHAL_CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`chip${cat === c.id ? ' active' : ''}`}
              onClick={() => setCat(c.id)}
            >
              {c.label}
              {c.id === 'fav' && favCount > 0 ? (
                <span className="chip-count">
                  <Num>{toArabicDigits(favCount)}</Num>
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </div>

      {!activeSheikh && filtered.length > 1 ? (
        <div className="ibtihalat-bar">
          <span className="muted small">
            المعروض: <Num>{count(filtered.length, true)}</Num> ابتهالاً
          </span>
          <button type="button" className="ghost-button small" onClick={() => startList(filtered, 0)}>
            ▶ شغّل المعروض متواصلاً
          </button>
        </div>
      ) : null}

      <div className="ibtihalat-list">
        {filtered.map((item, idx) => {
          const tid = ibtihalTrackId(item)
          const isNow = activeTrackId === tid
          const isFav = favIds.has(tid)
          const saved = isSavedOnAndroid(item)
          return (
            <article key={item.id} className={`card ibtihal-row${isNow ? ' active' : ''}`}>
              <button type="button" className="ibtihal-main" onClick={() => startList(filtered, idx)}>
                <span className="ibtihal-play-icon" aria-hidden="true">
                  {isNow ? '❚❚' : '▶'}
                </span>
                <span className="ibtihal-info">
                  <span className="ibtihal-title">
                    {highlightSegments(item.title, query).map((part, partIndex) =>
                      part.match ? (
                        <mark key={partIndex} className="library-hit">
                          {part.text}
                        </mark>
                      ) : (
                        <span key={partIndex}>{part.text}</span>
                      )
                    )}
                  </span>
                  <span className="ibtihal-meta">
                    <span>{item.sheikhName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{CATEGORY_LABELS[item.category]}</span>
                    <span aria-hidden="true">·</span>
                    <Num>{humanDuration(item.durationSeconds)}</Num>
                  </span>
                </span>
              </button>
              <div className="ibtihal-actions">
                <button
                  type="button"
                  className="ghost-button small"
                  disabled={saved}
                  onClick={() => startDownload(item)}
                  aria-label={`تنزيل ${item.title} أوفلاين`}
                >
                  {saved ? 'محفوظ' : dlFeedback[item.id] ?? 'نزّل'}
                </button>
                <button
                  type="button"
                  className={`star-btn${isFav ? ' active' : ''}`}
                  onClick={() => onToggleFavorite(itemToPlaylistItem(item))}
                  aria-label={isFav ? 'إزالة من المفضلة' : 'إضافة للمفضلة'}
                >
                  {isFav ? '★' : '☆'}
                </button>
              </div>
            </article>
          )
        })}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={cat === 'fav' ? 'لسه ما اخترتش حاجة' : 'مفيش نتيجة'}
          hint={
            cat === 'fav'
              ? 'اضغط النجمة ★ جنب أي ابتهال عشان يرجعلك بسرعة.'
              : 'جرّب كلمة تانية أو اختار تصنيف مختلف.'
          }
        />
      ) : null}
    </section>
  )
}
