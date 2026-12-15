import * as crypto from 'node:crypto'
import * as fs from 'node:fs'
import * as fsp from 'node:fs/promises'
import * as path from 'node:path'

/**
 * Digest manifest for helper binaries verified by Sabil before execution.
 */
export interface VerifiedTool {
  sha256: string
  version: string
  at: string
}

export type VerifiedTools = Record<string, VerifiedTool>

const MANIFEST_NAME = 'verified-tools.json'

export function manifestPath(toolsDir: string): string {
  return path.join(toolsDir, MANIFEST_NAME)
}

export function readVerifiedTools(toolsDir: string): VerifiedTools {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(manifestPath(toolsDir), 'utf8'))
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const manifest: VerifiedTools = {}
    for (const [name, entry] of Object.entries(parsed as Record<string, unknown>)) {
      const tool = entry as Partial<VerifiedTool>
      if (typeof tool.sha256 === 'string' && /^[0-9a-f]{64}$/i.test(tool.sha256)) {
        manifest[name] = {
          sha256: tool.sha256.toLowerCase(),
          version: typeof tool.version === 'string' ? tool.version : '',
          at: typeof tool.at === 'string' ? tool.at : ''
        }
      }
    }
    return manifest
  } catch {
    return {}
  }
}

export async function recordVerifiedTool(
  toolsDir: string,
  fileName: string,
  sha256: string,
  version: string
): Promise<void> {
  const manifest = readVerifiedTools(toolsDir)
  manifest[fileName] = { sha256: sha256.toLowerCase(), version, at: new Date().toISOString() }
  await fsp.mkdir(toolsDir, { recursive: true })
  const target = manifestPath(toolsDir)
  const tmp = `${target}.part`
  await fsp.writeFile(tmp, `${JSON.stringify(manifest, null, 2)}\n`)
  await fsp.rename(tmp, target)
}

export function sha256File(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256')
    const stream = fs.createReadStream(filePath)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('error', reject)
    stream.on('end', () => resolve(hash.digest('hex')))
  })
}

const digestCache = new Map<string, { size: number; mtimeMs: number; sha256: string }>()

export async function cachedSha256(filePath: string): Promise<string | null> {
  let stat: fs.Stats
  try {
    stat = await fsp.stat(filePath)
  } catch {
    return null
  }
  if (!stat.isFile()) return null
  const cached = digestCache.get(filePath)
  if (cached && cached.size === stat.size && cached.mtimeMs === stat.mtimeMs) return cached.sha256
  const sha256 = await sha256File(filePath)
  digestCache.set(filePath, { size: stat.size, mtimeMs: stat.mtimeMs, sha256 })
  return sha256
}

export async function isVerifiedTool(toolsDir: string, fileName: string): Promise<boolean> {
  const recorded = readVerifiedTools(toolsDir)[fileName]
  if (!recorded) return false
  const actual = await cachedSha256(path.join(toolsDir, fileName))
  return actual !== null && actual === recorded.sha256
}

export async function toolTrust(
  toolsDir: string,
  fileName: string
): Promise<'missing' | 'verified' | 'unverified'> {
  const file = path.join(toolsDir, fileName)
  if (!fs.existsSync(file)) return 'missing'
  return (await isVerifiedTool(toolsDir, fileName)) ? 'verified' : 'unverified'
}
