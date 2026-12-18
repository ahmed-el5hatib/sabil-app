/**
 * Reading order for a lesson list.
 *
 * A lesson is placed by its sura and ayah when the title names them. When it
 * does not, the episode number the title carries is the only order there is —
 * without it, numbered series fell to the end of the list in upload order,
 * which is the reverse of how they are watched.
 */
export function episodeNumber(title: string): number | null {
  const text = String(title ?? '').replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
  const named = /(?:الحلقة|حلقة|episode|ep)\s*#?\s*(\d+)/i.exec(text)
  if (named) return Number(named[1])
  const bracketed = /[(\[]\s*(\d{1,3})\s*[)\]]/.exec(text)
  if (bracketed) return Number(bracketed[1])
  const leading = /^\s*(\d{1,3})\s*[-–.]/.exec(text)
  if (leading) return Number(leading[1])
  return null
}
