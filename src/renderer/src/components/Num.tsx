import { isDigitRun } from '../lib/format'

/**
 * Isolates a numeric/digit run in LTR inside an RTL Arabic line so digits,
 * colons, decimal separators (٫), and ranges (١٢٢–٢٤٢) can never be misread.
 *
 * Never applies dir="ltr" to Arabic words (e.g. «خمسة وعشرون» from count()),
 * which would reverse word order.
 */
export function Num({ children, className }: { children: string | number; className?: string }): React.JSX.Element {
  const text = String(children)
  if (isDigitRun(text)) {
    return (
      <span dir="ltr" className={className ? `num-ltr ${className}` : 'num-ltr'}>
        {text}
      </span>
    )
  }
  return className ? <span className={className}>{text}</span> : <>{text}</>
}

/** Isolates genuinely technical LTR identifiers (versions, domains, font/license names, paths). */
export function Ltr({ children, className }: { children: string; className?: string }): React.JSX.Element {
  return (
    <span dir="ltr" className={className ? `ltr-inline ${className}` : 'ltr-inline'}>
      {children}
    </span>
  )
}
