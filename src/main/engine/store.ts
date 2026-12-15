import * as fs from 'node:fs'
import * as path from 'node:path'
export { defaultSettings, normalizeSettings } from '../../shared/settings.js'

export function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T
  } catch {
    return fallback
  }
}

export function writeJson(file: string, value: unknown): { ok: boolean; error?: string } {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const tmp = `${file}.part`
    fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
    fs.renameSync(tmp, file)
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}
