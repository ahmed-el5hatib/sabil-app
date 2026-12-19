/**
 * خطوط مصحف المدينة QCF4 — تنزيل عند الطلب وتخزين على الجهاز.
 *
 * الخطوط مش جوه الحزمة (٤٨ خط ≈ ٣٦ ميجا): بتتحمّل من CDN أول مرة، بتتخزن في
 * IndexedDB، وبتتسجّل في document.fonts كـFontFace من البافر المخزّن. بعد كده
 * الصفحة بتفتح أوفلاين عادي.
 *
 * - ensureFont: الصفحة اللي بتفتح تتأكد من خطها بس، وتحمّله فورًا لو ناقص.
 * - prefetchAll: بعد أول تشغيل بيكمّل الباقي في الخلفية؛ اللي موجود بيتخطّى
 *   فالتنزيل بيكمّل من مكانه لو النت قطع.
 * - stats / clear: للإعدادات.
 */
import { QCF_FONT_FAMILIES, qcfFontFile } from '../../../shared/qcf4'

/**
 * المصدر مثبّت على كوميت بعينه، مش `@main`.
 *
 * jsDelivr بيرفض أي نسخة من المستودع أكبر من ٥٠ ميجا (كان بيرجّع 403 على
 * QCF4_Hafs_45_W.woff2 لما كنا على `@main`)، لكن النسخة المثبّتة على كوميت
 * بتتقدّم كل ملف لوحده فبتشتغل. وraw.githubusercontent كخطة بديلة بنفس التثبيت.
 */
const QCF4_PIN = '5130511027e769f0a8f4eeb7f00f46bde3788d60'
const SOURCES = [
  `https://cdn.jsdelivr.net/gh/MohamadHajjRabee/quran-qcf4@${QCF4_PIN}/fonts-woff2`,
  `https://raw.githubusercontent.com/MohamadHajjRabee/quran-qcf4/${QCF4_PIN}/fonts-woff2`
]
const DB_NAME = 'sabil-qcf4-fonts'
const STORE = 'fonts'

export type FontStats = { count: number; bytes: number; total: number }

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return dbPromise
}

async function dbGet(family: string): Promise<ArrayBuffer | null> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly')
    const req = tx.objectStore(STORE).get(family)
    req.onsuccess = () => resolve((req.result as ArrayBuffer) ?? null)
    req.onerror = () => reject(req.error)
  })
}

async function dbPut(family: string, buf: ArrayBuffer): Promise<void> {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(buf, family)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

const registered = new Set<string>()

/** بيسجّل الخط في المتصفح من البافر المخزّن (أو بينزّله الأول لو ناقص). */
export async function ensureFont(family: string): Promise<boolean> {
  if (registered.has(family)) return true
  let buf = await dbGet(family)
  if (!buf) {
    // سكربت إثبات الرسم بيقدم الخطوط من مجلد محلي عشان النتيجة تبقى ثابتة
    // ومش معتمدة على الشبكة؛ نفس الملفات ونفس البايتات من نفس المصدر.
    const local = (window as { __QCF_FONT_BASE?: string }).__QCF_FONT_BASE
    const bases = local ? [local] : SOURCES
    for (const base of bases) {
      try {
        const res = await fetch(`${base}/${qcfFontFile(family)}`, { cache: 'force-cache' })
        if (!res.ok) continue
        buf = await res.arrayBuffer()
        if (buf.byteLength > 0) break
      } catch {
        // جرّب المصدر اللي بعده
      }
    }
    if (!buf) return false
    await dbPut(family, buf)
  }
  try {
    const face = new FontFace(family, buf)
    await face.load()
    document.fonts.add(face)
    registered.add(family)
    return true
  } catch {
    return false
  }
}

/** كل الخطوط الناقصة، واحد ورا التاني. بيرجع عدد اللي اتنزّل في الجولة دي. */
export async function prefetchAll(
  onProgress?: (done: number, total: number) => void
): Promise<{ downloaded: number; failed: number }> {
  const total = QCF_FONT_FAMILIES.length
  let done = 0
  let downloaded = 0
  let failed = 0
  onProgress?.(0, total)
  for (const family of QCF_FONT_FAMILIES) {
    const have = await dbGet(family)
    if (have) {
      registered.has(family) || (await ensureFont(family))
    } else {
      const ok = await ensureFont(family)
      if (ok) downloaded++
      else failed++
    }
    done++
    onProgress?.(done, total)
  }
  return { downloaded, failed }
}

export async function fontStats(): Promise<FontStats> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly')
    const store = tx.objectStore(STORE)
    const keysReq = store.getAllKeys()
    const valsReq = store.getAll()
    tx.oncomplete = () => {
      const vals = valsReq.result as ArrayBuffer[]
      const bytes = vals.reduce((sum, v) => sum + (v?.byteLength ?? 0), 0)
      resolve({ count: keysReq.result.length, bytes, total: QCF_FONT_FAMILIES.length })
    }
    tx.onerror = () => reject(tx.error)
  })
}

export async function clearFonts(): Promise<void> {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).clear()
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  registered.clear()
}
