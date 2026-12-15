import { useState } from 'react'
import type { AppState, Settings, ToolState } from '../../../shared/types'
import { arabicError, errorDetail, humanBytes } from '../lib/format'
import { Ltr, Num } from './Num'
import { updateText, useUpdate } from './UpdateLine'

interface Props {
  state: AppState
  onSettings: (patch: Partial<Settings>) => Promise<void>
  onTools: (tools: ToolState) => void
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

const REPO_URL = 'https://github.com/ahmed-el5hatib/sabil-app'
const RELEASES_URL = 'https://github.com/ahmed-el5hatib/sabil-app/releases/latest'

export default function SettingsPanel({ state, onSettings, onTools }: Props): React.JSX.Element {
  const [update, installUpdate] = useUpdate()
  const { settings } = state
  const [installing, setInstalling] = useState<string | null>(null)
  const [progress, setProgress] = useState<{ tool: string; received: number; total: number | null } | null>(null)
  const [toolError, setToolError] = useState<string | null>(null)
  const [toolRaw, setToolRaw] = useState<string | null>(null)
  const [copiedWhich, setCopiedWhich] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)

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
        <h2 className="card-title">الشكل</h2>
        <div className="setting-row">
          <div>
            <div>الوضع</div>
            <div className="muted small">الكريمي هو الافتراضي. الغامق موجود لو تحبه.</div>
          </div>
          <div className="chips">
            {([
              ['cream', 'كريمي'],
              ['dark', 'غامق'],
              ['system', 'حسب النظام']
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`chip${settings.theme === id ? ' active' : ''}`}
                onClick={() => void updateSetting({ theme: id })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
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
          الأذكار والأدعية من حصن المسلم. صفحات المصحف على ترتيب مصحف المدينة، وتقسيم السطور جوه الصفحة من عندنا مش من
          النسخة المطبوعة. الخط القرآني <Ltr>Amiri Quran</Ltr> (بترخيص <Ltr>SIL OFL</Ltr>)، والخط المقصود على المدى
          الطويل <Ltr>KFGQPC</Ltr>، وبيتبدّل من غير ما يتغيّر النص. التلاوات من <Ltr>mp3quran.net</Ltr>، بتتسمع وتتنزّل
          من عندهم وقت التشغيل، ومش متضمّنة في التطبيق. أما نص صحيح البخاري في المكتبة فمن{' '}
          <Ltr>fawazahmed0/hadith-api</Ltr> برخصة <Ltr>Unlicense</Ltr>، من غير تعديل، والأبواب بأرقامها لأن أسماءها
          العربية مش في المصدر.
        </p>
        <div className="setting-row">
          <span className="muted small path">{REPO_URL}</span>
          <button type="button" className="ghost-button small" onClick={() => void copyAddress('repo', REPO_URL)}>
            {copiedWhich === 'repo' ? 'اتنسخ الرابط' : 'انسخ رابط المصدر'}
          </button>
        </div>
      </div>
    </section>
  )
}
