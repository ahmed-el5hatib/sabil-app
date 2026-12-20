import { useState } from 'react'
import { SOURCES } from '../../../shared/sources'
import { Ltr } from './Num'

/**
 * المصادر والتراخيص — صفحة مستقلة، مش فقرة جوه «عن التطبيق».
 *
 * كل سطر: المصدر، اللي بنستخدمه منه، رابطه، ترخيصه، واللي اتغيّر فيه.
 * قائمة اللي لسه من غير ترخيص موثَّق مكانها docs/licensing-gaps.md في الريبو،
 * مش في واجهة التطبيق.
 */
export default function Sources(): React.JSX.Element {
  const [note, setNote] = useState('')

  const openNotice = async (): Promise<void> => {
    const ok = await window.sabil.openLicenses()
    setNote(ok ? 'اتفتح ملف التراخيص اللي مع النسخة.' : 'ملف التراخيص مش موجود في النسخة دي.')
  }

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

      <div className="sources-foot">
        <button type="button" className="ghost-button" onClick={() => void openNotice()}>
          افتح ملف التراخيص
        </button>
        <span className="muted small" role="status">
          {note || 'الملف بيتبعت مع النسخة نفسها، مش محتاج إنترنت.'}
        </span>
      </div>

    </section>
  )
}
