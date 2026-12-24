import { useEffect, useMemo, useRef, useState } from 'react'
import { copyTextUniversal } from '../../../shared/companion'
import {
  parseEpubBytes,
  parsePlainTextBook,
  type MyBookChapter,
  type MyBookMeta,
  type MyBookPage
} from '../../../shared/ebooks'
import { excerptAround, highlightSegments } from '../../../shared/library-core'
import { countPhrase } from '../../../shared/numerals'
import { normaliseArabic } from '../lib/arabic'
import { arabicError, count, humanBytes, pageNumber, percentLabel } from '../lib/format'
import { Num } from './Num'

const DB_NAME = 'sabil-my-books-v1'
const STORE_META = 'meta'
const STORE_BODY = 'body'

interface StoredBookBody {
  id: string
  format: 'epub' | 'txt' | 'pdf'
  pages?: MyBookPage[]
  chapters?: MyBookChapter[]
  pdfBuffer?: ArrayBuffer
}

function openBooksDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_META)) db.createObjectStore(STORE_META, { keyPath: 'id' })
      if (!db.objectStoreNames.contains(STORE_BODY)) db.createObjectStore(STORE_BODY, { keyPath: 'id' })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('تعذر فتح قاعدة بيانات كتبي.'))
  })
}

async function listMyBooks(): Promise<MyBookMeta[]> {
  const db = await openBooksDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readonly')
    const req = tx.objectStore(STORE_META).getAll()
    req.onsuccess = () => {
      const items = (req.result as MyBookMeta[]) ?? []
      items.sort((a, b) => (b.addedAt ?? 0) - (a.addedAt ?? 0))
      resolve(items)
    }
    req.onerror = () => reject(req.error)
  })
}

async function saveMyBook(meta: MyBookMeta, body: StoredBookBody): Promise<void> {
  const db = await openBooksDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_META, STORE_BODY], 'readwrite')
    tx.objectStore(STORE_META).put(meta)
    tx.objectStore(STORE_BODY).put(body)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

async function updateMyBookMeta(meta: MyBookMeta): Promise<void> {
  const db = await openBooksDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readwrite')
    tx.objectStore(STORE_META).put(meta)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

async function loadMyBookBody(id: string): Promise<StoredBookBody | null> {
  const db = await openBooksDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BODY, 'readonly')
    const req = tx.objectStore(STORE_BODY).get(id)
    req.onsuccess = () => resolve((req.result as StoredBookBody) ?? null)
    req.onerror = () => reject(req.error)
  })
}

async function deleteMyBook(id: string): Promise<void> {
  const db = await openBooksDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_META, STORE_BODY], 'readwrite')
    tx.objectStore(STORE_META).delete(id)
    tx.objectStore(STORE_BODY).delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

/**
 * «كتبي» — قارئ كتب محلي أوفلاين بالكامل (EPUB / TXT / MD / PDF).
 * كل ملف يضيفه المستخدم يُحفظ محليًا على جهازه فقط ولا يغادر الجهاز أبدًا.
 */
const PAGES = { one: 'صفحة واحدة', two: 'صفحتان', few: 'صفحات', many: 'صفحة' }
const HITS = { one: 'نتيجة واحدة', two: 'نتيجتان', few: 'نتائج', many: 'نتيجة' }

