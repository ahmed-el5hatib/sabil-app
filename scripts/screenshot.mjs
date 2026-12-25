/**
 * صور الشاشات من البيلد نفسه.
 *
 * بيتكلم مع Chromium اللي جوه التطبيق عبر CDP (من غير أي مكتبة زيادة)، بيدوس
 * على كل تاب في الشريط الجانبي بالترتيب، وبيصوّر اللي ظهر. الغرض إن أي دفعة
 * فيها واجهة يبقى معاها صورة حقيقية من النسخة اللي اتبنت، في CI، من غير أي
 * اعتماد على جهاز حد.
 */
import fs from 'node:fs'
import path from 'node:path'

const OUT = process.env.SHOTS_DIR ?? 'screenshots'
const PORT = Number(process.env.CDP_PORT ?? 9222)
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

fs.mkdirSync(OUT, { recursive: true })

/**
 * ختمة مكتملة قبل التصوير.
 *
 * بانر «تمّت الختمة» مابيظهرش على بروفايل فاضي، فمن غير البذرة دي الحالة
 * مش هتتصوّر أبدًا وهنشحن واجهة من غير ما نشوفها. بنكتب ملف الختمة في
 * مجلد بيانات التطبيق قبل ما الشاشة تفتح (التطبيق بيقرا الملف مع كل نداء).
 */
const USER_DATA = process.env.SHOTS_USER_DATA ?? '/tmp/sabil-shots'
const KHATMA_TOTAL_PAGES = 604

function seedCompletedKhatma() {
  const parts = 3
  const base = Math.floor(KHATMA_TOTAL_PAGES / parts)
  const remainder = KHATMA_TOTAL_PAGES % parts
  const names = ['الجزء الأول', 'الجزء الثاني', 'الجزء الثالث']
  let cursor = 1
  const seeded = []
  for (let index = 0; index < parts; index += 1) {
    const size = base + (index < remainder ? 1 : 0)
    const fromPage = cursor
    const toPage = cursor + size - 1
    cursor = toPage + 1
    seeded.push({
      id: `seed-part-${index}`,
      name: names[index] ?? `الجزء ${index + 1}`,
      fromPage,
      toPage,
      read: Array.from({ length: size }, (_, offset) => fromPage + offset)
    })
  }
  const file = path.join(USER_DATA, 'khatma.json')
  const data = {
    version: 1,
    khatmas: [{ id: 'seed-khatma', name: 'ختمة الأهل', createdAt: Date.now(), totalPages: KHATMA_TOTAL_PAGES, parts: seeded }]
  }
  try {
    fs.mkdirSync(USER_DATA, { recursive: true })
    fs.writeFileSync(file, JSON.stringify(data))
    console.log(`seeded completed khatma at ${file}`)
  } catch (error) {
    console.log(`khatma seed skipped: ${error instanceof Error ? error.message : String(error)}`)
  }
}

seedCompletedKhatma()

async function findPage() {
  for (let attempt = 0; attempt < 90; attempt++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()
      const page = list.find((target) => target.type === 'page' && !String(target.url).startsWith('devtools://'))
      if (page?.webSocketDebuggerUrl) return page
    } catch {
      // التطبيق لسه بيفتح
    }
    await wait(1000)
  }
  throw new Error('CDP target never appeared')
}

const page = await findPage()
const socket = new WebSocket(page.webSocketDebuggerUrl)
let nextId = 0
const pending = new Map()
socket.addEventListener('message', (event) => {
  const message = JSON.parse(event.data)
  if (message.id && pending.has(message.id)) {
    pending.get(message.id)(message)
    pending.delete(message.id)
  }
})
await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve)
  socket.addEventListener('error', reject)
})

// أخطاء الكونسول: صور الشاشات مابتوريش إن فيه كومبوننت بيرمي أو React بيحذّر
// من مفتاح ناقص. بنجمعهم هنا وبنطبعهم في آخر التشغيل، عشان أي عيب في الواجهة
// يبان في الـCI بدل ما يعدّي.
const consoleIssues = []
socket.addEventListener('message', (event) => {
  let message
  try {
    message = JSON.parse(event.data)
  } catch {
    return
  }
  if (message.method === 'Runtime.consoleAPICalled' && (message.params.type === 'error' || message.params.type === 'warning')) {
    const text = (message.params.args ?? [])
      .map((arg) => arg.value ?? arg.description ?? arg.preview?.description ?? '')
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (text) consoleIssues.push(`${message.params.type}: ${text}`.slice(0, 400))
  }
  if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') {
    consoleIssues.push(`log: ${String(message.params.entry.text).replace(/\s+/g, ' ').slice(0, 400)}`)
  }
})

