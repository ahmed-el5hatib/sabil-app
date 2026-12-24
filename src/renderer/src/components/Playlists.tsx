import { useEffect, useMemo, useState } from 'react'
import { copyTextUniversal } from '../../../shared/companion'
import {
  deleteLessonNote,
  formatNotesForCopy,
  loadLessonNotes,
  searchLessonNotes,
  type LessonNote
} from '../../../shared/lesson-notes'
import { FAVORITES_ID, type PlaylistItem } from '../../../shared/playlists'
import { arabicError, clockTime, countPhrase, pageNumber, toArabicDigits } from '../lib/format'
import { Num } from './Num'
import type { Track } from './Player'
import Thumb from './Thumb'

const NOTES_VIEW_ID = '__lesson_notes__'

interface List {
  id: string
  name: string
  createdAt: number
  items: PlaylistItem[]
}

interface Props {
  onPlay: (track: Track) => void
  onPlayAll: (tracks: Track[]) => void
  channels: string[]
  audioOnly?: boolean
  favorites: PlaylistItem[]
  onFavoritesChange: (items: PlaylistItem[]) => void
}

const LESSONS = { one: 'درس واحد', two: 'درسان', few: 'دروس', many: 'درسًا', masculine: true }
const SKIPPED = {
  one: 'درس واحد مش عارفين نقراه',
  two: 'درسين مش عارفين نقراهُم',
  few: 'دروس مش عارفين نقراهُم',
  many: 'درسًا مش عارفين نقراه',
  masculine: true
}