export default function MyBooks(): React.JSX.Element {
  const [books, setBooks] = useState<MyBookMeta[]>([])
  const [loadingList, setLoadingList] = useState(true)
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)

  const [openMeta, setOpenMeta] = useState<MyBookMeta | null>(null)
  const [openBody, setOpenBody] = useState<StoredBookBody | null>(null)
  const [page, setPage] = useState(1)
  const [fontSize, setFontSize] = useState(19)
  const [bookQuery, setBookQuery] = useState('')
  const [showIndex, setShowIndex] = useState<'chapters' | 'bookmarks' | null>(null)
  const [pdfUrl, setPdfUrl] = useState<string | null>(null)
  const [copiedPage, setCopiedPage] = useState(false)
  const fileRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    let alive = true
    void listMyBooks()
      .then((list) => {
        if (alive) setBooks(list)
      })
      .catch((err) => {
        if (alive) setError(arabicError(String(err)))
      })
      .finally(() => {
        if (alive) setLoadingList(false)
      })
    return () => {
      alive = false
    }
  }, [])

  // Manage Blob URL lifecycle for PDF preview
  useEffect(() => {
    if (openBody?.format === 'pdf' && openBody.pdfBuffer) {
      const url = URL.createObjectURL(new Blob([openBody.pdfBuffer], { type: 'application/pdf' }))
      setPdfUrl(url)
      return () => {
        URL.revokeObjectURL(url)
        setPdfUrl(null)
      }
    }
    setPdfUrl(null)
    return undefined
  }, [openBody])

  const importFile = async (file: File): Promise<void> => {
    setImporting(true)
    setError(null)
    setNote(null)
    try {
      const lower = file.name.toLowerCase()
      const id = `book-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
      const buf = await file.arrayBuffer()

      if (lower.endsWith('.epub')) {
        const parsed = await parseEpubBytes(new Uint8Array(buf), file.name)
        const meta: MyBookMeta = {
          id,
          title: parsed.title,
          author: parsed.author,
          format: 'epub',
          fileName: file.name,
          sizeBytes: file.size,
          pageCount: parsed.pages.length,
          lastPage: 1,
          bookmarks: [],
          addedAt: Date.now()
        }
        await saveMyBook(meta, { id, format: 'epub', pages: parsed.pages, chapters: parsed.chapters })
        setBooks((prev) => [meta, ...prev])
        setNote(`✓ اتضاف كتاب «${meta.title}» (${countPhrase(meta.pageCount, PAGES)}) أوفلاين.`)
      } else if (lower.endsWith('.txt') || lower.endsWith('.md')) {
        const text = new TextDecoder('utf-8').decode(buf)
        const parsed = parsePlainTextBook(text, file.name)
        const meta: MyBookMeta = {
          id,
          title: parsed.title,
          author: parsed.author,
          format: 'txt',
          fileName: file.name,
          sizeBytes: file.size,
          pageCount: parsed.pages.length,
          lastPage: 1,
          bookmarks: [],
          addedAt: Date.now()
        }
        await saveMyBook(meta, { id, format: 'txt', pages: parsed.pages, chapters: parsed.chapters })
        setBooks((prev) => [meta, ...prev])
        setNote(`✓ اتضاف كتاب «${meta.title}» (${countPhrase(meta.pageCount, PAGES)}) أوفلاين.`)
      } else if (lower.endsWith('.pdf')) {
        const title = file.name.replace(/\.pdf$/i, '').trim() || 'كتاب PDF'
        const meta: MyBookMeta = {
          id,
          title,
          author: 'ملف PDF محلي',
          format: 'pdf',
          fileName: file.name,
          sizeBytes: file.size,
          pageCount: 1,
          lastPage: 1,
          bookmarks: [],
          addedAt: Date.now()
        }
        await saveMyBook(meta, { id, format: 'pdf', pdfBuffer: buf })
        setBooks((prev) => [meta, ...prev])
        setNote(`✓ اتضاف ملف «${meta.title}» إلى كتبي أوفلاين.`)
      } else {
        setError('الصيغ المدعومة حالياً هي: EPUB و TXT و MD و PDF.')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : arabicError(String(err)))
    } finally {
      setImporting(false)
    }
  }

  const openBook = async (meta: MyBookMeta): Promise<void> => {
    setError(null)
    try {
      const body = await loadMyBookBody(meta.id)
      if (!body) {
        setError('تعذر فتح محتوى الكتاب ده.')
        return
      }
      setOpenMeta(meta)
      setOpenBody(body)
      setPage(Math.max(1, Math.min(meta.pageCount || 1, meta.lastPage || 1)))
      setBookQuery('')
      setShowIndex(null)
    } catch (err) {
      setError(arabicError(String(err)))
    }
  }

  const goPage = (target: number): void => {
    if (!openMeta) return
    const clamped = Math.max(1, Math.min(openMeta.pageCount || 1, target))
    setPage(clamped)
    const updated: MyBookMeta = { ...openMeta, lastPage: clamped }
    setOpenMeta(updated)
    setBooks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)))
    void updateMyBookMeta(updated).catch(() => undefined)
  }

  const toggleBookmark = (): void => {
    if (!openMeta) return
    const set = new Set(openMeta.bookmarks ?? [])
    if (set.has(page)) set.delete(page)
    else set.add(page)
    const updated: MyBookMeta = { ...openMeta, bookmarks: [...set].sort((a, b) => a - b) }
    setOpenMeta(updated)
    setBooks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)))
    void updateMyBookMeta(updated).catch(() => undefined)
  }

  const removeBook = async (id: string): Promise<void> => {
    try {
      await deleteMyBook(id)
      setBooks((prev) => prev.filter((b) => b.id !== id))
      if (openMeta?.id === id) {
        setOpenMeta(null)
        setOpenBody(null)
      }
    } catch (err) {
      setError(arabicError(String(err)))
    }
  }

  const searchHits = useMemo(() => {
    const q = normaliseArabic(bookQuery.trim())
    if (q.length < 2 || !openBody?.pages) return []
    const hits: Array<{ page: number; excerpt: string }> = []
    for (let i = 0; i < openBody.pages.length; i++) {
      const txt = openBody.pages[i].text
      if (normaliseArabic(txt).includes(q)) {
        hits.push({ page: i + 1, excerpt: excerptAround(txt, bookQuery) })
        if (hits.length >= 25) break
      }
    }
    return hits
  }, [bookQuery, openBody])

  // -------------------- OPEN BOOK READER VIEW --------------------
  if (openMeta && openBody) {
    const pages = openBody.pages ?? []
    const chapters: MyBookChapter[] = openBody.chapters ?? []
    const currentPage = pages[page - 1]
    const isBookmarked = (openMeta.bookmarks ?? []).includes(page)

    return (
      <div className="mybooks-reader">
        <div className="library-bar" style={{ flexWrap: 'wrap' }}>
          <button
            type="button"
            className="ghost-button small"
            onClick={() => {
              setOpenMeta(null)
              setOpenBody(null)
            }}
          >
            → كل كتبي
          </button>
          <div style={{ flex: 1, minWidth: 160 }}>
            <strong>{openMeta.title}</strong>
            {openMeta.author ? <span className="muted small"> · {openMeta.author}</span> : null}
          </div>
          {openBody.format !== 'pdf' ? (
            <div className="row">
              <button
                type="button"
                className="ghost-button small"
                onClick={() => setFontSize((s) => Math.max(14, s - 2))}
                title="تصغير الخط"
              >
                أ−
              </button>
              <button
                type="button"
                className="ghost-button small"
                onClick={() => setFontSize((s) => Math.min(30, s + 2))}
                title="تكبير الخط"
              >
                أ+
              </button>
              <button
                type="button"
                className={`ghost-button small${isBookmarked ? ' active' : ''}`}
                onClick={toggleBookmark}
              >
                {isBookmarked ? 'معلّم ✓' : 'علّم الصفحة'}
              </button>
            </div>
          ) : null}
        </div>

        {openBody.format === 'pdf' ? (
          <div className="card mybooks-pdf-wrap">
            {pdfUrl ? (
              <>
                <iframe className="mybooks-pdf-frame" src={pdfUrl} title={openMeta.title} />
                <p className="muted small" style={{ margin: '8px 0 0' }}>
                  لو ملف الـ PDF ما فتحش داخل عارض الموبايل (بعض أجهزة أندرويد لا تعرض PDF داخل WebView)، الأفضل تضيف
                  الكتاب بصيغة EPUB أو TXT عشان يفتح بالخط العربي المريح مع العلامات والبحث الأوفلاين.
                </p>
              </>
            ) : (
              <p className="muted small">بنجهّز ملف PDF…</p>
            )}
          </div>
        ) : (
          <>
            <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
              {chapters.length > 1 ? (
                <button
                  type="button"
                  className={`ghost-button small${showIndex === 'chapters' ? ' active' : ''}`}
                  onClick={() => setShowIndex(showIndex === 'chapters' ? null : 'chapters')}
                >
                  الفهرس (<Num>{count(chapters.length, true)}</Num>)
                </button>
              ) : null}
              <button
                type="button"
                className={`ghost-button small${showIndex === 'bookmarks' ? ' active' : ''}`}
                onClick={() => setShowIndex(showIndex === 'bookmarks' ? null : 'bookmarks')}
              >
                العلامات
                {(openMeta.bookmarks?.length ?? 0) > 0 ? (
                  <>
                    {' '}
                    (<Num>{count(openMeta.bookmarks.length, true)}</Num>)
                  </>
                ) : null}
              </button>
              <button
                type="button"
                className="ghost-button small"
                onClick={() => {
                  if (!currentPage?.text) return
                  void copyTextUniversal(`${currentPage.text}\n\n— ${openMeta.title}، صفحة ${pageNumber(page)}`).then((ok) => {
                    if (!ok) return
                    setCopiedPage(true)
                    window.setTimeout(() => setCopiedPage(false), 1600)
                  })
                }}
              >
                {copiedPage ? 'اتنسخت ✓' : 'نسخ الصفحة'}
              </button>
              <input
                type="text"
                className="input"
                style={{ flex: 1, minWidth: 160 }}
                value={bookQuery}
                placeholder="دوّر جوه الكتاب…"
                onChange={(e) => setBookQuery(e.target.value)}
              />
            </div>

            {showIndex === 'chapters' ? (
              <div className="mushaf-index">
                {chapters.map((ch, idx) => (
                  <button
                    key={`${ch.page}-${idx}`}
                    type="button"
                    className="index-item"
                    onClick={() => {
                      goPage(ch.page)
                      setShowIndex(null)
                    }}
                  >
                    <span>{ch.title}</span>
                    <span className="muted small">
                      ص <Num>{pageNumber(ch.page)}</Num>
                    </span>
                  </button>
                ))}
              </div>
            ) : null}

            {showIndex === 'bookmarks' ? (
              <div className="mushaf-index">
                {(openMeta.bookmarks?.length ?? 0) === 0 ? (
                  <p className="muted small" style={{ margin: '4px 6px' }}>
                    لسه ما علّمتش صفحات في الكتاب ده.
                  </p>
                ) : (
                  openMeta.bookmarks.map((bm) => (
                    <button
                      key={bm}
                      type="button"
                      className={`index-item${bm === page ? ' active' : ''}`}
                      onClick={() => {
                        goPage(bm)
                        setShowIndex(null)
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

            {bookQuery.trim().length >= 2 ? (
              <div className="mushaf-results">
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="muted small">
                    {countPhrase(searchHits.length, HITS)}
                  </span>
                  <button type="button" className="link" onClick={() => setBookQuery('')}>
                    إغلاق البحث
                  </button>
                </div>
                {searchHits.map((hit) => (
                  <button
                    key={hit.page}
                    type="button"
                    className="result-item"
                    style={{ fontFamily: 'inherit', fontSize: 14.5 }}
                    onClick={() => {
                      goPage(hit.page)
                      setBookQuery('')
                    }}
                  >
                    <span>
                      {highlightSegments(hit.excerpt, bookQuery).map((part, partIndex) =>
                        part.match ? (
                          <mark key={partIndex} className="library-hit">
                            {part.text}
                          </mark>
                        ) : (
                          <span key={partIndex}>{part.text}</span>
                        )
                      )}
                    </span>
                    <span className="muted small">
                      ص <Num>{pageNumber(hit.page)}</Num>
                    </span>
                  </button>
                ))}
              </div>
            ) : null}

            <article className="card mybooks-page">
              {currentPage?.chapter ? <div className="mybooks-chapter">{currentPage.chapter}</div> : null}
              <p className="mybooks-text" style={{ fontSize: `${fontSize}px` }}>
                {currentPage?.text ?? ''}
              </p>
            </article>

            <div className="mushaf-nav">
              <button type="button" className="ghost-button" disabled={page <= 1} onClick={() => goPage(page - 1)}>
                الصفحة اللي قبل
              </button>
              <span className="muted small">
                <Num>{`${pageNumber(page)} / ${pageNumber(openMeta.pageCount)}`}</Num>
              </span>
              <button
                type="button"
                className="ghost-button"
                disabled={page >= openMeta.pageCount}
                onClick={() => goPage(page + 1)}
              >
                الصفحة اللي بعد
              </button>
            </div>
          </>
        )}
      </div>
    )
  }

  // -------------------- MY BOOKS SHELF VIEW --------------------
  return (
    <div className="mybooks-shelf">
      <article className="card library-book-banner">
        <div>
          <h2 className="card-title" style={{ margin: 0 }}>
            كتبي (قارئ محلي أوفلاين)
          </h2>
          <p className="muted small" style={{ margin: '2px 0 0' }}>
            أضف أي كتاب إسلامي أو شخصي من جهازك بصيغة EPUB أو TXT أو PDF — يتحفظ على جهازك فقط مع حفظ آخر صفحة وعلاماتك.
          </p>
        </div>
        <div>
          <button
            type="button"
            className="primary small"
            disabled={importing}
            onClick={() => fileRef.current?.click()}
          >
            {importing ? 'بيجهّز الكتاب…' : '+ أضف كتاب من جهازك'}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".epub,.txt,.md,.pdf,application/epub+zip,application/pdf,text/plain"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void importFile(file)
            }}
          />
        </div>
      </article>

      {note ? <p className="notice">{note}</p> : null}
      {error ? <p className="notice error">{error}</p> : null}

      {loadingList ? (
        <p className="muted small">بنفتح رف كتبك…</p>
      ) : books.length === 0 ? (
        <article className="empty-card">
          <p>لسه ما أضفتش كتب خاصة بك هنا.</p>
          <p className="muted small">
            اضغط «+ أضف كتاب من جهازك» واختار أي ملف EPUB أو TXT (مثل كتاب ما لا يسع المسلم جهله أو أي كتاب تحب تقرأه)
            وهتقرأه جوّه سبيل أوفلاين بالخط المريح مع حفظ موضعك.
          </p>
        </article>
      ) : (
        <ul className="hadith-list">
          {books.map((book) => {
            const pct = book.pageCount > 1 ? Math.round((book.lastPage / book.pageCount) * 100) : 0
            return (
              <li key={book.id} className="card hadith-card">
                <div className="hadith-head">
                  <div>
                    <strong>{book.title}</strong>
                    <div className="muted small">
                      {book.author} · {book.format.toUpperCase()} · <Num>{humanBytes(book.sizeBytes)}</Num>
                      {book.format !== 'pdf' ? (
                        <>
                          {' · صفحة '}
                          <Num>{pageNumber(book.lastPage)}</Num> من <Num>{pageNumber(book.pageCount)}</Num> (
                          <Num>{percentLabel(pct)}</Num>)
                        </>
                      ) : null}
                    </div>
                  </div>
                  <div className="row">
                    <button type="button" className="primary small" onClick={() => void openBook(book)}>
                      {book.lastPage > 1 ? 'كمّل القراءة' : 'اقرأ'}
                    </button>
                    <button type="button" className="ghost-button small" onClick={() => void removeBook(book.id)}>
                      حذف
                    </button>
                  </div>
                </div>
                {book.format !== 'pdf' && book.pageCount > 1 ? (
                  <div className="part-bar">
                    <span style={{ width: `${pct}%` }} />
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
