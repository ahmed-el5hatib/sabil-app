import { useEffect, useMemo, useState } from 'react'
import { toHijriDate } from '../../../shared/hijri'
import { computeWorshipSummary, loadActivityStore, setDailyPageGoal, type ActivityStore } from '../../../shared/stats'
import type { PlaybackPosition, WirdDay } from '../../../shared/types'
import { isWirdComplete, WIRD_ITEMS } from '../../../shared/wird'
import { countPhrase, PAGE_FORMS, TASBIH_FORMS } from '../../../shared/numerals'
import { arabicError, clockTime, count, countWords, percentLabel, toArabicDigits, todayLabel } from '../lib/format'
import { Num } from './Num'
import type { Track } from './Player'
import ShareCard, { type ShareCardPayload } from './ShareCard'
import Thumb from './Thumb'

interface Props {
  wird: WirdDay | null
  recent: PlaybackPosition[]
  audioOnly?: boolean
  onShare: () => void
  onPlay: (track: Track) => void
}

function streakPhrase(days: number): string {
  if (days === 1) return 'يوم واحد'
  if (days === 2) return 'يومان'
  if (days <= 10) return `${countWords(days)} أيام`
  return `${countWords(days)} يومًا`
}

export default function Home({ wird, recent, audioOnly = true, onShare, onPlay, cityTimeZone }: Props & { cityTimeZone?: string }): React.JSX.Element {
  const [done, setDone] = useState<string[]>([])
  const [wirdDays, setWirdDays] = useState<Record<string, string[]>>({})
  const [streak, setStreak] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [dhikrCount, setDhikrCount] = useState(0)
  const [duaCount, setDuaCount] = useState(0)
  const [activity, setActivity] = useState<ActivityStore>(() => loadActivityStore())
  const [cardPayload, setCardPayload] = useState<ShareCardPayload | null>(null)
  const hijriToday = useMemo(() => toHijriDate(new Date(), cityTimeZone), [cityTimeZone])
  const summary = useMemo(
    () => computeWorshipSummary(activity, wirdDays, cityTimeZone),
    [activity, wirdDays, cityTimeZone]
  )
  const goalPct = summary.dailyPageGoal > 0 ? Math.min(100, Math.round((summary.pagesToday / summary.dailyPageGoal) * 100)) : 0

  useEffect(() => {
    if (!wird) return
    let alive = true
    void (async () => {
      try {
        const log = (await window.sabil.wirdLog()) as { days: Record<string, string[]>; streak: number }
        if (!alive) return
        setDone(log.days[wird.dateKey] ?? [])
        setWirdDays(log.days ?? {})
        setStreak(log.streak ?? 0)
      } catch (err) {
        if (alive) setError(arabicError(String(err)))
      }
    })()
    return () => {
      alive = false
    }
  }, [wird])

  const toggle = async (key: string): Promise<void> => {
    if (!wird) return
    setError(null)
    try {
      const next = done.includes(key) ? done.filter((entry) => entry !== key) : [...done, key]
      const result = (await window.sabil.wirdToggle(wird.dateKey, key, next.includes(key))) as {
        days: Record<string, string[]>
        streak: number
      }
      setDone(result.days[wird.dateKey] ?? [])
      setWirdDays(result.days ?? {})
      setStreak(result.streak)
    } catch (err) {
      setError(arabicError(String(err)))
    }
  }

  const tick = (key: string, onDark = false): React.JSX.Element => (
    <button
      type="button"
      className={`wird-tick${done.includes(key) ? ' on' : ''}${onDark ? ' on-dark' : ''}`}
      onClick={() => void toggle(key)}
      aria-pressed={done.includes(key)}
    >
      {done.includes(key) ? '✓ تم' : 'علّمت'}
    </button>
  )

  if (!wird) {
    return (
      <section className="page">
        <p className="muted">بيتجهّز…</p>
      </section>
    )
  }

  return (
    <section className="page home">
      <header className="page-head">
        <div>
          <h1 className="display">ورد اليوم</h1>
          <p className="muted">
            {hijriToday.formatted} · {todayLabel()}
          </p>
          <p className="muted small wird-progress">
            خلصت <Num>{count(done.length, true)}</Num> من <Num>{toArabicDigits(WIRD_ITEMS.length)}</Num>
            {streak > 0 ? ` · ${streakPhrase(streak)} ورا بعض` : ''}
          </p>
        </div>
      </header>

      {error ? <p className="notice error">{error}</p> : null}

      <article className="card verse">
        <button
          type="button"
          className="verse-share"
          onClick={() => {
            setCardPayload({
              kind: 'verse',
              text: wird.verse.text,
              reference: wird.verse.ref
            })
            void onShare
          }}
        >
          بطاقة ومشاركة
        </button>
        <p className="verse-text">{wird.verse.text}</p>
        <div className="card-foot">
          <span className="ref">{wird.verse.ref}</span>
          {tick('verse', true)}
        </div>
      </article>

      <div className="pair">
        <article className="card">
          <h2 className="card-title">ذكر</h2>
          <p className="card-body">{wird.dhikr.text}</p>
          <div className="card-foot">
            <span className="ref">{wird.dhikr.ref}</span>
            {wird.dhikr.repeat && wird.dhikr.repeat > 1 ? (
              <button
                type="button"
                className={`dua-counter${dhikrCount >= wird.dhikr.repeat ? ' done' : ''}`}
                onClick={() => {
                  const target = wird.dhikr.repeat ?? 1
                  const next = dhikrCount + 1 > target ? 0 : dhikrCount + 1
                  setDhikrCount(next)
                  if (next === target && !done.includes('dhikr')) void toggle('dhikr')
                }}
                title="اضغط للعدّ"
              >
                {dhikrCount >= wird.dhikr.repeat ? (
                  <>✓ تم (<Num>{count(wird.dhikr.repeat, true)}</Num>)</>
                ) : (
                  <>
                    <Num>{toArabicDigits(dhikrCount)}</Num> من <Num>{toArabicDigits(wird.dhikr.repeat)}</Num>
                  </>
                )}
              </button>
            ) : null}
            {tick('dhikr')}
          </div>
        </article>

        <article className="card">
          <h2 className="card-title">دعاء</h2>
          <p className="card-body">{wird.dua.text}</p>
          <div className="card-foot">
            <span className="ref">{wird.dua.ref}</span>
            {wird.dua.repeat && wird.dua.repeat > 1 ? (
              <button
                type="button"
                className={`dua-counter${duaCount >= wird.dua.repeat ? ' done' : ''}`}
                onClick={() => {
                  const target = wird.dua.repeat ?? 1
                  const next = duaCount + 1 > target ? 0 : duaCount + 1
                  setDuaCount(next)
                  if (next === target && !done.includes('dua')) void toggle('dua')
                }}
                title="اضغط للعدّ"
              >
                {duaCount >= wird.dua.repeat ? (
                  <>✓ تم (<Num>{count(wird.dua.repeat, true)}</Num>)</>
                ) : (
                  <>
                    <Num>{toArabicDigits(duaCount)}</Num> من <Num>{toArabicDigits(wird.dua.repeat)}</Num>
                  </>
                )}
              </button>
            ) : null}
            {tick('dua')}
          </div>
        </article>
      </div>

      {isWirdComplete(done) ? (
        <p className="wird-done">
          <strong>تمّ ورد النهاردة</strong>
          <span className="muted small">
            {streak > 1 ? `${streakPhrase(streak)} ورا بعض. كمّل كده.` : 'أول يوم في السلسلة. بكرة كمان.'}
          </span>
        </p>
      ) : null}

      {recent.length > 0 ? (
        <article className="card">
          <h2 className="card-title">كمّل اللي بدأته</h2>
          <div className="continue">
            {recent.slice(0, 5).map((item) => (
              <button
                key={item.videoId}
                type="button"
                className="continue-item"
                onClick={() =>
                  onPlay({
                    videoId: item.videoId,
                    playlistId: item.playlistId ?? null,
                    audioUrl: item.audioUrl ?? null,
                    startSeconds: item.seconds,
                    title: item.title,
                    channel: item.channel,
                    durationSeconds: item.durationSeconds,
                    kind: item.audioUrl ? 'audio' : audioOnly ? 'audio' : 'video'
                  })
                }
              >
                <Thumb videoId={item.videoId} playlistId={item.playlistId} title={item.title} subtitle={item.channel} size="sm" />
                <span className="continue-text">
                  <span className="clamp">{item.title}</span>
                  {item.channel ? <span className="muted small">{item.channel}</span> : null}
                </span>
                <span className="muted small">
                  <Num>{clockTime(item.seconds)}</Num>
                </span>
              </button>
            ))}
          </div>
        </article>
      ) : null}

      <article className="card insights-card">
        <div className="insights-head">
          <div>
            <h2 className="card-title" style={{ margin: 0 }}>
              إنجازك في آخر <Num>{toArabicDigits(28)}</Num> يومًا
            </h2>
            <p className="muted small" style={{ margin: '2px 0 0' }}>
              محفوظ على جهازك أوفلاين — نشاطك في المصحف والورد والأذكار والدروس.
            </p>
          </div>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            <span className="muted small">هدف القراءة اليومي:</span>
            {[2, 4, 8, 10, 20].map((goal) => (
              <button
                key={goal}
                type="button"
                className={`chip${summary.dailyPageGoal === goal ? ' active' : ''}`}
                onClick={() => setActivity(setDailyPageGoal(goal))}
              >
                <Num>{toArabicDigits(goal)}</Num> ص
              </button>
            ))}
          </div>
        </div>

        <div className="insights-goal-bar">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="muted small">
              قراءة المصحف اليوم: <Num>{toArabicDigits(summary.pagesToday)}</Num> من{' '}
              <Num>{toArabicDigits(summary.dailyPageGoal)}</Num> صفحات
            </span>
            <span className="muted small">
              <Num>{percentLabel(goalPct)}</Num>
            </span>
          </div>
          <div className="part-bar">
            <span style={{ width: `${goalPct}%` }} />
          </div>
        </div>

        <div className="insights-kpis">
          <div className="insights-kpi">
            <strong className="insights-kpi-val">
              <Num>{count(summary.pagesTotal, true)}</Num>
            </strong>
            <span className="muted small">صفحة مقروءة</span>
          </div>
          <div className="insights-kpi">
            <strong className="insights-kpi-val">
              <Num>{count(streak, true)}</Num>
            </strong>
            <span className="muted small">أيام الورد المتتالية</span>
          </div>
          <div className="insights-kpi">
            <strong className="insights-kpi-val">
              <Num>{count(summary.tasbihTotal, true)}</Num>
            </strong>
            <span className="muted small">تسبيحة مسجّلة</span>
          </div>
          <div className="insights-kpi">
            <strong className="insights-kpi-val">
              <Num>{count(summary.listenMinutesTotal, true)}</Num>
            </strong>
            <span className="muted small">دقيقة استماع</span>
          </div>
        </div>

        <div className="heatmap-wrap" aria-label="خريطة الالتزام لآخر ٢٨ يومًا">
          <div className="heatmap-grid">
            {summary.heatmap.map((cell) => (
              <div
                key={cell.dateKey}
                className={`heatmap-cell lv-${cell.level}`}
                title={`${cell.dateKey} · ${countPhrase(cell.pages, PAGE_FORMS)} · ${toArabicDigits(cell.wirdDone)} من ٣ ورد · ${countPhrase(cell.tasbih, TASBIH_FORMS)}`}
              >
                <Num>{cell.dayNum}</Num>
              </div>
            ))}
          </div>
          <div className="heatmap-legend muted small">
            <span>أقل</span>
            <span className="heatmap-dot lv-0" />
            <span className="heatmap-dot lv-1" />
            <span className="heatmap-dot lv-2" />
            <span className="heatmap-dot lv-3" />
            <span className="heatmap-dot lv-4" />
            <span>أكثر</span>
            <span style={{ marginInlineStart: 'auto' }}>
              أيام نشطة: <Num>{toArabicDigits(summary.activeDays28)}</Num> من <Num>{toArabicDigits(28)}</Num>
            </span>
          </div>
        </div>
      </article>

      <p className="muted small home-foot">
        الورد بيتغير لوحده كل يوم، وشغال من غير إنترنت. النصوص من مصدرها، والمرجع مكتوب معاها.
      </p>

      {cardPayload ? <ShareCard payload={cardPayload} cityTimeZone={cityTimeZone} onClose={() => setCardPayload(null)} /> : null}
    </section>
  )
}
