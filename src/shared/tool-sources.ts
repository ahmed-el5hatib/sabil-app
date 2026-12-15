/**
 * Where the helper binaries come from, and what makes them trustworthy.
 */

export interface DownloadPolicy {
  /** Refuse anything but https, at the first URL and at every redirect. */
  httpsOnly: boolean
  /** Hosts a download may come from. A leading dot matches any subdomain. */
  allowedHosts: string[]
}

/** The yt-dlp release the app is built and installed with. */
export const YTDLP_VERSION = '2026.12.06'
export const YTDLP_RELEASE_BASE = `https://github.com/yt-dlp/yt-dlp/releases/download/${YTDLP_VERSION}`
export const YTDLP_CHECKSUMS_URL = `${YTDLP_RELEASE_BASE}/SHA2-256SUMS`

/** The ffmpeg builds the app is built and installed with, in the order tried. */
export const FFMPEG_BTBN_BUILD = 'autobuild-2026-12-11-12-45'
export const FFMPEG_BTBN_BASE = `https://github.com/BtbN/FFmpeg-Builds/releases/download/${FFMPEG_BTBN_BUILD}`
export const FFMPEG_BTBN_CHECKSUMS_URL = `${FFMPEG_BTBN_BASE}/checksums.sha256`
export const FFMPEG_BTBN_ASSET = 'win64-gpl.zip'

export const FFMPEG_GYAN_PACKAGE = 'ffmpeg-9.1-essentials_build.zip'
export const FFMPEG_GYAN_URL = `https://www.gyan.dev/ffmpeg/builds/packages/${FFMPEG_GYAN_PACKAGE}`
export const FFMPEG_GYAN_SHA_URL = `${FFMPEG_GYAN_URL}.sha256`

/** Hosts helper binary downloads may come from. */
export const TOOL_DOWNLOAD_POLICY: DownloadPolicy = {
  httpsOnly: true,
  allowedHosts: [
    'github.com',
    'objects.githubusercontent.com',
    'release-assets.githubusercontent.com',
    'gyan.dev',
    '.gyan.dev'
  ]
}

export const YTDLP_LATEST_URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest'
export const YTDLP_RELEASE_ROOT = 'https://github.com/yt-dlp/yt-dlp/releases/download'

export function ytdlpTagFromLocation(location: string | string[] | undefined): string | null {
  const value = Array.isArray(location) ? location[0] : location
  if (!value) return null
  const match = /\/releases\/tag\/([^/?#]+)\/?$/.exec(value)
  if (!match) return null
  const tag = decodeURIComponent(match[1])
  return /^\d{4}\.\d{2}\.\d{2}(\.\d+)?$/.test(tag) ? tag : null
}

export function ytdlpAssetName(platform: NodeJS.Platform): string {
  return platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp'
}

export function ytdlpAssetUrl(platform: NodeJS.Platform): string {
  return `${YTDLP_RELEASE_BASE}/${ytdlpAssetName(platform)}`
}

export function ffmpegAssetName(platform: NodeJS.Platform): string {
  return platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'
}

export interface ChecksumEntry {
  name: string
  sha256: string
}

export function checksumEntry(text: string, assetName: string): ChecksumEntry | null {
  for (const line of text.split(/\r?\n/)) {
    const parts = line.trim().split(/\s+/)
    if (parts.length < 2) continue
    const hash = parts[0]
    if (!/^[0-9a-f]{64}$/i.test(hash)) continue
    const listed = parts[parts.length - 1].replace(/^\*/, '')
    const name = listed.slice(listed.lastIndexOf('/') + 1)
    if (name === assetName || name.endsWith(`-${assetName}`)) {
      return { name, sha256: hash.toLowerCase() }
    }
  }
  return null
}

export function checksumFor(text: string, assetName: string): string | null {
  return checksumEntry(text, assetName)?.sha256 ?? null
}

export function singleChecksum(text: string): string | null {
  const match = /^[0-9a-f]{64}$/i.exec(text.trim())
  return match ? match[0].toLowerCase() : null
}

export function hostAllowed(hostname: string, allowedHosts: string[]): boolean {
  const host = hostname.toLowerCase()
  return allowedHosts.some((entry) => {
    const rule = entry.toLowerCase()
    if (rule.startsWith('.')) return host === rule.slice(1) || host.endsWith(rule)
    return host === rule
  })
}

export function assertDownloadUrl(rawUrl: string, policy: DownloadPolicy): void {
  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    throw new Error(`Not a valid download address: ${rawUrl}`)
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error(`Refused a download over ${url.protocol}`)
  }
  if (policy.httpsOnly && url.protocol !== 'https:') {
    throw new Error(`Refused an unencrypted download from ${url.host || rawUrl}`)
  }
  if (!hostAllowed(url.hostname, policy.allowedHosts)) {
    throw new Error(`Refused a download from ${url.hostname}: Sabil only installs tools from verified sources`)
  }
}
