import { useEffect, useMemo, useState } from 'react'
import { TAFSIR_BOOKS } from '../../../shared/library-core'
import { computePrayerTimes, findPrayerCity, formatPrayerClock, PRAYER_CITIES } from '../../../shared/prayer'
import { THEME_OPTIONS } from '../../../shared/settings'
import type { AppState, Settings, ToolState } from '../../../shared/types'
import { arabicError, errorDetail, humanBytes, toArabicDigits } from '../lib/format'
import { arabicCount } from '../../../shared/numerals'
import { applyLocalData, clearDisplayPrefs, clearLocalData, collectLocalData, localInventory } from '../lib/local-data'
import { Ltr, Num } from './Num'
import { updateText, useUpdate } from './UpdateLine'

interface Props {
  state: AppState
  onSettings: (patch: Partial<Settings>) => Promise<void>
  onTools: (tools: ToolState) => void
  onRestored?: () => Promise<void> | void
}

const BROWSERS = [
  { id: '', label: 'من غير' },
  { id: 'chrome', label: 'كروم' },
  { id: 'edge', label: 'إيدج' },
  { id: 'firefox', label: 'فايرفوكس' },
  { id: 'brave', label: 'بريف' },
  { id: 'chromium', label: 'كروميوم' },
  { id: 'opera', label: 'أوبرا' },
  { id: 'vivaldi', label: 'فيفالدي' }
]

const QUALITIES: Array<{ id: Settings['quality']; label: string }> = [
  { id: 'best', label: 'أفضل جودة' },
  { id: '1080', label: 'حتى ١٠٨٠' },
  { id: '720', label: 'حتى ٧٢٠' },
  { id: '480', label: 'حتى ٤٨٠' }
]

const toAr = (value: number): string => toArabicDigits(Math.max(0, Math.round(value)))

const REPO_URL = 'https://github.com/ahmed-el5hatib/sabil-app'
const RELEASES_URL = 'https://github.com/ahmed-el5hatib/sabil-app/releases/latest'

