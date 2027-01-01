/**
 * تنظيف بقايا مهمة تنزيل فشلت أو اتوقفت.
 *
 * الملف اللي المستخدم طلبه ملكه: لو شال المهمة من القايمة، الملف بيفضل في مجلده
 * زي ما هو — زي ما المتصفح بيعمل. اللي بنمسحه هنا هو بس الملف المؤقت الناقص
 * اللي التطبيق نفسه كتبه، وده ملكش داعي يفضل مرمي في القرص.
 */
import * as fs from 'node:fs'
import * as path from 'node:path'
import type { DownloadJob } from '../../../shared/types.js'
import { licensedTempPath } from './licensed.js'

/** امتدادات الملفات الناقصة اللي بيسيبها yt-dlp لو التنزيل اتقطع. */
const PARTIAL_FILE = /\.(part|ytdl)$/i

export interface CleanupResult {
  removed: string[]
}

function removeFile(file: string, removed: string[]): void {
  try {
    if (!fs.existsSync(file)) return
    if (!fs.statSync(file).isFile()) return
    fs.rmSync(file, { force: true })
    removed.push(file)
  } catch {
    // ملف مقفول أو متمسوح في نفس اللحظة — مش سبب نفشّل الإزالة
  }
}

/**
 * بيمسح بقايا المهمة دي من مجلد التنزيلات.
 *
 * - مهمة خلصت: مفيش حاجة تتنضّف، والملف النهائي مش بنلمسه.
 * - مهمة لسه بتشتغل أو في الطابور: ملفها في إيد التنزيل، مش بنلمسه.
 * - مصدر مباشر (mp3quran وغيرهم): بنمسح `<الملف>.part` اللي إحنا كتبناه.
 * - يوتيوب: yt-dlp بيكتب أجزاء باسم العنوان وفيهم `[id]` — بنمسح اللي فيه
 *   معرّف الفيديو ده تحديدًا وآخره `.part` أو `.ytdl`.
 */
export function cleanupFailedLeftovers(job: DownloadJob, destDir: string): CleanupResult {
  const removed: string[] = []
  if (!destDir) return { removed }
  // المهمة اللي خلصت ملفها كامل، واللي لسه بتشتغل ملفها في إيد التنزيل —
  // التنين مابنلمسهمش.
  if (job.status === 'done' || job.status === 'running' || job.status === 'queued') return { removed }

  if (job.sourceKind === 'licensed') {
    removeFile(licensedTempPath(job, destDir), removed)
    return { removed }
  }

  const id = String(job.videoId ?? '').trim()
  if (!id) return { removed }
  const needle = `[${id}]`

  let entries: string[] = []
  try {
    entries = fs.readdirSync(destDir)
  } catch {
    return { removed }
  }
  for (const entry of entries) {
    if (!entry.includes(needle) || !PARTIAL_FILE.test(entry)) continue
    removeFile(path.join(destDir, entry), removed)
  }
  return { removed }
}