export default function Playlists({
  onPlay,
  onPlayAll,
  channels,
  audioOnly = true,
  favorites,
  onFavoritesChange
}: Props): React.JSX.Element {
  const [lists, setLists] = useState<List[]>([])
  const [selected, setSelected] = useState<string>(FAVORITES_ID)
  const [name, setName] = useState('')
  const [editingName, setEditingName] = useState<string | null>(null)
  const [code, setCode] = useState<string | null>(null)
  const [paste, setPaste] = useState('')
  const [note, setNote] = useState<string | null>(null)
  const [lessonNotes, setLessonNotes] = useState<LessonNote[]>(() => loadLessonNotes())
  const [notesQuery, setNotesQuery] = useState('')

  const filteredNotes = useMemo(() => searchLessonNotes(lessonNotes, notesQuery), [lessonNotes, notesQuery])

  const asTrack = (item: PlaylistItem): Track => ({
    videoId: item.videoId,
    playlistId: item.playlistId ?? null,
    audioUrl: item.audioUrl ?? null,
    title: item.title,
    channel: item.channel,
    durationSeconds: item.durationSeconds,
    kind: audioOnly ? 'audio' : 'video'
  })

  useEffect(() => {
    void (async () => {
      try {
        const next = (await window.sabil.playlists()) as List[]
        setLists(next ?? [])
      } catch (err) {
        setNote(arabicError(String(err)))
      }
    })()
  }, [])

  const isFavSelected = selected === FAVORITES_ID
  const isNotesSelected = selected === NOTES_VIEW_ID
  const list = isNotesSelected
    ? null
    : isFavSelected
      ? { id: FAVORITES_ID, name: 'المفضلة', createdAt: 0, items: favorites }
      : (lists.find((entry) => entry.id === selected) ?? null)

  const create = async (): Promise<void> => {
    try {
      const created = (await window.sabil.playlistCreate(name.trim() || 'قائمة جديدة')) as { playlists: List[] }
      setName('')
      setLists(created.playlists)
      if (created.playlists[0]?.id) setSelected(created.playlists[0].id)
      setNote(null)
    } catch (err) {
      setNote(arabicError(String(err)))
    }
  }

  const commitRename = async (): Promise<void> => {
    if (!list || isFavSelected || editingName === null) return
    const clean = editingName.trim()
    if (!clean) {
      setNote('اكتب الاسم الجديد الأول.')
      return
    }
    try {
      const next = (await window.sabil.playlistRename(list.id, clean)) as { playlists: List[] }
      setLists(next.playlists)
      setEditingName(null)
      setNote('اتغيّر اسم القائمة.')
    } catch (err) {
      setNote(arabicError(String(err)))
    }
  }

  const removeList = async (): Promise<void> => {
    if (!list || isFavSelected) return
    try {
      const next = (await window.sabil.playlistDelete(list.id)) as { playlists: List[] }
      setLists(next.playlists)
      setSelected(next.playlists[0]?.id ?? FAVORITES_ID)
      setCode(null)
      setNote('اتمسحت القائمة.')
    } catch (err) {
      setNote(arabicError(String(err)))
    }
  }

  const showCode = async (): Promise<void> => {
    if (!list || isFavSelected) return
    try {
      const value = (await window.sabil.playlistCode(list.id)) as string | null
      setCode(value)
      setNote(value ? `طول الكود ${pageNumber(value.length)} حرف. انسخه وابعته.` : null)
    } catch (err) {
      setNote(arabicError(String(err)))
    }
  }

  const copyCode = async (value: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(value)
      setNote('اتنسخ الكود. ابعته لأي حد عايز تشاركه القائمة.')
    } catch {
      setNote('مقدرتش أنسخ تلقائيًا. حدّد الكود وانسخه بنفسك.')
    }
  }

  const importCode = async (): Promise<void> => {
    try {
      const result = (await window.sabil.playlistImport(paste.trim())) as {
        imported: number
        skipped: number
        error: string | null
        playlists: List[]
      }
      if (result.error) {
        setNote(result.error)
        return
      }
      setLists(result.playlists)
      if (result.playlists[0]?.id) setSelected(result.playlists[0].id)
      setPaste('')
      if (result.skipped > 0) {
        setNote(
          `اتضافت القائمة كنسخة: ${countPhrase(result.imported, LESSONS)}، و${countPhrase(result.skipped, SKIPPED)}.`
        )
      } else {
        setNote(`اتضافت القائمة كنسخة: ${countPhrase(result.imported, LESSONS)}.`)
      }
    } catch (err) {
      setNote(arabicError(String(err)))
    }
  }

  const moveItem = async (videoId: string, direction: -1 | 1): Promise<void> => {
    if (!list) return
    try {
      const next = (await window.sabil.playlistMove(list.id, videoId, direction)) as {
        playlists: List[]
        favorites: PlaylistItem[]
      }
      if (isFavSelected) onFavoritesChange(next.favorites ?? [])
      else setLists(next.playlists ?? [])
    } catch (err) {
      setNote(arabicError(String(err)))
    }
  }

  const removeItem = async (videoId: string): Promise<void> => {
    if (!list) return
    try {
      const next = (await window.sabil.playlistRemove(list.id, videoId)) as {
        playlists: List[]
        favorites: PlaylistItem[]
      }
      if (isFavSelected) onFavoritesChange(next.favorites ?? [])
      else setLists(next.playlists ?? [])
    } catch (err) {
      setNote(arabicError(String(err)))
    }
  }

  return (
    <section className="page playlists">
      <header className="page-head">
        <div>
          <h1 className="display">قوائمي</h1>
          <p className="muted">قوائمك والمفضلة على جهازك، من غير حساب ولا سيرفر. والمشاركة بكود تنسخه.</p>
        </div>
      </header>

      <div className="playlist-layout">
        <aside className="playlist-side">
          <div className="playlist-new">
            <input
              value={name}
              placeholder="اسم قائمة جديدة"
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void create()
              }}
            />
            <button type="button" className="primary small" onClick={() => void create()}>
              أنشئ
            </button>
          </div>
          <ul className="playlist-list">
            <li>
              <button
                type="button"
                className={`playlist-item${isFavSelected ? ' active' : ''}`}
                onClick={() => {
                  setSelected(FAVORITES_ID)
                  setEditingName(null)
                  setCode(null)
                  setNote(null)
                }}
              >
                <span className="playlist-name">★ المفضلة</span>
                {/* صفر مش بيتعرض: «٠» في الpill بتتقري نقطة سايبة مش عدد. */}
                {favorites.length > 0 ? (
                  <span className="count-pill">
                    <Num>{toArabicDigits(favorites.length)}</Num>
                  </span>
                ) : null}
              </button>
            </li>
            <li>
              <button
                type="button"
                className={`playlist-item${isNotesSelected ? ' active' : ''}`}
                onClick={() => {
                  setSelected(NOTES_VIEW_ID)
                  setLessonNotes(loadLessonNotes())
                  setEditingName(null)
                  setCode(null)
                  setNote(null)
                }}
              >
                <span className="playlist-name">✎ فوائدي</span>
                {lessonNotes.length > 0 ? (
                  <span className="count-pill">
                    <Num>{toArabicDigits(lessonNotes.length)}</Num>
                  </span>
                ) : null}
              </button>
            </li>
            {lists.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  className={`playlist-item${entry.id === selected ? ' active' : ''}`}
                  onClick={() => {
                    setSelected(entry.id)
                    setEditingName(null)
                    setCode(null)
                    setNote(null)
                  }}
                >
                  <span className="playlist-name">{entry.name}</span>
                  {entry.items.length > 0 ? (
                    <span className="count-pill">
                      <Num>{toArabicDigits(entry.items.length)}</Num>
                    </span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <div className="playlist-main">
          {isNotesSelected ? (
            <>
              <div className="playlist-head">
                <h2 className="card-title">فوائدي وملاحظات الدروس</h2>
                {filteredNotes.length > 0 ? (
                  <button
                    type="button"
                    className="ghost-button small"
                    onClick={() => {
                      void copyTextUniversal(formatNotesForCopy(filteredNotes)).then((ok) => {
                        if (ok) setNote('اتنسخت كل الفوائد.')
                      })
                    }}
                  >
                    نسخ الكل
                  </button>
                ) : null}
              </div>
              <input
                className="input"
                style={{ width: '100%', marginBottom: 10 }}
                value={notesQuery}
                placeholder="دوّر في فوائدك أو اسم الدرس أو الشيخ…"
                onChange={(e) => setNotesQuery(e.target.value)}
              />
              {filteredNotes.length === 0 ? (
                <p className="muted small">
                  {lessonNotes.length === 0
                    ? 'لسه ما سجّلتش فوائد. وأنت بتسمع أي درس أو بودكاست اضغط «+ فائدة» في المشغّل عشان تحفظ الفائدة بالتوقيت الدقيق.'
                    : 'مفيش فائدة مطابقة للبحث ده.'}
                </p>
              ) : (
                <ul className="lesson-notes-list">
                  {filteredNotes.map((entry) => (
                    <li key={entry.id} className="card lesson-note-card">
                      <div className="lesson-note-top">
                        <div>
                          <strong className="lesson-note-title">{entry.title}</strong>
                          {entry.channel ? <span className="muted small"> · {entry.channel}</span> : null}
                        </div>
                        <div className="row" style={{ gap: 6 }}>
                          <button
                            type="button"
                            className="primary small"
                            onClick={() =>
                              onPlay({
                                videoId: entry.videoId,
                                playlistId: entry.playlistId ?? null,
                                audioUrl: entry.audioUrl ?? null,
                                startSeconds: entry.seconds,
                                title: entry.title,
                                channel: entry.channel,
                                durationSeconds: null,
                                kind: entry.audioUrl ? 'audio' : audioOnly ? 'audio' : 'video'
                              })
                            }
                          >
                            شغّل عند <Num>{clockTime(entry.seconds)}</Num>
                          </button>
                          <button
                            type="button"
                            className="row-remove"
                            onClick={() => setLessonNotes(deleteLessonNote(entry.id))}
                          >
                            احذف
                          </button>
                        </div>
                      </div>
                      <p className="lesson-note-body">{entry.text}</p>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : list ? (
            <>
              <div className="playlist-head">
                {editingName !== null ? (
                  <div className="row">
                    <input
                      className="input"
                      value={editingName}
                      autoFocus
                      onChange={(e) => setEditingName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void commitRename()
                        if (e.key === 'Escape') setEditingName(null)
                      }}
                    />
                    <button type="button" className="primary small" onClick={() => void commitRename()}>
                      احفظ
                    </button>
                    <button type="button" className="ghost-button small" onClick={() => setEditingName(null)}>
                      إلغاء
                    </button>
                  </div>
                ) : (
                  <h2 className="card-title">{list.name}</h2>
                )}
                <div className="playlist-actions">
                  <button
                    type="button"
                    className="primary small"
                    disabled={list.items.length === 0}
                    onClick={() => onPlayAll(list.items.map(asTrack))}
                  >
                    شغّل القائمة
                  </button>
                  {!isFavSelected ? (
                    <>
                      <button type="button" className="ghost-button small" onClick={() => void showCode()}>
                        اعرض الكود
                      </button>
                      {code ? (
                        <button type="button" className="ghost-button small" onClick={() => void copyCode(code)}>
                          انسخ
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="ghost-button small"
                        onClick={() => setEditingName(list.name)}
                      >
                        غيّر الاسم
                      </button>
                      <button type="button" className="quiet-danger small" onClick={() => void removeList()}>
                        امسح القائمة
                      </button>
                    </>
                  ) : null}
                </div>
              </div>

              <ul className="playlist-items">
                {list.items.map((item, index) => (
                  <li key={item.videoId}>
                    <Thumb videoId={item.videoId} playlistId={item.playlistId} title={item.title} subtitle={item.channel} size="sm" />
                    <span className="muted small row-index">
                      <Num>{pageNumber(index + 1)}</Num>
                    </span>
                    <div className="playlist-item-text">
                      <button type="button" className="lesson-title" onClick={() => onPlay(asTrack(item))}>
                        {item.title}
                      </button>
                      <span className="muted small">
                        {item.channel}
                        {item.channel && !channels.includes(item.channel) ? ' · من السلاسل' : ''}
                      </span>
                    </div>
                    <span className="row-tools">
                      <button
                        type="button"
                        className="icon-button"
                        title="اطلع"
                        disabled={index === 0}
                        onClick={() => void moveItem(item.videoId, -1)}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="icon-button"
                        title="انزل"
                        disabled={index === list.items.length - 1}
                        onClick={() => void moveItem(item.videoId, 1)}
                      >
                        ↓
                      </button>
                      <button type="button" className="row-remove" onClick={() => void removeItem(item.videoId)}>
                        احذف
                      </button>
                    </span>
                  </li>
                ))}
                {list.items.length === 0 ? (
                  <li className="muted small">
                    {isFavSelected
                      ? 'المفضلة فاضية لسه. اضغط ★ جنب أي درس عشان يتحفظ هنا.'
                      : 'القائمة فاضية. ضيف دروس من الرئيسية أو من تاب «دروس».'}
                  </li>
                ) : null}
              </ul>

              {code ? (
                <div className="code-box">
                  <textarea readOnly value={code} onFocus={(event) => event.currentTarget.select()} rows={3} />
                  <button type="button" className="ghost-button small" onClick={() => void copyCode(code)}>
                    انسخ
                  </button>
                </div>
              ) : null}
            </>
          ) : null}

          <div className="import-box">
            <h3 className="card-title">عندك كود من حد؟</h3>
            <textarea
              value={paste}
              rows={3}
              placeholder="الصق الكود هنا (بيبدأ بـ «سبيل:»)"
              onChange={(event) => setPaste(event.target.value)}
            />
            <button
              type="button"
              className="primary small"
              aria-disabled={!paste.trim()}
              onClick={() => {
                if (!paste.trim()) {
                  setNote('الصق الكود الأول، وبعدها اضغط استورد.')
                  return
                }
                void importCode()
              }}
            >
              استورد
            </button>
            {note ? <p className="muted small">{note}</p> : null}
          </div>
        </div>
      </div>
    </section>
  )
}
