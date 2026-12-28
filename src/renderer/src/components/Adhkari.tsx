import { useCallback, useEffect, useMemo, useState } from 'react'
import EmptyState from './EmptyState'
import { copyTextUniversal, TASBIH_PRESETS } from '../../../shared/companion'
import names99Data from '../../../shared/content/names99.json'
import { readAdhkarCount, writeAdhkarCount } from '../../../shared/adhkar-log'
import { recordAdhkarCompleted, recordTasbihTick } from '../../../shared/stats'
import type { AdhkarCategory } from '../../../shared/types'
import { dateKey } from '../../../shared/wird'
import { cityWallDate } from '../../../shared/prayer'
import { highlightSegments } from '../../../shared/library-core'
import { normaliseArabic } from '../lib/arabic'
import { count, countSentence, percentLabel, toArabicDigits } from '../lib/format'
import { Num } from './Num'
import ShareCard, { type ShareCardPayload } from './ShareCard'

interface AllahName {
  n: number
  name: string
  meaning: string
}

const NAMES_99: AllahName[] = (names99Data as { names: AllahName[] }).names ?? []

const ADHKAR_LOG_KEY = 'sabil.adhkar.log.v1'
const TASBIH_STORE_KEY = 'sabil.tasbih.v1'

interface DailyAdhkarLog {
  day: string
  counts: Record<string, number>
}

interface TasbihStore {
  day: string
  totalToday: number
  counts: Record<string, number>
}

function defaultCategoryForHour(categories: AdhkarCategory[], cityTimeZone?: string): string {
  // ساعة المدينة مش ساعة الجهاز: اليوم بيتقلب على نص ليل المدينة، فالفئة الافتراضية كمان.
  const hour = cityWallDate(new Date(), cityTimeZone).getHours()
  const has = (id: string): boolean => categories.some((c) => c.id === id)
  if (hour >= 4 && hour < 6 && has('wakeup')) return 'wakeup'
  if ((hour >= 21 || hour < 4) && has('sleep')) return 'sleep'
  // بعد العصر وطوال الليل: المساء. من الفجر للعصر: الصباح.
  if (hour >= 15 && has('evening')) return 'evening'
  if (has('morning')) return 'morning'
  if (has('evening')) return 'evening'
  return categories[0]?.id ?? ''
}

function loadAdhkarLog(cityTimeZone?: string): DailyAdhkarLog {
  const today = dateKey(new Date(), cityTimeZone)
  try {
    const raw = window.localStorage.getItem(ADHKAR_LOG_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DailyAdhkarLog>
      if (parsed.day === today && parsed.counts && typeof parsed.counts === 'object') {
        return { day: today, counts: parsed.counts }
      }
    }
  } catch {
    // ignore
  }
  return { day: today, counts: {} }
}

function saveAdhkarLog(log: DailyAdhkarLog): void {
  try {
    window.localStorage.setItem(ADHKAR_LOG_KEY, JSON.stringify(log))
  } catch {
    // ignore
  }
}

function loadTasbih(cityTimeZone?: string): TasbihStore {
  const today = dateKey(new Date(), cityTimeZone)
  try {
    const raw = window.localStorage.getItem(TASBIH_STORE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<TasbihStore>
      if (parsed.day === today) {
        return {
          day: today,
          totalToday: typeof parsed.totalToday === 'number' ? parsed.totalToday : 0,
          counts: parsed.counts && typeof parsed.counts === 'object' ? parsed.counts : {}
        }
      }
    }
  } catch {
    // ignore
  }
  return { day: today, totalToday: 0, counts: {} }
}

function saveTasbih(store: TasbihStore): void {
  try {
    window.localStorage.setItem(TASBIH_STORE_KEY, JSON.stringify(store))
  } catch {
    // ignore
  }
}

function pulse(strong = false): void {
  try {
    const native = (
      window as unknown as {
        SabilNative?: { vibrateShort?: () => void; vibrateMilestone?: () => void }
      }
    ).SabilNative
    if (strong && native?.vibrateMilestone) {
      native.vibrateMilestone()
      return
    }
    if (!strong && native?.vibrateShort) {
      native.vibrateShort()
      return
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(strong ? [26, 45, 38] : 14)
    }
  } catch {
    // ignore
  }
}

function timeGreeting(cityTimeZone?: string): string {
  const h = cityWallDate(new Date(), cityTimeZone).getHours()
  if (h >= 4 && h < 12) return 'وقت أذكار الصباح'
  if (h >= 12 && h < 15) return 'اذكر الله في يومك'
  if (h >= 15 && h < 21) return 'وقت أذكار المساء'
  return 'وقت أذكار النوم'
}

