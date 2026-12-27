import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { copyTextUniversal, matchTafsirForSura } from '../../../shared/companion'
import type { Khatma } from '../../../shared/khatma'
import { TAFSIR_BOOKS } from '../../../shared/library-core'
import { stripTashkeelKeepingWaqf } from '../../../shared/arabic'
import { groupReciters, pageOfAyah, splitLeadingBasmala } from '../../../shared/mushaf'
import { loadActivityStore, recordPageRead } from '../../../shared/stats'
import type { RecitationEdition, Reflection, SeriesEntry, TafsirBookId } from '../../../shared/types'
import { dateKey } from '../../../shared/wird'
import { arabicError, clockTime, count, countPhrase, countSentence, pageNumber, toArabicDigits } from '../lib/format'
import { Ltr, Num } from './Num'
import type { Track } from './Player'
import ShareCard, { type ShareCardPayload } from './ShareCard'
import QcfPage from './QcfPage'
import { shouldShowSpread, leftPageOf } from '../lib/mushaf-spread'
import { clearFonts, fontStats, prefetchAll, type FontStats } from '../lib/qcf4-fonts'

const EPISODE_FORMS = { one: 'حلقة واحدة', two: 'حلقتان', few: 'حلقات', many: 'حلقة' }

interface Sura {
  n: number
  name: string
  ayahs: number
  start: number
  type: string
}

interface PageAyah {
  number: number
  sura: number
  aya: number
  text: string
}

interface PageData {
  page: number
  juzNumber?: number
  juzLabel: string
  ayahs: PageAyah[]
  headers: Array<{ sura: number; name: string; firstAyah: number; ayahs?: number; typeLabel?: string }>
  lastPage: number
  bookmarks: number[]
}

interface Meta {
  suras: Sura[]
  juzs: Array<{ n: number; start: number }>
  pages: Array<{ n: number; start: number }>
  pageCount: number
  source: { text: string; meta: string; url: string }
}

interface Match {
  number: number
  sura: number
  aya: number
  text: string
  page: number
}

const PAGE_LINES = 15
const PAPER_KEY = 'sabil.mushaf.paper.v1'
const FONT_SCALE_KEY = 'sabil.mushaf.font-scale.v1'
const TASHKEEL_KEY = 'sabil.mushaf.tashkeel.v1'
const FULL_MODE_KEY = 'sabil.mushaf.full.v1'
const AYAH_FORMS = { one: 'آية واحدة', two: 'آيتان', few: 'آيات', many: 'آية' }
const SURAH_FORMS = { one: 'سورة واحدة', two: 'سورتان', few: 'سور', many: 'سورة' }

const SPREAD_KEY = 'sabil.mushaf.spread.v1'

type PaperTheme = 'warm' | 'white' | 'night' | 'oled'
type HifzLevel = 'off' | 'full' | 'cue'

const PAPER_LABELS: Record<PaperTheme, string> = {
  warm: 'ورقي',
  white: 'أبيض',
  night: 'ليلي',
  oled: 'OLED'
}

const PAPER_ORDER: PaperTheme[] = ['warm', 'white', 'night', 'oled']

const SUNNAH_SURAHS: Array<{ name: string; page: number }> = [
  { name: 'الفاتحة', page: 1 },
  { name: 'البقرة', page: 2 },
  { name: 'آل عمران', page: 50 },
  { name: 'الكهف', page: 293 },
  { name: 'يس', page: 440 },
  { name: 'الرحمن', page: 531 },
  { name: 'الواقعة', page: 534 },
  { name: 'الملك', page: 562 },
  { name: 'الإخلاص', page: 604 }
]

function splitCue(text: string): { cue: string; rest: string } {
  const words = text.trim().split(/\s+/)
  if (words.length <= 2) return { cue: text, rest: '' }
  return { cue: `${words.slice(0, 2).join(' ')} `, rest: words.slice(2).join(' ') }
}

function loadPaperTheme(): PaperTheme {
  try {
    // للتحقق الآلي: ?paper=warm|white|night|oled
    const q = new URLSearchParams(window.location.search).get('paper')
    if (q === 'white' || q === 'night' || q === 'warm' || q === 'oled') return q
    const v = window.localStorage.getItem(PAPER_KEY)
    if (v === 'white' || v === 'night' || v === 'warm' || v === 'oled') return v
  } catch {
    // ignore
  }
  return 'warm'
}

/** معامل حجم الخط فوق الحساب التلقائي: ١ = زي ما هو، ١٫٦ = أكبر ٦٠٪. */
export const FONT_SCALE_MIN = 0.8
export const FONT_SCALE_MAX = 1.6
export const FONT_SCALE_STEP = 0.1

function loadFontScale(): number {
  try {
    const raw = Number(window.localStorage.getItem(FONT_SCALE_KEY))
    if (Number.isFinite(raw) && raw >= FONT_SCALE_MIN && raw <= FONT_SCALE_MAX) return Math.round(raw * 10) / 10
  } catch {
    // ignore
  }
  return 1
}

function loadTashkeel(): boolean {
  try {
    return window.localStorage.getItem(TASHKEEL_KEY) !== '0'
  } catch {
    return true
  }
}

function marker(n: number): string {
  return `\u06DD${toArabicDigits(n)}`
}

function PageView({
  data,
  metaSuras,
  paper,
  fullMode,
  fontScale,
  tashkeel,
  hifzLevel,
  revealed,
  selectedAyah,
  reflectionKeys,
  onSelectAyah,
  onToggleHud,
  onEdgePrev,
  onEdgeNext
}: {
  data: PageData
  metaSuras: Sura[]
  paper: PaperTheme
  fullMode: boolean
  fontScale: number
  tashkeel: boolean
  hifzLevel: HifzLevel
  revealed: Set<number>
  selectedAyah: number | null
  reflectionKeys: Set<string>
  onSelectAyah: (item: PageAyah) => void
  onToggleHud?: () => void
  onEdgePrev?: () => void
  onEdgeNext?: () => void
}): React.JSX.Element {
  const box = useRef<HTMLDivElement | null>(null)
  const [size, setSize] = useState(22)

  useEffect(() => {
    const element = box.current
    if (!element) return
    const fit = (): void => {
      const available = element.clientHeight
      if (!available || available < 40) return
      const fill = available / PAGE_LINES / 2.02
      let candidate = Math.min(fullMode ? 40 : 34, fill * 2.25)
      element.style.fontSize = `${candidate}px`
      while (element.scrollHeight > available + 1 && candidate > 12.5) {
        candidate -= 0.5
        element.style.fontSize = `${candidate}px`
      }
      // الحساب التلقائي بيملّي الصفحة؛ معامل المستخدم بييجي فوقه، ولو كبّر
      // أكتر من اللي بيسع، الصفحة بتتسحب بدل ما الحجم يرجع زي ما كان.
      const scaled = Math.max(12.5, Math.round(candidate * fontScale * 10) / 10)
      element.style.fontSize = `${scaled}px`
      setSize(scaled)
    }
    fit()
    const raf = window.requestAnimationFrame(fit)
    let ro: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(fit)
      ro.observe(element)
    }
    window.addEventListener('resize', fit)
    return () => {
      window.cancelAnimationFrame(raf)
      ro?.disconnect()
      window.removeEventListener('resize', fit)
    }
  }, [data.page, fullMode, fontScale])

  const blocks = useMemo(() => {
    const out: Array<
      | { kind: 'sura'; name: string; ayahs: number; typeLabel: string }
      | { kind: 'basmala'; text: string }
      | { kind: 'ayah'; item: PageAyah; head: string; tail: string }
    > = []
    const headerAt = new Map<number, { name: string; ayahs: number; typeLabel: string }>()
    for (const header of data.headers) {
      const metaSura = metaSuras.find((s) => s.n === header.sura)
      headerAt.set(header.firstAyah, {
        name: header.name,
        ayahs: header.ayahs ?? metaSura?.ayahs ?? 0,
        typeLabel: header.typeLabel ?? (metaSura?.type === 'Medinan' ? 'مدنية' : 'مكية')
      })
    }
    for (const rawItem of data.ayahs) {
      const item = tashkeel ? rawItem : { ...rawItem, text: stripTashkeelKeepingWaqf(rawItem.text) }
      const hdr = headerAt.get(item.number)
      if (hdr) out.push({ kind: 'sura', name: hdr.name, ayahs: hdr.ayahs, typeLabel: hdr.typeLabel })
      const split = splitLeadingBasmala(item.sura, item.aya, item.text)
      if (split.basmala) {
        out.push({ kind: 'basmala', text: split.basmala })
      }
      const cleanItem: PageAyah = split.text !== item.text ? { ...item, text: split.text } : item
      const cut = cleanItem.text.lastIndexOf(' ')
      const head = cut > 0 ? `${cleanItem.text.slice(0, cut)} ` : ''
      const tail = cut > 0 ? cleanItem.text.slice(cut + 1) : cleanItem.text
      out.push({ kind: 'ayah', item: cleanItem, head, tail })
    }
    return out
  }, [data, metaSuras, tashkeel])

  const runningSuraId = data.headers[0]?.sura ?? data.ayahs[0]?.sura ?? 1
  const runningSuraName =
    data.headers[0]?.name ?? metaSuras.find((s) => s.n === runningSuraId)?.name ?? ''
  const isBookmarked = data.bookmarks.includes(data.page)
  const isOpening = data.page === 1 || data.page === 2

  const handleSheetClick = (event: React.MouseEvent<HTMLDivElement>): void => {
    if (!fullMode) return
    const target = event.target as HTMLElement | null
    if (target?.closest('.mushaf-ayah')) return
    const rect = event.currentTarget.getBoundingClientRect()
    const xRatio = (event.clientX - rect.left) / Math.max(1, rect.width)
    // RTL reading: left edge = next page, right edge = previous page, center = toggle HUD
    if (xRatio <= 0.16 && onEdgeNext) {
      onEdgeNext()
    } else if (xRatio >= 0.84 && onEdgePrev) {
      onEdgePrev()
    } else if (onToggleHud) {
      onToggleHud()
    }
  }

  return (
    <div
      className={`mushaf-sheet${fullMode ? ' is-full' : ''}`}
      data-paper={paper}
      data-side={data.page % 2 === 0 ? 'even' : 'odd'}
      onClick={handleSheetClick}
    >
      <div className={`mushaf-frame${isOpening ? ' is-opening' : ''}`}>
        {isBookmarked ? <span className="mushaf-ribbon" title="صفحة معلّمة" aria-hidden="true" /> : null}
        <div className="mushaf-running-head">
          <span className="mushaf-running-sura">{runningSuraName ? `سورة ${runningSuraName}` : ''}</span>
          <span className="mushaf-running-juz">{toArabicDigits(data.juzLabel)}</span>
        </div>
        <div className="mushaf-page" ref={box} style={{ fontSize: `${size}px` }}>
          {blocks.map((block, index) => {
            if (block.kind === 'sura') {
              return (
                <div className="mushaf-sura" key={`s-${index}`}>
                  <span className="mushaf-sura-side">{block.typeLabel}</span>
                  <span className="mushaf-sura-title">سورة {block.name}</span>
                  <span className="mushaf-sura-side">
                    {block.ayahs > 0 ? (
                      <>
                        <Num>{toArabicDigits(block.ayahs)}</Num> آية
                      </>
                    ) : null}
                  </span>
                </div>
              )
            }
            if (block.kind === 'basmala') {
              return (
                <div className="mushaf-basmala" key={`b-${index}`}>
                  {block.text}
                </div>
              )
            }
            const isHidden = hifzLevel !== 'off' && !revealed.has(block.item.number)
            const cueSplit = isHidden && hifzLevel === 'cue' ? splitCue(block.item.text) : null
            return (
              <span
                className={`mushaf-ayah${selectedAyah === block.item.number ? ' selected' : ''}${
                  isHidden && hifzLevel === 'full' ? ' hifz-blur' : ''
                }${reflectionKeys.has(`${block.item.sura}:${block.item.aya}`) ? ' has-note' : ''}`}
                key={`a-${block.item.number}`}
                data-ayah={block.item.number}
                data-aya={block.item.aya}
                onClick={(e) => {
                  e.stopPropagation()
                  onSelectAyah(block.item)
                }}
              >
                <span className="mushaf-ayah-body">
                  {cueSplit ? (
                    <>
                      <span>{cueSplit.cue}</span>
                      {cueSplit.rest ? <span className="hifz-cue-blur">{cueSplit.rest}</span> : null}
                    </>
                  ) : (
                    <>
                      {block.head}
                      <span className="nowrap">{block.tail}</span>
                    </>
                  )}
                </span>
                <span className="mushaf-marker" data-marker={block.item.number}>
                  {marker(block.item.aya)}
                </span>{' '}
              </span>
            )
          })}
        </div>
        <div className="mushaf-foot">
          <span className="mushaf-page-badge">
            <Num>{pageNumber(data.page)}</Num>
          </span>
        </div>
      </div>
    </div>
  )
}


