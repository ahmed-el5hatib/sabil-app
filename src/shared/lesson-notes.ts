/**
 * Timestamped Lesson & Podcast Notes («فوائدي»).
 *
 * Lets a learner capture a golden takeaway at the exact second while listening
 * to any lesson or podcast, search across all saved notes offline, and jump
 * straight back to that exact timestamp with one tap.
 */
import { normaliseArabic } from './arabic.js'
import { clockTime } from './numerals.js'

export const LESSON_NOTES_KEY = 'sabil.lesson-notes.v1'

export interface LessonNote {
  id: string
  videoId: string
  playlistId?: string | null
  audioUrl?: string | null
  title: string
  channel: string | null
  seconds: number
  text: string
  createdAt: number
}

export function normalizeLessonNotes(raw: unknown): LessonNote[] {
  if (!Array.isArray(raw)) return []
  const out: LessonNote[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const n = item as Partial<LessonNote>
    if (typeof n.id !== 'string' || typeof n.videoId !== 'string' || typeof n.text !== 'string') continue
    const text = n.text.trim()
    if (!text) continue
    out.push({
      id: n.id,
      videoId: n.videoId,
      playlistId: typeof n.playlistId === 'string' ? n.playlistId : null,
      audioUrl: typeof n.audioUrl === 'string' ? n.audioUrl : null,
      title: typeof n.title === 'string' && n.title.trim() ? n.title.trim() : 'درس',
      channel: typeof n.channel === 'string' && n.channel.trim() ? n.channel.trim() : null,
      seconds: typeof n.seconds === 'number' && Number.isFinite(n.seconds) ? Math.max(0, Math.floor(n.seconds)) : 0,
      text,
      createdAt: typeof n.createdAt === 'number' && Number.isFinite(n.createdAt) ? n.createdAt : Date.now()
    })
  }
  return out.sort((a, b) => b.createdAt - a.createdAt)
}

export function loadLessonNotes(): LessonNote[] {
  try {
    const raw = window.localStorage.getItem(LESSON_NOTES_KEY)
    if (!raw) return []
    return normalizeLessonNotes(JSON.parse(raw))
  } catch {
    return []
  }
}

export function saveLessonNotes(list: LessonNote[]): LessonNote[] {
  const clean = normalizeLessonNotes(list).slice(0, 500)
  try {
    window.localStorage.setItem(LESSON_NOTES_KEY, JSON.stringify(clean))
  } catch {
    // ignore
  }
  return clean
}

export function addLessonNoteData(
  list: LessonNote[],
  input: Omit<LessonNote, 'id' | 'createdAt'>
): LessonNote[] {
  const text = input.text.trim()
  if (!text) return list
  const entry: LessonNote = {
    ...input,
    text,
    seconds: Math.max(0, Math.floor(input.seconds || 0)),
    id: `ln_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: Date.now()
  }
  return [entry, ...list].slice(0, 500)
}

export function deleteLessonNoteData(list: LessonNote[], id: string): LessonNote[] {
  return list.filter((n) => n.id !== id)
}

export function addLessonNote(input: Omit<LessonNote, 'id' | 'createdAt'>): LessonNote[] {
  return saveLessonNotes(addLessonNoteData(loadLessonNotes(), input))
}

export function deleteLessonNote(id: string): LessonNote[] {
  return saveLessonNotes(deleteLessonNoteData(loadLessonNotes(), id))
}

export function searchLessonNotes(list: LessonNote[], query: string): LessonNote[] {
  const needle = normaliseArabic(query.trim())
  if (!needle) return list
  return list.filter(
    (n) =>
      normaliseArabic(n.text).includes(needle) ||
      normaliseArabic(n.title).includes(needle) ||
      (n.channel ? normaliseArabic(n.channel).includes(needle) : false)
  )
}

export function formatNotesForCopy(notes: LessonNote[]): string {
  return notes
    .map((n) => `• [${clockTime(n.seconds)}] ${n.title}${n.channel ? ` — ${n.channel}` : ''}\n  ${n.text}`)
    .join('\n\n')
}
