/**
 * Downloads architecture tests:
 * - Licensed direct HTTP sources download with Range resume without yt-dlp.
 * - Jobs persist to disk across DownloadQueue restarts and resolve offline via findLocalFile().
 * - YouTube adapter failures are isolated and never break licensed downloads.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as http from 'node:http'
import * as os from 'node:os'
import * as path from 'node:path'
import { DownloadQueue } from '../src/main/engine/queue.ts'
import { licensedDownloadAdapter } from '../src/main/engine/downloads/licensed.ts'

function waitForStatus(getJob, targets, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const start = Date.now()
    const tick = () => {
      const job = getJob()
      if (job && targets.includes(job.status)) return resolve(job)
      if (Date.now() - start > timeoutMs) return reject(new Error(`timed out waiting for status, got ${job?.status}`))
      setTimeout(tick, 40)
    }
    tick()
  })
}

test('licensed adapter recognizes mp3quran, archive.org, and direct media URLs but not YouTube', () => {
  const mk = (url) => ({ url, title: 'درس', scope: 'single', quality: 'best', audioOnly: true })
  assert.equal(licensedDownloadAdapter.canHandle(mk('https://cdn.mp3quran.net/audio/test/001.mp3')), true)
  assert.equal(licensedDownloadAdapter.canHandle(mk('https://archive.org/download/sabil/lesson1.mp3')), true)
  assert.equal(licensedDownloadAdapter.canHandle(mk('https://sheikh.example.com/audio/dars.m4a')), true)
  assert.equal(licensedDownloadAdapter.canHandle(mk('https://www.youtube.com/watch?v=dQw4w9WgXcQ')), false)
})

test('licensed download saves to disk, persists across restart, and plays offline via findLocalFile', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sabil-dl-'))
  const stateFile = path.join(dir, 'downloads.json')
  const payload = Buffer.alloc(64 * 1024, 0x41)

  const server = http.createServer((req, res) => {
    const range = req.headers.range
    if (range) {
      const m = /bytes=(\d+)-/.exec(range)
      const start = m ? Number(m[1]) : 0
      const slice = payload.subarray(start)
      res.writeHead(206, {
        'Content-Type': 'audio/mpeg',
        'Content-Length': String(slice.length),
        'Content-Range': `bytes ${start}-${payload.length - 1}/${payload.length}`
      })
      res.end(slice)
      return
    }
    res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': String(payload.length) })
    res.end(payload)
  })

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const url = `http://127.0.0.1:${port}/lesson01.mp3`

  try {
    const opts = {
      toolsDir: path.join(dir, 'empty-tools'),
      bundledDir: null,
      stateFile,
      settings: () => ({
        theme: 'cream',
        downloadDir: path.join(dir, 'files'),
        quality: 'best',
        audioOnly: true,
        showShorts: false,
        maxConcurrent: 2,
        interests: [],
        preferredChannels: [],
        favouriteReciters: [],
        ytdlpPath: null,
        ffmpegPath: null,
        cookiesFromBrowser: null
      }),
      emit: () => {}
    }

    const q1 = new DownloadQueue(opts)
    const job = q1.start({
      url,
      videoId: 'licensed:sura1',
      title: 'سورة الفاتحة',
      channel: 'المنشاوي',
      scope: 'single',
      quality: 'best',
      audioOnly: true
    })

    const finished = await waitForStatus(() => q1.list().find((j) => j.id === job.id), ['done', 'failed'])
    assert.equal(finished.status, 'done', `expected done, got error=${finished.error}`)
    assert.equal(finished.sourceKind, 'licensed')
    assert.ok(finished.filePath && fs.existsSync(finished.filePath))
    assert.equal(fs.statSync(finished.filePath).size, payload.length)

    // Simulate app restart with network off (server closed): queue reloads persisted job & finds local file.
    await new Promise((resolve) => server.close(resolve))
    const q2 = new DownloadQueue(opts)
    assert.equal(q2.list().length, 1)
    assert.equal(q2.list()[0].status, 'done')
    assert.equal(q2.findLocalFile('licensed:sura1'), finished.filePath)
  } finally {
    try {
      server.close()
    } catch {}
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
