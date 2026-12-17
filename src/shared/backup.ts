/**
 * Single-source local Backup & Restore format (100% offline, zero server).
 * Lets the user back up and restore Khatmas, Bookmarks, Reflections, Playlists,
 * Favorites, Wird streak, Custom Channels, Settings, and Positions in one file.
 */

export interface SabilBackupV1 {
  app: 'sabil'
  version: 1
  exportedAt: string
  data: {
    settings?: Record<string, unknown>
    channels?: unknown[]
    khatmas?: unknown
    playlists?: unknown
    mushaf?: unknown
    wirdLog?: unknown
    reflections?: unknown[]
    positions?: unknown[]
    tasbih?: unknown
    adhkar?: unknown
    activity?: unknown
    lessonNotes?: unknown[]
    worship?: unknown
  }
}

export function buildBackupPayload(data: SabilBackupV1['data']): SabilBackupV1 {
  return {
    app: 'sabil',
    version: 1,
    exportedAt: new Date().toISOString(),
    data
  }
}

export function parseBackupJson(rawText: string): { ok: true; backup: SabilBackupV1 } | { ok: false; error: string } {
  const clean = String(rawText ?? '').trim()
  if (!clean) return { ok: false, error: 'الملف فاضي.' }
  try {
    const parsed = JSON.parse(clean) as Partial<SabilBackupV1>
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'تنسيق النسخة الاحتياطية مش سليم.' }
    }
    if (parsed.app !== 'sabil' || parsed.version !== 1 || !parsed.data || typeof parsed.data !== 'object') {
      return { ok: false, error: 'الملف ده مش نسخة احتياطية صالحة من تطبيق سبيل.' }
    }
    return { ok: true, backup: parsed as SabilBackupV1 }
  } catch {
    return { ok: false, error: 'تعذر قراءة ملف النسخة الاحتياطية. اتأكد إن الملف سليم.' }
  }
}
