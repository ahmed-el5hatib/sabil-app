/**
 * علامات الوقف في النص العثماني.
 *
 * النص المضمّن (تنزيل العثماني) بيحمل ٤٣٦٦ علامة وقف في ٢٦٤٠ آية، مرسومة في
 * الحروف دي:
 *   U+06D6 «صلى» · U+06D7 «قلى» · U+06D8 «م» · U+06D9 «لا»
 *   U+06DA «ج» · U+06DB «تعانق» · U+06DC «سكتة»
 *
 * الخط بيرسمها كلها، لكن في صفحة المصحف بتنزل ٥–٨ بكسل جنب التشكيل فبتضيع.
 * الفايل ده بيقسّم النص عند العلامات بس — من غير ما يغيّر حرف واحد — عشان
 * العرض يقدر يكبّر العلامة لوحدها.
 */
export const WAQF_MARK = /[\u06D6-\u06DC]/

export function hasWaqfMark(text: string): boolean {
  return WAQF_MARK.test(String(text ?? ''))
}

/** النص مقسّم: كل جزء إما علامة وقف أو نص عادي، والترتيب محفوظ. */
export function splitWaqfMarks(text: string): Array<{ mark: boolean; text: string }> {
  const source = String(text ?? '')
  if (!source) return []
  const out: Array<{ mark: boolean; text: string }> = []
  let buffer = ''
  let mark = false
  for (const ch of source) {
    const isMark = WAQF_MARK.test(ch)
    if (buffer && isMark !== mark) {
      out.push({ mark, text: buffer })
      buffer = ''
    }
    mark = isMark
    buffer += ch
  }
  if (buffer) out.push({ mark, text: buffer })
  return out
}
