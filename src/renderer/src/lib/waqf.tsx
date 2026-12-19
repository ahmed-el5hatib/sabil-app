import type { ReactNode } from 'react'
import { splitWaqfMarks } from '../../../shared/waqf'

/**
 * بيكبّر علامات الوقف لوحدها من غير ما يلمس النص.
 *
 * علامة الوقف حرف زي أي حرف في النص، فبتترسم بنفس حجم الخط؛ وفي صفحة
 * المصحف (١٥ سطر) الحجم ده بيخليها ٥–٨ بكسل وتضيع وسط التشكيل. هنا بنلفّها
 * في span بحجم أكبر، والنص نفسه بيفضل زي ما هو حرف بحرف.
 */
export function withWaqfMarks(text: string): ReactNode {
  const parts = splitWaqfMarks(text)
  if (parts.length === 0) return text
  if (parts.length === 1 && !parts[0].mark) return text
  return parts.map((part, index) =>
    part.mark ? (
      <span className="waqf-mark" key={`w${index}`}>
        {part.text}
      </span>
    ) : (
      <span key={`t${index}`}>{part.text}</span>
    )
  )
}
