import { useCallback, useEffect, useState } from 'react'
import { copyTextUniversal } from '../../../shared/companion'
import { LIBRARY_CATALOG, hadithCountLabel, highlightSegments, proseMatchLabel } from '../../../shared/library-core'
import type {
  HadithBookId,
  LibraryBook,
  LibraryBookId,
  LibraryHadith,
  LibraryInfo,
  ProseBookInfo,
  ProseChapter,
  ProseChapterHit,
  TafsirBookId,
  TafsirSearchHit
} from '../../../shared/types'
import { arabicError, pageNumber, toArabicDigits } from '../lib/format'
import { AYAH_FORMS, BOOK_FORMS, countPhrase, countPhraseSentence, HADITH_FORMS } from '../../../shared/numerals'

const RESULT_FORMS = { one: 'نتيجة واحدة', two: 'نتيجتان', few: 'نتائج', many: 'نتيجة' }
import MyBooks from './MyBooks'
import { Ltr, Num } from './Num'
import ShareCard, { type ShareCardPayload } from './ShareCard'

interface SuraMeta {
  n: number
  name: string
  ayahs: number
}

/**
 * المكتبة الشاملة أوفلاين (ديسك توب + أندرويد):
 * - صحيح البخاري وصحيح مسلم كاملين بنصهم الأصلي وترقيمهم.
 * - كتب التفسير (التفسير الميسّر، تفسير السعدي، تفسير ابن كثير) سورة بسورة وبالبحث الكامل.
 *
 * `initialBook` تخلّي رابطًا خارجيًا يفتح كتابًا بعينه مباشرة (زي قصص الأنبياء من
 * الرئيسية على الموبايل)، وإلا بتبدأ المكتبة بالبخاري زي ما كانت.
 */