const send = (method, params = {}) =>
  new Promise((resolve) => {
    const id = ++nextId
    pending.set(id, resolve)
    socket.send(JSON.stringify({ id, method, params }))
  })

const evaluate = async (expression) => {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (result.result?.exceptionDetails) return undefined
  return result.result?.result?.value
}

const shoot = async (name) => {
  const result = await send('Page.captureScreenshot', { format: 'png' })
  const data = result.result?.data
  if (!data) throw new Error(`empty screenshot for ${name}`)
  fs.writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(data, 'base64'))
  console.log(`shot ${name}.png`)
}

const seedProfile = async () => {
  const result = await evaluate(`(() => {
    try {
      const worship = {
        version: 1,
        qadaQueue: [],
        days: {
          '2026-12-20': {
            fard: { fajr: 'jamaah', dhuhr: 'ontime', asr: 'late', maghrib: 'ontime', isha: 'none' },
            sunnah: ['duha'],
            fasted: true
          },
          '2026-12-21': {
            fard: { fajr: 'ontime', dhuhr: 'none', asr: 'none', maghrib: 'none', isha: 'none' },
            sunnah: [],
            fasted: false
          }
        }
      }
      const activity = {
        version: 1,
        dailyPageGoal: 4,
        days: {
          '2026-12-20': { pages: [1, 2, 3], adhkarDone: 2, tasbih: 33, listenSeconds: 600 },
          '2026-12-21': { pages: [4], adhkarDone: 0, tasbih: 0, listenSeconds: 0 }
        }
      }
      window.localStorage.setItem('sabil.worship.v1', JSON.stringify(worship))
      window.localStorage.setItem('sabil.activity.v1', JSON.stringify(activity))
      return 'seeded'
    } catch (error) {
      return String(error)
    }
  })()`)
  console.log(`profile seed: ${result}`)
}

await send('Page.enable')
await send('Runtime.enable')
await send('Log.enable')
// دقة مضاعفة: الصورة بتطلع بنفس المقاس المنطقي بس بكسلات أكتر، فالنص الصغير
// (أرقام الصلوات، «أذان كامل») يبقى مقروء للمراجع بدل ما يتخمّن.
const viewport = (await evaluate('({ width: window.innerWidth, height: window.innerHeight })')) ?? {
  width: 1120,
  height: 780
}
await send('Emulation.setDeviceMetricsOverride', {
  width: Math.round(viewport.width),
  height: Math.round(viewport.height),
  deviceScaleFactor: 2,
  mobile: false
})
// الواجهة بتترسم والمحتوى بيتحمّل؛ ثانيتين مش كفاية على رَنر بارد.
await wait(12000)
// أول صورة قبل أي بذر: دي الحالة اللي المستخدم الجديد بيشوفها أول مرة،
// وكانت بتضيع لما بقينا نبذر قبل التصوير.
await shoot('00-start')
// وبعدها سجل بسيط: البروفايل الفاضي بيخلي شاشات زي «سجل العبادة» ونافذة
// المسح تتصوّر أصفار، فمابنشوفش الكلام الحقيقي اللي المستخدم هيقراه.
await seedProfile()
await evaluate(`location.reload()`)
await wait(9000)

// تشخيص: نصوص عدّادات الحلقات والسلاسل زي ما هي في الـDOM، عشان أي رقم
// يبان غريب في الصورة يتراجع من النص بدل ما يتخمّن من البكسلات.
const counterTexts = await evaluate(
  `[...document.querySelectorAll('.series-author-count, .library-book .muted.small')]
     .slice(0, 8)
     .map((el) => (el.textContent || '').replace(/\\s+/g, ' ').trim())`
)
console.log(`counter texts: ${JSON.stringify(counterTexts)}`)

const labels = await evaluate(
  `[...document.querySelectorAll('.nav-item')].map((button) => (button.textContent || '').trim())`
)
const names = Array.isArray(labels) ? labels : []
console.log(`nav items: ${JSON.stringify(names)}`)

