import type { ReactNode } from 'react'
import { splitWaqfMarks } from '../../../shared/waqf'

/**
 * بيكبّر علامات الوقف لوحدها من غير ما يلمس النص.
 *
 * علامة الوقف حرف زي أي حرف في النص، فبتترسم بنفس حجم الخط؛ وفي صفحة
 * المصحف (١٥ سطر) الحجم ده بيخليها ٥–٨ بكسل وتضيع وسط التشكيل. هنا بنلفّها
 * في span بحجم أكبر، والنص نفسه بيفضل زي ما هو حرف بحرف.
 *
 * لزقة العلامة بكلمتها: النص العثماني بيحط مسافة قبل ٤٣٦٤ علامة من ٤٣٦٦،
 * يعني العلامة كلمة لوحدها في نظر المتصفح، فكانت بتنزل أول السطر الجديد
 * وتسيب كلمتها في السطر اللي قبله. عشان كده كل علامة بتتقفل مع آخر كلمة
 * قبلها في span عليه white-space: nowrap (ستايل .waqf-pair)، والمسافة
 * اللي قبل الكلمة تفضل بره الـspan عشان الكسر يحصل بين الكلمات بس.
 */
export function withWaqfMarks(text: string): ReactNode {
  const parts = splitWaqfMarks(text)
  if (parts.length === 0) return text
  if (parts.length === 1 && !parts[0].mark) return text

  const nodes: ReactNode[] = []
  let plain = ''
  let key = 0

  const flushPlain = (): void => {
    if (!plain) return
    nodes.push(<span key={`t${key++}`}>{plain}</span>)
    plain = ''
  }

  for (const part of parts) {
    if (!part.mark) {
      plain += part.text
      continue
    }
    const cut = Math.max(plain.lastIndexOf(' '), plain.lastIndexOf('\n'))
    const head = cut >= 0 ? plain.slice(0, cut + 1) : ''
    const word = cut >= 0 ? plain.slice(cut + 1) : plain
    plain = head
    flushPlain()
    nodes.push(
      <span className="waqf-pair" key={`w${key++}`}>
        {word}
        <span className="waqf-mark">{part.text}</span>
      </span>
    )
  }

  flushPlain()
  return nodes
}