export default function Library({
  initialBook,
  cityTimeZone
}: { initialBook?: LibraryBookId; cityTimeZone?: string } = {}): React.JSX.Element {
  const [selectedBook, setSelectedBook] = useState<LibraryBookId | 'my-books'>(() =>
    initialBook && LIBRARY_CATALOG.some((entry) => entry.id === initialBook) ? initialBook : 'bukhari'
  )
  const [info, setInfo] = useState<LibraryInfo | null>(null)
  const [books, setBooks] = useState<LibraryBook[]>([])
  const [suras, setSuras] = useState<SuraMeta[]>([])
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<LibraryHadith[]>([])
  const [tafsirHits, setTafsirHits] = useState<TafsirSearchHit[]>([])
  const [suraAyahs, setSuraAyahs] = useState<string[]>([])
  const [openSura, setOpenSura] = useState<number | null>(null)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [missing, setMissing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [openBook, setOpenBook] = useState<number | null>(null)
  const [openHadith, setOpenHadith] = useState<LibraryHadith | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [cardPayload, setCardPayload] = useState<ShareCardPayload | null>(null)
  const [proseInfo, setProseInfo] = useState<ProseBookInfo | null>(null)
  const [proseChapters, setProseChapters] = useState<Array<{ index: number; volume: string; title: string }>>([])
  const [openChapter, setOpenChapter] = useState<ProseChapter | null>(null)
  const [proseHits, setProseHits] = useState<ProseChapterHit[]>([])

  const isMyBooks = selectedBook === 'my-books'
  const catalogEntry = LIBRARY_CATALOG.find((c) => c.id === selectedBook) ?? LIBRARY_CATALOG[0]
  const isTafsir = !isMyBooks && catalogEntry.kind === 'tafsir'
  const isProse = !isMyBooks && catalogEntry.kind === 'book'

  // Load 114 Sura names once for Tafsir browsing.
  useEffect(() => {
    void window.sabil
      .mushafMeta()
      .then((meta) => {
        const list = (meta as { suras?: SuraMeta[] })?.suras
        if (Array.isArray(list)) setSuras(list)
      })
      .catch(() => undefined)
  }, [])

  // Reset and load book metadata when switching between Bukhari / Muslim / Tafsir books.
  useEffect(() => {
    let alive = true
    setQuery('')
    setResults([])
    setTafsirHits([])
    setSuraAyahs([])
    setOpenBook(null)
    setOpenSura(null)
    setOpenHadith(null)
    setTotal(0)
    setMissing(false)
    setError(null)

    if (isMyBooks || isTafsir || isProse) {
      setInfo(null)
      setBooks([])
      return
    }

    setLoading(true)
    const hadithId = selectedBook as HadithBookId
    void (async () => {
      try {
        const [nextInfo, bookList] = await Promise.all([
          window.sabil.libraryInfo(hadithId),
          window.sabil.libraryBooks(hadithId)
        ])
        if (!alive) return
        setInfo(nextInfo)
        const list = bookList ?? []
        setBooks(list)
        setMissing(nextInfo === null)
        // Auto-open single-section books like الأربعون النووية immediately!
        if (list.length === 1 && nextInfo !== null) {
          const single = await window.sabil.libraryBook(list[0].book, hadithId)
          if (alive) {
            setOpenBook(list[0].book)
            setResults(single ?? [])
            setTotal(single?.length ?? 0)
          }
        }
      } catch (err) {
        if (alive) setError(arabicError(String(err)))
      } finally {
        if (alive) setLoading(false)
      }
    })()

    return () => {
      alive = false
    }
  }, [selectedBook, isTafsir, isMyBooks, isProse])

  // Debounced full-text search across the selected book (Hadith or Tafsir).
  useEffect(() => {
    if (isMyBooks || isProse) return
    const text = query.trim()
    if (text.length < 2) {
      setResults([])
      setTafsirHits([])
      setTotal(0)
      return
    }
    let live = true
    const timer = window.setTimeout(() => {
      setLoading(true)
      if (isTafsir) {
        void window.sabil
          .tafsirSearch(selectedBook as TafsirBookId, text)
          .then((found) => {
            if (!live) return
            setTafsirHits(found.hits ?? [])
            setTotal(found.total ?? 0)
            setMissing(found.missing === true)
            setError(null)
          })
          .catch((err) => {
            if (live) setError(arabicError(String(err)))
          })
          .finally(() => {
            if (live) setLoading(false)
          })
      } else {
        void window.sabil
          .librarySearch(text, selectedBook as HadithBookId)
          .then((found) => {
            if (!live) return
            setResults(found.hits ?? [])
            setTotal(found.total ?? 0)
            setMissing(found.missing === true)
            setError(null)
          })
          .catch((err) => {
            if (live) setError(arabicError(String(err)))
          })
          .finally(() => {
            if (live) setLoading(false)
          })
      }
    }, 180)
    return () => {
      live = false
      window.clearTimeout(timer)
    }
  }, [query, selectedBook, isTafsir, isMyBooks])

  // A prose book: its chapters are keyed by their own index, since the titles repeat.
  useEffect(() => {
    if (!isProse) return
    void (async () => {
      const [infoRaw, chaptersRaw] = await Promise.all([window.sabil.proseInfo(), window.sabil.proseChapters()])
      setProseInfo((infoRaw as ProseBookInfo) ?? null)
      setProseChapters((chaptersRaw as Array<{ index: number; volume: string; title: string }>) ?? [])
    })()
  }, [isProse])

  useEffect(() => {
    if (!isProse) return
    const text = query.trim()
    if (text.length < 2) {
      setProseHits([])
      return
    }
    let live = true
    const timer = window.setTimeout(() => {
      void window.sabil.proseSearch(text).then((found) => {
        if (!live) return
        const payload = found as { hits?: ProseChapterHit[] }
        setProseHits(payload.hits ?? [])
      })
    }, 150)
    return () => {
      live = false
      window.clearTimeout(timer)
    }
  }, [query, isProse])

  const openChapterNow = useCallback(async (index: number) => {
    setLoading(true)
    try {
      const chapter = (await window.sabil.proseChapter(index)) as ProseChapter | null
      setOpenChapter(chapter)
      setQuery('')
    } finally {
      setLoading(false)
    }
  }, [])

  const openBookNow = useCallback(
    async (book: number) => {
      setOpenBook(book)
      setQuery('')
      setLoading(true)
      try {
        const list = await window.sabil.libraryBook(book, selectedBook as HadithBookId)
        setResults(list ?? [])
        setTotal(list?.length ?? 0)
        setError(null)
      } catch (err) {
        setError(arabicError(String(err)))
      } finally {
        setLoading(false)
      }
    },
    [selectedBook]
  )

  const openSuraNow = useCallback(
    async (suraNumber: number) => {
      setOpenSura(suraNumber)
      setQuery('')
      setLoading(true)
      try {
        const res = await window.sabil.tafsirSura(selectedBook as TafsirBookId, suraNumber)
        setSuraAyahs(res.ayahs ?? [])
        setMissing(res.missing === true)
        setError(null)
      } catch (err) {
        setError(arabicError(String(err)))
      } finally {
        setLoading(false)
      }
    },
    [selectedBook]
  )

  const copyText = useCallback((key: string, body: string) => {
    void copyTextUniversal(body).then((ok) => {
      if (!ok) return
      setCopiedKey(key)
      window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1600)
    })
  }, [])

  // العدد ومعدوده في نفس الجملة: «٥٧ كتابًا · ٧٣٦٠ حديثًا» بدل «كتاب» و«حديث».
  const metaCounts = info
    ? countPhraseSentence([
        { value: info.sections, forms: BOOK_FORMS },
        { value: info.count, forms: HADITH_FORMS }
      ])
    : null
  const suraNameOf = (n: number): string => suras.find((s) => s.n === n)?.name ?? `سورة ${pageNumber(n)}`
  const openBookMeta = openBook !== null ? books.find((b) => b.book === openBook) ?? null : null

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1 className="display">المكتبة</h1>
          <p className="muted">
            كتب الحديث والفقه والأخلاق والتفسير الموثّقة كاملة أوفلاين — بالإضافة لقارئ «كتبي» لملفاتك الخاصة.
          </p>
        </div>
      </header>

      <div className="chips" role="tablist" aria-label="اختار الكتاب" style={{ marginBottom: 14 }}>
        {LIBRARY_CATALOG.map((entry) => (
          <button
            key={entry.id}
            type="button"
            role="tab"
            aria-selected={selectedBook === entry.id}
            className={`chip${selectedBook === entry.id ? ' active' : ''}`}
            onClick={() => setSelectedBook(entry.id)}
          >
            {entry.title}
          </button>
        ))}
        <button
          type="button"
          role="tab"
          aria-selected={isMyBooks}
          className={`chip${isMyBooks ? ' active' : ''}`}
          onClick={() => setSelectedBook('my-books')}
        >
          كتبي (ملفاتي)
        </button>
      </div>

      {isMyBooks ? (
        <MyBooks />
      ) : (
        <>

      <article className="card library-book-banner">
        <div>
          <h2 className="card-title" style={{ margin: 0 }}>
            {catalogEntry.title}
          </h2>
          <p className="muted small" style={{ margin: '2px 0 0' }}>
            {catalogEntry.author} · {catalogEntry.subtitle}
          </p>
        </div>
        {!isTafsir && metaCounts ? (
          <p className="library-meta" style={{ margin: 0 }}>
            <span>{metaCounts[0]}</span>
            <span>·</span>
            <span>{metaCounts[1]}</span>
          </p>
        ) : isTafsir ? (
          <p className="library-meta" style={{ margin: 0 }}>
            <span>
              <Num>١١٤</Num> سورة
            </span>
          </p>
        ) : isProse && proseInfo ? (
          <p className="library-meta" style={{ margin: 0 }}>
            <span>
              <Num>{toArabicDigits(proseInfo.chapterCount)}</Num> بابًا
            </span>
            <span>·</span>
            <span>
              <Num>{toArabicDigits(proseInfo.wordCount)}</Num> كلمة
            </span>
          </p>
        ) : null}
      </article>

      {/* A text we did not write carries its credit where the book opens, not in a footnote. */}
      {isProse && proseInfo ? (
        <p className="muted small library-credit">
          المصدر: ويكي مصدر، رخصة <Ltr>CC BY-SA 4.0</Ltr> — النص غير مشكول ومنقول كما هو.{' '}
          <button
            type="button"
            className="link"
            onClick={() => {
              void copyTextUniversal(proseInfo.licenceUrl)
              setCopiedKey('licence')
              window.setTimeout(() => setCopiedKey(null), 1600)
            }}
          >
            {copiedKey === 'licence' ? 'اتنسخ رابط الرخصة' : 'انسخ رابط الرخصة'}
          </button>
        </p>
      ) : null}

      {error ? <p className="notice error">{error}</p> : null}

      {missing ? (
        <div className="notice" style={{ marginTop: 10 }}>
          <p>ملف «{catalogEntry.title}» مش موجود في البناء المحلي الحالي. شغّل أمر بناء المكتبة أو نزّل آخر ريليز.</p>
        </div>
      ) : null}

      <div className="library-search">
        <input
          type="text"
          className="search-input"
          value={query}
          placeholder={`دوّر في ${catalogEntry.title}… كلمة أو أكتر`}
          onChange={(event) => {
            setOpenBook(null)
            setOpenSura(null)
            setQuery(event.target.value)
          }}
        />
      </div>

      {loading ? <p className="muted small">بنفتح الكتاب…</p> : null}

      {/* ---------------- PROSE MODE (قصص الأنبياء) ---------------- */}
      {isProse ? (
        openChapter ? (
          <>
            <div className="library-bar">
              <button type="button" className="link" onClick={() => setOpenChapter(null)}>
                كل الأبواب
              </button>
              <span className="muted small">{openChapter.volume}</span>
            </div>
            <h2 className="card-title">{openChapter.title}</h2>
            <article className="prose-reader">
              {openChapter.paragraphs.map((paragraph, position) => (
                <p key={position}>{paragraph}</p>
              ))}
            </article>
          </>
        ) : query.trim().length >= 2 ? (
          <>
            <p className="muted small">
              {proseMatchLabel(proseHits.length)}
            </p>
            <ul className="library-list">
              {proseHits.map((hit, position) => (
                <li key={`${hit.index}-${position}`} className="card library-card">
                  <p className="card-body library-text">
                    {highlightSegments(hit.snippet, query).map((part, partIndex) =>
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
                    <button type="button" className="link" onClick={() => void openChapterNow(hit.index)}>
                      {/* The source titles already start with «باب» or «فصل», so the number is not glued to a second «باب». */}
                      {hit.title} · باب {hit.index}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <p className="muted small">اختار بابًا من الأبواب، أو اكتب في البحث فوق.</p>
            <div className="library-books">
              {proseChapters.map((chapter) => (
                <button
                  key={chapter.index}
                  type="button"
                  className="library-book"
                  onClick={() => void openChapterNow(chapter.index)}
                >
                  <span>{chapter.title}</span>
                  <span className="muted small">
                    باب {chapter.index} · {chapter.volume}
                  </span>
                </button>
              ))}
            </div>
          </>
        )
      ) : null}

      {/* ---------------- HADITH MODE (Bukhari & Muslim) ---------------- */}
      {!isTafsir && !isProse && !missing ? (
        query.trim().length < 2 && openBook === null ? (
          <>
            <p className="muted small">اختار رقم كتاب، أو اكتب في البحث فوق.</p>
            <div className="library-books">
              {books.map((entry) => (
                <button
                  key={entry.book}
                  type="button"
                  className="library-book"
                  onClick={() => void openBookNow(entry.book)}
                >
                  <span>
                    {entry.title ? (
                      entry.title
                    ) : entry.book === 0 ? (
                      'من غير رقم كتاب'
                    ) : (
                      <>
                        كتاب <Num>{pageNumber(entry.book)}</Num>
                      </>
                    )}
                  </span>
                  <span className="muted small">{hadithCountLabel(entry.count)}</span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="library-results">
            <div className="library-bar">
              {openBook !== null && books.length > 1 ? (
                <button
                  type="button"
                  className="ghost-button small"
                  onClick={() => {
                    setOpenBook(null)
                    setResults([])
                  }}
                >
                  → كل الكتب
                </button>
              ) : null}
              <span className="muted small">
                {openBook !== null ? (
                  <>
                    {openBookMeta?.title ? (
                      openBookMeta.title
                    ) : openBook === 0 ? (
                      'من غير رقم كتاب'
                    ) : (
                      <>
                        كتاب <Num>{pageNumber(openBook)}</Num>
                      </>
                    )}{' '}
                    · {countPhrase(results.length, HADITH_FORMS)}
                  </>
                ) : (
                  <>
                    {countPhrase(total, RESULT_FORMS)}
                  </>
                )}
              </span>
            </div>

            {results.length === 0 && !loading ? (
              <p className="muted small">ملقيناش حديث فيه الكلمات دي.</p>
            ) : (
              <ul className="hadith-list">
                {results.map((h) => (
                  <li key={`${h.book}-${h.n}`} className="card hadith-card">
                    <div className="hadith-head">
                      <span className="hadith-num">
                        {catalogEntry.title}
                        {h.chapterTitle ? ` · ${h.chapterTitle}` : ''} · حديث <Num>{toArabicDigits(h.n)}</Num>
                      </span>
                      <div className="row">
                        <button
                          type="button"
                          className="ghost-button small"
                          onClick={() =>
                            setCardPayload({
                              kind: 'hadith',
                              text: h.text,
                              reference: `${catalogEntry.title} · حديث ${toArabicDigits(h.n)}`
                            })
                          }
                        >
                          بطاقة
                        </button>
                        <button
                          type="button"
                          className="ghost-button small"
                          onClick={() =>
                            copyText(`h-${h.n}`, `${h.text}\n\n${catalogEntry.title}، حديث ${toArabicDigits(h.n)}`)
                          }
                        >
                          {copiedKey === `h-${h.n}` ? 'اتنسخ ✓' : 'نسخ'}
                        </button>
                        <button type="button" className="ghost-button small" onClick={() => setOpenHadith(h)}>
                          افتح
                        </button>
                      </div>
                    </div>
                    <p className="hadith-body">
                      {highlightSegments(h.text, query).map((part, partIndex) =>
                        part.match ? (
                          <mark key={partIndex} className="library-hit">
                            {part.text}
                          </mark>
                        ) : (
                          <span key={partIndex}>{part.text}</span>
                        )
                      )}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )
      ) : null}

      {/* ---------------- TAFSIR MODE (Muyassar, Saadi, Ibn Kathir) ---------------- */}
      {isTafsir && !missing ? (
        query.trim().length >= 2 ? (
          <div className="library-results">
            <div className="library-bar">
              <span className="muted small">
                {countPhrase(total, RESULT_FORMS)} في {catalogEntry.title}
              </span>
            </div>
            {tafsirHits.length === 0 && !loading ? (
              <p className="muted small">ملقيناش نتيجة مطابقة في {catalogEntry.title}.</p>
            ) : (
              <ul className="hadith-list">
                {tafsirHits.map((hit, i) => (
                  <li key={`${hit.sura}-${hit.aya}-${i}`} className="card hadith-card">
                    <div className="hadith-head">
                      <span className="hadith-num">
                        سورة {suraNameOf(hit.sura)} · آية <Num>{pageNumber(hit.aya)}</Num>
                      </span>
                      <button
                        type="button"
                        className="ghost-button small"
                        onClick={() =>
                          copyText(
                            `t-${hit.sura}-${hit.aya}`,
                            `${hit.text}\n\n— ${catalogEntry.title}، سورة ${suraNameOf(hit.sura)} آية ${pageNumber(hit.aya)}`
                          )
                        }
                      >
                        {copiedKey === `t-${hit.sura}-${hit.aya}` ? 'اتنسخ ✓' : 'نسخ'}
                      </button>
                    </div>
                    <p className="hadith-body">{hit.text}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : openSura === null ? (
          <>
            <p className="muted small">اختار سورة لقراءة تفسيرها، أو اكتب كلمة في البحث فوق.</p>
            <div className="library-books">
              {suras.map((s) => (
                <button key={s.n} type="button" className="library-book" onClick={() => void openSuraNow(s.n)}>
                  <span>
                    <Num>{pageNumber(s.n)}</Num>. {s.name}
                  </span>
                  <span className="muted small">{countPhrase(s.ayahs, AYAH_FORMS)}</span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="library-results">
            <div className="library-bar">
              <button
                type="button"
                className="ghost-button small"
                onClick={() => {
                  setOpenSura(null)
                  setSuraAyahs([])
                }}
              >
                → كل السور
              </button>
              <strong>
                {catalogEntry.title} — سورة {suraNameOf(openSura)}
              </strong>
            </div>
            <ul className="hadith-list">
              {suraAyahs.map((text, idx) =>
                text ? (
                  <li key={idx} className="card hadith-card">
                    <div className="hadith-head">
                      <span className="hadith-num">
                        سورة {suraNameOf(openSura)} · الآية <Num>{pageNumber(idx + 1)}</Num>
                      </span>
                      <button
                        type="button"
                        className="ghost-button small"
                        onClick={() =>
                          copyText(
                            `s-${openSura}-${idx + 1}`,
                            `${text}\n\n— ${catalogEntry.title}، سورة ${suraNameOf(openSura)} آية ${pageNumber(idx + 1)}`
                          )
                        }
                      >
                        {copiedKey === `s-${openSura}-${idx + 1}` ? 'اتنسخ ✓' : 'نسخ'}
                      </button>
                    </div>
                    <p className="hadith-body">{text}</p>
                  </li>
                ) : null
              )}
            </ul>
          </div>
        )
      ) : null}

      {openHadith ? (
        <div className="sheet-backdrop" onClick={() => setOpenHadith(null)}>
          <div className="sheet" role="dialog" aria-label={catalogEntry.title} onClick={(e) => e.stopPropagation()}>
            <div className="sheet-title-row">
              <h2 className="card-title">
                {catalogEntry.title} · حديث <Num>{toArabicDigits(openHadith.n)}</Num>
              </h2>
              <button type="button" className="ghost-button small sheet-close" onClick={() => setOpenHadith(null)}>
                × إغلاق
              </button>
            </div>
            <p className="hadith-full">{openHadith.text}</p>
            <div className="row" style={{ marginTop: 12, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="primary small"
                onClick={() =>
                  copyText(
                    `modal-${openHadith.n}`,
                    `${openHadith.text}\n\n${catalogEntry.title}، حديث ${toArabicDigits(openHadith.n)}`
                  )
                }
              >
                {copiedKey === `modal-${openHadith.n}` ? 'اتنسخ الحديث ✓' : 'نسخ الحديث'}
              </button>
              <button
                type="button"
                className="ghost-button small"
                onClick={() =>
                  setCardPayload({
                    kind: 'hadith',
                    text: openHadith.text,
                    reference: `${catalogEntry.title} · حديث ${toArabicDigits(openHadith.n)}`
                  })
                }
              >
                بطاقة صورة
              </button>
              <span className="muted small">
                المصدر: <Ltr>{info?.source || 'fawazahmed0/hadith-api'}</Ltr>
              </span>
            </div>
          </div>
        </div>
      ) : null}
      {cardPayload ? <ShareCard payload={cardPayload} cityTimeZone={cityTimeZone} onClose={() => setCardPayload(null)} /> : null}
        </>
      )}
    </section>
  )
}