// منطقة إعلان واحدة لقرّاء الشاشة (aria-live polite): تقليب الصفحة كان صامت.
function announce(message: string): void {
  if (typeof document === 'undefined') return
  let el = document.getElementById('sabil-live')
  if (!el) {
    el = document.createElement('div')
    el.id = 'sabil-live'
    el.setAttribute('aria-live', 'polite')
    el.setAttribute('role', 'status')
    el.style.position = 'absolute'
    el.style.width = '1px'
    el.style.height = '1px'
    el.style.margin = '-1px'
    el.style.padding = '0'
    el.style.overflow = 'hidden'
    el.style.clip = 'rect(0 0 0 0)'
    el.style.whiteSpace = 'nowrap'
    document.body.appendChild(el)
  }
  el.textContent = message
}

export default function Mushaf({
  settings,
  onSettings,
  startPage,
  onPlay,
  onPlayRecitation,
  cityTimeZone
}: {
  /** توقيت مدينة المستخدم: صفحات المصحف تتسجّل في يوم المدينة */
  cityTimeZone?: string
  settings: {
    favouriteReciters?: string[]
    audioOnly?: boolean
    autoKhatma?: boolean
    tafsirBook?: TafsirBookId
  } | null
  onSettings: (patch: { favouriteReciters?: string[]; tafsirBook?: TafsirBookId }) => void
  startPage?: number | null
  onPlay?: (track: Track) => void
  onPlayRecitation?: (tracks: Track[], at: number) => void
}): React.JSX.Element {
  const [meta, setMeta] = useState<Meta | null>(null)
  const [data, setData] = useState<PageData | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  // إعلان الصفحة الحالية لقارئ الشاشة بعد كل تقليب
  useEffect(() => {
    // أرقام هندية زي باقي التطبيق: pageNumber للصفحات والمواضع (قاعدة الأرقام،
    // مش قاعدة الخمسة — دي للأعداد المعدودة).
    announce(`صفحة ${pageNumber(page)}`)
  }, [page])

  // تقليب الورق: الصفحة اللي بتسيب، بتفضل معروضة فوق الجديدة وهي بتتقفل — زي
  // المصحف الورقي، الصفحتين باينين في نفس لحظة التقليب. مش بنعمل أي جلب تاني،
  // بنعيد استخدام نفس بيانات الصفحة القديمة.
  const [turn, setTurn] = useState<{ data: PageData; dir: 1 | -1; key: number } | null>(null)
  const lastPageDataRef = useRef<PageData | null>(null)
  const dwellRef = useRef<number | null>(null)
  const [mode, setMode] = useState<'page' | 'ayah'>('page')
  const [paper, setPaper] = useState<PaperTheme>(() => loadPaperTheme())
  const [fontScale, setFontScale] = useState<number>(() => loadFontScale())
  // التشكيل جزء من رسمة QCF4، فمفيش مفتاح لتشغيله/إطفائه؛ بنحتفظ بالإعداد
  // القديم عشان لو المستخدم قافله قبل كده يفضل مقفول في وضع «آية آية».
  const [tashkeel] = useState<boolean>(() => loadTashkeel())
  // The mushaf opens full screen: that is how a mushaf is read. The stored
  // choice only overrides it once he has turned it off himself.
  const [fullMode, setFullMode] = useState<boolean>(() => {
    try {
      const q = new URLSearchParams(window.location.search).get('full')
      if (q === '1') return true
      if (q === '0') return false
      const stored = window.localStorage.getItem(FULL_MODE_KEY)
      return stored === null ? true : stored === '1'
    } catch {
      return true
    }
  })
  // صفحتين جنب بعض في ملء الشاشة لما العرض يسمح، والاختيار بيتحفظ عشان
  // يقدر يرجع لصفحة واحدة في أي وقت.
  const [spread, setSpread] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SPREAD_KEY) !== '0'
    } catch {
      return true
    }
  })
  const [stageBox, setStageBox] = useState<{ w: number; h: number }>({ w: 0, h: 0 })
  const stageRef = useRef<HTMLDivElement | null>(null)
  // Its own settings live behind one control, not spread across the page.
  const [settingsOpen, setSettingsOpen] = useState<boolean>(() => {
    try {
      return new URLSearchParams(window.location.search).get('settings') === '1'
    } catch {
      return false
    }
  })

  const [fontInfo, setFontInfo] = useState<FontStats>({ count: 0, bytes: 0, total: 0 })
  const [fontBusy, setFontBusy] = useState(false)
  const [fontProgress, setFontProgress] = useState(0)

  // حالة خطوط المصحف في الإعدادات: بتتقرا أول ما الشيت يتفتح وبتتحدّث كل
  // ثانيتين وهو مفتوح، عشان الأرقام تلحق التنزيل اللي شغال في الخلفية.
  useEffect(() => {
    if (!settingsOpen) return
    let live = true
    const read = (): void => {
      void fontStats().then((next) => {
        if (live) setFontInfo(next)
      })
    }
    read()
    const timer = window.setInterval(read, 2000)
    return () => {
      live = false
      window.clearInterval(timer)
    }
  }, [settingsOpen])

  const downloadFonts = useCallback(() => {
    if (fontBusy) return
    setFontBusy(true)
    setFontProgress(0)
    void prefetchAll((done, total) => setFontProgress(Math.round((done / total) * 100)))
      .then(() => fontStats())
      .then(setFontInfo)
      .finally(() => setFontBusy(false))
  }, [fontBusy])

  const wipeFonts = useCallback(() => {
    if (fontBusy) return
    setFontBusy(true)
    void clearFonts()
      .then(() => fontStats())
      .then(setFontInfo)
      .finally(() => setFontBusy(false))
  }, [fontBusy])
  const [hudOpen, setHudOpen] = useState<boolean>(() => {
    try {
      // للتحقق الآلي: ?hud=0 يخفي شريطي التحكم عشان الصفحة تتقاس لوحدها.
      return new URLSearchParams(window.location.search).get('hud') !== '0'
    } catch {
      return true
    }
  })
  // قائمة العلامات جوه وضع القراءة الكامل: الشريط اللي فيه «العلامات» تحت الوضع ده،
  // فبدون اللوحة دي العلامات بتتحفظ ومش بتلاقي طريق ترجع لها وإنت بتقرأ.
  const [marksOpen, setMarksOpen] = useState<boolean>(() => {
    try {
      return new URLSearchParams(window.location.search).get('marks') === '1'
    } catch {
      return false
    }
  })
  const [scrubPage, setScrubPage] = useState<number | null>(null)
  const [reciteExpanded, setReciteExpanded] = useState(false)
  const [hifzLevel, setHifzLevel] = useState<HifzLevel>('off')
  const [revealed, setRevealed] = useState<Set<number>>(() => new Set())
  const [sharePayload, setSharePayload] = useState<ShareCardPayload | null>(null)
  const [todayPages, setTodayPages] = useState<{ done: number; goal: number }>(() => {
    const store = loadActivityStore()
    return { done: store.days[dateKey(new Date(), cityTimeZone)]?.pages.length ?? 0, goal: store.dailyPageGoal }
  })
  const [verseMarks, setVerseMarks] = useState<Array<{ sura: number; aya: number; page: number }>>([])
  useEffect(() => {
    void window.sabil
      .mushafVerseMarks()
      .then((payload) => setVerseMarks(payload?.marks ?? []))
      .catch(() => undefined)
  }, [])
  const markedAyah = (sura: number, aya: number): boolean =>
    verseMarks.some((mark) => mark.sura === sura && mark.aya === aya)
  const toggleVerseMark = (sura: number, aya: number, atPage: number): void => {
    void window.sabil.mushafVerseMark(sura, aya, atPage).then((payload) => setVerseMarks(payload?.marks ?? []))
  }
  const [selectedAyah, setSelectedAyah] = useState<PageAyah | null>(null)
  // علامة آية بتروح لصفحتها؛ بنختار الآية نفسها لما الصفحة توصل عشان تبان
  // معلّمة بدل ما المستخدم يدوّر عليها في الصفحة.
  const pendingMarkRef = useRef<{ sura: number; aya: number; page: number } | null>(null)
  const [ayahCopied, setAyahCopied] = useState(false)
  const [ayahFontSize, setAyahFontSize] = useState(26)
  const [index, setIndex] = useState<'sura' | 'juz' | 'page' | 'bookmarks' | 'tafsir' | 'reflections' | null>(null)
  const [allSeries, setAllSeries] = useState<SeriesEntry[]>([])
  const [repeatCount, setRepeatCount] = useState<1 | 3 | 5 | 0>(1)
  const repeatDoneRef = useRef(0)
  const touchSwipeRef = useRef<{ x: number; y: number } | null>(null)
  const pageEnteredAtRef = useRef<{ page: number; at: number }>({ page: 1, at: Date.now() })
  const [khatmas, setKhatmas] = useState<Khatma[]>([])
  const [khatmaToast, setKhatmaToast] = useState<string | null>(null)
  const [tafsirOpen, setTafsirOpen] = useState(false)
  const [tafsirBook, setTafsirBook] = useState<TafsirBookId>(() => settings?.tafsirBook ?? 'tafsir-muyassar')
  const [tafsirText, setTafsirText] = useState<string | null>(null)
  const [tafsirLoading, setTafsirLoading] = useState(false)
  const [tafsirMissing, setTafsirMissing] = useState(false)
  const [tafsirCopied, setTafsirCopied] = useState(false)
  const [reflections, setReflections] = useState<Reflection[]>([])
  const [noteOpen, setNoteOpen] = useState(false)
  const [noteDraft, setNoteDraft] = useState('')
  const [noteSaving, setNoteSaving] = useState(false)
  const [query, setQuery] = useState('')
  const [matches, setMatches] = useState<Match[] | null>(null)
  const [reciters, setReciters] = useState<RecitationEdition[]>([])
  const [reciter, setReciter] = useState<string | null>(null)
  const [files, setFiles] = useState<string[]>([])
  const [audioIndex, setAudioIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [reciting, setReciting] = useState(false)
  const [reciteNote, setReciteNote] = useState<string | null>(null)
  const [downloaded, setDownloaded] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerQuery, setPickerQuery] = useState('')
  const [pos, setPos] = useState(0)
  const [dur, setDur] = useState(0)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const next = (await window.sabil.mushafMeta()) as Meta
        if (!alive) return
        setMeta(next)
        const first = (await window.sabil.mushafPage(1)) as PageData
        if (!alive) return
        const forced = Number(startPage || window.sabil.startPage || 0)
        setPage(forced > 0 ? forced : first.lastPage || 1)
      } catch (err) {
        if (alive) setLoadError(arabicError(String(err)))
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    if (startPage && startPage > 0) setPage(startPage)
  }, [startPage])

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const next = (await window.sabil.mushafPage(page)) as PageData
        if (!alive) return
        setData(next)
        // The saved position is where he actually stopped, not every page that
        // flashed by: the write waits until the page has stayed on screen, and a
        // page he only passed through never overwrites where he was reading.
        const dwell = window.setTimeout(() => {
          void window.sabil.mushafOpen(page).catch(() => undefined)
        }, 2500)
        dwellRef.current = dwell
      } catch (err) {
        if (alive) setLoadError(arabicError(String(err)))
      }
    })()
    return () => {
      alive = false
      if (dwellRef.current) window.clearTimeout(dwellRef.current)
    }
  }, [page])

  const pageOf = useCallback(
    (ayahIndex: number): number => {
      if (!meta || !Number.isFinite(ayahIndex)) return 1
      return pageOfAyah(meta.pages, ayahIndex)
    },
    [meta]
  )

  useEffect(() => {
    pageEnteredAtRef.current = { page, at: Date.now() }
    const timer = window.setTimeout(() => {
      const next = recordPageRead(dateKey(new Date(), cityTimeZone), page)
      setTodayPages({ done: next.days[dateKey(new Date(), cityTimeZone)]?.pages.length ?? 0, goal: next.dailyPageGoal })
    }, 15_000)
    return () => window.clearTimeout(timer)
  }, [page])

  const changePaper = (next: PaperTheme): void => {
    setPaper(next)
    try {
      window.localStorage.setItem(PAPER_KEY, next)
    } catch {
      // ignore
    }
  }

  const toggleFullMode = useCallback((next?: boolean) => {
    setFullMode((prev) => {
      const val = typeof next === 'boolean' ? next : !prev
      if (val) setHudOpen(false)
      try {
        window.localStorage.setItem(FULL_MODE_KEY, val ? '1' : '0')
      } catch {
        // ignore
      }
      return val
    })
  }, [])

  useEffect(() => {
    if (settings?.tafsirBook) setTafsirBook(settings.tafsirBook)
  }, [settings?.tafsirBook])

  const activeKhatma = khatmas[0] ?? null
  const activePart = useMemo(
    () => activeKhatma?.parts.find((p) => page >= p.fromPage && page <= p.toPage) ?? null,
    [activeKhatma, page]
  )
  const pageInKhatma = Boolean(activePart?.read.includes(page))

  const showToast = useCallback((msg: string) => {
    setKhatmaToast(msg)
    window.setTimeout(() => {
      setKhatmaToast((cur) => (cur === msg ? null : cur))
    }, 3200)
  }, [])

  const toggleKhatmaPage = useCallback(
    async (targetPage: number, isRead: boolean, silent = false) => {
      const k = khatmas[0]
      if (!k || typeof window.sabil.khatmaPage !== 'function') return
      const part = k.parts.find((p) => targetPage >= p.fromPage && targetPage <= p.toPage)
      if (!part) return
      try {
        const updated = (await window.sabil.khatmaPage(k.id, part.id, targetPage, isRead)) as
          | Khatma[]
          | { khatmas?: Khatma[] }
        const nextList = Array.isArray(updated) ? updated : updated?.khatmas
        if (nextList) setKhatmas(nextList)
        if (isRead && !silent) {
          showToast(`✓ تم تسجيل صفحة ${pageNumber(targetPage)} في ختمة «${k.name}»`)
        }
      } catch {
        // non-blocking
      }
    },
    [khatmas, showToast]
  )

  useEffect(() => {
    if (!data) return
    const prev = lastPageDataRef.current
    lastPageDataRef.current = data
    if (!prev || prev.page === data.page) return
    setTurn({ data: prev, dir: data.page > prev.page ? 1 : -1, key: Date.now() })
    const timer = window.setTimeout(() => setTurn(null), 440)
    return () => window.clearTimeout(timer)
  }, [data])

  // علامة آية بتروح لصفحتها وبتختار الآية نفسها لما الصفحة توصل
  useEffect(() => {
    const pending = pendingMarkRef.current
    if (!pending || !data || data.page !== pending.page) return
    const target = data.ayahs.find((ayah) => ayah.sura === pending.sura && ayah.aya === pending.aya)
    pendingMarkRef.current = null
    if (target) setSelectedAyah(target)
  }, [data])

  const go = useCallback(
    (target: number) => {
      const clamped = Math.max(1, Math.min(meta?.pageCount ?? 604, target))
      // Record page read for daily Worship Insights + Auto-Khatma when turning forward after >= 4s.
      // في وضع الصفحتين بنقلب صفحتين مع بعض، فالصفحة الشمال اتقرت هي كمان.
      const readPages =
        clamped > page && clamped <= page + 2
          ? spread && leftPageOf(page, meta?.pageCount ?? 604) !== null && clamped > page + 1
            ? [page, page + 1]
            : [page]
          : []
      if (readPages.length > 0 && pageEnteredAtRef.current.page === page && Date.now() - pageEnteredAtRef.current.at >= 4000) {
        let nextAct: ReturnType<typeof recordPageRead> | null = null
        const readDay = dateKey(new Date(), cityTimeZone)
        for (const readPage of readPages) {
          nextAct = recordPageRead(readDay, readPage)
          if (settings?.autoKhatma !== false) {
            const k = khatmas[0]
            const part = k?.parts.find((p) => readPage >= p.fromPage && readPage <= p.toPage)
            if (k && part && !part.read.includes(readPage)) {
              void toggleKhatmaPage(readPage, true)
            }
          }
        }
        if (nextAct) {
          setTodayPages({ done: nextAct.days[dateKey(new Date(), cityTimeZone)]?.pages.length ?? 0, goal: nextAct.dailyPageGoal })
        }
      }
      setPage(clamped)
    },
    [meta, page, spread, settings?.autoKhatma, khatmas, toggleKhatmaPage]
  )

  const toggleSpread = useCallback(() => {
    setSpread((on) => {
      const next = !on
      try {
        window.localStorage.setItem(SPREAD_KEY, next ? '1' : '0')
      } catch {
        /* التخزين مش متاح: بنكمل بالحالة في الذاكرة */
      }
      return next
    })
  }, [])

  // قياس مساحة ملء الشاشة: صفحتين محتاجين عرض كفاية، والقرار بيتاخد من
  // الأبعاد الحقيقية للـstage مش من عرض الشاشة.
  useEffect(() => {
    const element = stageRef.current
    if (!element) return
    const measure = (): void => {
      const rect = element.getBoundingClientRect()
      setStageBox((prev) =>
        Math.abs(prev.w - rect.width) < 1 && Math.abs(prev.h - rect.height) < 1
          ? prev
          : { w: rect.width, h: rect.height }
      )
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(element)
    return () => ro.disconnect()
    // data لازم تكون في التبعيات: الـstage مبيترسمش غير لما الصفحة تحمّل،
    // فأول مرة الـref بتبقى فاضية والقياس بيتفوت.
  }, [fullMode, data])

  const search = async (): Promise<void> => {
    try {
      const result = (await window.sabil.mushafSearch(query)) as { matches: Match[] }
      setMatches(result.matches)
      setIndex(null)
    } catch (err) {
      setReciteNote(arabicError(String(err)))
    }
  }

  useEffect(() => {
    void (async () => {
      try {
        const [seed, seriesPayload, khatmaPayload, savedNotes] = await Promise.all([
          window.sabil.reciters() as Promise<{ reciters: RecitationEdition[] }>,
          window.sabil.series() as Promise<{ series?: SeriesEntry[] }>,
          typeof window.sabil.khatmas === 'function'
            ? (window.sabil.khatmas() as Promise<Khatma[] | { khatmas?: Khatma[] }>)
            : Promise.resolve([] as Khatma[]),
          typeof window.sabil.reflections === 'function'
            ? window.sabil.reflections()
            : Promise.resolve([] as Reflection[])
        ])
        setReciters(seed.reciters ?? [])
        setAllSeries(seriesPayload?.series ?? [])
        setKhatmas(Array.isArray(khatmaPayload) ? khatmaPayload : (khatmaPayload?.khatmas ?? []))
        setReflections(savedNotes ?? [])
      } catch {
        // non-blocking
      }
    })()
  }, [])

  // Reset Hifz reveals and selected ayah when turning the page.
  useEffect(() => {
    setRevealed(new Set())
    setSelectedAyah(null)
    setAyahCopied(false)
    setTafsirOpen(false)
    setNoteOpen(false)
  }, [page])

  // Fetch offline Ayah Tafsir whenever user opens Tafsir or switches Tafsir book.
  useEffect(() => {
    if (!tafsirOpen || !selectedAyah || typeof window.sabil.tafsirAyah !== 'function') return
    let alive = true
    setTafsirLoading(true)
    setTafsirMissing(false)
    setTafsirCopied(false)
    void window.sabil
      .tafsirAyah(tafsirBook, selectedAyah.sura, selectedAyah.aya)
      .then((res) => {
        if (!alive) return
        setTafsirText(res.text)
        setTafsirMissing(res.missing === true)
      })
      .catch(() => {
        if (alive) {
          setTafsirText(null)
          setTafsirMissing(true)
        }
      })
      .finally(() => {
        if (alive) setTafsirLoading(false)
      })
    return () => {
      alive = false
    }
  }, [tafsirOpen, tafsirBook, selectedAyah])

  const reflectionMap = useMemo(() => {
    const map = new Map<string, Reflection>()
    for (const r of reflections) map.set(r.key, r)
    return map
  }, [reflections])

  const reflectionKeys = useMemo(() => new Set(reflections.map((r) => r.key)), [reflections])

  // Keyboard page turning (RTL: ArrowLeft = next page, ArrowRight = previous page, Esc exits Full Mode, F toggles Full Mode).
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (event.key === 'Escape' && fullMode) {
        event.preventDefault()
        toggleFullMode(false)
      } else if (event.key.toLowerCase() === 'f') {
        event.preventDefault()
        toggleFullMode()
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        go(page + 1)
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        go(page - 1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, page, fullMode, toggleFullMode])

  // Sync Android immersive full-screen system bars, Back button exit, and Volume-key one-handed page turning!
  useEffect(() => {
    const win = window as unknown as {
      SabilNative?: {
        setImmersiveMode?: (on: boolean) => void
        setMushafFullActive?: (on: boolean) => void
      }
      __sabilExitMushafFull?: (() => void) | null
      __sabilMushafTurn?: ((delta: number) => void) | null
    }
    win.SabilNative?.setImmersiveMode?.(fullMode)
    win.SabilNative?.setMushafFullActive?.(fullMode)
    if (fullMode) {
      win.__sabilExitMushafFull = () => toggleFullMode(false)
      win.__sabilMushafTurn = (delta: number) => go(page + delta)
    } else {
      win.__sabilExitMushafFull = null
      win.__sabilMushafTurn = null
    }
    return () => {
      win.SabilNative?.setImmersiveMode?.(false)
      win.SabilNative?.setMushafFullActive?.(false)
      win.__sabilExitMushafFull = null
      win.__sabilMushafTurn = null
    }
  }, [fullMode, go, page, toggleFullMode])

  useEffect(() => {
    if (reciter || reciters.length === 0) return
    const favourite = reciters.find((entry) => (settings?.favouriteReciters ?? []).includes(entry.id))
    const minshawi = reciters.find(
      (entry) => entry.name === 'محمد صديق المنشاوي' && entry.ayahBase && entry.style.includes('مرتل')
    )
    setReciter((favourite ?? minshawi ?? reciters[0]).id)
  }, [reciter, reciters, settings?.favouriteReciters])

  const openSura = data?.headers[0]?.sura ?? data?.ayahs[0]?.sura ?? null
  const suraInfo = meta && openSura ? meta.suras.find((sura) => sura.n === openSura) ?? null : null
  const suraName = suraInfo?.name ?? null
  const chosen = reciters.find((entry) => entry.id === reciter) ?? null
  const favourites = settings?.favouriteReciters ?? []

  // Keep `downloaded` accurate whenever the open sura or chosen reciter changes.
  useEffect(() => {
    if (!reciter || !suraInfo) {
      setDownloaded(false)
      return
    }
    let alive = true
    void (async () => {
      try {
        const plan = (await window.sabil.recitePlan(reciter, suraInfo.n, suraInfo.ayahs)) as { local: boolean }
        if (alive) setDownloaded(Boolean(plan?.local))
      } catch {
        if (alive) setDownloaded(false)
      }
    })()
    return () => {
      alive = false
    }
  }, [reciter, suraInfo])

  const groups = useMemo(() => groupReciters(reciters, favourites, pickerQuery), [reciters, favourites, pickerQuery])

  useEffect(() => {
    if (!pickerOpen) return
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setPickerOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pickerOpen])

  const toggleFavourite = (id: string): void => {
    const next = favourites.includes(id) ? favourites.filter((entry) => entry !== id) : [...favourites, id]
    onSettings({ favouriteReciters: next })
  }

  const compareReciters = useMemo(
    () =>
      reciters
        .filter((entry) => Boolean(entry.ayahBase))
        .slice()
        .sort((a, b) => {
          const rank = (id: string): number => (id === reciter ? 0 : favourites.includes(id) ? 1 : 2)
          return rank(a.id) - rank(b.id) || a.name.localeCompare(b.name, 'ar')
        }),
    [reciters, reciter, favourites]
  )

  const startRecite = async (startAtAyahIndex = 0): Promise<void> => {
    if (!reciter || !suraInfo) return
    setReciting(true)
    setReciteNote(null)
    try {
      const plan = (await window.sabil.recitePlan(reciter, suraInfo.n, suraInfo.ayahs)) as {
        kind: 'ayah' | 'surah'
        files: string[]
        local: boolean
      }
      if (!plan.local && !navigator.onLine) {
        setReciteNote('مفيش اتصال بالإنترنت. نزّل السورة وقت ما يكون فيه نت وهتشتغل أوفلاين.')
        setPlaying(false)
        return
      }
      if (onPlayRecitation && plan.files.length > 0) {
        const tracks: Track[] = plan.files.map((fileUrl, idx) => ({
          videoId: `recite:${reciter}:${suraInfo.n}:${idx + 1}`,
          audioUrl: fileUrl,
          title:
            plan.kind === 'ayah'
              ? `سورة ${suraInfo.name} — آية ${pageNumber(idx + 1)}`
              : `سورة ${suraInfo.name}`,
          channel: chosen?.name ?? 'تلاوة',
          durationSeconds: null,
          kind: 'audio'
        }))
        setDownloaded(plan.local)
        onPlayRecitation(tracks, Math.max(0, Math.min(startAtAyahIndex, tracks.length - 1)))
        return
      }
      repeatDoneRef.current = 0
      setFiles(plan.files)
      setAudioIndex(Math.max(0, Math.min(startAtAyahIndex, plan.files.length - 1)))
      setPos(0)
      setDur(0)
      setDownloaded(plan.local)
      setPlaying(true)
    } catch (error) {
      setReciteNote(arabicError(error instanceof Error ? error.message : String(error)))
      setPlaying(false)
    } finally {
      setReciting(false)
    }
  }

  const tafsirForSura = useMemo(
    () => (suraInfo ? matchTafsirForSura(allSeries, suraInfo.name, suraInfo.n) : []),
    [allSeries, suraInfo]
  )

  // صفحة QCF بترجّع رقم الآية من verse_key؛ هنا بنحوّله لكائن الآية اللي
  // لوحة الآية والعلامات شغالة عليه.
  const selectVerseOnPage = (sura: number, aya: number): void => {
    const item = data?.ayahs.find((a) => a.sura === sura && a.aya === aya)
    if (item) handleAyahTap(item)
  }

  const handleAyahTap = (item: PageAyah): void => {
    if (hifzLevel !== 'off') {
      setRevealed((prev) => {
        const next = new Set(prev)
        if (next.has(item.number)) next.delete(item.number)
        else next.add(item.number)
        return next
      })
    }
    const closing = selectedAyah?.number === item.number
    setSelectedAyah(closing ? null : item)
    setAyahCopied(false)
    setTafsirCopied(false)
    if (closing) {
      setTafsirOpen(false)
      setNoteOpen(false)
    } else {
      const existing = reflectionMap.get(`${item.sura}:${item.aya}`)
      setNoteDraft(existing?.note ?? '')
    }
  }

  const saveReflection = async (): Promise<void> => {
    if (!selectedAyah || !meta || typeof window.sabil.reflectionSave !== 'function') return
    const text = noteDraft.trim()
    if (!text) return
    setNoteSaving(true)
    try {
      const key = `${selectedAyah.sura}:${selectedAyah.aya}`
      const next = await window.sabil.reflectionSave({
        key,
        sura: selectedAyah.sura,
        aya: selectedAyah.aya,
        page,
        suraName: meta.suras[selectedAyah.sura - 1]?.name ?? '',
        ayahText: selectedAyah.text,
        note: text,
        updatedAt: Date.now()
      })
      setReflections(next ?? [])
      setNoteOpen(false)
      showToast('✓ اتحفظ التدبّر في «تدبّراتي»')
    } finally {
      setNoteSaving(false)
    }
  }

  const removeReflection = async (key: string): Promise<void> => {
    if (typeof window.sabil.reflectionDelete !== 'function') return
    const next = await window.sabil.reflectionDelete(key)
    setReflections(next ?? [])
    setNoteDraft('')
    setNoteOpen(false)
  }

  const copySelectedAyah = async (): Promise<void> => {
    if (!selectedAyah || !meta) return
    const sName = meta.suras[selectedAyah.sura - 1]?.name ?? ''
    const formatted = `﴿${selectedAyah.text}﴾\n— سورة ${sName}، الآية ${pageNumber(selectedAyah.aya)}`
    const ok = await copyTextUniversal(formatted)
    if (ok) {
      setAyahCopied(true)
      window.setTimeout(() => setAyahCopied(false), 1800)
    }
  }

  const playTafsirEntry = (entry: SeriesEntry): void => {
    if (!onPlay) return
    const wantAudio = settings?.audioOnly ?? true
    if (entry.rssUrl && typeof window.sabil.rssLessons === 'function') {
      void window.sabil
        .rssLessons(entry.rssUrl, 60)
        .then((eps) => {
          if (eps && eps[0]) {
            onPlay({
              videoId: eps[0].videoId,
              audioUrl: eps[0].audioUrl ?? eps[0].url,
              title: eps[0].title,
              channel: entry.author,
              durationSeconds: eps[0].durationSeconds,
              kind: 'audio'
            })
          }
        })
        .catch(() => undefined)
      return
    }
    if (!entry.playlistId) return
    onPlay({
      videoId: entry.firstVideoId || `pl:${entry.playlistId}`,
      playlistId: entry.playlistId,
      title: entry.title,
      channel: entry.author,
      durationSeconds: null,
      kind: wantAudio ? 'audio' : 'video'
    })
  }

  const cycleRepeat = (): void => {
    const order: Array<1 | 3 | 5 | 0> = [1, 3, 5, 0]
    const next = order[(order.indexOf(repeatCount) + 1) % order.length]
    repeatDoneRef.current = 0
    setRepeatCount(next)
  }

  const onTouchStart = (event: React.TouchEvent): void => {
    const p = event.touches[0]
    // In normal mode, ignore touches starting on the right edge (Android drawer); in Full Mode use full width!
    if (!fullMode && p.clientX > window.innerWidth - 36) {
      touchSwipeRef.current = null
      return
    }
    touchSwipeRef.current = { x: p.clientX, y: p.clientY }
  }

  const onTouchEnd = (event: React.TouchEvent): void => {
    const start = touchSwipeRef.current
    touchSwipeRef.current = null
    if (!start) return
    const p = event.changedTouches[0]
    const dx = p.clientX - start.x
    const dy = Math.abs(p.clientY - start.y)
    if (dy > 60 || Math.abs(dx) < 48) return
    // In RTL Mushaf, swiping right pulls the next page from the left (like turning a real Arabic page).
    if (dx > 0) go(page + 1)
    else go(page - 1)
  }

  const previewInfoForPage = useCallback(
    (pNum: number): { sura: string; juz: number } => {
      if (!meta) return { sura: '', juz: 1 }
      const pEntry = meta.pages[Math.max(0, Math.min(meta.pages.length - 1, pNum - 1))]
      const startAyah = pEntry?.start ?? 0
      let sName = meta.suras[0]?.name ?? ''
      for (const s of meta.suras) {
        if (s.start <= startAyah) sName = s.name
        else break
      }
      let jNum = 1
      for (const j of meta.juzs) {
        if (j.start <= startAyah) jNum = j.n
        else break
      }
      return { sura: sName, juz: jNum }
    },
    [meta]
  )

  const stopRecite = (): void => {
    setPlaying(false)
    setFiles([])
    setAudioIndex(0)
    setPos(0)
    setDur(0)
  }

  const skipBy = (delta: number): void => {
    const element = audioRef.current
    if (!element) return
    const target = element.currentTime + delta
    if (target < 0) {
      if (audioIndex > 0) setAudioIndex(audioIndex - 1)
      else element.currentTime = 0
      return
    }
    if (Number.isFinite(element.duration) && target > element.duration) {
      if (audioIndex + 1 < files.length) setAudioIndex(audioIndex + 1)
      else element.currentTime = element.duration
      return
    }
    element.currentTime = target
  }

  const switchReciter = async (id: string): Promise<void> => {
    if (!suraInfo || id === reciter) return
    const keep = audioIndex
    const wasPlaying = playing
    setReciter(id)
    setReciteNote(null)
    try {
      const plan = (await window.sabil.recitePlan(id, suraInfo.n, suraInfo.ayahs)) as {
        kind: 'ayah' | 'surah'
        files: string[]
        local: boolean
      }
      setFiles(plan.files)
      setAudioIndex(Math.min(keep, Math.max(0, plan.files.length - 1)))
      setDownloaded(plan.local)
      setPlaying(wasPlaying)
    } catch (error) {
      setReciteNote(arabicError(error instanceof Error ? error.message : String(error)))
    }
  }

  const downloadRecite = async (): Promise<void> => {
    if (!reciter || !suraInfo) return
    setReciting(true)
    setReciteNote('بينزّل السورة…')
    try {
      const result = (await window.sabil.reciteDownload(reciter, suraInfo.n, suraInfo.ayahs)) as {
        files: number
        kind: 'ayah' | 'surah'
      }
      setDownloaded(true)
      setReciteNote(
        result.kind === 'ayah'
          ? `اتنزّلت السورة (${countPhrase(result.files, AYAH_FORMS)}). هتشتغل من غير إنترنت.`
          : 'اتنزّلت السورة. هتشتغل من غير إنترنت.'
      )
    } catch (error) {
      setReciteNote(arabicError(error instanceof Error ? error.message : String(error)))
    } finally {
      setReciting(false)
    }
  }

  useEffect(() => {
    const element = audioRef.current
    if (!element) return
    if (!playing || files.length === 0) {
      element.pause()
      return
    }
    if (element.getAttribute('src') !== files[audioIndex]) element.setAttribute('src', files[audioIndex])
    void element.play().catch((error: unknown) => {
      setReciteNote(arabicError(error instanceof Error ? error.message : String(error)))
      setPlaying(false)
    })
  }, [playing, files, audioIndex])

  if (loadError) {
    return (
      <section className="page">
        <p className="notice error">{loadError}</p>
      </section>
    )
  }

  if (!meta || !data) {
    return (
      <section className="page">
        <p className="muted">بيتجهّز…</p>
      </section>
    )
  }

  const [totalRecitersLabel, ayahRecitersLabel] = countSentence([
    { value: reciters.length, feminine: true },
    { value: reciters.filter((entry) => entry.ayahBase).length, feminine: true }
  ])

  const showReciteBar = reciteExpanded || playing || files.length > 0
  const scrubPreview = scrubPage !== null ? previewInfoForPage(scrubPage) : null
  const isBookmarked = data.bookmarks.includes(page)

  const cyclePaper = (): void => {
    const next = PAPER_ORDER[(PAPER_ORDER.indexOf(paper) + 1) % PAPER_ORDER.length]
    changePaper(next)
  }

  const toggleBookmarkCurrent = (): void => {
    void window.sabil
      .mushafBookmark(page)
      .then(() => window.sabil.mushafPage(page))
      .then((next) => setData(next as PageData))
      .catch((err) => setReciteNote(arabicError(String(err))))
  }

  // صفحتين في ملء الشاشة بس، ولما العرض يسمح بيهم، وعندنا صفحة تانية فعلاً.
  const leftPage = leftPageOf(page, meta.pageCount)
  const spreadActive = fullMode && spread && leftPage !== null && shouldShowSpread(stageBox.w, stageBox.h)
  const pageStep = spreadActive ? 2 : 1

  return (
    <section className="page mushaf">
      <audio
        ref={audioRef}
        onTimeUpdate={(event) => setPos(event.currentTarget.currentTime)}
        onLoadedMetadata={(event) => {
          setPos(0)
          setDur(event.currentTarget.duration || 0)
        }}
        onEnded={() => {
          if (repeatCount === 0 || repeatDoneRef.current + 1 < repeatCount) {
            repeatDoneRef.current += 1
            const el = audioRef.current
            if (el) {
              el.currentTime = 0
              void el.play().catch(() => setPlaying(false))
            }
            return
          }
          repeatDoneRef.current = 0
          if (audioIndex + 1 < files.length) setAudioIndex(audioIndex + 1)
          else setPlaying(false)
        }}
        onError={() => {
          setReciteNote('التلاوة مش راضية تشتغل. جرّب تاني أو نزّلها الأول.')
          setPlaying(false)
        }}
      />
      {showReciteBar ? (
      <div className="recite-bar">
        <span className="recite-label">تلاوة</span>
        <button type="button" className="reciter-current" onClick={() => setPickerOpen(true)}>
          <span>{chosen ? chosen.name : 'اختار قارئ'}</span>
          {chosen ? <span className="muted small">{[chosen.rewaya, chosen.style].filter(Boolean).join(' · ')}</span> : null}
          <span className="muted small">{chosen && !chosen.ayahBase ? 'سورة كاملة' : chosen ? 'آية آية' : ''}</span>
        </button>
        {files.length > 0 && compareReciters.length > 1 ? (
          <div className="recite-compare" role="group" aria-label="نفس الآية بصوت قارئ تاني">
            {compareReciters.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={`compare-chip${entry.id === reciter ? ' active' : ''}`}
                title={`${entry.name} — ${entry.rewaya}`}
                onClick={() => void switchReciter(entry.id)}
              >
                {entry.name}
              </button>
            ))}
          </div>
        ) : null}
        <button
          type="button"
          className="primary small"
          disabled={!reciter || reciting || !suraInfo}
          onClick={() => (playing ? stopRecite() : void startRecite())}
        >
          {playing ? 'وقف' : reciting ? 'بيجهّز…' : suraName ? `اسمع سورة ${suraName}` : 'اسمع السورة'}
        </button>
        <button
          type="button"
          className="ghost-button small"
          disabled={!reciter || reciting || downloaded}
          onClick={() => void downloadRecite()}
        >
          {downloaded ? 'محمّلة' : 'نزّلها'}
        </button>
        {files.length > 0 ? (
          <div className="recite-transport" role="group" aria-label="مشغل التلاوة">
            <button type="button" className="icon-button" onClick={() => setPlaying(!playing)} title={playing ? 'وقف' : 'شغّل'}>
              {playing ? '❚❚' : '▶'}
            </button>
            <button type="button" className="icon-button" onClick={() => skipBy(-15)} title="رجوع ١٥ ثانية">
              ↺<Num>{toArabicDigits(15)}</Num>
            </button>
            <button type="button" className="icon-button" onClick={() => skipBy(15)} title="تقدّم ١٥ ثانية">
              <Num>{toArabicDigits(15)}</Num>↻
            </button>
            <button
              type="button"
              className={`icon-button${repeatCount !== 1 ? ' active-gold' : ''}`}
              onClick={cycleRepeat}
              title="تكرار للحفظ والمراجعة"
            >
              تكرار:{' '}
              {repeatCount === 0 ? '∞' : repeatCount === 5 ? 'خمس مرات' : <Num>{`${toArabicDigits(repeatCount)}×`}</Num>}
            </button>
            <span className="muted small">
              <Num>{clockTime(pos)}</Num>
            </span>
            <input
              type="range"
              min={0}
              max={Math.max(1, Math.floor(dur) || 1)}
              step={1}
              value={Math.min(pos, Math.floor(dur) || 1)}
              onChange={(event) => {
                const element = audioRef.current
                if (element) element.currentTime = Number(event.target.value)
              }}
              aria-label="موضع التلاوة"
            />
            <span className="muted small recite-remaining">
              باقي <Num>{clockTime(Math.max(0, dur - pos))}</Num>
            </span>
          </div>
        ) : null}
        <span className="muted small recite-note">
          {reciteNote ? (
            reciteNote
          ) : chosen ? (
            <>
              {[chosen.rewaya, chosen.style].filter(Boolean).join(' · ')}
              {chosen.ayahBase ? '' : ' — السورة كاملة، من غير تقسيم آيات'}
              {' · المصدر '}
              <Ltr>mp3quran.net</Ltr>
            </>
          ) : null}
          {playing && files.length > 1 ? (
            <>
              {' · الآية '}
              <Num>{pageNumber(audioIndex + 1)}</Num>
              {' من '}
              <Num>{pageNumber(files.length)}</Num>
            </>
          ) : null}
        </span>
      </div>
      ) : null}

      {pickerOpen ? (
        <div className="sheet-backdrop" onClick={() => setPickerOpen(false)}>
          <div className="sheet" onClick={(event) => event.stopPropagation()}>
            <div className="sheet-title-row">
              <h2 className="card-title">القرّاء</h2>
              <span className="muted small">
                <Num>{totalRecitersLabel}</Num> نسخة تلاوة، منها <Num>{ayahRecitersLabel}</Num> آية بآية
              </span>
              <button type="button" className="ghost-button small sheet-close" onClick={() => setPickerOpen(false)}>
                × إغلاق
              </button>
            </div>
            <div className="sheet-head">
              <input
                className="sheet-search"
                value={pickerQuery}
                autoFocus
                placeholder="دوّر باسم القارئ أو الرواية"
                onChange={(event) => setPickerQuery(event.target.value)}
              />
            </div>
            <div className="reciter-scroll">
              {groups.map((group) => (
                <section key={group.title} className="reciter-group">
                  <h3 className="reciter-group-head">
                    <span>{group.title}</span>
                    <span className="muted small">
                      <Num>{count(group.items.length)}</Num>
                    </span>
                  </h3>
                  <ul className="reciter-list">
                    {group.items.map((entry) => (
                      <li key={entry.id} className={entry.id === reciter ? 'active' : ''}>
                        <button type="button" className="star" onClick={() => toggleFavourite(entry.id)} aria-label="مفضّل">
                          {favourites.includes(entry.id) ? '★' : '☆'}
                        </button>
                        <button
                          type="button"
                          className="reciter-pick"
                          onClick={() => {
                            setReciter(entry.id)
                            stopRecite()
                            setReciteNote(null)
                            setPickerOpen(false)
                          }}
                        >
                          <span className="reciter-name">{entry.name}</span>
                          <span className="muted small">{[entry.rewaya, entry.style].filter(Boolean).join(' · ')}</span>
                        </button>
                        <span className={`badge ${entry.ayahBase ? 'ok' : 'soft'}`}>
                          {entry.partial
                            ? `مختارات · ${countPhrase(entry.suras, SURAH_FORMS)}`
                            : entry.ayahBase
                              ? 'آية آية'
                              : 'سورة كاملة'}
                        </span>
                        {entry.credit ? (
                          <a
                            className="muted small reciter-credit"
                            href={entry.creditUrl}
                            rel="noreferrer noopener"
                            title="مصدر البث — شروطه بتطلب ذكر المصدر"
                            onClick={(event) => {
                              // التطبيق بيمنع أي نافذة أو تنقل خارجي جوه النافذة،
                              // فالرابط بيتفتح في المتصفح من خلال المين.
                              event.preventDefault()
                              void window.sabil.openExternal?.(entry.creditUrl ?? '')
                            }}
                          >
                            {entry.credit}
                          </a>
                        ) : null}
                        {entry.downloadAllowed === false ? (
                          <span className="muted small" title="شروط المصدر ما بتسمحش بحفظ الملفات">
                            بث فقط
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
              {groups.length === 0 ? <p className="muted small">مفيش قارئ بالاسم ده.</p> : null}
            </div>
          </div>
        </div>
      ) : null}

      <header className="page-head">
        <div>
          <h1 className="display">المصحف</h1>
          <p className="muted">
            صفحة <Num>{pageNumber(page)}</Num> من <Num>{pageNumber(meta.pageCount)}</Num>
            {' · '}
            قرأت اليوم <Num>{pageNumber(todayPages.done)}</Num> من <Num>{pageNumber(todayPages.goal)}</Num>
          </p>
        </div>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`ghost-button small mushaf-gear${settingsOpen ? ' active' : ''}`}
            onClick={() => setSettingsOpen((open) => !open)}
            aria-expanded={settingsOpen}
            aria-label="إعدادات المصحف"
            title="إعدادات المصحف"
          >
            ⋮
          </button>
        </div>
      </header>

      {/* The mushaf's settings live in one sheet, opened by the ⋮ at the top. */}
      {settingsOpen ? (
        <div className="mushaf-settings-sheet" role="dialog" aria-label="إعدادات المصحف">
          <div className="mushaf-settings-head">
            <span className="muted small">إعدادات المصحف</span>
            <button type="button" className="link" onClick={() => setSettingsOpen(false)}>
              اقفل
            </button>
          </div>
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <button
            type="button"
            className="primary small"
            onClick={() => toggleFullMode(!fullMode)}
            title="وضع القراءة الكامل — ملء الشاشة (اختصار F)"
          >
            ⛶ ملء الشاشة
          </button>
          <div className="mushaf-size-row">
            <span className="muted small">حجم الخط</span>
            <div className="row" style={{ gap: 6, alignItems: 'center' }}>
              <button
                type="button"
                className="ghost-button small"
                aria-label="تصغير الخط"
                disabled={fontScale <= FONT_SCALE_MIN + 0.001}
                onClick={() => {
                  const next = Math.max(FONT_SCALE_MIN, Math.round((fontScale - FONT_SCALE_STEP) * 10) / 10)
                  setFontScale(next)
                  try {
                    window.localStorage.setItem(FONT_SCALE_KEY, String(next))
                  } catch {
                    // ignore
                  }
                }}
              >
                أ‎−
              </button>
              <span className="mushaf-size-value">
                <Num>{toArabicDigits(Math.round(fontScale * 100))}</Num>٪
              </span>
              <button
                type="button"
                className="ghost-button small"
                aria-label="تكبير الخط"
                disabled={fontScale >= FONT_SCALE_MAX - 0.001}
                onClick={() => {
                  const next = Math.min(FONT_SCALE_MAX, Math.round((fontScale + FONT_SCALE_STEP) * 10) / 10)
                  setFontScale(next)
                  try {
                    window.localStorage.setItem(FONT_SCALE_KEY, String(next))
                  } catch {
                    // ignore
                  }
                }}
              >
                أ+
              </button>
              <button
                type="button"
                className="ghost-button small"
                onClick={() => {
                  setFontScale(1)
                  try {
                    window.localStorage.setItem(FONT_SCALE_KEY, '1')
                  } catch {
                    // ignore
                  }
                }}
              >
                تلقائي
              </button>
            </div>
          </div>

          <div className="mushaf-fonts-card">
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="muted small">خطوط المصحف</span>
              <span className="small">
                <Num>{toArabicDigits(fontInfo.count)}</Num> من <Num>{toArabicDigits(fontInfo.total)}</Num>
                {' · '}
                <Num>{toArabicDigits(Math.round(fontInfo.bytes / 1048576))}</Num> ميجا
              </span>
            </div>
            <div className="row" style={{ gap: 8 }}>
              <button
                type="button"
                className="ghost-button small"
                disabled={fontBusy || fontInfo.count >= fontInfo.total}
                onClick={downloadFonts}
              >
                {fontBusy ? (
                  <>
                    بينزّل <Num>{toArabicDigits(fontProgress)}</Num>٪
                  </>
                ) : (
                  'نزّل الباقي'
                )}
              </button>
              <button type="button" className="ghost-button small" disabled={fontBusy} onClick={wipeFonts}>
                امسح الخطوط
              </button>
            </div>
            <p className="muted small" style={{ margin: 0 }}>
              الخطوط بتتحمّل مرة واحدة وبتفضل على الجهاز — والصفحة اللي خطها مش موجود بيتحمّل خطها وقت فتحها.
            </p>
          </div>

          <div className="chips">
            <button type="button" className={`chip${mode === 'page' ? ' active' : ''}`} onClick={() => setMode('page')}>
              صفحة
            </button>
            <button type="button" className={`chip${mode === 'ayah' ? ' active' : ''}`} onClick={() => setMode('ayah')}>
              آية آية
            </button>
            <button
              type="button"
              className={`chip${hifzLevel !== 'off' ? ' active' : ''}`}
              onClick={() => {
                setHifzLevel((cur) => (cur === 'off' ? 'cue' : 'off'))
                setRevealed(new Set())
              }}
              title="مختبر الحفظ الذكي: أول كلمتين أو إخفاء كامل وكشف آية بآية"
            >
              مختبر الحفظ
            </button>
            <button
              type="button"
              className={`chip${reciteExpanded || playing ? ' active' : ''}`}
              onClick={() => setReciteExpanded((v) => !v)}
            >
              تلاوة
            </button>
          </div>
          <div className="chips" role="group" aria-label="ورق المصحف">
            {PAPER_ORDER.map((pId) => (
              <button
                key={pId}
                type="button"
                className={`chip${paper === pId ? ' active' : ''}`}
                onClick={() => changePaper(pId)}
              >
                {PAPER_LABELS[pId]}
              </button>
            ))}
          </div>
          {mode === 'ayah' ? (
            <div className="row">
              <button
                type="button"
                className="ghost-button small"
                onClick={() => setAyahFontSize((s) => Math.max(18, s - 2))}
                title="تصغير الخط"
              >
                أ−
              </button>
              <button
                type="button"
                className="ghost-button small"
                onClick={() => setAyahFontSize((s) => Math.min(38, s + 2))}
                title="تكبير الخط"
              >
                أ+
              </button>
            </div>
          ) : null}
          </div>
        </div>
      ) : null}


      {hifzLevel !== 'off' ? (
        <div className="hifz-bar">
          <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
            <button
              type="button"
              className={`chip${hifzLevel === 'cue' ? ' active' : ''}`}
              onClick={() => {
                setHifzLevel('cue')
                setRevealed(new Set())
              }}
            >
              أول كلمتين
            </button>
            <button
              type="button"
              className={`chip${hifzLevel === 'full' ? ' active' : ''}`}
              onClick={() => {
                setHifzLevel('full')
                setRevealed(new Set())
              }}
            >
              إخفاء كامل
            </button>
            <button
              type="button"
              className="primary small"
              disabled={revealed.size >= data.ayahs.length}
              onClick={() => {
                const next = data.ayahs.find((a) => !revealed.has(a.number))
                if (next) setRevealed((prev) => new Set([...prev, next.number]))
              }}
            >
              كشف الآية التالية
            </button>
            <button
              type="button"
              className="ghost-button small"
              onClick={() => {
                if (revealed.size >= data.ayahs.length) setRevealed(new Set())
                else setRevealed(new Set(data.ayahs.map((a) => a.number)))
              }}
            >
              {revealed.size >= data.ayahs.length ? 'إخفاء الكل' : 'إظهار الكل'}
            </button>
          </div>
          <span className="muted small">
            مكشوف <Num>{pageNumber(revealed.size)}</Num> من <Num>{pageNumber(data.ayahs.length)}</Num>
          </span>
        </div>
      ) : null}

      <div className="mushaf-bar">
        <div className="row">
          <button type="button" className="ghost-button small" onClick={() => setIndex(index === 'sura' ? null : 'sura')}>
            السور
          </button>
          <button type="button" className="ghost-button small" onClick={() => setIndex(index === 'juz' ? null : 'juz')}>
            الأجزاء
          </button>
          <button type="button" className="ghost-button small" onClick={() => setIndex(index === 'page' ? null : 'page')}>
            الصفحات
          </button>
          <button
            type="button"
            className={`ghost-button small${index === 'bookmarks' ? ' active' : ''}`}
            onClick={() => setIndex(index === 'bookmarks' ? null : 'bookmarks')}
          >
            العلامات
            {data.bookmarks.length > 0 ? (
              <>
                {' '}
                (<Num>{count(data.bookmarks.length, true)}</Num>)
              </>
            ) : null}
          </button>
          <button
            type="button"
            className={`ghost-button small${index === 'reflections' ? ' active' : ''}`}
            onClick={() => setIndex(index === 'reflections' ? null : 'reflections')}
          >
            تدبّراتي
            {reflections.length > 0 ? (
              <>
                {' '}
                (<Num>{count(reflections.length, true)}</Num>)
              </>
            ) : null}
          </button>
          {tafsirForSura.length > 0 ? (
            <button
              type="button"
              className={`ghost-button small${index === 'tafsir' ? ' active' : ''}`}
              onClick={() => setIndex(index === 'tafsir' ? null : 'tafsir')}
            >
              تفسير {suraName ? `سورة ${suraName}` : 'السورة'}
            </button>
          ) : null}
        </div>
        <div className="row mushaf-search">
          <input
            className="input"
            value={query}
            placeholder="دوّر في القرآن"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void search()
            }}
          />
          <button type="button" className="ghost-button small" onClick={() => void search()}>
            دوّر
          </button>
        </div>
        <div className="row">
          <button
            type="button"
            className={`ghost-button small${data.bookmarks.includes(page) ? ' active' : ''}`}
            onClick={() =>
              void window.sabil
                .mushafBookmark(page)
                .then(() => window.sabil.mushafPage(page))
                .then((next) => setData(next as PageData))
                .catch((err) => setReciteNote(arabicError(String(err))))
            }
          >
            {data.bookmarks.includes(page) ? 'معلّم' : 'علّم الصفحة'}
          </button>
        </div>
      </div>

      {index === 'sura' ? (
        <div className="mushaf-index-wrap">
          <div className="sunnah-surahs-strip">
            <span className="muted small">سور مفضّلة:</span>
            {SUNNAH_SURAHS.map((s) => (
              <button
                key={s.name}
                type="button"
                className="chip"
                onClick={() => {
                  go(s.page)
                  setIndex(null)
                }}
              >
                {s.name}
              </button>
            ))}
          </div>
          <div className="mushaf-index">
            {meta.suras.map((sura) => {
              const pageOfSura = pageOf(sura.start)
              return (
                <button
                  key={sura.n}
                  type="button"
                  className="index-item"
                  onClick={() => {
                    go(pageOfSura)
                    setIndex(null)
                  }}
                  title={`${count(sura.ayahs, true)} آية`}
                >
                  <span>
                    <Num>{pageNumber(sura.n)}</Num>. {sura.name}
                  </span>
                  <span className="muted small">
                    ص <Num>{pageNumber(pageOfSura)}</Num>
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      ) : null}

      {index === 'juz' ? (
        <div className="mushaf-index">
          {meta.juzs.map((juz) => (
            <button
              key={juz.n}
              type="button"
              className="index-item"
              onClick={() => {
                go(pageOf(juz.start))
                setIndex(null)
              }}
            >
              <span>
                الجزء <Num>{pageNumber(juz.n)}</Num>
              </span>
            </button>
          ))}
        </div>
      ) : null}

      {index === 'page' ? (
        <div className="mushaf-index pages">
          {Array.from({ length: meta.pageCount }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              type="button"
              className={`index-page${n === page ? ' active' : ''}`}
              onClick={() => {
                go(n)
                setIndex(null)
              }}
            >
              <Num>{pageNumber(n)}</Num>
            </button>
          ))}
        </div>
      ) : null}

      {index === 'bookmarks' ? (
        <div className="mushaf-index">
          {verseMarks.length > 0 ? (
            <div className="mushaf-verse-marks">
              <span className="muted small">علامات على آيات</span>
              {verseMarks.map((mark) => (
                <button
                  key={`${mark.sura}-${mark.aya}`}
                  type="button"
                  className="index-item"
                  onClick={() => {
                    go(mark.page)
                    setIndex(null)
                  }}
                >
                  <span>
                    سورة {meta.suras[mark.sura - 1]?.name ?? mark.sura} · آية <Num>{pageNumber(mark.aya)}</Num>
                  </span>
                </button>
              ))}
            </div>
          ) : null}
          {data.bookmarks.length === 0 ? (
            <p className="muted small" style={{ margin: '4px 6px' }}>
              لسه ما علّمتش صفحات. دوس «علّم الصفحة» عشان ترجع لها في أي وقت.
            </p>
          ) : (
            data.bookmarks.map((bm) => (
              <button
                key={bm}
                type="button"
                className={`index-item${bm === page ? ' active' : ''}`}
                onClick={() => {
                  go(bm)
                  setIndex(null)
                }}
              >
                <span>
                  صفحة <Num>{pageNumber(bm)}</Num>
                </span>
              </button>
            ))
          )}
        </div>
      ) : null}

      {index === 'tafsir' && suraInfo ? (
        <div className="mushaf-tafsir">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <strong>دروس تفسير {suraName ? `سورة ${suraName}` : 'السورة'}</strong>
            <button type="button" className="link" onClick={() => setIndex(null)}>
              إغلاق
            </button>
          </div>
          <div className="mushaf-tafsir-list">
            {tafsirForSura.map((entry) => (
              <div key={entry.playlistId ?? entry.rssUrl ?? entry.title} className="mushaf-tafsir-row">
                <div className="mushaf-tafsir-text">
                  <span className="mushaf-tafsir-title">{entry.title}</span>
                  <span className="muted small">
                    {entry.author} · {countPhrase(entry.episodes, EPISODE_FORMS)}
                  </span>
                </div>
                {onPlay ? (
                  <button
                    type="button"
                    className="primary small"
                    onClick={() => {
                      playTafsirEntry(entry)
                      setIndex(null)
                    }}
                  >
                    استمع
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {index === 'reflections' ? (
        <div className="mushaf-tafsir">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <strong>
              تدبّراتي وخواطري (<Num>{count(reflections.length, true)}</Num>)
            </strong>
            <button type="button" className="link" onClick={() => setIndex(null)}>
              إغلاق
            </button>
          </div>
          {reflections.length === 0 ? (
            <p className="muted small" style={{ margin: '4px 0' }}>
              لسه ما كتبتش تدبّرات. اضغط على أي آية في المصحف واختار «تدبّر» لحفظ خاطرتك أوفلاين.
            </p>
          ) : (
            <div className="mushaf-tafsir-list">
              {reflections.map((entry) => (
                <div key={entry.key} className="mushaf-tafsir-row">
                  <div className="mushaf-tafsir-text">
                    <span className="mushaf-tafsir-title">
                      سورة {entry.suraName || meta.suras[entry.sura - 1]?.name} · آية <Num>{pageNumber(entry.aya)}</Num> · صفحة{' '}
                      <Num>{pageNumber(entry.page)}</Num>
                    </span>
                    {entry.ayahText ? <span className="ayah-action-text">{entry.ayahText}</span> : null}
                    <span className="muted small" style={{ whiteSpace: 'pre-wrap' }}>
                      {entry.note}
                    </span>
                  </div>
                  <div className="row">
                    <button
                      type="button"
                      className="ghost-button small"
                      onClick={() => {
                        go(entry.page)
                        setIndex(null)
                      }}
                    >
                      افتح الصفحة
                    </button>
                    <button type="button" className="ghost-button small" onClick={() => void removeReflection(entry.key)}>
                      حذف
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {khatmaToast ? (
        <div className="khatma-toast" role="status">
          {khatmaToast}
        </div>
      ) : null}

      {selectedAyah ? (
        <div className="ayah-action-bar" role="region" aria-label="خيارات الآية">
          <div className="ayah-action-top">
            <div className="ayah-action-preview">
              <span className="ayah-action-ref">
                سورة {meta.suras[selectedAyah.sura - 1]?.name} · آية <Num>{pageNumber(selectedAyah.aya)}</Num>
              </span>
              <span className="ayah-action-text">{selectedAyah.text}</span>
            </div>
            <div className="row" style={{ flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`primary small${tafsirOpen ? '' : ''}`}
                onClick={() => {
                  setTafsirOpen((v) => !v)
                  setNoteOpen(false)
                }}
              >
                {tafsirOpen ? 'إخفاء التفسير' : 'تفسير الآية'}
              </button>
              <button
                type="button"
                className={`ghost-button small${noteOpen || reflectionKeys.has(`${selectedAyah.sura}:${selectedAyah.aya}`) ? ' active' : ''}`}
                onClick={() => {
                  const existing = reflectionMap.get(`${selectedAyah.sura}:${selectedAyah.aya}`)
                  setNoteDraft(existing?.note ?? '')
                  setNoteOpen((v) => !v)
                  setTafsirOpen(false)
                }}
              >
                {reflectionKeys.has(`${selectedAyah.sura}:${selectedAyah.aya}`) ? 'تعديل التدبّر' : 'تدبّر'}
              </button>
              <button
                type="button"
                className={`ghost-button small${markedAyah(selectedAyah.sura, selectedAyah.aya) ? ' active' : ''}`}
                onClick={() => toggleVerseMark(selectedAyah.sura, selectedAyah.aya, page)}
                title="علامة على الآية نفسها"
              >
                {markedAyah(selectedAyah.sura, selectedAyah.aya) ? '★ علامة' : '☆ علامة'}
              </button>
              <button type="button" className="ghost-button small" onClick={() => void copySelectedAyah()}>
                {ayahCopied ? 'اتنسخت ✓' : 'نسخ الآية'}
              </button>
              <button
                type="button"
                className="ghost-button small"
                onClick={() => {
                  const sName = meta.suras[selectedAyah.sura - 1]?.name ?? ''
                  setSharePayload({
                    kind: 'verse',
                    text: selectedAyah.text,
                    reference: `سورة ${sName} · الآية ${pageNumber(selectedAyah.aya)}`,
                    subtitle: tafsirText ? tafsirText.slice(0, 220) : undefined
                  })
                }}
              >
                بطاقة صورة
              </button>
              {chosen?.ayahBase && suraInfo && selectedAyah.sura === suraInfo.n ? (
                <button
                  type="button"
                  className="ghost-button small"
                  onClick={() => void startRecite(Math.max(0, selectedAyah.aya - 1))}
                >
                  اسمع من هنا
                </button>
              ) : null}
              <button
                type="button"
                className="ghost-button small"
                onClick={() => {
                  setSelectedAyah(null)
                  setTafsirOpen(false)
                  setNoteOpen(false)
                }}
              >
                ✕
              </button>
            </div>
          </div>

          {tafsirOpen ? (
            <div className="ayah-tafsir-box">
              <div className="ayah-tafsir-head">
                <div className="chips">
                  {TAFSIR_BOOKS.map((book) => (
                    <button
                      key={book.id}
                      type="button"
                      className={`chip${tafsirBook === book.id ? ' active' : ''}`}
                      onClick={() => {
                        setTafsirBook(book.id)
                        onSettings({ tafsirBook: book.id })
                      }}
                    >
                      {book.shortName}
                    </button>
                  ))}
                </div>
                {tafsirText ? (
                  <button
                    type="button"
                    className="ghost-button small"
                    onClick={() => {
                      const sName = meta.suras[selectedAyah.sura - 1]?.name ?? ''
                      const activeMeta = TAFSIR_BOOKS.find((b) => b.id === tafsirBook)
                      void copyTextUniversal(
                        `﴿${selectedAyah.text}﴾\n\n${tafsirText}\n— ${activeMeta?.title ?? 'التفسير'}، سورة ${sName} آية ${pageNumber(selectedAyah.aya)}`
                      ).then((ok) => {
                        if (!ok) return
                        setTafsirCopied(true)
                        window.setTimeout(() => setTafsirCopied(false), 1800)
                      })
                    }}
                  >
                    {tafsirCopied ? 'اتنسخ ✓' : 'نسخ التفسير'}
                  </button>
                ) : null}
              </div>
              {tafsirLoading ? (
                <p className="muted small">بنفتح التفسير…</p>
              ) : tafsirMissing ? (
                <p className="muted small">كتاب التفسير ده مش متضمّن في البناء المحلي الحالي.</p>
              ) : tafsirText ? (
                <p className="ayah-tafsir-body">{tafsirText}</p>
              ) : (
                <p className="muted small">مفيش نص تفسير منفصل للآية دي في الكتاب المختار.</p>
              )}
            </div>
          ) : null}

          {noteOpen ? (
            <div className="ayah-note-box">
              <textarea
                className="ayah-note-input"
                rows={3}
                value={noteDraft}
                placeholder="اكتب خاطرتك أو فائدة تدبّرتها في الآية دي… بتتحفظ على جهازك أوفلاين."
                onChange={(e) => setNoteDraft(e.target.value)}
              />
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <div className="row">
                  <button
                    type="button"
                    className="primary small"
                    disabled={noteSaving || !noteDraft.trim()}
                    onClick={() => void saveReflection()}
                  >
                    {noteSaving ? 'بيحفظ…' : 'حفظ التدبّر'}
                  </button>
                  <button type="button" className="ghost-button small" onClick={() => setNoteOpen(false)}>
                    إلغاء
                  </button>
                </div>
                {reflectionKeys.has(`${selectedAyah.sura}:${selectedAyah.aya}`) ? (
                  <button
                    type="button"
                    className="ghost-button small"
                    onClick={() => void removeReflection(`${selectedAyah.sura}:${selectedAyah.aya}`)}
                  >
                    حذف التدبّر
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {matches ? (
        <div className="mushaf-results">
          <div className="row">
            <span className="muted small">
              <Num>{count(matches.length, true)}</Num> نتيجة
            </span>
            <button type="button" className="link" onClick={() => setMatches(null)}>
              اقفل البحث
            </button>
          </div>
          {matches.map((match) => (
            <button
              key={match.number}
              type="button"
              className="result-item"
              onClick={() => {
                go(match.page)
                setMatches(null)
              }}
            >
              <span>{match.text}</span>
              <span className="muted small">
                صفحة <Num>{pageNumber(match.page)}</Num>
              </span>
            </button>
          ))}
        </div>
      ) : null}

      <div className="mushaf-stage" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        {mode === 'page' ? (
          <QcfPage
            page={data.page}
            paper={paper}
            fontScale={fontScale}
            selectedAyah={selectedAyah ? { sura: selectedAyah.sura, aya: selectedAyah.aya } : null}
            reflectionKeys={reflectionKeys}
            onSelectAyah={selectVerseOnPage}
          />
        ) : (
          <div className="mushaf-ayat" data-paper={paper}>
            {data.ayahs.map((item) => {
              const header = data.headers.find((h) => h.firstAyah === item.number)
              const metaSura = meta.suras[item.sura - 1]
              const split = splitLeadingBasmala(item.sura, item.aya, item.text)
              const cleanItem: PageAyah = split.text !== item.text ? { ...item, text: split.text } : item
              const isHidden = hifzLevel !== 'off' && !revealed.has(item.number)
              const cueSplit = isHidden && hifzLevel === 'cue' ? splitCue(cleanItem.text) : null
              const hasNote = reflectionKeys.has(`${item.sura}:${item.aya}`)
              return (
                <div key={item.number} className="ayah-block">
                  {header ? (
                    <div className="mushaf-sura">
                      <span className="mushaf-sura-side">
                        {header.typeLabel ?? (metaSura?.type === 'Medinan' ? 'مدنية' : 'مكية')}
                      </span>
                      <span className="mushaf-sura-title">سورة {header.name}</span>
                      <span className="mushaf-sura-side">
                        <Num>{toArabicDigits(header.ayahs ?? metaSura?.ayahs ?? 0)}</Num> آية
                      </span>
                    </div>
                  ) : null}
                  {split.basmala ? <div className="mushaf-basmala">{split.basmala}</div> : null}
                  <div
                    className={`ayah-row${selectedAyah?.number === item.number ? ' selected' : ''}${
                      isHidden && hifzLevel === 'full' ? ' hifz-blur' : ''
                    }${hasNote ? ' has-note' : ''}`}
                    onClick={() => handleAyahTap(cleanItem)}
                  >
                    <span className="ayah-text" style={{ fontSize: `${ayahFontSize}px` }}>
                      {cueSplit ? (
                        <>
                          <span>{cueSplit.cue}</span>
                          {cueSplit.rest ? <span className="hifz-cue-blur">{cueSplit.rest}</span> : null}
                        </>
                      ) : (
                        cleanItem.text
                      )}
                    </span>
                    <span className="muted small ayah-ref">
                      {metaSura?.name} · <Num>{pageNumber(item.aya)}</Num>
                      {hasNote ? ' · ✎ تدبّر' : ''}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {fullMode ? (
        <div className={`mushaf-full-overlay${hudOpen ? ' hud-open' : ''}`} data-paper={paper} role="dialog" aria-label="وضع القراءة الكامل">
          {hudOpen ? (
            <div className="mushaf-full-hud top">
              <div className="row" style={{ gap: 6, minWidth: 0 }}>
                <button
                  type="button"
                  className="mushaf-hud-btn"
                  onClick={() => toggleFullMode(false)}
                  aria-label="الخروج من ملء الشاشة"
                >
                  ✕ خروج
                </button>
                <span className="mushaf-hud-title">
                  {suraName ? `سورة ${suraName}` : 'المصحف'} · {toArabicDigits(data.juzLabel)}
                </span>
              </div>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                <button type="button" className="mushaf-hud-btn" onClick={cyclePaper} title="تبديل لون الورق">
                  {PAPER_LABELS[paper]}
                </button>
                <button
                  type="button"
                  className={`mushaf-hud-btn${spreadActive ? ' active' : ''}`}
                  onClick={toggleSpread}
                  title={spread ? 'صفحتين في ملء الشاشة لما العرض يسمح' : 'صفحة واحدة'}
                  aria-pressed={spread}
                >
                  {spread ? 'صفحتين' : 'صفحة'}
                </button>
                <button
                  type="button"
                  className={`mushaf-hud-btn${isBookmarked ? ' active' : ''}`}
                  onClick={toggleBookmarkCurrent}
                  title={isBookmarked ? 'إزالة العلامة' : 'تعليم الصفحة'}
                >
                  {isBookmarked ? '★' : '☆'}
                </button>
                <button
                  type="button"
                  className={`mushaf-hud-btn${marksOpen ? ' active' : ''}`}
                  onClick={() => {
                    setMarksOpen((open) => !open)
                    setSettingsOpen(false)
                    setSelectedAyah(null)
                  }}
                  aria-expanded={marksOpen}
                  title="العلامات"
                >
                  العلامات
                  {verseMarks.length + data.bookmarks.length > 0 ? (
                    <>
                      {' '}
                      (<Num>{count(verseMarks.length + data.bookmarks.length, true)}</Num>)
                    </>
                  ) : null}
                </button>
                {activeKhatma && activePart ? (
                  <button
                    type="button"
                    className={`mushaf-hud-btn${pageInKhatma ? ' active' : ''}`}
                    onClick={() => void toggleKhatmaPage(page, !pageInKhatma)}
                  >
                    {pageInKhatma ? '✓ ختمة' : '+ ختمة'}
                  </button>
                ) : null}
                <button
                  type="button"
                  className={`mushaf-hud-btn${playing ? ' active' : ''}`}
                  disabled={!reciter || reciting || !suraInfo}
                  onClick={() => (playing ? stopRecite() : void startRecite())}
                >
                  {playing ? '❚❚' : '▶ تلاوة'}
                </button>
                {/* Three dots: the mushaf's own settings, opened from the top bar. */}
                <button
                  type="button"
                  className={`mushaf-hud-btn${settingsOpen ? ' active' : ''}`}
                  onClick={() => setSettingsOpen((open) => !open)}
                  aria-expanded={settingsOpen}
                  aria-label="إعدادات المصحف"
                  title="إعدادات المصحف"
                >
                  ⋮
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="mushaf-hud-peek"
              onClick={() => setHudOpen(true)}
              aria-label="إظهار أدوات القراءة"
              title="إظهار أدوات القراءة"
            >
              ☰
            </button>
          )}

          <div
            ref={stageRef}
            className={`mushaf-full-stage${hudOpen ? ' hud-open' : ''}`}
            onTouchStart={onTouchStart}
            onTouchEnd={onTouchEnd}
            onDoubleClick={() => setHudOpen((v) => !v)}
          >
            {turn ? (
              <div
                key={turn.key}
                className={`mushaf-turn-leaf ${turn.dir > 0 ? 'is-next' : 'is-prev'}`}
                aria-hidden="true"
              >
                <div className="qcf-turn-leaf" data-paper={paper} aria-hidden="true" />
              </div>
            ) : null}
            {spreadActive && leftPage !== null ? (
              <div className="mushaf-spread" data-paper={paper}>
                <div className="mushaf-spread-page">
                  <QcfPage
                    page={data.page}
                    paper={paper}
                    fontScale={fontScale}
                    selectedAyah={selectedAyah ? { sura: selectedAyah.sura, aya: selectedAyah.aya } : null}
                    reflectionKeys={reflectionKeys}
                    onSelectAyah={selectVerseOnPage}
                  />
                </div>
                <div className="mushaf-spread-page">
                  <QcfPage
                    page={leftPage}
                    paper={paper}
                    fontScale={fontScale}
                    selectedAyah={selectedAyah ? { sura: selectedAyah.sura, aya: selectedAyah.aya } : null}
                    reflectionKeys={reflectionKeys}
                    onSelectAyah={selectVerseOnPage}
                  />
                </div>
              </div>
            ) : (
              <QcfPage
                page={data.page}
                paper={paper}
                fontScale={fontScale}
                selectedAyah={selectedAyah ? { sura: selectedAyah.sura, aya: selectedAyah.aya } : null}
                reflectionKeys={reflectionKeys}
                onSelectAyah={selectVerseOnPage}
              />
            )}
          </div>

          {selectedAyah ? (
            <div className="mushaf-full-ayah-sheet" role="region" aria-label="خيارات الآية">
              <div className="ayah-action-top">
                <div className="ayah-action-preview">
                  <span className="ayah-action-ref">
                    سورة {meta.suras[selectedAyah.sura - 1]?.name} · آية <Num>{pageNumber(selectedAyah.aya)}</Num>
                  </span>
                  <span className="ayah-action-text">{selectedAyah.text}</span>
                </div>
                <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
                  <button
                    type="button"
                    className="primary small"
                    onClick={() => {
                      setTafsirOpen((v) => !v)
                      setNoteOpen(false)
                    }}
                  >
                    {tafsirOpen ? 'إخفاء التفسير' : 'تفسير'}
                  </button>
                  <button
                    type="button"
                    className="ghost-button small"
                    onClick={() => {
                      const existing = reflectionMap.get(`${selectedAyah.sura}:${selectedAyah.aya}`)
                      setNoteDraft(existing?.note ?? '')
                      setNoteOpen((v) => !v)
                      setTafsirOpen(false)
                    }}
                  >
                    تدبّر
                  </button>
                  <button
                    type="button"
                    className={`ghost-button small${markedAyah(selectedAyah.sura, selectedAyah.aya) ? ' active' : ''}`}
                    onClick={() => toggleVerseMark(selectedAyah.sura, selectedAyah.aya, page)}
                    title="علامة على الآية نفسها"
                  >
                    {markedAyah(selectedAyah.sura, selectedAyah.aya) ? '★ علامة' : '☆ علامة'}
                  </button>
                  <button type="button" className="ghost-button small" onClick={() => void copySelectedAyah()}>
                    {ayahCopied ? '✓' : 'نسخ'}
                  </button>
                  <button
                    type="button"
                    className="ghost-button small"
                    onClick={() => {
                      const sName = meta.suras[selectedAyah.sura - 1]?.name ?? ''
                      setSharePayload({
                        kind: 'verse',
                        text: selectedAyah.text,
                        reference: `سورة ${sName} · الآية ${pageNumber(selectedAyah.aya)}`,
                        subtitle: tafsirText ? tafsirText.slice(0, 220) : undefined
                      })
                    }}
                  >
                    بطاقة
                  </button>
                  <button
                    type="button"
                    className="ghost-button small"
                    onClick={() => {
                      setSelectedAyah(null)
                      setTafsirOpen(false)
                      setNoteOpen(false)
                    }}
                  >
                    ✕
                  </button>
                </div>
              </div>
              {tafsirOpen ? (
                <div className="ayah-tafsir-box">
                  <div className="chips">
                    {TAFSIR_BOOKS.map((book) => (
                      <button
                        key={book.id}
                        type="button"
                        className={`chip${tafsirBook === book.id ? ' active' : ''}`}
                        onClick={() => {
                          setTafsirBook(book.id)
                          onSettings({ tafsirBook: book.id })
                        }}
                      >
                        {book.shortName}
                      </button>
                    ))}
                  </div>
                  <p className="ayah-tafsir-body">
                    {tafsirLoading ? 'بنفتح التفسير…' : tafsirText || 'مفيش نص تفسير للآية دي.'}
                  </p>
                </div>
              ) : null}
              {noteOpen ? (
                <div className="ayah-note-box">
                  <textarea
                    className="ayah-note-input"
                    rows={2}
                    value={noteDraft}
                    placeholder="اكتب تدبّرك في الآية…"
                    onChange={(e) => setNoteDraft(e.target.value)}
                  />
                  <div className="row">
                    <button
                      type="button"
                      className="primary small"
                      disabled={noteSaving || !noteDraft.trim()}
                      onClick={() => void saveReflection()}
                    >
                      حفظ التدبّر
                    </button>
                    <button type="button" className="ghost-button small" onClick={() => setNoteOpen(false)}>
                      إلغاء
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {marksOpen ? (
            <div className="mushaf-full-ayah-sheet mushaf-full-marks" role="region" aria-label="العلامات">
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>العلامات</strong>
                <button type="button" className="ghost-button small" onClick={() => setMarksOpen(false)}>
                  إغلاق
                </button>
              </div>
              {verseMarks.length === 0 && data.bookmarks.length === 0 ? (
                <p className="muted small" style={{ margin: 0 }}>
                  لسه ما علّمتش آية ولا صفحة. المس آية واختار «علامة»، أو دوس ☆ فوق لتعليم الصفحة.
                </p>
              ) : null}
              {verseMarks.length > 0 ? (
                <div className="mushaf-full-marks-list">
                  <span className="muted small">علامات على آيات</span>
                  {verseMarks.map((mark) => (
                    <button
                      key={`full-mark-${mark.sura}-${mark.aya}`}
                      type="button"
                      className="index-item"
                      onClick={() => {
                        setMarksOpen(false)
                        pendingMarkRef.current = mark
                        go(mark.page)
                      }}
                    >
                      <span>
                        سورة {meta.suras[mark.sura - 1]?.name ?? mark.sura} · آية{' '}
                        <Num>{pageNumber(mark.aya)}</Num>
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}
              {data.bookmarks.length > 0 ? (
                <div className="mushaf-full-marks-list">
                  <span className="muted small">صفحات معلّمة</span>
                  {data.bookmarks.map((bm) => (
                    <button
                      key={`full-page-${bm}`}
                      type="button"
                      className={`index-item${bm === page ? ' active' : ''}`}
                      onClick={() => {
                        setMarksOpen(false)
                        go(bm)
                      }}
                    >
                      <span>
                        صفحة <Num>{pageNumber(bm)}</Num>
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          {hudOpen ? (
            <div className="mushaf-full-hud bottom">
              {scrubPreview && scrubPage !== null ? (
                <div className="mushaf-scrub-preview">
                  صفحة <Num>{pageNumber(scrubPage)}</Num> · سورة {scrubPreview.sura} · الجزء{' '}
                  <Num>{toArabicDigits(scrubPreview.juz)}</Num>
                </div>
              ) : null}
              <div className="mushaf-scrub-row">
                <button
                  type="button"
                  className="mushaf-hud-btn"
                  disabled={page - pageStep < 1}
                  onClick={() => go(page - pageStep)}
                >
                  السابقة
                </button>
                <input
                  type="range"
                  className="mushaf-scrubber"
                  min={1}
                  max={meta.pageCount}
                  dir="rtl"
                  value={scrubPage ?? page}
                  aria-label="الانتقال السريع بين صفحات المصحف"
                  onChange={(e) => setScrubPage(Number(e.target.value))}
                  onMouseUp={() => {
                    if (scrubPage !== null) {
                      go(scrubPage)
                      setScrubPage(null)
                    }
                  }}
                  onTouchEnd={() => {
                    if (scrubPage !== null) {
                      go(scrubPage)
                      setScrubPage(null)
                    }
                  }}
                  onKeyUp={() => {
                    if (scrubPage !== null) {
                      go(scrubPage)
                      setScrubPage(null)
                    }
                  }}
                />
                <button
                  type="button"
                  className="mushaf-hud-btn"
                  disabled={page + pageStep > meta.pageCount}
                  onClick={() => go(page + pageStep)}
                >
                  التالية
                </button>
              </div>
              <div className="mushaf-scrub-foot">
                <span>
                  صفحة <Num>{pageNumber(scrubPage ?? page)}</Num> من <Num>{pageNumber(meta.pageCount)}</Num>
                </span>
                <span>اسحب للتقليب · المس الطرفين أو الوسط للأدوات</span>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {sharePayload ? <ShareCard payload={sharePayload} cityTimeZone={cityTimeZone} onClose={() => setSharePayload(null)} /> : null}

      <div className="mushaf-nav">
        <button type="button" className="ghost-button" onClick={() => go(page - 1)} disabled={page <= 1}>
          الصفحة اللي قبل
        </button>
        <div className="row" style={{ gap: 8 }}>
          <span className="muted small">
            <Num>{`${pageNumber(page)} / ${pageNumber(meta.pageCount)}`}</Num>
          </span>
          {activeKhatma && activePart ? (
            <button
              type="button"
              className={`khatma-page-pill${pageInKhatma ? ' done' : ''}`}
              onClick={() => void toggleKhatmaPage(page, !pageInKhatma)}
              title={`ختمة «${activeKhatma.name}»`}
            >
              {pageInKhatma ? '✓ في الختمة' : '+ أتممت الصفحة'}
            </button>
          ) : null}
        </div>
        <button type="button" className="ghost-button" onClick={() => go(page + 1)} disabled={page >= meta.pageCount}>
          الصفحة اللي بعد
        </button>
      </div>
    </section>
  )
}
