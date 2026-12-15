/**
 * One message, two languages.
 *
 * The engine does not know which language the window is showing, so a message
 * it raises carries both halves and the window picks one. The separator is a
 * character that cannot appear in either sentence.
 */
import { toArabicDigits } from './numerals.js'

export const BI_SEPARATOR = '\u001f'

export function bi(ar: string, en: string): string {
  return `${ar}${BI_SEPARATOR}${en}`
}

/** Split a message that may carry an English half; null when it does not. */
export function splitBi(message: string): { ar: string; en: string } | null {
  const at = message.indexOf(BI_SEPARATOR)
  if (at === -1) return null
  return { ar: message.slice(0, at), en: message.slice(at + 1) }
}

/**
 * Electron wraps a failed IPC call as `Error invoking remote method 'x': Error: …`,
 * which would otherwise end up in front of the sentence shown to the person.
 */
export function stripIpcPrefix(message: string): string {
  const match = /^(?:Error invoking remote method '[^']*': )?(?:Error: )?/.exec(message)
  return match && match[0] ? message.slice(match[0].length) : message
}

/**
 * Sentences the engine has written in English and stored in a job or a queue
 * file. Translated on the way out in clean Arabic with Arabic-Indic numerals.
 */
const STORED: Array<[RegExp, (match: RegExpMatchArray) => string]> = [
  [/^The downloaded file disappeared$/, () => 'الملف اللي نزّلناه اختفى'],
  [/^Incomplete download: (\d+) of (\d+) bytes$/, (m) => `التنزيل وقف ناقص: ${toArabicDigits(m[1])} من ${toArabicDigits(m[2])} بايت.`],
  [/^Download failed after (\d+) attempts/, (m) => `التنزيل فشل بعد ${toArabicDigits(m[1])} محاولات.`],
  [/^HTTP (\d{3})/, (m) => `السيرفر رد بالرمز ${toArabicDigits(m[1])}.`],
  [/^the connection closed before the range was complete$/i, () => 'الاتصال اتقطع قبل ما الجزء يخلص.'],
  [/^yt-dlp could not read that link$/, () => 'مش قادر يقرا الرابط ده دلوقتي.'],
  [/^yt-dlp returned something unexpected/, () => 'رجع رد غير متوقّع من المصدر.'],
  [/^The download queue is not ready yet$/, () => 'قائمة التنزيل لسه مش جاهزة.'],
  [/^That does not look like a link/, () => 'ده مش شكله رابط سليم.'],
  [/^yt-dlp is not installed yet/, () => 'أداة التنزيل لسه مش جاهزة. جهّزها من الإعدادات الأول.'],
  [/^yt-dlp finished without saving a file/, () => 'التنزيل خلص من غير ما يتحفظ ملف. جرّب تاني أو اختار كوكيز المتصفح من الإعدادات.'],
  [/^ffmpeg was not found inside the downloaded archive$/, () => 'ملف الدمج الصوتي مش موجود جوه الحزمة اللي نزلت.'],
  [/^Not a zip file/, () => 'الملف اللي نزل مش أرشيف سليم.'],
  [/^Automatic ffmpeg install is only wired up for Windows/, () => 'تثبيت أداة الدمج التلقائي متاح على ويندوز بس؛ ثبّتها من مدير الحزم على جهازك.']
]

/** The Arabic sentence for a stored English message, or null when unknown. */
export function arForStored(message: string): string | null {
  const text = message.trim()
  for (const [pattern, say] of STORED) {
    const match = text.match(pattern)
    if (match) return say(match)
  }
  return null
}
