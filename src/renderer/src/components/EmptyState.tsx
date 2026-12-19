import type { ReactNode } from 'react'

/**
 * الحالة الفاضية: عنوان + سطر واحد يقول إيه اللي يحصل، وزرار لو فيه خطوة.
 *
 * قبل كده كانت الحالات دي سطر رمادي وسط الصفحة، كل شاشة بشكل. الشكل هنا واحد:
 * عنوان بلون النص الأساسي، تفسير هادي، وخطوة واحدة لو فيه خطوة.
 */
export default function EmptyState({
  title,
  hint,
  action
}: {
  title: string
  hint?: string
  action?: ReactNode
}): React.JSX.Element {
  return (
    <div className="empty-state" role="status">
      <p className="empty-state-title">{title}</p>
      {hint ? <p className="empty-state-hint">{hint}</p> : null}
      {action ? <div className="empty-state-action">{action}</div> : null}
    </div>
  )
}
