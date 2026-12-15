/**
 * Single-source channel list normalization shared between Desktop and Android.
 */
import type { Channel } from './types.js'

export interface SeedChannel {
  id?: string
  name: string
  url?: string
  channelId?: string | null
  verified?: boolean
  note?: string | null
  sourceName?: string | null
  kind?: 'lesson' | 'recitation'
  category?: string | null
  addedAt?: number
}

export function normalizeSeedChannels(entries: SeedChannel[]): Channel[] {
  return entries.map((entry, index) => ({
    id: entry.id ?? `seed-${index}`,
    name: entry.name,
    url: entry.url ?? '',
    channelId: entry.channelId ?? null,
    verified: entry.verified === true,
    userAdded: false,
    note: entry.note ?? (entry.verified === true ? null : 'لسه بيتحقق'),
    sourceName: entry.sourceName ?? null,
    kind: entry.kind ?? 'lesson',
    category: entry.category ?? null,
    addedAt: entry.addedAt ?? 0
  }))
}

export function mergeChannels(seedEntries: SeedChannel[], userEntries: Channel[]): Channel[] {
  const seed = normalizeSeedChannels(seedEntries)
  const seedIds = new Set(seed.map((entry) => entry.id))
  const mine = (Array.isArray(userEntries) ? userEntries : [])
    .filter((channel) => channel && channel.id && !seedIds.has(channel.id))
    .map((channel) => ({
      ...channel,
      userAdded: true
    }))
  return [...seed, ...mine]
}
