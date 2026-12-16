/**
 * Single-source Tasbih presets, Mushaf↔Tafsir Sura matcher, and cross-platform clipboard helper.
 * Shared cleanly across Desktop (Electron) and Android (WebView shell).
 */
import { normaliseArabic } from './arabic.js'
import type { SeriesEntry } from './types.js'

export interface TasbihPreset {
  id: string
  phrase: string
  target: number
  note: string
}

export const TASBIH_PRESETS: TasbihPreset[] = [
  { id: 'subhan', phrase: 'سُبْحَانَ اللَّهِ', target: 33, note: 'بعد الصلاة وفي كل وقت' },
  { id: 'hamd', phrase: 'الْحَمْدُ لِلَّهِ', target: 33, note: 'تملأ الميزان' },
  { id: 'akbar', phrase: 'اللَّهُ أَكْبَرُ', target: 33, note: 'تكبير وتعظيم' },
  {
    id: 'tahlil',
    phrase: 'لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ',
    target: 100,
    note: 'حرز من الشيطان وعتق عشر رقاب'
  },
  { id: 'baqiyat', phrase: 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ، سُبْحَانَ اللَّهِ الْعَظِيمِ', target: 100, note: 'كلمتان خفيفتان على اللسان ثقيلتان في الميزان' },
  { id: 'istighfar', phrase: 'أَسْتَغْفِرُ اللَّهَ الْعَظِيمَ وَأَتُوبُ إِلَيْهِ', target: 100, note: 'سنة النبي ﷺ كل يوم' },
  { id: 'salawat', phrase: 'اللَّهُمَّ صَلِّ وَسَلِّمْ عَلَى نَبِيِّنَا مُحَمَّدٍ', target: 100, note: 'من صلى عليّ واحدة صلى الله عليه بها عشراً' },
  { id: 'hawqala', phrase: 'لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ', target: 33, note: 'كنز من كنوز الجنة' }
]

/**
 * Match curated Tafsir series relevant to a specific Sura (100% offline).
 * Returns Sura-specific series first (e.g. «سورة البقرة»), followed by complete-Quran tafsir series.
 */
export function matchTafsirForSura(series: SeriesEntry[], suraName: string, suraNumber: number): SeriesEntry[] {
  const cleanSura = normaliseArabic(suraName.replace(/^سورة\s+/, '').trim())
  const playable = series.filter((s) => Boolean(s.playlistId || s.rssUrl))

  const specific: SeriesEntry[] = []
  const complete: SeriesEntry[] = []

  const isJuzAmma = suraNumber >= 78

  for (const entry of playable) {
    const titleNorm = normaliseArabic(entry.title)
    const isTafsirLike =
      entry.category === 'تفسير' ||
      titleNorm.includes('تفسير') ||
      titleNorm.includes('سوره ') ||
      titleNorm.includes('تدبر') ||
      titleNorm.includes('اسرار القران')

    if (!isTafsirLike) continue

    if (cleanSura.length >= 2 && titleNorm.includes(cleanSura)) {
      specific.push(entry)
    } else if (isJuzAmma && titleNorm.includes('جزء عم')) {
      specific.push(entry)
    } else if (
      (entry.category === 'تفسير' && entry.episodes >= 100) ||
      titleNorm.includes('تفسير القران الكريم') ||
      titleNorm.includes('اسرار القران')
    ) {
      complete.push(entry)
    }
  }

  specific.sort((a, b) => b.episodes - a.episodes)
  complete.sort((a, b) => b.episodes - a.episodes)

  const seen = new Set<string>()
  const merged: SeriesEntry[] = []
  for (const item of [...specific, ...complete]) {
    const k = item.playlistId ?? item.rssUrl ?? item.title
    if (seen.has(k)) continue
    seen.add(k)
    merged.push(item)
    if (merged.length >= 12) break
  }
  return merged
}

/**
 * Copy text cleanly on both Desktop (navigator.clipboard) and Android (SabilNative.copyText).
 */
export async function copyTextUniversal(text: string): Promise<boolean> {
  try {
    const bridge = (globalThis as { SabilNative?: { copyText?: (s: string) => boolean } }).SabilNative
    if (bridge?.copyText) {
      if (bridge.copyText(text)) return true
    }
  } catch {
    // fall through
  }
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // fall through
  }
  try {
    if (typeof document !== 'undefined') {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(ta)
      return ok
    }
  } catch {
    // ignore
  }
  return false
}
