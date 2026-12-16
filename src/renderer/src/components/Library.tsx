import { useCallback, useEffect, useState } from 'react'
import { copyTextUniversal } from '../../../shared/companion'
import type { LibraryBook, LibraryHadith, LibraryInfo } from '../../../shared/types'
import { arabicError, countSentence, pageNumber, toArabicDigits } from '../lib/format'
import { Ltr, Num } from './Num'

/**
 * المكتبة — صحيح البخاري كما هو في الملف اللي بنشحنه.
 *
 * ما فيش نص ديني بيتكتب هنا: كل حديث جاي من الملف بمتنه ورقمه، والدرجة
 * اللي بتظهر هي درجة الكتاب نفسه، مش درجة مفصّلة مخترعة لكل حديث. وأسماء
 * الأبواب مش موجودة بالعربي في المصدر، فبتظهر بأرقامها لحد ما تيجي قائمة
 * عربية متحقَّقة.
 */
export default function Library(): React.JSX.Element {
  const [info, setInfo] = useState<LibraryInfo | null>(null)
  const [books, setBooks] = useState<LibraryBook[]>([])
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<LibraryHadith[]>([])
  const [total, setTotal] = useState(0)
  const [missing, setMissing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [openBook, setOpenBook] = useState<number | null>(null)
  const [open, setOpen] = useState<LibraryHadith | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    void (async () => {
      try {
        const [next, list] = await Promise.all([window.sabil.libraryInfo(), window.sabil.libraryBooks()])
        setInfo(next)
        setBooks(list)
        setMissing(next === null)
      } catch (err) {
        setError(arabicError(String(err)))
      }
    })()
  }, [])

  useEffect(() => {
    const text = query.trim()
    if (text.length < 2) {
      setResults([])
      setTotal(0)
      return
    }
    let live = true
    const timer = window.setTimeout(() => {
      void window.sabil
        .librarySearch(text)
        .then((found) => {
          if (!live) return
          setResults(found.hits)
          setTotal(found.total)
          setMissing(found.missing === true)
          setError(null)
        })
        .catch((err) => {
          if (live) setError(arabicError(String(err)))
        })
    }, 140)
    return () => {
      live = false
      window.clearTimeout(timer)
    }
  }, [query])

  const openBookNow = useCallback(async (book: number) => {
    setOpenBook(book)
    setQuery('')
    try {
      const list = await window.sabil.libraryBook(book)
      setResults(list)
      setTotal(list.length)
      setError(null)
    } catch (err) {
      setError(arabicError(String(err)))
    }
  }, [])

  const copy = useCallback((hadith: LibraryHadith) => {
    void copyTextUniversal(`${hadith.text}\n\nصحيح البخاري، حديث ${toArabicDigits(hadith.n)}`).then((ok) => {
      if (!ok) return
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    })
  }, [])

  if (missing) {
    return (
      <section className="page">
        <header className="page-head">
          <div>
            <h1 className="display">المكتبة</h1>
            <p className="muted">ملف الأحاديث مش موجود في النسخة دي.</p>
          </div>
        </header>
      </section>
    )
  }

  const metaCounts = info ? countSentence([{ value: info.sections }, { value: info.count }]) : null

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1 className="display">المكتبة</h1>
          <p className="muted">صحيح البخاري كامل، بنصه المطبوع ورقم كل حديث، وبحث في كل حديث.</p>
          {metaCounts ? (
            <p className="library-meta">
              <span>
                <Num>{metaCounts[0]}</Num> كتاب
              </span>
              <span>·</span>
              <span>
                <Num>{metaCounts[1]}</Num> حديث
              </span>
            </p>
          ) : null}
        </div>
      </header>

      {error ? <p className="notice error">{error}</p> : null}

      <div className="library-search">
        <input
          type="text"
          className="search-input"
          value={query}
          placeholder="دوّر في البخاري… كلمة أو أكتر"
          onChange={(event) => {
            setOpenBook(null)
            setQuery(event.target.value)
          }}
        />
      </div>

      {query.trim().length < 2 && openBook === null ? (
        <>
          <p className="muted small">اختار كتاب، أو اكتب في البحث.</p>
          <div className="library-books">
            {books.map((entry) => (
              <button
                key={entry.book}
                type="button"
                className="library-book"
                onClick={() => void openBookNow(entry.book)}
              >
                <span>
                  {entry.book === 0 ? (
                    'من غير رقم كتاب'
                  ) : (
                    <>
                      كتاب <Num>{pageNumber(entry.book)}</Num>
                    </>
                  )}
                </span>
                <span className="muted small">
                  <Num>{toArabicDigits(entry.count)}</Num> حديث
                </span>
              </button>
            ))}
          </div>
        </>
      ) : null}

      {openBook !== null ? (
        <div className="library-bar">
          <span className="muted small">
            {openBook === 0 ? (
              'من غير رقم كتاب'
            ) : (
              <>
                كتاب <Num>{pageNumber(openBook)}</Num>
              </>
            )}
          </span>
          <button
            type="button"
            className="link"
            onClick={() => {
              setOpenBook(null)
              setResults([])
              setTotal(0)
            }}
          >
            كل الكتب
          </button>
        </div>
      ) : null}

      {query.trim().length >= 2 ? (
        <p className="muted small">
          {total === 0 ? (
            'مفيش حديث فيه الكلمات دي.'
          ) : (
            <>
              <Num>{toArabicDigits(total)}</Num> حديث فيه الكلمات دي.
            </>
          )}
        </p>
      ) : null}

      <ul className="library-list">
        {results.map((hadith) => (
          <li key={`${hadith.book}-${hadith.n}`} className="card library-card">
            <p className="card-body library-text">{hadith.text}</p>
            <div className="card-foot">
              <button type="button" className="link" onClick={() => setOpen(hadith)}>
                صحيح البخاري · حديث <Num>{pageNumber(hadith.n)}</Num>
              </button>
              <span className="badge">صحيح</span>
            </div>
          </li>
        ))}
      </ul>

      {info ? (
        <p className="muted small library-source">
          النص من <Ltr>{info.source}</Ltr> (رخصة <Ltr>{info.licence}</Ltr>)، من غير تعديل. الدرجة المعروضة هي درجة
          الكتاب: البخاري كله صحيح. أسماء الأبواب بالعربي مش في المصدر، فبتظهر بأرقامها بدل ما نكتبها من عندنا.
        </p>
      ) : null}

      {open ? (
        <div className="search-backdrop" onClick={() => setOpen(null)}>
          <div className="search-panel library-detail" onClick={(event) => event.stopPropagation()}>
            <div className="library-bar">
              <span className="muted small">
                صحيح البخاري · حديث <Num>{pageNumber(open.n)}</Num>
              </span>
              <span className="badge">صحيح</span>
            </div>
            <p className="library-detail-text">{open.text}</p>
            <div className="library-bar">
              <button type="button" className="link" onClick={() => copy(open)}>
                {copied ? 'اتنسخ' : 'انسخ الحديث'}
              </button>
              <button type="button" className="link" onClick={() => setOpen(null)}>
                اقفل
              </button>
            </div>
            <p className="muted small">النص زي ما هو من المصدر، من غير تعديل.</p>
          </div>
        </div>
      ) : null}
    </section>
  )
}
