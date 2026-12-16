/**
 * Single-source lessons & podcast directory (Desktop + Android).
 *
 * Groups every source (verified channels, user-added channels, curated YouTube
 * series and official podcast RSS feeds) by the PERSON it belongs to, so a sheikh
 * whose material is spread over several channels (e.g. أمجد سمير) shows up once,
 * with all of his sources under his name. Also builds the curated «قوائم متنوعة».
 */
import type { Channel, SeriesEntry } from './types.js'

function hashText(value: string): string {
  let h = 2166136261
  for (let i = 0; i < value.length; i++) {
    h = Math.imul(h ^ value.charCodeAt(i), 16777619) >>> 0
  }
  return h.toString(36)
}

/** True when a URL points at YouTube (anything else is treated as a podcast RSS feed). */
export function isYouTubeUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '')
    return host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be' || host === 'youtube-nocookie.com'
  } catch {
    return false
  }
}

/** Stable id for a curated series, usable anywhere a channel id is accepted. */
export function seriesKey(entry: Pick<SeriesEntry, 'playlistId' | 'rssUrl' | 'archiveId' | 'title'>): string {
  if (entry.playlistId) return `pl:${entry.playlistId}`
  if (entry.archiveId) return `archive:${entry.archiveId}`
  if (entry.rssUrl) return `feed:${hashText(entry.rssUrl)}`
  return `series:${hashText(entry.title)}`
}

export function seriesSourceUrl(entry: Pick<SeriesEntry, 'playlistId' | 'rssUrl' | 'archiveId'>): string {
  if (entry.playlistId) return `https://www.youtube.com/playlist?list=${entry.playlistId}`
  if (entry.archiveId) return `https://archive.org/details/${entry.archiveId}`
  return entry.rssUrl ?? ''
}

/** A curated series presented as a browsable source (same shape as a channel). */
export function seriesAsChannel(entry: SeriesEntry): Channel {
  return {
    id: seriesKey(entry),
    name: entry.title,
    url: seriesSourceUrl(entry),
    channelId: entry.channelId?.startsWith('UC') ? entry.channelId : null,
    verified: true,
    userAdded: false,
    note: entry.channelName && entry.channelName !== entry.title ? entry.channelName : null,
    sourceName: null,
    kind: 'lesson',
    category: entry.category,
    person: entry.author,
    addedAt: 0
  }
}

export function findSeriesSource(series: SeriesEntry[], id: string): Channel | null {
  const entry = series.find((item) => seriesKey(item) === id)
  return entry && seriesSourceUrl(entry) ? seriesAsChannel(entry) : null
}

/** Folds the spelling variants of one name together (titles, hamza, ta marbuta, tatweel, diacritics). */
export function personKey(name: string): string {
  return name
    .normalize('NFC')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/^(?:\s*(?:فضيلة|معالي|العلامة|الشيخ|الدكتور|أ\.?\s?د\.?|ا\.?\s?د\.?|د\.|د |م\.|المهندس)\s*)+/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}]+/gu, '')
    .toLowerCase()
}

export type DirectorySource =
  | { type: 'channel'; key: string; title: string; channel: Channel }
  | { type: 'series'; key: string; title: string; series: SeriesEntry; channel: Channel }

export interface DirectoryPerson {
  key: string
  name: string
  podcast: boolean
  sources: DirectorySource[]
  episodes: number
}

export interface Directory {
  people: DirectoryPerson[]
  podcasts: DirectoryPerson[]
}

/** The people he asked to see first, in this order. */
export const PINNED_PEOPLE = [
  'محمد متولي الشعراوي',
  'أمجد سمير',
  'مصطفى العدوي',
  'محمد بن صالح العثيمين',
  'محمد راتب النابلسي',
  'يسري جبر',
  'سعيد الكملي',
  'علاء حامد',
  'أحمد عامر'
].map(personKey)

function isPodcastCategory(category: string | null | undefined): boolean {
  return category === 'بودكاست'
}

function displayName(names: string[]): string {
  // Prefer the fullest written form ("الشيخ محمد متولي الشعراوي" over "الشعراوي — التفسير").
  return [...names].sort((a, b) => b.length - a.length).find((n) => !/[—|]/.test(n)) ?? names[0] ?? ''
}

