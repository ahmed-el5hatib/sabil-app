/**
 * سكيليتون التحميل: شكل المحتوى اللي جاي، مش spinner.
 *
 * لما القائمة بتاخد لحظة، المستخدم بيشوف هيكل الصفوف اللي هتظهر، فالصفحة
 * ما بتقفزش لما البيانات توصل.
 */
export default function SkeletonRows({
  rows = 4,
  label = 'بيتفتح…'
}: {
  rows?: number
  label?: string
}): React.JSX.Element {
  return (
    <div className="skeleton-list" role="status" aria-live="polite" aria-busy="true">
      <span className="visually-hidden">{label}</span>
      {Array.from({ length: rows }).map((_, index) => (
        <div className="skeleton-row" key={`skeleton-${index}`} aria-hidden="true">
          <span className="skeleton-thumb" />
          <span className="skeleton-lines">
            <span className="skeleton-line" />
            <span className="skeleton-line short" />
          </span>
        </div>
      ))}
    </div>
  )
}