export default function Adhkari({
  categories,
  initialCategory,
  cityTimeZone
}: {
  categories: AdhkarCategory[]
  initialCategory?: string
  /** توقيت مدينة المستخدم: يوم الأذكار بيتقلب على نص ليل المدينة */
  cityTimeZone?: string
}): React.JSX.Element {
  const [view, setView] = useState<'adhkar' | 'tasbih' | 'names'>('adhkar')
  const [active, setActive] = useState<string>(
    () => (initialCategory && categories.some((c) => c.id === initialCategory) ? initialCategory : defaultCategoryForHour(categories, cityTimeZone))
  )
  const [query, setQuery] = useState('')
  // A request from another tab («أذكار ما بعد الصلاة» من صلاتي) بيختار الفئة على طول
  useEffect(() => {
    if (!initialCategory) return
    if (!categories.some((c) => c.id === initialCategory)) return
    setView('adhkar')
    setActive(initialCategory)
  }, [initialCategory, categories])
  const [namesQuery, setNamesQuery] = useState('')
  const [log, setLog] = useState<DailyAdhkarLog>(() => loadAdhkarLog(cityTimeZone))
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [cardPayload, setCardPayload] = useState<ShareCardPayload | null>(null)
  const [tasbih, setTasbih] = useState<TasbihStore>(() => loadTasbih(cityTimeZone))
  const [presetId, setPresetId] = useState<string>(TASBIH_PRESETS[0].id)
  const [freeMode, setFreeMode] = useState(false)

  const filteredNames = useMemo(() => {
    const needle = normaliseArabic(namesQuery.trim())
    if (!needle) return NAMES_99
    return NAMES_99.filter(
      (item) => normaliseArabic(item.name).includes(needle) || normaliseArabic(item.meaning).includes(needle)
    )
  }, [namesQuery])

  useEffect(() => {
    if (!active && categories.length > 0) {
      setActive(defaultCategoryForHour(categories, cityTimeZone))
    }
  }, [active, categories, cityTimeZone])

  const current = categories.find((c) => c.id === active) ?? categories[0]

  const displayed = useMemo(() => {
    const needle = normaliseArabic(query.trim())
    if (!needle) {
      return (current?.items ?? []).map((item) => ({ item, catId: current?.id ?? '', catTitle: current?.title ?? '' }))
    }
    const hits: Array<{ item: AdhkarCategory['items'][number]; catId: string; catTitle: string }> = []
    for (const cat of categories) {
      for (const item of cat.items) {
        if (normaliseArabic(item.text).includes(needle) || normaliseArabic(cat.title).includes(needle)) {
          hits.push({ item, catId: cat.id, catTitle: cat.title })
        }
      }
    }
    return hits
  }, [categories, current, query])

  /**
   * عدّاد كل ذكر مربوط بقسمه.
   *
   * أذكار الصباح والمساء فيهم نفس نصوص الأذكار بنفس المعرّفات، فلو العدّاد
   * بالمعرّف لوحده، اللي يخلص الصباح يلاقي المساء «خلص» من غير ما قاله.
   * السجلّات القديمة اتكتبت بالمعرّف لوحده، فبنتعامل معاها كأنها من الصباح.
   */
  const countOf = useCallback((catId: string, itemId: string): number => readAdhkarCount(log.counts, catId, itemId), [log])

  const tapDhikr = (catId: string, id: string, target: number): void => {
    pulse()
    setLog((prev) => {
      const today = dateKey(new Date(), cityTimeZone)
      const base = prev.day === today ? prev : { day: today, counts: {} }
      const cur = countOf(catId, id)
      const nextVal = cur + 1 > target ? 0 : cur + 1
      if (nextVal === target) recordAdhkarCompleted(today)
      const updated = { day: today, counts: writeAdhkarCount(base.counts, catId, id, nextVal) }
      saveAdhkarLog(updated)
      return updated
    })
  }

  const resetCategory = (): void => {
    if (!current) return
    setLog((prev) => {
      const nextCounts = { ...prev.counts }
      for (const item of current.items) delete nextCounts[item.id]
      const updated = { day: dateKey(new Date(), cityTimeZone), counts: nextCounts }
      saveAdhkarLog(updated)
      return updated
    })
  }

  const copyItem = async (id: string, text: string, ref: string): Promise<void> => {
    const ok = await copyTextUniversal(`${text}\n— ${ref}`)
    if (ok) {
      setCopiedId(id)
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1600)
    }
  }

  // Category completion progress
  const catTotal = current?.items.length ?? 0
  const catDone = current
    ? current.items.filter((item) => countOf(current.id, item.id) >= Math.max(1, item.repeat)).length
    : 0
  const catPct = catTotal > 0 ? Math.round((catDone / catTotal) * 100) : 0
  const [doneLabel, totalLabel] = countSentence([{ value: catDone }, { value: catTotal }])

  // Tasbih state
  const activePreset = TASBIH_PRESETS.find((p) => p.id === presetId) ?? TASBIH_PRESETS[0]
  const activeKey = freeMode ? 'free' : activePreset.id
  const currentBeadCount = tasbih.counts[activeKey] ?? 0
  const targetCount = freeMode ? 0 : activePreset.target
  const progressRatio = targetCount > 0 ? Math.min(1, currentBeadCount / targetCount) : 0
  const ringCircumference = 2 * Math.PI * 78

  const tapTasbih = useCallback((): void => {
    recordTasbihTick(dateKey(new Date(), cityTimeZone))
    setTasbih((prev) => {
      const today = dateKey(new Date(), cityTimeZone)
      const base = prev.day === today ? prev : { day: today, totalToday: 0, counts: {} }
      const nextCount = (base.counts[activeKey] ?? 0) + 1
      const hitMilestone =
        nextCount === 33 || nextCount === 100 || (targetCount > 0 && nextCount === targetCount)
      pulse(hitMilestone)
      const updated: TasbihStore = {
        day: today,
        totalToday: base.totalToday + 1,
        counts: { ...base.counts, [activeKey]: nextCount }
      }
      saveTasbih(updated)
      return updated
    })
  }, [activeKey, targetCount, cityTimeZone])

  // Enable Android side volume-button Tasbih & Desktop Space/ArrowUp Tasbih while on the Tasbih tab!
  useEffect(() => {
    const win = window as unknown as {
      SabilNative?: { setTasbihActive?: (on: boolean) => void }
      __sabilTasbihStep?: (() => void) | null
    }
    if (view !== 'tasbih') {
      win.SabilNative?.setTasbihActive?.(false)
      win.__sabilTasbihStep = null
      return
    }
    win.SabilNative?.setTasbihActive?.(true)
    win.__sabilTasbihStep = () => tapTasbih()
    const onKey = (event: KeyboardEvent): void => {
      const tag = (event.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (event.code === 'Space' || event.key === 'ArrowUp') {
        event.preventDefault()
        tapTasbih()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      win.SabilNative?.setTasbihActive?.(false)
      win.__sabilTasbihStep = null
    }
  }, [view, tapTasbih])

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1 className="display">
            {view === 'tasbih' ? 'السبحة' : view === 'names' ? 'أسماء الله الحسنى' : 'أذكاري'}
          </h1>
          <p className="muted">
            {view === 'tasbih'
              ? 'سبحة هادية أوفلاين، بتعدّ لك الأذكار وتحفظ وردك اليومي.'
              : view === 'names'
                ? '«وَلِلَّهِ الْأَسْمَاءُ الْحُسْنَىٰ فَادْعُوهُ بِهَا» — تسعة وتسعون اسمًا مع معانيها كاملة أوفلاين.'
                : (categories.find((c) => c.id === active)?.subtitle ??
                  `${timeGreeting(cityTimeZone)} — أذكار اليوم والليلة كاملة من «حصن المسلم» بعدّاد يومي أوفلاين.`)}
          </p>
        </div>
        <div className="chips">
          <button type="button" className={`chip${view === 'adhkar' ? ' active' : ''}`} onClick={() => setView('adhkar')}>
            أذكار اليوم والليلة
          </button>
          <button type="button" className={`chip${view === 'tasbih' ? ' active' : ''}`} onClick={() => setView('tasbih')}>
            السبحة
            {tasbih.totalToday > 0 ? (
              <span className="chip-count">
                <Num>{toArabicDigits(tasbih.totalToday)}</Num>
              </span>
            ) : null}
          </button>
          <button type="button" className={`chip${view === 'names' ? ' active' : ''}`} onClick={() => setView('names')}>
            أسماء الله الحسنى
          </button>
        </div>
      </header>

      {view === 'names' ? (
        <div className="names-wrap">
          <input
            className="input"
            style={{ width: '100%' }}
            value={namesQuery}
            placeholder="دوّر في أسماء الله الحسنى أو معانيها…"
            onChange={(e) => setNamesQuery(e.target.value)}
          />
          <div className="names-grid">
            {filteredNames.map((entry) => (
              <article key={entry.n} className="card name-card">
                <div className="name-card-top">
                  <span className="name-num">
                    <Num>{toArabicDigits(entry.n)}</Num>
                  </span>
                  <div className="row" style={{ gap: 4 }}>
                    <button
                      type="button"
                      className="ghost-button small"
                      onClick={() =>
                        setCardPayload({
                          kind: 'name',
                          text: entry.name,
                          subtitle: entry.meaning,
                          reference: `الاسم ${toArabicDigits(entry.n)} من أسماء الله الحسنى`
                        })
                      }
                    >
                      بطاقة
                    </button>
                    <button
                      type="button"
                      className="ghost-button small"
                      onClick={() => void copyItem(`n-${entry.n}`, `${entry.name}\n${entry.meaning}`, 'أسماء الله الحسنى')}
                    >
                      {copiedId === `n-${entry.n}` ? '✓' : 'نسخ'}
                    </button>
                  </div>
                </div>
                <div className="name-calligraphy">{entry.name}</div>
                <p className="muted small name-meaning">{entry.meaning}</p>
              </article>
            ))}
          </div>
          {filteredNames.length === 0 ? <EmptyState title="مفيش اسم بالكلمة دي" hint="جرّب كلمة أقصر أو امسح البحث." /> : null}
        </div>
      ) : view === 'tasbih' ? (
        <div className="tasbih-wrap">
          <div className="chips">
            {TASBIH_PRESETS.map((preset) => {
              const done = (tasbih.counts[preset.id] ?? 0) >= preset.target
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`chip${!freeMode && presetId === preset.id ? ' active' : ''}`}
                  onClick={() => {
                    setFreeMode(false)
                    setPresetId(preset.id)
                  }}
                >
                  {preset.phrase.length > 26 ? `${preset.phrase.slice(0, 26)}…` : preset.phrase}
                  {done ? ' ✓' : ''}
                </button>
              )
            })}
            <button type="button" className={`chip${freeMode ? ' active' : ''}`} onClick={() => setFreeMode(true)}>
              تسبيح مفتوح
            </button>
          </div>

          <article className="card tasbih-card">
            <p className="tasbih-phrase">{freeMode ? 'اذكر الله بما تحب' : activePreset.phrase}</p>
            {!freeMode ? <p className="muted small tasbih-note">{activePreset.note}</p> : null}

            <button
              type="button"
              className={`tasbih-orb${targetCount > 0 && currentBeadCount >= targetCount ? ' done' : ''}`}
              onClick={tapTasbih}
              aria-label="اضغط للتسبيح"
            >
              <svg className="tasbih-ring" viewBox="0 0 180 180" aria-hidden="true">
                <circle className="tasbih-ring-bg" cx="90" cy="90" r="78" />
                <circle
                  className="tasbih-ring-fg"
                  cx="90"
                  cy="90"
                  r="78"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringCircumference * (1 - (freeMode ? (currentBeadCount % 33) / 33 : progressRatio))}
                />
              </svg>
              <span className="tasbih-count">
                <Num>{toArabicDigits(currentBeadCount)}</Num>
              </span>
              <span className="tasbih-target">
                {freeMode ? (
                  'تسبيح حر'
                ) : currentBeadCount >= targetCount ? (
                  '✓ أتممت العدد'
                ) : (
                  <>
                    من <Num>{toArabicDigits(targetCount)}</Num>
                  </>
                )}
              </span>
            </button>

            <div className="tasbih-actions">
              <button
                type="button"
                className="ghost-button small"
                onClick={() => {
                  setTasbih((prev) => {
                    const updated = { ...prev, counts: { ...prev.counts, [activeKey]: 0 } }
                    saveTasbih(updated)
                    return updated
                  })
                }}
              >
                تصفير الذكر
              </button>
              {!freeMode ? (
                <button
                  type="button"
                  className="primary small"
                  onClick={() => {
                    const idx = TASBIH_PRESETS.findIndex((p) => p.id === presetId)
                    setPresetId(TASBIH_PRESETS[(idx + 1) % TASBIH_PRESETS.length].id)
                  }}
                >
                  الذكر اللي بعده
                </button>
              ) : null}
            </div>

            <p className="muted small tasbih-total">
              مجموع تسبيحك اليوم: <Num>{toArabicDigits(tasbih.totalToday)}</Num>
            </p>
            <p className="muted small tasbih-hint">
              يمكنك التسبيح بضغطة زر الصوت الجانبي على الموبايل (أو مسافة على الكمبيوتر) مع اهتزاز عند <Num>٣٣</Num> و{' '}
              <Num>١٠٠</Num>.
            </p>
          </article>
        </div>
      ) : (
        <>
          <input
            className="input"
            style={{ width: '100%' }}
            value={query}
            placeholder="دوّر في الأذكار…"
            onChange={(e) => setQuery(e.target.value)}
          />

          {!query.trim() ? (
            <div className="chips">
              {categories.map((cat) => {
                const doneInCat = cat.items.filter((i) => countOf(cat.id, i.id) >= Math.max(1, i.repeat)).length
                const allDone = cat.items.length > 0 && doneInCat >= cat.items.length
                return (
                  <button
                    key={cat.id}
                    type="button"
                    className={`chip${current?.id === cat.id ? ' active' : ''}`}
                    onClick={() => setActive(cat.id)}
                  >
                    {cat.title}
                    {allDone ? ' ✓' : ''}
                  </button>
                )
              })}
            </div>
          ) : null}

          {!query.trim() && current ? (
            <div className="adhkar-section">
              {/* اسم القسم فوق الكارت مش جواه */}
              <div className="adhkar-section-label">
                <h2 className="adhkar-section-title">{current.title}</h2>
                {catDone > 0 ? (
                  <button type="button" className="ghost-button small" onClick={resetCategory}>
                    تصفير القسم
                  </button>
                ) : null}
              </div>
              <article className="card adhkar-progress-card">
                <div className="adhkar-progress-head">
                  <p className="muted small" style={{ margin: 0 }}>
                    {current.subtitle}
                  </p>
                </div>
                <div className="adhkar-progress-meta">
                  <span className="muted small">
                    أتممت <Num>{doneLabel}</Num> من <Num>{totalLabel}</Num> (<Num>{percentLabel(catPct)}</Num>)
                  </span>
                </div>
                <div className="part-bar">
                  <span style={{ width: `${catPct}%` }} />
                </div>
              </article>
            </div>
          ) : null}

          <ul className="dua-list">
            {displayed.map(({ item, catId, catTitle }) => {
              const target = Math.max(1, item.repeat)
              const cur = countOf(catId, item.id)
              const finished = cur >= target
              return (
                <li key={item.id} className={`card${finished ? ' dua-done' : ''}`}>
                  {query.trim() ? <span className="muted small">{catTitle}</span> : null}
                  <p className="card-body adhkar-body">
                    {highlightSegments(item.text, query).map((part, partIndex) =>
                      part.match ? (
                        <mark key={partIndex} className="library-hit">
                          {part.text}
                        </mark>
                      ) : (
                        <span key={partIndex}>{part.text}</span>
                      )
                    )}
                  </p>
                  <div className="card-foot">
                    <span className="ref">{item.ref}</span>
                    <div className="row">
                      <button
                        type="button"
                        className={`dua-counter${finished ? ' done' : ''}`}
                        onClick={() => tapDhikr(catId, item.id, target)}
                        title="اضغط للعدّ"
                      >
                        {finished ? (
                          target > 1 ? (
                            <>✓ تم (<Num>{count(target, true)}</Num>)</>
                          ) : (
                            '✓ تم'
                          )
                        ) : target > 1 ? (
                          <>
                            <Num>{toArabicDigits(cur)}</Num> من <Num>{toArabicDigits(target)}</Num>
                          </>
                        ) : (
                          'اقرأ وعلّم'
                        )}
                      </button>
                      <button
                        type="button"
                        className="ghost-button small"
                        onClick={() =>
                          setCardPayload({
                            kind: 'dhikr',
                            text: item.text,
                            reference: item.ref
                          })
                        }
                      >
                        بطاقة
                      </button>
                      <button
                        type="button"
                        className="ghost-button small"
                        onClick={() => void copyItem(item.id, item.text, item.ref)}
                      >
                        {copiedId === item.id ? 'اتنسخ ✓' : 'نسخ'}
                      </button>
                    </div>
                  </div>
                </li>
              )
            })}
            {displayed.length === 0 ? (
              <li>
                <EmptyState title="مفيش ذكر بالكلمة دي" hint="جرّب كلمة أقصر أو امسح البحث." />
              </li>
            ) : null}
          </ul>
        </>
      )}
      {cardPayload ? <ShareCard payload={cardPayload} cityTimeZone={cityTimeZone} onClose={() => setCardPayload(null)} /> : null}
    </section>
  )
}