for (let index = 0; index < names.length; index++) {
  const clicked = await evaluate(
    `(() => { const button = document.querySelectorAll('.nav-item')[${index}]; if (!button) return false; button.click(); return true })()`
  )
  if (!clicked) continue
  await wait(2500)
  const slug = String(names[index] ?? `nav-${index}`).replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')
  const prefix = `${String(index + 1).padStart(2, '0')}-${slug || `nav-${index}`}`
  await shoot(prefix)
  // نص الشاشة في اللوج: مراجعة الكلام والأرقام من غير ما نعتمد على البكسلات.
  const pageText = await evaluate(
    `(() => { const el = document.querySelector('.page'); return el ? (el.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 400) : '' })()`
  )
  console.log(`screen ${prefix}: ${JSON.stringify(pageText)}`)

  // تبويبات فرعية جوه الشاشة (شرائح): من غيرها شاشات زي «التقرير» و«السجل» في
  // صلاتي، و«السجّل» و«التقرير» في غيرها، مابتتصوّرش خالص. بنصوّر أول اتنين
  // مختلفين عن المحدد عشان الـartifact يفضل مقروء.
  const chips = await evaluate(
    `[...document.querySelectorAll('.chips .chip, .chips button')]
       .map((chip, i) => ({ i, label: (chip.textContent || '').trim(), active: chip.classList.contains('active') }))
       .filter((chip) => !chip.active)
       .slice(0, 2)`
  )
  if (Array.isArray(chips)) {
    for (const chip of chips) {
      const clicked = await evaluate(
        `(() => { const list = [...document.querySelectorAll('.chips .chip, .chips button')].filter((c) => !c.classList.contains('active')); const target = list[${chips.indexOf(chip)}]; if (!target) return false; target.click(); return true })()`
      )
      if (!clicked) continue
      await wait(2000)
      const chipSlug = String(chip.label ?? '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 20)
      await shoot(`${prefix}-${chipSlug || 'chip'}`)
    }
  }
}

// «سجل العبادة» في صلاتي: شاشة جوّه تاب فرعي، ومابتتصوّرش في اللفة العادية
// لأن الشرائح بتتصوّر بالترتيب. بنفتحها بالاسم عشان الشرائح اللي فيها
// (فترة، صفحات، دقايق سماع) تبقى في الـartifact.
try {
  await evaluate(
    `(() => { const b = [...document.querySelectorAll('.nav-item')].find((x) => x.textContent.includes('صلاتي')); if (!b) return false; b.click(); return true })()`
  )
  await wait(2000)
  const historyOpened = await evaluate(
    `(() => { const chip = [...document.querySelectorAll('.chips button, .chips .chip')].find((x) => x.textContent.trim() === 'السجل'); if (!chip) return 'no-chip'; chip.click(); return 'opened' })()`
  )
  console.log(`history screen: ${historyOpened}`)
  await wait(2000)
  const historyText = await evaluate(
    `(() => { const el = document.querySelector('.history-summary'); return el ? (el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 220) : 'no-summary' })()`
  )
  console.log(`history summary text: ${JSON.stringify(historyText)}`)
  await shoot('prayer-history')
} catch (error) {
  console.log(`history shot skipped: ${error instanceof Error ? error.message : String(error)}`)
}

// تشخيص شاشة «صلاتي»: النص الكامل من الـDOM، عشان أوقات الصلاة وعدّادات
// التقدّم تتراجع من النص مش من صورة ممكن تكون مقصوصة أو متقلوبة.
try {
  await evaluate(
    `(() => { const b = [...document.querySelectorAll('.nav-item')].find((x) => x.textContent.includes('صلاتي')); if (!b) return false; b.click(); return true })()`
  )
  await wait(2200)
  // التاب الفرعي «صلاتي» مش «السجل»: من غيره بنقرا نص شاشة تانية خالص.
  const trackerOpened = await evaluate(
    `(() => { const chip = [...document.querySelectorAll('.chips button, .chips .chip')].find((x) => x.textContent.trim() === 'صلاتي'); if (!chip) return 'no-chip'; chip.click(); return 'opened' })()`
  )
  console.log(`salati tracker: ${trackerOpened}`)
  await wait(1800)
  const salatiText = await evaluate(
    `(() => { const el = document.querySelector('.page'); return el ? (el.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 900) : 'no-page' })()`
  )
  console.log(`salati text: ${JSON.stringify(salatiText)}`)
  const pill = await evaluate(
    `(() => { const el = document.querySelector('.count-pill'); return el ? JSON.stringify(el.textContent) : 'no-pill' })()`
  )
  console.log(`salati count pill: ${pill}`)
  const clocks = await evaluate(
    `[...document.querySelectorAll('.salati-prayer-clock')].map((el) => JSON.stringify(el.textContent))`
  )
  console.log(`salati clocks: ${JSON.stringify(clocks)}`)
} catch (error) {
  console.log(`salati text skipped: ${error instanceof Error ? error.message : String(error)}`)
}

// البحث الشامل (Ctrl+K): شاشة كاملة مابتظهرش في أي صورة عادية، وبتتفتح
// بالكيبورد. بنبعت الحدث مباشرة عبر CDP بدل ما ندوّر على زرار.
const key = async (type, code, keyName, modifiers = 0) => {
  await send('Input.dispatchKeyEvent', {
    type,
    code,
    key: keyName,
    windowsVirtualKeyCode: keyName.length === 1 ? keyName.toUpperCase().charCodeAt(0) : 0,
    modifiers
  })
}
await evaluate(`document.querySelectorAll('.nav-item')[1]?.click()`)
await wait(1800)
await key('keyDown', 'KeyK', 'k', 2) // 2 = Ctrl
await key('keyUp', 'KeyK', 'k', 2)
await wait(1500)
await shoot('search-modal')
// نتايج فعلية: البحث الفاضي مش بيورّي لا المجموعات ولا ترتيبها، وده اللي
// المستخدم بيشوفه. بنكتب كلمة ليها نتايج في أكتر من قسم.
await send('Input.insertText', { text: 'الرحمن' })
await wait(2200)
await shoot('search-results')
// التنقل بالكيبورد: صورة تانية بعد سهم لتحت، عشان الاختيار المتحرك يتشاف.
await key('keyDown', 'ArrowDown', 'ArrowDown')
await key('keyUp', 'ArrowDown', 'ArrowDown')
await wait(600)
await shoot('search-keyboard')
// آخر النتايج: الأقسام اللي تحت (آيات، أسماء الله، أذكار، أدعية) مش بتظهر في
// صورة فوق، والقايمة بتتسكرول.
await evaluate(`(() => { const box = document.querySelector('.search-results'); if (!box) return false; box.scrollTop = box.scrollHeight; return true })()`)
await wait(900)
await shoot('search-results-bottom')
await key('keyDown', 'Escape', 'Escape')
await key('keyUp', 'Escape', 'Escape')
await wait(800)

// ورد اليوم بعد ما يتعلّم كله: الحالة دي مابتظهرش على بروفايل فاضي، وبنضغط
// التلاتة بنفس اللي المستخدم بيعمله.
await evaluate(`document.querySelectorAll('.nav-item')[1]?.click()`)
await wait(1600)
// شاشة «ورد اليوم» مش في الشريط الجانبي؛ بتتفتح من كارت الورد في الرئيسية.
const opened = await evaluate(
  `(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes('افتح الورد')); if (!b) return false; b.click(); return true })()`
)
console.log(`wird screen opened: ${opened}`)
await wait(1800)
const ticked = await evaluate(
  `(() => { const ticks = [...document.querySelectorAll('.wird-tick')]; ticks.forEach((b) => { if (!b.classList.contains('on')) b.click() }); return ticks.length })()`
)
console.log(`wird ticks clicked: ${ticked}`)
await wait(1600)
await shoot('home-wird-done')

// بحث جوّه أذكاري: التعليم في الشاشات المحلية زي البحث الشامل.
try {
  await evaluate(
    `(() => { const b = [...document.querySelectorAll('.nav-item')].find((x) => x.textContent.includes('أذكاري')); if (!b) return false; b.click(); return true })()`
  )
  await wait(1600)
  const typed = await evaluate(
    `(() => {
      const input =
        document.querySelector('.page input.input') ||
        document.querySelector('.page .search-input') ||
        document.querySelector('.page input')
      if (!input) return false
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      setter.call(input, 'سبحان')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      return true
    })()`
  )
  console.log(`adhkar search typed: ${typed}`)
  await wait(1200)
  await shoot('adhkar-search')
} catch (error) {
  console.log(`adhkar search shot skipped: ${error instanceof Error ? error.message : String(error)}`)
}

// وبحث جوّه الإذاعة كمان: نفس التعليم في شاشة تالتة.
try {
  await evaluate(
    `(() => { const b = [...document.querySelectorAll('.nav-item')].find((x) => x.textContent.includes('إذاعة')); if (!b) return false; b.click(); return true })()`
  )
  await wait(1600)
  const typedRadio = await evaluate(
    `(() => {
      const input = document.querySelector('.page input.input') || document.querySelector('.page .search-input') || document.querySelector('.page input')
      if (!input) return false
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      setter.call(input, 'القرآن')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      return true
    })()`
  )
  console.log(`radio search typed: ${typedRadio}`)
  await wait(1200)
  await shoot('radio-search')
} catch (error) {
  console.log(`radio search shot skipped: ${error instanceof Error ? error.message : String(error)}`)
}

// صفحات المصحف المطلوبة من التطبيق نفسه: ٢ و٥٧٧ و٦٠٤.
// وضع «صفحتين» بيخلي المعروض صفحتين والرقم بيبقى رقم الأولى، فبنقفل الوضع من
// التخزين قبل ما الشاشة تتفتح (المكوّن بيقرا المفتاح ده وقت الفتح).
await evaluate(`(() => { try { window.localStorage.setItem('sabil.mushaf.spread.v1', '0'); return true } catch { return false } })()`)
// التقليب بالسهم ماوصلش، فبنستخدم سلايدر الصفحات اللي في شريط التحكم:
// بنحط القيمة ونبعت input (عشان React) وkeyup (عشان go(scrubPage)).
const MUSHAF_PAGES = [2, 577, 604]
try {
  await evaluate(
    `(() => { const b = [...document.querySelectorAll('.nav-item')].find((x) => x.textContent.includes('المصحف')); if (!b) return false; b.click(); return true })()`
  )
  await wait(5000)
  // وضع «ورقة» (صفحة واحدة) عشان الصفحة المطلوبة تكون هي المعروضة بالظبط،
  // مش جوّه انتشار صفحتين بيرقّم الصفحة الأولى بس.
  const single = await evaluate(
    `(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'ورقة'); if (!b) return false; b.click(); return true })()`
  )
  console.log(`mushaf single page mode: ${single}`)
  await wait(2500)
  const readPage = async () =>
    evaluate(`(() => {
      const text = document.body.innerText.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      const m = text.match(/صفحة\\s+(\\d+)\\s+من/)
      return m ? Number(m[1]) : null
    })()`)
  // حقيقة طبقة البيانات: اللي بترجّعه الصفحة ١ و٢ من الـAPI نفسه.
  const apiProbe = await evaluate(`(async () => {
    try {
      const one = await window.sabil.mushafPage(1)
      const two = await window.sabil.mushafPage(2)
      return { one: one && one.page, two: two && two.page, oneFirst: one && one.ayahs && one.ayahs[0] && one.ayahs[0].text.slice(0, 24) }
    } catch (e) { return { error: String(e) } }
  })()`)
  console.log(`mushaf api probe: ${JSON.stringify(apiProbe)}`)
  for (const target of MUSHAF_PAGES) {
    // خطوتين منفصلتين: تحديث قيمة السلايدر (React) وبعدين keyup اللي بينفّذ
    // go(scrubPage). في خطوة واحدة الـkeyup بيسبق تحديث الحالة فالصفحة مش بتتغير.
    await evaluate(`(() => {
      const slider = document.querySelector('input.mushaf-scrubber')
      if (!slider) return 'no-slider'
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      setter.call(slider, '${target}')
      slider.dispatchEvent(new Event('input', { bubbles: true }))
      return 'value-set'
    })()`.replace('${target}', String(target)))
    await wait(700)
    const fired = await evaluate(`(() => {
      const slider = document.querySelector('input.mushaf-scrubber')
      if (!slider) return 'no-slider'
      slider.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowLeft', bubbles: true }))
      return 'keyup-sent'
    })()`)
    await wait(3000)
    const landed = await readPage()
    // تشخيص: الرقم المعروض، عدد صفحات QCF المرسومة، وأول سطر من كل صفحة،
    // عشان نعرف الحالة بتحكي إيه والصفحة المرسومة بتحكي إيه.
    const numbers = await evaluate(`(() => {
      const toEn = (t) => String(t || '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      const nodes = [...document.querySelectorAll('.mushaf-scrub-foot span, .page-head p, .mushaf-nav, .mushaf-hud-foot, [class*="scrub"]')]
      return nodes.slice(0, 8).map((n) => toEn(n.textContent).replace(/\\s+/g, ' ').trim().slice(0, 60))
    })()`)
    console.log(`mushaf page ${target} labels: ${JSON.stringify(numbers)}`)
    const diag = await evaluate(`(() => {
      const pages = [...document.querySelectorAll('.qcf-page')]
      const firstLines = pages.map((el) => (el.innerText || '').replace(/\\s+/g, ' ').slice(0, 40))
      const api = window.sabil && window.sabil.mushafPage ? 'api' : 'no-api'
      return { rendered: pages.length, firstLines, api }
    })()`)
    console.log(`mushaf page ${target}: ${fired} -> landed ${landed} :: ${JSON.stringify(diag)}`)
    await shoot(`mushaf-page-${target}`)
  }
} catch (error) {
  console.log(`mushaf pages skipped: ${error instanceof Error ? error.message : String(error)}`)
}

// سطور «اللي هيتشال» في الإعدادات: الأعداد اللي فيها (سجل العبادة، الورد،
// العلامات) بتتحسب من السجل نفسه ومابتظهرش غير بعد ثانية، فبننزل ليها ونستنى.
try {
  await evaluate(
    `(() => { const b = [...document.querySelectorAll('.nav-item')].find((x) => x.textContent.includes('الإعدادات')); if (!b) return false; b.click(); return true })()`
  )
  await wait(2500)
  // الأرقام جوه نافذة تأكيد «مسح السجل والبيانات»، مش في الصفحة نفسها:
  // بنفتح النافذة (من غير ما نأكد المسح) عشان السطور تتحسب وتتصوّر.
  const opened = await evaluate(
    `(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'مسح السجل والبيانات'); if (!b) return 'no-button'; b.click(); return 'opened' })()`
  )
  console.log(`settings reset dialog: ${opened}`)
  await wait(2000)
  const scrolled = await evaluate(
    `(() => { const list = document.querySelector('.reset-list'); if (!list) return 'no-list'; list.scrollIntoView({ block: 'center' }); return 'ok' })()`
  )
  console.log(`settings reset list: ${scrolled}`)
  await wait(1200)
  const lines = await evaluate(
    `[...document.querySelectorAll('.reset-list li')].map((li) => (li.textContent || '').replace(/\\s+/g, ' ').trim())`
  )
  console.log(`settings reset lines: ${JSON.stringify(lines)}`)
  await shoot('settings-reset')
} catch (error) {
  console.log(`settings reset shot skipped: ${error instanceof Error ? error.message : String(error)}`)
}

// تمريرة تانية بعرض ضيّق: التطبيق بيسمح بنافذة ٩٤٠ بكسل، وعلى المقاس ده
// النص بيدخل في بعضه (زي ما حصل في المصحف). من غير التمريرة دي العيب بيتشاف
// عند المستخدم مش عندنا.
const NARROW_WIDTH = 940
const NARROW_HEIGHT = 720
await send('Emulation.setDeviceMetricsOverride', {
  width: NARROW_WIDTH,
  height: NARROW_HEIGHT,
  deviceScaleFactor: 2,
  mobile: false
})
await wait(1500)
for (const index of [0, 1, 2, 3]) {
  const clicked = await evaluate(
    `(() => { const button = document.querySelectorAll('.nav-item')[${index}]; if (!button) return false; button.click(); return true })()`
  )
  if (!clicked) continue
  await wait(2200)
  const label = String(names[index] ?? `nav-${index}`).replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')
  await shoot(`narrow-${String(index + 1).padStart(2, '0')}-${label || `nav-${index}`}`)
}

// ملخص أخطاء الواجهة: أول ٢٥ سطر، ومن غير تكرار.
const uniqueIssues = [...new Set(consoleIssues)]
console.log(`console issues: ${consoleIssues.length} (unique ${uniqueIssues.length})`)
for (const issue of uniqueIssues.slice(0, 25)) console.log(`  ${issue}`)

socket.close()
