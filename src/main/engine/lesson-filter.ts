/**
 * What a playlist must not show.
 *
 * A playlist he picked is taken whole, so the only things dropped are what
 * cannot be watched and what he asked to keep out of this catalogue: the
 * television programme that runs through it, and a handful of clips that are
 * not teaching. Nothing is dropped for being outside tafsir.
 *
 * The rules are on the title, so they keep working when the playlist grows.
 * Each one names what it removes and why.
 */
const RULES: Array<{ pattern: RegExp; why: string }> = [
  // «برنامج الدين والحياة» — a TV programme, ٢٨ episodes inside the playlist.
  { pattern: /الدين\s*و\s*الحياة/, why: 'programme' },
  // Clips that are not teaching: dance, titillation, and a talk about kings
  // and rulers rather than about the Book.
  { pattern: /الرقص\s*الشرق/, why: 'not-teaching' },
  { pattern: /الجنس\s*وسيلة/, why: 'not-teaching' },
  { pattern: /رؤية\s*النساء/, why: 'not-teaching' },
  { pattern: /الملوك\s*و\s*القادة/, why: 'not-teaching' }
]

export function excludedLesson(title: string): string | null {
  const text = title.trim()
  if (!text) return null
  for (const rule of RULES) if (rule.pattern.test(text)) return rule.why
  return null
}
