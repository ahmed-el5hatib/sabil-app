import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  IBTIHAL_CATEGORIES,
  IBTIHALAT,
  MUBTAHILIN,
  ibtihalAudioUrl,
  ibtihalOfTheDay,
  ibtihalatCountBySheikh
} from '../src/shared/ibtihalat.ts'

describe('ibtihalat pure-voice catalog', () => {
  it('has unique IDs, valid sheikhs, positive durations, and direct archive.org HTTPS MP3 URLs', () => {
    assert.ok(IBTIHALAT.length >= 50)
    const sheikhIds = new Set(MUBTAHILIN.map((m) => m.id))
    const validCats = new Set(IBTIHAL_CATEGORIES.map((c) => c.id))
    const seen = new Set()

    for (const item of IBTIHALAT) {
      assert.ok(!seen.has(item.id), `duplicate id: ${item.id}`)
      seen.add(item.id)
      assert.ok(sheikhIds.has(item.sheikhId), `unknown sheikhId: ${item.sheikhId}`)
      assert.ok(validCats.has(item.category), `unknown category: ${item.category}`)
      assert.ok(item.durationSeconds > 20, `invalid duration for ${item.id}`)
      const url = ibtihalAudioUrl(item)
      assert.ok(url.startsWith('https://archive.org/download/'), `bad url: ${url}`)
      assert.ok(url.toLowerCase().endsWith('.mp3'), `not mp3: ${url}`)
    }
  })

  it('strictly excludes any musical or instrumental recordings', () => {
    for (const item of IBTIHALAT) {
      const hay = `${item.title} ${item.file}`
      assert.ok(!/بالموسيق|موسيقي|ألحان زمان|تلحين/.test(hay), `music indicator found in ${item.id}: ${hay}`)
    }
  })

  it('covers every listed Mubtahil and selects a deterministic daily Ibtihal', () => {
    for (const m of MUBTAHILIN) {
      assert.ok(ibtihalatCountBySheikh(m.id) >= 4, `too few tracks for ${m.id}`)
    }
    const day1 = ibtihalOfTheDay(new Date(2026, 4, 1, 4, 0))
    const day1Again = ibtihalOfTheDay(new Date(2026, 4, 1, 22, 0))
    const day2 = ibtihalOfTheDay(new Date(2026, 4, 2, 4, 0))
    assert.equal(day1.id, day1Again.id)
    assert.notEqual(day1.id, day2.id)
  })
})