export default function SettingsPanel({ state, onSettings, onTools, onRestored }: Props): React.JSX.Element {
  const [update, installUpdate] = useUpdate()
  const { settings } = state
  const [installing, setInstalling] = useState<string | null>(null)
  const [progress, setProgress] = useState<{ tool: string; received: number; total: number | null } | null>(null)
  const [toolError, setToolError] = useState<string | null>(null)
  const [toolRaw, setToolRaw] = useState<string | null>(null)
  const [copiedWhich, setCopiedWhich] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [backupNote, setBackupNote] = useState<string | null>(null)
  const [backupErr, setBackupErr] = useState<string | null>(null)
  const [backupBusy, setBackupBusy] = useState(false)
  const [resetOpen, setResetOpen] = useState<'settings' | 'all' | null>(null)

  const [resetWord, setResetWord] = useState('')
  const [resetBusy, setResetBusy] = useState(false)
  // Esc يقفل نافذة التأكيد، إلا وهي بتشتغل (مسح جاري).
  useEffect(() => {
    if (!resetOpen) return
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !resetBusy) setResetOpen(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [resetOpen, resetBusy])

  const [resetNote, setResetNote] = useState<string | null>(null)
  const [inventory, setInventory] = useState<{
    bookmarks: number
    verseMarks: number
    khatmas: number
    playlists: number
    favorites: number
    wirdDays: number
    positions: number
    reflections: number
    channels: number
    downloads: number
    worshipDays: number
    activityDays: number
    prayerMarks: number
    lessonNotes: number
  } | null>(null)

  const prayerCity = useMemo(() => findPrayerCity(settings.prayerCityId), [settings.prayerCityId])
  const prayerPreview = useMemo(
    () =>
      computePrayerTimes(new Date(), prayerCity, {
        method: settings.prayerMethod ?? 'auto',
        madhhab: settings.prayerMadhhab ?? 'shafi'
      }),
    [prayerCity, settings.prayerMethod, settings.prayerMadhhab]
  )

  const openReset = async (scope: 'settings' | 'all'): Promise<void> => {
    setResetNote(null)
    setResetWord('')
    setResetOpen(scope)
    if (scope !== 'all') return
    try {
      const main = await window.sabil.resetInventory()
      const local = localInventory()
      setInventory({ ...main, worshipDays: local.worshipDays, activityDays: local.activityDays, prayerMarks: local.prayerMarks, lessonNotes: local.lessonNotes })
    } catch {
      setInventory(null)
    }
  }

  const runReset = async (): Promise<void> => {
    if (!resetOpen) return
    if (resetOpen === 'all' && resetWord.trim() !== 'امسح') return
    setResetBusy(true)
    try {
      const res = await window.sabil.resetAll(resetOpen)
      if (!res.ok) {
        setResetNote(arabicError(res.error ?? 'مقدرناش نرجّع الإعدادات.'))
        return
      }
      if (resetOpen === 'all') clearLocalData()
      else clearDisplayPrefs()
      window.location.reload()
    } catch (err) {
      setResetNote(arabicError(String(err)))
    } finally {
      setResetBusy(false)
    }
  }

  const exportBackup = async (): Promise<void> => {
    setBackupBusy(true)
    setBackupNote(null)
    setBackupErr(null)
    try {
      const res = await window.sabil.backupExport(collectLocalData())
      if (res.canceled) return
      if (res.ok) setBackupNote(`✓ اتحفظت النسخة الاحتياطية بنجاح: ${res.path ?? ''}`)
      else setBackupErr(arabicError(res.error ?? 'تعذر حفظ النسخة الاحتياطية'))
    } catch (err) {
      setBackupErr(arabicError(String(err)))
    } finally {
      setBackupBusy(false)
    }
  }

  const importBackup = async (): Promise<void> => {
    setBackupBusy(true)
    setBackupNote(null)
    setBackupErr(null)
    try {
      const res = await window.sabil.backupImport()
      if (res.ok && res.local) applyLocalData(res.local)
      if (res.canceled) return
      if (res.ok) {
        setBackupNote('✓ تم استعادة بياناتك بنجاح.')
        await onRestored?.()
      } else {
        setBackupErr(res.error ?? 'تعذر استعادة النسخة الاحتياطية.')
      }
    } catch (err) {
      setBackupErr(arabicError(String(err)))
    } finally {
      setBackupBusy(false)
    }
  }

  const updateSetting = async (patch: Partial<Settings>): Promise<void> => {
    setSaveError(null)
    try {
      await onSettings(patch)
    } catch (err) {
      setSaveError(arabicError(String(err)))
    }
  }

  /** Bring the YouTube download engine up to date and report any failure clearly. */
  const setup = async (): Promise<void> => {
    setInstalling('setup')
    setToolError(null)
    setToolRaw(null)
    const off = window.sabil.onToolProgress(setProgress)
    const failures: string[] = []
    try {
      try {
        const next = await window.sabil.installTool('ytdlp')
        if (next) onTools(next)
      } catch (err) {
        failures.push(String(err))
      }
      try {
        const next = await window.sabil.installTool('ffmpeg')
        if (next) onTools(next)
      } catch (err) {
        failures.push(String(err))
      }
      if (failures.length > 0) {
        setToolError(arabicError(failures[0]))
        setToolRaw(failures.join('\n'))
      }
    } finally {
      off()
      setInstalling(null)
      setProgress(null)
    }
  }

  const pickFolder = async (): Promise<void> => {
    const folder = await window.sabil.chooseFolder()
    if (folder) await updateSetting({ downloadDir: folder })
  }

  const copyAddress = async (key: string, url: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(url)
      setCopiedWhich(key)
      window.setTimeout(() => setCopiedWhich(null), 2000)
    } catch {
      setSaveError('مقدرناش ننسخ الرابط تلقائياً.')
    }
  }

  return (
    <section className="page settings">
      <header className="page-head">
        <div>
          <h1 className="display">الإعدادات</h1>
          <p className="muted">كل حاجة هنا محفوظة على الجهاز، مفيش حساب ومفيش سيرفر.</p>
        </div>
      </header>

      {saveError ? <p className="notice error">{saveError}</p> : null}

      <div className="card">
        <h2 className="card-title">الشكل والثيمات</h2>
        <p className="muted small" style={{ margin: '0 0 8px' }}>
          اختار السمة المريحة لعينك — تتغيّر فورًا في التطبيق كله والمصحف.
        </p>
        <div className="theme-grid" role="radiogroup" aria-label="سمات التطبيق">
          {THEME_OPTIONS.map((t) => {
            const active = settings.theme === t.id
            return (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={active}
                className={`theme-card${active ? ' active' : ''}`}
                onClick={() => void updateSetting({ theme: t.id })}
              >
                <div className="theme-swatches" aria-hidden="true">
                  <span className="theme-dot" style={{ background: t.bg }} />
                  <span className="theme-dot" style={{ background: t.bar }} />
                  <span className="theme-dot" style={{ background: t.accent }} />
                </div>
                <span className="theme-name">
                  {active ? '✓ ' : ''}
                  {t.name}
                </span>
                <span className="theme-note">{t.note}</span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="card">
        <h2 className="card-title">القراءة والمصحف</h2>
        <div className="setting-row">
          <div>
            <div>تعليم صفحة الختمة تلقائياً</div>
            <div className="muted small">
              لو قرأت صفحة في المصحف ثم قلبت للصفحة اللي بعدها، تتسجّل تلقائي في ختمتك الحالية.
            </div>
          </div>
          <label className="toggle">
            <input
              type="checkbox"
              checked={settings.autoKhatma !== false}
              onChange={(event) => void updateSetting({ autoKhatma: event.target.checked })}
            />
            {settings.autoKhatma !== false ? 'مفعّل' : 'مقفول'}
          </label>
        </div>

        <div className="setting-row">
          <div>
            <div>التفسير الافتراضي جوّه المصحف</div>
            <div className="muted small">تقدر تبدّل بين التفسير الميسّر والسعدي وابن كثير وقت القراءة.</div>
          </div>
          <div className="chips">
            {TAFSIR_BOOKS.map((book) => (
              <button
                key={book.id}
                type="button"
                className={`chip${(settings.tafsirBook ?? 'tafsir-muyassar') === book.id ? ' active' : ''}`}
                onClick={() => void updateSetting({ tafsirBook: book.id })}
              >
                {book.shortName}
              </button>
            ))}
          </div>
        </div>
        <div className="setting-row">
          <div>
            <div>اختصارات لوحة المفاتيح</div>
            <div className="muted small">
              <Ltr>Ctrl+K</Ltr> للبحث الشامل · <Ltr>Ctrl+1..9</Ltr> للتنقل بين التابات · <Ltr>Space</Ltr> تشغيل/إيقاف ·{' '}
              <Ltr>← / →</Ltr> تقديم وتأخير <Num>١٥</Num> ثانية أو قلب صفحات المصحف · <Ltr>↑ / ↓</Ltr> الصوت ·{' '}
              <Ltr>M</Ltr> كتم · <Ltr>V</Ltr> تبديل صوت/فيديو.
            </div>
          </div>
        </div>
      </div>

      <div className="card">
        <h2 className="card-title">مواقيت الصلاة (أوفلاين)</h2>
        <div className="setting-row">
          <div>
            <div>المدينة</div>
            <div className="muted small">
              الفجر <Num>{formatPrayerClock(prayerPreview.fajr)}</Num> · المغرب{' '}
              <Num>{formatPrayerClock(prayerPreview.maghrib)}</Num> (حساب فلكي محلي من غير إنترنت ولا تحديد موقع)
            </div>
          </div>
          <select
            className="input"
            value={prayerCity.id}
            onChange={(e) => void updateSetting({ prayerCityId: e.target.value })}
            aria-label="المدينة"
          >
            {PRAYER_CITIES.map((city) => (
              <option key={city.id} value={city.id}>
                {city.name} — {city.country}
              </option>
            ))}
          </select>
        </div>

        <div className="setting-row">
          <div>طريقة الحساب</div>
          <div className="chips">
            {([
              ['auto', 'تلقائي حسب المدينة'],
              ['egypt', 'الهيئة المصرية'],
              ['makkah', 'أم القرى'],
              ['mwl', 'رابطة العالم الإسلامي'],
              ['karachi', 'كراتشي']
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`chip${(settings.prayerMethod ?? 'auto') === id ? ' active' : ''}`}
                onClick={() => void updateSetting({ prayerMethod: id })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="setting-row">
          <div>مذهب وقت العصر</div>
          <div className="chips">
            {([
              ['shafi', 'الجمهور (الشافعي والمالكي والحنبلي)'],
              ['hanafi', 'الحنفي']
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`chip${(settings.prayerMadhhab ?? 'shafi') === id ? ' active' : ''}`}
                onClick={() => void updateSetting({ prayerMadhhab: id })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="card reset-card">
        <h2 className="card-title">إعادة الضبط</h2>
        <p className="muted small" style={{ margin: 0 }}>
          فيها زرارين منفصلين، لأن واحد منهم بس هو اللي بيمسح سجلك. إرجاع الإعدادات مش بيلمس أي صلاة ولا ورد ولا
          علامة سجّلتها.
        </p>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button type="button" className="ghost-button small" onClick={() => void openReset('settings')}>
            إرجاع الإعدادات للافتراضي
          </button>
          <button type="button" className="danger-button small" onClick={() => void openReset('all')}>
            مسح السجل والبيانات
          </button>
        </div>
      </div>

      <div className="card">
        <h2 className="card-title">النسخة الاحتياطية</h2>
        <p className="muted small" style={{ margin: 0 }}>
          احفظ كل بياناتك (الختمات، القوائم، المفضلة، التدبّرات، الإعدادات، وسجل الورد) في ملف واحد على جهازك واستعدها
          في أي وقت — من غير حساب ولا سيرفر.
        </p>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button type="button" className="primary small" disabled={backupBusy} onClick={() => void exportBackup()}>
            حفظ نسخة احتياطية
          </button>
          <button type="button" className="ghost-button small" disabled={backupBusy} onClick={() => void importBackup()}>
            استعادة من نسخة
          </button>
        </div>
        {backupNote ? <p className="notice">{backupNote}</p> : null}
        {backupErr ? <p className="notice error">{backupErr}</p> : null}
      </div>

      <div className="card">
        <h2 className="card-title">التنزيل</h2>

        {!state.tools.ytdlp.available || !state.tools.ffmpeg.available ? (
          <div className="notice">
            <p>
              أداة التنزيل من يوتيوب مش جاهزة على الجهاز ده لسه (التنزيل من المصادر المباشرة شغّال من غيرها).{' '}
              {installing ? 'بنجهّزها دلوقتي…' : 'دوس جهّزها وهتتظبط لوحدها.'}
            </p>
            <div className="row">
              <button type="button" className="ghost-button small" disabled={installing !== null} onClick={() => void setup()}>
                {installing ? 'بنجهّز…' : 'جهّزها'}
              </button>
            </div>
            {progress ? (
              <p className="muted small">
                <Num>{humanBytes(progress.received)}</Num>
                {progress.total ? (
                  <>
                    {' من '}
                    <Num>{humanBytes(progress.total)}</Num>
                  </>
                ) : null}
              </p>
            ) : null}
            {toolError ? (
              <div className="notice error" style={{ marginTop: 8 }}>
                <p style={{ margin: '0 0 6px' }}>{toolError}</p>
                {toolRaw ? (
                  <details>
                    <summary>التفاصيل</summary>
                    <pre className="tech-block">{errorDetail(toolRaw)}</pre>
                  </details>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="setting-row">
          <div>
            <div>مكان التنزيل</div>
            <div className="muted small path">{settings.downloadDir}</div>
          </div>
          <button type="button" className="ghost-button small" onClick={() => void pickFolder()}>
            تغيير
          </button>
        </div>

        <div className="setting-row">
          <div>
            <div>كوكيز المتصفح</div>
            <div className="muted small">
              يوتيوب أحياناً بيطلب تسجيل دخول قبل ما يشغّل درس. لو حصل ده، اختار المتصفح اللي مسجّل عليه الدخول،
              والتطبيق هياخد منه الجلسة بدل ما يوقف.
            </div>
          </div>
          <div className="chips">
            {BROWSERS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`chip${(settings.cookiesFromBrowser ?? '') === item.id ? ' active' : ''}`}
                onClick={() => void updateSetting({ cookiesFromBrowser: item.id || null })}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="setting-row">
          <div>الجودة الافتراضية</div>
          <div className="chips">
            {QUALITIES.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`chip${settings.quality === item.id ? ' active' : ''}`}
                onClick={() => void updateSetting({ quality: item.id })}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="setting-row">
          <div>
            <div>صوت بس افتراضياً</div>
            <div className="muted small">ينطبق على التنزيل وعلى المشغل. تقدر تغيّره من الشاشة نفسها.</div>
          </div>
          <label className="toggle">
            <input
              type="checkbox"
              checked={settings.audioOnly}
              onChange={(event) => void updateSetting({ audioOnly: event.target.checked })}
            />
            {settings.audioOnly ? 'مفعّل' : 'مقفول'}
          </label>
        </div>

        <div className="setting-row">
          <div>
            <div>المقاطع القصيرة في دروس</div>
            <div className="muted small">
              مقفول افتراضياً: تاب الفيديوهات مش بيجيب الشورتس. لو فتحته بيجيبها كمان.
            </div>
          </div>
          <label className="toggle">
            <input
              type="checkbox"
              checked={settings.showShorts}
              onChange={(event) => void updateSetting({ showShorts: event.target.checked })}
            />
            {settings.showShorts ? 'بتظهر' : 'مقفولة'}
          </label>
        </div>

        <p className="muted small">
          التنزيل للاستخدام الشخصي. المحتوى ملك أصحابه، والتطبيق مش بيعيد نشره ولا بيوزّعه.
        </p>
      </div>

      <div className="card">
        <h2 className="card-title">التحديث</h2>
        <div className="setting-row">
          <div>{updateText(update)}</div>
          {update.status === 'ready' ? (
            <button type="button" className="primary small" onClick={installUpdate}>
              أعد التشغيل
            </button>
          ) : null}
        </div>
        {update.status === 'portable' ? (
          <div className="setting-row">
            <span className="muted small path">{RELEASES_URL}</span>
            <button type="button" className="ghost-button small" onClick={() => void copyAddress('releases', RELEASES_URL)}>
              {copiedWhich === 'releases' ? 'اتنسخ الرابط' : 'انسخ رابط المثبّت'}
            </button>
          </div>
        ) : null}
      </div>

      <div className="card">
        <h2 className="card-title">عن التطبيق</h2>
        <div className="setting-row">
          <div>سبيل</div>
          <span className="muted small">
            نسخة <Ltr>{state.version}</Ltr>
          </span>
        </div>
        <p className="about-note">
          سَبيل صدقةٌ جارية، نبتغي به الأجر من الله. مجاني، لا يحتاج إلى حساب ولا إلى خادم، وكل شيء فيه على جهازك.
          شفرته مفتوحة، ومصادر النص والتلاوة والخطوط مبيَّنة في الداخل.
        </p>
        <p className="muted small">
          نص القرآن من مشروع تنزيل (بترخيص <Ltr>CC BY 3.0</Ltr>، من غير تعديل)، وبيانات الصفحات والأجزاء من ملفهم.
          الأذكار والأدعية من حصن المسلم (<Ltr>rn0x/Adhkar-json</Ltr>). صفحات المصحف على ترتيب مصحف المدينة، وتقسيم السطور
          جوه الصفحة من عندنا مش من النسخة المطبوعة. الخط القرآني <Ltr>Amiri Quran</Ltr> (بترخيص <Ltr>SIL OFL</Ltr>)،
          والخط المقصود على المدى الطويل <Ltr>KFGQPC</Ltr>، وبيتبدّل من غير ما يتغيّر النص. التلاوات من{' '}
          <Ltr>mp3quran.net</Ltr>، والدورة الصوتية المباشرة من <Ltr>archive.org</Ltr>، ومش متضمّنة في التطبيق. صحيح
          البخاري وصحيح مسلم في المكتبة من <Ltr>fawazahmed0/hadith-api</Ltr>، ورياض الصالحين وبلوغ المرام والأدب
          المفرد والأربعون النووية من <Ltr>AhmedBaset/hadith-json</Ltr>، والتفسير الميسّر وتفسير السعدي وتفسير ابن كثير
          من <Ltr>spa5k/tafsir_api</Ltr>، من غير تعديل.
        </p>
        <div className="setting-row">
          <span className="muted small path">{REPO_URL}</span>
          <button type="button" className="ghost-button small" onClick={() => void copyAddress('repo', REPO_URL)}>
            {copiedWhich === 'repo' ? 'اتنسخ الرابط' : 'انسخ رابط المصدر'}
          </button>
        </div>
      </div>

      {resetOpen ? (
        <div className="reset-sheet" role="dialog" aria-label="تأكيد إعادة الضبط">
          <div className="reset-box">
            {resetOpen === 'settings' ? (
              <>
                <h3 className="reset-title">إرجاع الإعدادات للافتراضي</h3>
                <p className="muted small" style={{ margin: 0 }}>
                  هترجع المدينة وحساب المواقيت، والمظهر، والمؤذن، وجودة التنزيل، وإعدادات المصحف — زي أول مرة فتحت
                  التطبيق. <strong>مفيش أي سجل أو علامة أو ورد هيتمسح.</strong>
                </p>
              </>
            ) : (
              <>
                <h3 className="reset-title">مسح السجل والبيانات</h3>
                <p className="muted small" style={{ margin: 0 }}>
                  ده بيمسح اللي سجّلته من أول يوم، مش بس الإعدادات. الأرقام دي من السجل نفسه:
                </p>
                <ul className="reset-list">
                  <li>
                    <strong>سجل العبادة:</strong>{' '}
                    {inventory
                      ? arabicCount(inventory.worshipDays, {
                          one: 'يوم واحد فيه صلاة أو سنة أو صيام',
                          two: 'يومين فيهم صلاة أو سنة أو صيام',
                          few: 'أيام فيهم صلاة أو سنة أو صيام',
                          many: 'يومًا فيهم صلاة أو سنة أو صيام',
                          masculine: true
                        })
                      : 'بيتحسب…'}
                    {inventory && inventory.prayerMarks > 0
                      ? ` (${arabicCount(inventory.prayerMarks, {
                          one: 'صلاة واحدة مسجّلة',
                          two: 'صلاتين مسجلتين',
                          few: 'صلوات مسجّلة',
                          many: 'صلاة مسجّلة'
                        })})`
                      : ''}
                  </li>
                  <li>
                    <strong>الورد:</strong>{' '}
                    {inventory
                      ? arabicCount(inventory.wirdDays, { one: 'يوم واحد', two: 'يومين', few: 'أيام', many: 'يومًا', masculine: true })
                      : 'بيتحسب…'}
                  </li>
                  <li>
                    <strong>المصحف والأذكار والتسبيح:</strong>{' '}
                    {inventory
                      ? arabicCount(inventory.activityDays, {
                          one: 'يوم واحد فيه نشاط',
                          two: 'يومين فيهم نشاط',
                          few: 'أيام فيها نشاط',
                          many: 'يومًا فيها نشاط',
                          masculine: true
                        })
                      : 'بيتحسب…'}
                  </li>
                  <li>
                    <strong>العلامات:</strong>{' '}
                    {inventory
                      ? `${arabicCount(inventory.bookmarks, { one: 'صفحة واحدة', two: 'صفحتين', few: 'صفحات', many: 'صفحة' })}، و${arabicCount(
                          inventory.verseMarks,
                          { one: 'آية واحدة', two: 'آيتين', few: 'آيات', many: 'آية' }
                        )}`
                      : 'بيتحسب…'}
                  </li>
                  <li>
                    <strong>الختمات:</strong> {inventory ? toAr(inventory.khatmas) : '…'} · <strong>القوائم:</strong>{' '}
                    {inventory ? toAr(inventory.playlists) : '…'} · <strong>المفضلة:</strong>{' '}
                    {inventory ? toAr(inventory.favorites) : '…'}
                  </li>
                  <li>
                    <strong>التدبّرات:</strong> {inventory ? toAr(inventory.reflections) : '…'} ·{' '}
                    <strong>مواضع السماع:</strong> {inventory ? toAr(inventory.positions) : '…'} ·{' '}
                    <strong>القنوات المضافة:</strong> {inventory ? toAr(inventory.channels) : '…'} ·{' '}
                    <strong>الفوائد:</strong> {inventory ? toAr(inventory.lessonNotes) : '…'}
                  </li>
                  <li>
                    <strong>الإعدادات:</strong> كلها ترجع زي أول مرة.
                  </li>
                  <li>
                    <strong>التنزيلات:</strong>{' '}
                    {inventory && inventory.downloads > 0
                      ? `${arabicCount(inventory.downloads, {
                          one: 'ملف واحد',
                          two: 'ملفين',
                          few: 'ملفات',
                          many: 'ملفًا',
                          masculine: true
                        })} هتفضل على جهازك — المسح ده مش بيطالها.`
                      : 'مفيش ملفات منزّلة على الجهاز.'}
                  </li>
                </ul>
                <p className="muted small" style={{ margin: 0 }}>
                  الملفات اللي نزّلتها على جهازك مش هتتمسح من مكانها.
                </p>
                <div className="reset-export">
                  <button
                    type="button"
                    className="primary small"
                    disabled={backupBusy}
                    onClick={() => {
                      void (async () => {
                        await exportBackup()
                      })()
                    }}
                  >
                    احفظ نسخة الأول
                  </button>
                  <span className="muted small">
                    ملف واحد على جهازك، ترجّع بيه كل ده لو غيرت رأيك. لو مش عايز، كمّل من غيرها.
                  </span>
                </div>
                <label className="reset-confirm">
                  <span className="muted small">
                    عشان نأكد إنك قاصد: اكتب كلمة <strong>امسح</strong> تحت.
                  </span>
                  <input
                    className="input"
                    value={resetWord}
                    onChange={(event) => setResetWord(event.target.value)}
                    placeholder="امسح"
                    aria-label="اكتب امسح للتأكيد"
                  />
                </label>
              </>
            )}

            {backupNote && resetOpen === 'all' ? <p className="notice">{backupNote}</p> : null}
            {backupErr && resetOpen === 'all' ? <p className="notice error">{backupErr}</p> : null}
            {resetNote ? <p className="notice error">{resetNote}</p> : null}

            <div className="reset-actions">
              <button
                type="button"
                className="ghost-button small"
                disabled={resetBusy}
                onClick={() => {
                  setResetOpen(null)
                  setResetWord('')
                  setResetNote(null)
                }}
              >
                إلغاء
              </button>
              <button
                type="button"
                className={resetOpen === 'all' ? 'danger-button small' : 'primary small'}
                disabled={resetBusy || (resetOpen === 'all' && resetWord.trim() !== 'امسح')}
                onClick={() => void runReset()}
              >
                {resetOpen === 'all' ? 'امسح كل ده نهائي' : 'أكيد، رجّع الإعدادات'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  )
}