export function buildDirectory(channels: Channel[], series: SeriesEntry[]): Directory {
  const map = new Map<string, { names: string[]; sources: DirectorySource[]; podcastVotes: number; total: number; episodes: number }>()
  const touch = (rawName: string): { names: string[]; sources: DirectorySource[]; podcastVotes: number; total: number; episodes: number } => {
    const key = personKey(rawName) || rawName
    let group = map.get(key)
    if (!group) {
      group = { names: [], sources: [], podcastVotes: 0, total: 0, episodes: 0 }
      map.set(key, group)
    }
    if (!group.names.includes(rawName)) group.names.push(rawName)
    return group
  }

  for (const channel of channels) {
    if ((channel.kind ?? 'lesson') !== 'lesson') continue
    const group = touch(channel.person || channel.name)
    group.sources.push({ type: 'channel', key: channel.id, title: channel.name, channel })
    group.total += 1
    if (isPodcastCategory(channel.category)) group.podcastVotes += 1
  }

  for (const entry of series) {
    if (!entry.playlistId && !entry.rssUrl && !entry.archiveId) continue
    if (entry.category === 'تلاوات') continue
    const group = touch(entry.author || entry.channelName || entry.title)
    // Avoid duplicating a playlist that is already listed as one of this person's channels.
    const dupPlaylist =
      entry.playlistId &&
      group.sources.some(
        (s) => s.type === 'channel' && s.channel.url.includes(`list=${entry.playlistId}`)
      )
    if (dupPlaylist) {
      group.episodes += entry.episodes || 0
      if (isPodcastCategory(entry.category)) group.podcastVotes += 1
      continue
    }
    group.sources.push({ type: 'series', key: seriesKey(entry), title: entry.title, series: entry, channel: seriesAsChannel(entry) })
    group.total += 1
    group.episodes += entry.episodes || 0
    if (isPodcastCategory(entry.category)) group.podcastVotes += 1
  }

  const all: DirectoryPerson[] = [...map.entries()].map(([key, group]) => ({
    key,
    name: displayName(group.names),
    podcast: group.podcastVotes > 0 && group.podcastVotes * 2 >= group.total,
    sources: group.sources.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'channel' ? -1 : 1
      const ea = a.type === 'series' ? a.series.episodes : 0
      const eb = b.type === 'series' ? b.series.episodes : 0
      return eb - ea
    }),
    episodes: group.episodes
  }))

  const rank = (person: DirectoryPerson): number => {
    const pinned = PINNED_PEOPLE.findIndex((pin) => person.key.includes(pin) || pin.includes(person.key))
    return pinned === -1 ? Number.MAX_SAFE_INTEGER : pinned
  }
  const order = (a: DirectoryPerson, b: DirectoryPerson): number =>
    rank(a) - rank(b) || b.sources.length - a.sources.length || b.episodes - a.episodes || a.name.localeCompare(b.name, 'ar')

  return {
    people: all.filter((p) => !p.podcast).sort(order),
    podcasts: all.filter((p) => p.podcast).sort(order)
  }
}

export interface Shelf {
  id: string
  title: string
  subtitle: string
  items: SeriesEntry[]
}

/** «قوائم متنوعة»: curated shelves drawn from the shipped catalogue. */
export function curatedShelves(series: SeriesEntry[], perShelf = 12): Shelf[] {
  const playable = series.filter((s) => (s.playlistId || s.rssUrl || s.archiveId) && s.category !== 'تلاوات')
  const byEpisodes = (a: SeriesEntry, b: SeriesEntry): number => b.episodes - a.episodes
  const pick = (predicate: (s: SeriesEntry) => boolean, sort = byEpisodes): SeriesEntry[] =>
    playable.filter(predicate).sort(sort).slice(0, perShelf)

  const shelves: Shelf[] = [
    {
      id: 'essentials',
      title: 'ما لا يسع المسلم جهله وتأسيس الدين',
      subtitle: 'دورات صوتية ومرئية في أصول العقيدة والفقه والعبادات',
      items: pick((s) => /ما لا يسع|أصول الإيمان|الأربعين|العقيدة|التأسيس/.test(s.title))
    },
    {
      id: 'start',
      title: 'ابدأ من هنا',
      subtitle: 'سلاسل مرتبة وسهلة للبداية',
      items: pick((s) => /مبتدئ|التعريفية|الميسر|ميسرة|المتكاملة|بداية|أصول الإيمان|الأربعين|ما لا يسع/.test(s.title), (a, b) => a.episodes - b.episodes)
    },
    {
      id: 'tafsir',
      title: 'تفسير القرآن كاملًا',
      subtitle: 'تفاسير طويلة سورة بسورة',
      items: pick((s) => s.category === 'تفسير' && /تفسير/.test(s.title) && s.episodes >= 40)
    },
    {
      id: 'audio',
      title: 'دورات وبودكاست صوتية مباشرة',
      subtitle: 'بتكمّل والشاشة مقفولة وبتتنزّل أوفلاين من غير يوتيوب',
      items: pick((s) => Boolean(s.archiveId || s.rssUrl))
    },
    {
      id: 'podcast',
      title: 'بودكاست وحوارات',
      subtitle: 'حلقات قصيرة عن الإيمان والحياة',
      items: pick((s) => s.category === 'بودكاست' && Boolean(s.playlistId))
    },
    {
      id: 'seerah',
      title: 'السيرة النبوية',
      subtitle: 'حياة النبي ﷺ وصحابته',
      items: pick((s) => s.category === 'سيرة' || /سيرة|السيرة|الصحابة/.test(s.title))
    },
    {
      id: 'tazkiyah',
      title: 'تزكية النفس والقلب',
      subtitle: 'السير إلى الله وأعمال القلوب',
      items: pick((s) => s.category === 'تزكية')
    },
    { id: 'tajweed', title: 'أحكام التجويد', subtitle: 'تعلّم التلاوة الصحيحة', items: pick((s) => s.category === 'تجويد') },
    { id: 'fiqh', title: 'فقه العبادات', subtitle: 'الطهارة والصلاة والصيام وغيرها', items: pick((s) => s.category === 'فقه') },
    { id: 'hadith', title: 'شروح كتب الحديث', subtitle: 'البخاري ومسلم والموطأ والأربعين', items: pick((s) => s.category === 'حديث') }
  ]
  return shelves.filter((shelf) => shelf.items.length >= 2)
}
