/**
 * File-backed wrapper around src/shared/wird.ts.
 */
import fs from 'node:fs'
import path from 'node:path'
import {
  WIRD_ITEMS,
  dateKey,
  streak,
  toggleWirdItem,
  wirdFor,
  type WirdItemKey,
  type WirdLog
} from '../../shared/wird.js'

export { WIRD_ITEMS, dateKey, streak, wirdFor, type WirdItemKey, type WirdLog }

function read(file: string): WirdLog {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as WirdLog
    if (!parsed || typeof parsed.days !== 'object' || parsed.days === null) return { days: {} }
    return { days: parsed.days }
  } catch {
    return { days: {} }
  }
}

function write(file: string, data: WirdLog): WirdLog {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8')
  fs.renameSync(tmp, file)
  return data
}

export function logFor(file: string): WirdLog {
  return read(file)
}

export function toggleItem(file: string, day: string, item: WirdItemKey, done: boolean): WirdLog {
  const next = toggleWirdItem(read(file), day, item, done)
  return write(file, next)
}
