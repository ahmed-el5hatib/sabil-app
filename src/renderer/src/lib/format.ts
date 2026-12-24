import { BI_SEPARATOR, arForStored, splitBi, stripIpcPrefix } from '../../../shared/i18n-error.js'
export {
  ARABIC_DECIMAL,
  ARABIC_DIGITS,
  clockTime,
  count,
  countPhrase,
  countSentence,
  countWords,
  formatDecimal,
  fromArabicDigits,
  hasFive,
  humanBytes,
  humanDuration,
  humanSpeed,
  isDigitRun,
  pageNumber,
  percentLabel,
  positionNumber,
  speedLabel,
  toArabicDigits,
  todayLabel
} from '../../../shared/numerals.js'

export const GENERIC_ERROR = 'حصلت مشكلة مش متوقعة. جرّب تاني، ولو اتكررت افتح التفاصيل.'

const LATIN = /[A-Za-z]{3,}/
const WRAPPER = /^(?:Error: )*(?:Error invoking remote method '[^']*': )?(?:Error: )*/i

export function arabicError(message: string): string {
  let clean = stripIpcPrefix(String(message ?? ''))
  clean = clean.replace(WRAPPER, '').trim()
  const halves = splitBi(clean)
  if (halves) return halves.ar.trim()
  const known = arForStored(clean)
  if (known) return known
  if (LATIN.test(clean)) return GENERIC_ERROR
  return clean.trim() || GENERIC_ERROR
}

export function errorDetail(message: string): string {
  const clean = stripIpcPrefix(String(message ?? ''))
  const at = clean.indexOf(BI_SEPARATOR)
  return (at === -1 ? clean : clean.slice(at + 1)).trim()
}
