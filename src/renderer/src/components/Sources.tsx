import { SOURCES, UNDOCUMENTED } from '../../../shared/sources'
import { Ltr } from './Num'

/**
 * المصادر والتراخيص — صفحة مستقلة، مش فقرة جوه «عن التطبيق».
 *
 * كل سطر: المصدر، اللي بنستخدمه منه، رابطه، ترخيصه، واللي اتغيّر فيه. واللي
 * لسه من غير ترخيص موثَّق بيتقال صريح في آخر الصفحة بدل ما نخترع له ترخيص.
 */
export default function Sources(): React.JSX.Element {
  return (
    <section className="page sources-page">
      <header className="page-head">
        <div>
          <h1 className="display">المصادر والتراخيص</h1>
          <p className="muted">
            كل نص أو صوت أو خط في سبيل، منين جاله، وترخيصه، واللي اتغيّر فيه. نفس الكلام مكتوب في ملف
            <Ltr> NOTICE.md </Ltr>
            في الريبو.
          </p>
        </div>
      </header>

      <div className="sources-table" role="table" aria-label="المصادر والتراخيص">
        <div className="sources-row sources-head" role="row">
          <span role="columnheader">المصدر</span>
          <span role="columnheader">بنستخدمه في إيه</span>
          <span role="columnheader">الترخيص</span>
          <span role="columnheader">اللي اتغيّر</span>
        </div>
        {SOURCES.map((entry) => (
          <div className="sources-row" role="row" key={entry.id}>
            <span role="cell" className="sources-title">
              {entry.title}
            </span>
            <span role="cell" className="muted small">
              {entry.use}
            </span>
            <span role="cell">
              <Ltr>{entry.licence}</Ltr>
            </span>
            <span role="cell" className="muted small">
              {entry.changed}
            </span>
          </div>
        ))}
      </div>

      <article className="card sources-gap">
        <h2 className="card-title">لسه محتاج توثيق</h2>
        <p className="muted small">
          الحاجات دي موجودة في التطبيق بس مصدرها وترخيصها مش مكتوبين في <Ltr>NOTICE.md</Ltr> لسه. مكتوبين هنا
          بالأمانة بدل ما نخترع لهم ترخيص، ولازم يتوثّقوا قبل أي نشر واسع.
        </p>
        <ul className="sources-gap-list">
          {UNDOCUMENTED.map((entry) => (
            <li key={entry.id}>
              <strong>{entry.title}</strong>
              <span className="muted small"> — {entry.note}</span>
            </li>
          ))}
        </ul>
      </article>
    </section>
  )
}
