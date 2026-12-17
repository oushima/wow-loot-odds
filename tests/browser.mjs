import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { chromium, webkit } from 'playwright'
import { PNG } from 'pngjs'
import { verifyCountAlignment } from './alignment.mjs'
import { verifyPlans, verifyPlanSafety } from './plans.mjs'
import { verifyBackups } from './backups.mjs'
import { verifyWeekly } from './weekly.mjs'
import { verifyHistory } from './history.mjs'
import { verifyObtained } from './obtained.mjs'
import { verifyStats } from './stats.mjs'
import { verifyRoster } from './roster.mjs'
import { verifyMulti } from './multiselect.mjs'
import { verifyAcquisition } from './acquisition.mjs'
import { verifyRatePicker } from './rate-picker.mjs'
import { preview } from 'vite'
import checker from 'vnu-jar'

const output = 'output/playwright'
await mkdir(output, { recursive: true })
const server = process.env.TEST_URL ? null : await preview({ preview: { host: '127.0.0.1', port: 0 } })
const url = process.env.TEST_URL ?? server.resolvedUrls.local[0]
const snapshots = []
const sizes = [[390, 844], [768, 1024], [1366, 768], [320, 640]]
const tag = process.env.TEST_LABEL ?? 'build'

async function verify(browser, width, height) {
  const name = browser.browserType().name()
  const capture = !!server && name === 'chromium' && width === 390
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 800, reducedMotion: width === 320 ? 'reduce' : 'no-preference' })
  const p = await context.newPage()
  p.setDefaultTimeout(15000)
  const errors = []
  const indexes = []
  await p.route('https://nether.wowhead.com/**', route =>
    route.fulfill({ json: { tooltip: '' }, headers: { 'access-control-allow-origin': '*' } }))
  p.on('request', request => {
    if (request.url().endsWith('.bin')) indexes.push(request.url())
  })
  p.on('console', message => {
    if (['error', 'warning'].includes(message.type())) errors.push(message.text())
  })
  p.on('pageerror', error => errors.push(error.message))
  p.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()) })
  if (name === 'webkit') await p.addInitScript(() => {
    Object.defineProperty(HTMLMediaElement.prototype, 'volume', { get: () => 0, set() {} })
  })
  const button = text => p.getByRole('button', { name: text, exact: true })
  const click = text => button(text).click()
  const html = async state => {
    if (!capture) return
    const file = output + '/' + state + '.html'
    await writeFile(file, await p.content())
    snapshots.push(file)
  }
  async function fits() {
    const overflow = await p.evaluate(() =>
      [...document.querySelectorAll('body, .settings > div, .results > div, .weekly, .milestones dl > div, .dialog-body, .item')]
        .filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.className || el.tagName))
    assert.deepEqual(overflow, [])
  }
  async function result(text) {
    await p.locator('.chance').filter({ hasText: text }).waitFor()
    assert.equal((await p.locator('.chance').innerText()).trim(), text)
    assert.equal(await p.locator('.pending').count(), 0)
  }
  try {
    if (width === 1366 || width === 390) await coldStart(p)
    await p.goto(url, { waitUntil: 'load', timeout: 25000 })
    await result('78.69%')
    assert.equal(await p.inputValue('#characters'), '5')
    assert.equal(await p.inputValue('#runs'), '1')
    await p.evaluate(() => document.fonts.ready)
    if (width === 1366 || width === 390) {
      const first = await p.evaluate(() => window.firstContent)
      assert.equal(first.opacity, '1')
      assert.equal(first.fonts, 'loaded')
      assert.equal(first.textures, true)
      assert.equal(first.width, await p.locator('h1').first().evaluate(h => h.getBoundingClientRect().width))
      console.log('Cold load', name, width, first)
    }
    assert.deepEqual(await p.evaluate(() => [innerWidth, innerHeight]), [width, height])
    assert.equal(await p.evaluate(() => [...document.images].every(img => img.naturalWidth > 0)), true)
    assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('.chance')).textShadow), 'none')
    await fits()
    await html('chart')
    await verifyLogo(p)
    assert.match(await p.locator('.origin').innerText(), /The Lich King\s+Icecrown Citadel — 25-player Heroic/)
    await p.screenshot({ path: output + '/' + tag + '-' + name + '-' + width + '.png', fullPage: true, animations: 'disabled' })
    if (width === 1366) await verifyPressStability(p, click)
    await click('How it works')
    await p.getByRole('dialog').getByText('Which runs count?').waitFor()
    await fits()
    await p.keyboard.press('Escape')
    assert.equal(indexes.length, 0)
    await p.locator('.settings .item').click()
    const search = p.getByRole('searchbox')
    await p.locator('.choices button').first().waitFor()
    assert.equal(indexes.length, 2)
    assert.ok(indexes.every(url => url.includes('retail')))
    assert.equal(await p.locator('select').count(), 0)
    const gutters = await p.locator('.filter-trigger').evaluateAll(fields => fields.map(field => {
      const arrow = field.querySelector('svg')
      return [field.getBoundingClientRect().right - arrow.getBoundingClientRect().right, parseFloat(getComputedStyle(field).paddingRight)]
    }))
    assert.equal(gutters.length, 2)
    for (const [gap, space] of gutters) assert.ok(gap >= 11 && space >= 30, String(gutters))
    assert.ok(await p.locator('.search-status').getByText(/176,750 items/).isVisible())
    await fits()
    await html('items')
    await verifyFilters(p, width, html)
    await search.fill('no item with this name')
    await p.locator('.empty').waitFor()
    await search.fill('49636')
    await p.locator('.choices button').filter({ hasText: 'Onyxian' }).click()
    assert.equal(await p.inputValue('#rate'), '1.45')
    await fits()
    await click('Choose drop sources')
    await p.locator('.source-check').filter({ hasText: 'Enter rate' }).first().click()
    assert.equal(await p.locator('.source-row.picked').count(), 1)
    await click('Apply')
    assert.equal(await p.inputValue('#rate'), '')
    assert.ok(await button('Calculate odds').isDisabled())
    await click('Choose drop sources')
    await p.locator('.source-check').filter({ hasText: 'Combined' }).click()
    await click('Apply')
    assert.equal(await p.inputValue('#rate'), '1.45')
    await p.locator('.settings .item').click()
    await click('Custom item')
    assert.equal(await p.inputValue('#characters'), '5')
    await p.fill('#characters', '0')
    assert.equal(await p.locator('#characters').getAttribute('aria-invalid'), 'true')
    assert.ok(await button('Calculate odds').isDisabled())
    await p.fill('#characters', '1')
    await p.fill('#rate', '0,77')
    await p.fill('#runs', '4')
    const elapsed = await p.evaluate(async () => {
      const field = document.querySelector('#weeks')
      const start = performance.now()
      field.value = '224'
      field.dispatchEvent(new Event('input', { bubbles: true }))
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      return Math.round(performance.now() - start)
    })
    await result('99.90%')
    const slider = p.getByRole('slider')
    if (width < 800) {
      await slider.tap()
      const actual = Number(await slider.getAttribute('aria-valuenow'))
      const { width: plotWidth } = await slider.boundingBox()
      assert.ok(Math.abs(actual - 112) <= Math.ceil(224 / plotWidth), 'Tap must select the center within one CSS pixel')
      assert.ok(await p.locator('.tip').isVisible())
    }
    await slider.press('Home')
    assert.equal(await slider.getAttribute('aria-valuenow'), '0')
    await slider.press('ArrowRight')
    assert.equal(await slider.getAttribute('aria-valuetext'), 'Week 1, 3.04%')
    await click('Weekly table')
    await click('Next weeks')
    assert.equal(await p.locator('tbody td').first().innerText(), '6')
    await click('Last weeks')
    assert.equal(await p.locator('tbody tr:last-child td:nth-child(3)').innerText(), '99.90%')
    await html('table')
    await click('First weeks')
    await p.fill('#rate', '0.000001')
    await p.fill('#characters', '99999')
    await p.fill('#runs', '99999')
    await p.fill('#weeks', '99999')
    await click('Last weeks')
    await result('>99.99%')
    await fits()
    await click('Chart')
    await p.fill('#rate', '0')
    await result('0%')
    await p.fill('#rate', '100')
    await result('100%')
    await p.fill('#runs', '0')
    assert.equal(await p.locator('#runs').getAttribute('aria-invalid'), 'true')
    assert.ok(await button('Calculate odds').isDisabled())
    assert.ok(await button('Save plan').isDisabled())
    await fits()
    await html('invalid')
    await click('Reset')
    await result('78.69%')
    await p.getByRole('switch').click()
    await p.fill('#rate', '1')
    await p.fill('#weeks', '20')
    await p.press('#weeks', 'Enter')
    await result('63.40%')
    assert.equal(await p.locator('.milestones small').first().innerText(), 'Week 14')
    await click('Decrease characters per week')
    assert.ok(await button('Calculate odds').isVisible())
    await click('Increase characters per week')
    await result('63.40%')
    await click('Increase weeks to farm')
    await click('Calculate odds')
    await result('65.19%')
    await click('Share plan')
    const link = await p.inputValue('#share-url')
    await html('share')
    assert.equal(new URL(link).searchParams.get('weeks'), '21')
    assert.equal(new URL(link).searchParams.get('characters'), '5')
    assert.equal(new URL(link).searchParams.get('runs'), '1')
    if (new URL(url).protocol === 'http:' && !(await p.evaluate(() => isSecureContext))) {
      await click('Copy link')
      await p.getByText('Copy the selected link to share your plan.').waitFor()
    }
    await click('Close dialog')
    await p.goto(link, { waitUntil: 'load', timeout: 25000 })
    await result('65.19%')
    await p.evaluate(async () => {
      await document.fonts.ready
      await Promise.all(document.querySelector('.settings').getAnimations().map(animation => animation.finished))
    })
    assert.equal(await p.getByRole('switch').isChecked(), false)
    await click('Reset')
    await result('78.69%')
    if (width === 390) {
      await verifyCatalog(p, click, fits, html)
      await click('Reset')
      await result('78.69%')
    }
    {
      const readme = await readFile('README.md', 'utf8')
      const example = readme.match(/\[Farm all three Blackwing Lair bosses\]\(([^)]+)\)/)
      assert.ok(example)
      await p.getByRole('switch').click()
      await p.goto(url + new URL(example[1]).search, { waitUntil: 'load' })
      await result('95.30%')
      assert.equal(await p.inputValue('#characters'), '2')
      await p.locator('.selected-sources').filter({ hasText: 'Flamegor' }).waitFor()
      // A completed preload can still leave CSS painting flat color during a second fetch.
      const panel = await p.locator('.results').evaluate(element => {
        const { x, y } = element.getBoundingClientRect()
        return { x: x + scrollX, y: y + scrollY }
      })
      const patch = PNG.sync.read(await p.screenshot({
        fullPage: true,
        clip: { x: panel.x + 25, y: panel.y + 55, width: 30, height: 30 },
      }))
      const shades = new Set(patch.data.filter((_, offset) => offset % 4 === 0))
      assert.ok(shades.size > 1, 'Shared plan became visible without its parchment')
      await p.evaluate(() => document.getElementById('choose').querySelector('img').decode())
      await fits()
      await verifyCountAlignment(p)
      if (width === 1366 && name === 'chromium') {
        await p.screenshot({ path: output + '/' + tag + '-combined.jpg', quality: 92, fullPage: true, animations: 'disabled' })
      }
      await verifyPlans(p, click, fits, html, width, url)
      await verifyPlanSafety(p, click, width, url)
    }
    assert.deepEqual(errors, [])
    console.log(tag, name, width + '×' + height, '224 weeks to second frame', elapsed + 'ms')
  } catch (error) {
    console.error(name, width, errors, (await p.locator('body').innerText()).slice(0, 1100))
    throw error
  } finally {
    await context.close()
  }
}

async function verifyLogo(p) {
  const logo = p.locator('.masthead img')
  const box = await logo.boundingBox()
  await p.evaluate(() => {
    window.logoDrags = 0
    document.addEventListener('dragstart', () => window.logoDrags++)
  })
  const y = box.y + box.height / 2
  for (const start of [box.x + box.width / 2, box.x - 12]) {
    await p.mouse.move(start, y)
    await p.mouse.down()
    await p.mouse.move(box.x + box.width + 12, y + 2, { steps: 6 })
    await p.mouse.up()
  }
  const state = await logo.evaluate(el => ({
    draggable: el.draggable, drags: window.logoDrags,
    selected: window.getSelection().containsNode(el, true),
    selectable: getComputedStyle(el).userSelect,
  }))
  assert.deepEqual(state, { draggable: false, drags: 0, selected: false, selectable: 'none' })
  assert.notEqual(await p.locator('.chance').evaluate(el => getComputedStyle(el).userSelect), 'none')
}

async function coldStart(p) {
  // Deliberately separate network completions so cached assets cannot hide a first-frame flash.
  await p.route(/(paper[^/]*\.webp|\.woff2)$/, async route => {
    await new Promise(resolve => setTimeout(resolve, route.request().url().endsWith('.woff2') ? 180 : 300))
    await route.continue()
  })
  await p.addInitScript(() => {
    window.firstContent = new Promise(resolve => {
      function inspect() {
        const panel = document.querySelector('main.frame')
        if (!panel || getComputedStyle(panel).visibility !== 'visible' || !Number(getComputedStyle(panel).opacity)) {
          requestAnimationFrame(inspect)
          return
        }
        const assets = performance.getEntriesByType('resource').map(e => e.name)
        resolve({
          opacity: getComputedStyle(panel).opacity, fonts: document.fonts.status,
          textures: ['paper', 'leather', 'rock'].every(name => assets.some(path => path.includes('/' + name))),
          width: document.querySelector('.title h1').getBoundingClientRect().width,
        })
      }
      requestAnimationFrame(inspect)
    })
  })
}

async function verifyPressStability(p, click) {
  const step = p.locator('.stepper').first()
  const rect = await step.boundingBox()
  const rim = async () => {
    const clip = { x: Math.floor(rect.x) - 4, y: Math.floor(rect.y) - 4, width: Math.ceil(rect.width) + 8, height: 7 }
    return PNG.sync.read(await p.screenshot({ clip })).data
  }
  await p.evaluate(() => {
    const main = document.querySelector('main')
    const step = document.querySelector('.stepper')
    const opacity = selector => {
      const el = document.querySelector(selector)
      return el ? Number(getComputedStyle(el).opacity) : 0
    }
    const samples = []
    let frame
    const sample = () => {
      samples.push([main.getBoundingClientRect().height, step.getBoundingClientRect().top,
        opacity('.chance'), opacity('.milestones dd'), opacity('.graph') + opacity('.weekly')])
      frame = requestAnimationFrame(sample)
    }
    sample()
    window.finishFrameCheck = () => {
      cancelAnimationFrame(frame)
      return samples
    }
  })
  const portrait = async () => PNG.sync.read(await p.screenshot({
    clip: { x: 115, y: 72, width: 220, height: 115 },
  })).data
  const idlePortrait = await portrait()
  const idle = await rim()
  const plus = step.locator('.plus')
  await plus.hover()
  const hoverPortrait = await portrait()
  await p.mouse.down()
  const pressed = await rim()
  await p.mouse.up()
  await p.locator('.stepper input').first().press('ArrowUp')
  await plus.click({ clickCount: 3 })
  await click('Reset')
  await click('Weekly table')
  await p.locator('tbody').waitFor()
  await click('Chart')
  await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  const frames = await p.evaluate(() => window.finishFrameCheck())
  const col = i => frames.map(row => row[i])
  const spread = i => Math.max(...col(i)) - Math.min(...col(i))
  const changed = idle.reduce((n, value, i) => n + (Math.abs(value - pressed[i]) > 2 ? 1 : 0), 0)
  const metrics = { samples: frames.length, height: spread(0), step: spread(1), chance: Math.min(...col(2)),
    milestones: Math.min(...col(3)), chartOrTable: Math.min(...col(4)), changed }
  console.log('Button press check', metrics)
  assert.ok(metrics.height < 0.1 && metrics.step < 0.1, 'Pressing a control shifted the frame')
  assert.ok(idlePortrait.equals(hoverPortrait), 'A hover transition repainted the dragon')
  assert.equal(metrics.changed, 0, 'Pointer press changed the input frame')
  assert.ok(metrics.chance === 1 && metrics.milestones === 1, 'Results flashed during repeated presses')
  assert.ok(metrics.chartOrTable > 0.95, 'Chart and table both disappeared')
}

async function verifyFilters(p, width, html) {
  const version = p.getByRole('combobox', { name: 'Game version' })
  const type = p.getByRole('combobox', { name: 'Item type' })
  const selected = p.getByRole('option', { selected: true })
  const menu = p.getByRole('listbox')
  const tap = async item => width < 800 ? item.tap() : item.click()
  const dialog = p.getByRole('dialog')
  await dialog.evaluate(element => Promise.all(element.getAnimations().map(motion => motion.finished)))
  const size = await dialog.boundingBox()
  await tap(version)
  await menu.waitFor()
  assert.equal(await selected.innerText(), 'Retail')
  assert.equal(await menu.evaluate(el => getComputedStyle(el).transitionDuration === '0s'), width === 320)
  const bounds = await menu.boundingBox()
  assert.ok(bounds.x > 0 && bounds.x + bounds.width < width)
  await html('filter-menu')
  await tap(p.locator('#dialog-title'))
  await menu.waitFor({ state: 'hidden' })
  await type.press('Enter')
  await p.keyboard.press('End')
  await p.keyboard.press('Enter')
  const end = await type.innerText()
  assert.notEqual(end, 'All items')
  await type.press('Enter')
  assert.equal(await selected.innerText(), end)
  assert.equal(await type.getAttribute('aria-activedescendant'), await selected.getAttribute('id'))
  await p.keyboard.press('Escape')
  await p.keyboard.press('Enter')
  await p.keyboard.press('Escape')
  assert.equal(await type.getAttribute('aria-expanded'), 'false')
  assert.equal(await dialog.count(), 1)
  await type.press('Enter')
  await p.keyboard.press('Home')
  await p.keyboard.press('Enter')
  assert.equal(await type.innerText(), 'All items')
  await tap(version)
  await tap(type)
  assert.equal(await menu.count(), 1)
  assert.equal(await version.getAttribute('aria-expanded'), 'false')
  await tap(p.getByRole('option', { name: 'All items', exact: true }))
  assert.deepEqual(await dialog.boundingBox(), size)
}

async function verifyCatalog(p, click, fits, html) {
  const edition = async name => {
    await p.getByRole('combobox', { name: 'Game version' }).tap()
    await p.getByRole('option', { name, exact: true }).tap()
  }
  const search = p.getByRole('searchbox')
  const choice = id => p.locator('.choices button').filter({ hasText: '#' + id })
  const base = 'https://nether.wowhead.com/'
  const headers = { 'access-control-allow-origin': '*' }
  await p.route(base + '**', async route => {
    const tooltip = route.request().url().includes('mop-classic/tooltip/item/19364') ? 'Drop Chance: 9.03%' : ''
    await route.fulfill({ json: { tooltip }, headers })
  })
  await p.click('#choose')
  await search.fill('https://www.wowhead.com/classic/item=19395')
  await choice('19395').click()
  assert.equal(await p.inputValue('#rate'), '10.69')
  await click('Choose drop sources')
  assert.equal(await p.inputValue('#source-characters'), '5')
  await p.fill('#source-characters', '1')
  await html('sources')
  await fits()
  await p.locator('.source-check').filter({ hasText: 'Ebonroc' }).click()
  await p.getByLabel(/Weekly kills for Ebonroc/).fill('2')
  await p.locator('.source-check').filter({ hasText: 'Firemaw' }).click()
  await click('Apply')
  assert.equal(await p.inputValue('#runs'), '2')
  assert.equal(await p.inputValue('#characters'), '1')
  await click('Choose drop sources')
  await click('Select all bosses')
  await p.locator('.selection-foot').filter({ hasText: '31.76%' }).waitFor()
  await fits()
  await html('combined-sources')
  await click('Apply')
  await p.fill('#weeks', '10')
  await click('Calculate odds')
  assert.equal(await p.locator('.chance').innerText(), '97.81%')
  assert.equal(await p.locator('.period').innerText(), '30 kills over 10 weeks')
  assert.match(await p.locator('.summary').innerText(), /31.76% per week/)
  assert.deepEqual(await p.locator('.milestones small').allInnerTexts(), ['Week 2', 'Week 4', 'Week 7', 'Week 13'])
  await html('combined-plan')
  await click('Weekly table')
  assert.deepEqual(await p.locator('tbody tr:first-child td').allInnerTexts(), ['1', '3', '31.76%', '68.24%'])
  assert.deepEqual(await p.locator('tbody tr:nth-child(2) td').allInnerTexts(), ['2', '6', '53.43%', '46.57%'])
  await click('Chart')
  const plot = p.getByRole('slider')
  await plot.press('Home')
  await plot.press('ArrowRight')
  assert.equal(await plot.getAttribute('aria-valuetext'), 'Week 1, 31.76%')
  await p.getByRole('main').getByRole('button', { name: 'Increase characters per week' }).click()
  assert.equal(await p.locator('.kill-count button').innerText(), '6')
  await click('Calculate odds')
  assert.match(await p.locator('.summary').innerText(), /53.43% per week/)
  assert.deepEqual(await p.locator('.milestones small').allInnerTexts(), ['Week 1', 'Week 2', 'Week 4', 'Week 7'])
  await click('Weekly table')
  assert.deepEqual(await p.locator('tbody tr:first-child td').allInnerTexts(), ['1', '6', '53.43%', '46.57%'])
  await click('Chart')
  await click('Edit weekly kills')
  assert.equal(await p.inputValue('#source-characters'), '2')
  await p.fill('#source-characters', '3')
  assert.match(await p.locator('.selection-foot').innerText(), /68.22% per week from 9 kills/)
  await p.fill('#source-characters', '0')
  assert.ok(await p.getByRole('button', { name: 'Apply' }).isDisabled())
  await click('Cancel')
  assert.equal(await p.inputValue('#characters'), '2')
  await click('Choose drop sources')
  await p.fill('#source-characters', '1')
  await click('Apply')
  await click('Calculate odds')
  assert.equal(await p.locator('.chance').innerText(), '97.81%')
  await click('Choose drop sources')
  await p.locator('.source-fields input').first().fill('')
  assert.ok(await p.getByRole('button', { name: 'Apply' }).isDisabled())
  await click('Cancel')
  assert.equal(await p.locator('.chance').innerText(), '97.81%')
  await click('Choose drop sources')
  const row = boss => p.locator('.source-row').filter({ hasText: boss })
  await row('Firemaw').getByRole('checkbox').uncheck()
  await row('Ebonroc').getByLabel(/Weekly kills/).fill('2')
  await row('Ebonroc').getByLabel(/Drop rate/).fill('10')
  await row('Flamegor').getByLabel(/Drop rate/).fill('20')
  await p.locator('.selection-foot').filter({ hasText: '35.20%' }).waitFor()
  await p.fill('#source-characters', '2')
  assert.match(await p.locator('.selection-foot').innerText(), /58.01% per week from 6 kills/)
  await click('Apply')
  await click('Calculate odds')
  await click('Share plan')
  const multi = await p.inputValue('#share-url')
  assert.equal(new URL(multi).searchParams.getAll('kill').length, 2)
  assert.equal(new URL(multi).searchParams.get('characters'), '2')
  await p.goto(multi, { waitUntil: 'load' })
  await p.locator('.selected-sources').filter({ hasText: 'Ebonroc' }).waitFor()
  assert.match(await p.locator('.summary').innerText(), /58.01% per week/)
  assert.equal(await p.inputValue('#characters'), '2')
  assert.deepEqual(await p.locator('.source-values small').allInnerTexts(), ['4 kills/week', '2 kills/week'])
  await click('Choose drop sources')
  await click('Apply')
  assert.equal(await p.locator('.pending').count(), 0)
  await click('Choose drop sources')
  await row('Flamegor').getByRole('checkbox').uncheck()
  await click('Apply')
  assert.equal(await p.inputValue('#rate'), '10')
  assert.equal(await p.inputValue('#runs'), '2')
  assert.equal(await p.inputValue('#characters'), '2')
  await p.fill('#characters', '1')
  await p.click('#choose')
  await search.fill('19395')
  await choice('19395').click()
  await click('Choose drop sources')
  await click('Clear')
  await row('Ebonroc').getByRole('checkbox').check()
  await click('Apply')
  assert.equal(await p.inputValue('#rate'), '12.78')
  await p.fill('#rate', '7.5')
  await click('Calculate odds')
  await click('Share plan')
  const saved = await p.inputValue('#share-url')
  assert.equal(new URL(saved).searchParams.get('source'), 'a-blackwing_lair-ebonroc-n')
  await p.goto(saved, { waitUntil: 'load' })
  await p.locator('.origin').filter({ hasText: 'Ebonroc' }).waitFor()
  assert.equal(await p.inputValue('#rate'), '7.5')
  await click('Choose drop sources')
  await click('Clear')
  await row('Flamegor').getByRole('checkbox').check()
  await click('Apply')
  assert.equal(await p.inputValue('#rate'), '12.39')
  await p.click('#choose')
  await search.fill('https://www.wowhead.com/tbc/item=27794')
  await choice('27794').click()
  assert.equal(await p.inputValue('#rate'), '20.09')
  await click('Choose drop sources')
  await row('Heroic').getByRole('checkbox').check()
  await p.locator('.selection-foot').filter({ hasText: '33.78%' }).waitFor()
  await row('Normal').getByRole('checkbox').uncheck()
  await click('Apply')
  assert.equal(await p.inputValue('#rate'), '17.13')
  assert.match(await p.locator('.origin').innerText(), /The Steamvault — Heroic/)
  await p.click('#choose')
  await search.fill('https://www.wowhead.com/mop-classic/item=19364/ashkandi')
  await choice('19364').click()
  await p.waitForFunction(() => document.querySelector('#rate').value === '9.03')
  assert.equal(await p.locator('.edition').innerText(), 'Mists of Pandaria Classic')
  await click('Calculate odds')
  await click('Share plan')
  const link = await p.inputValue('#share-url')
  assert.equal(new URL(link).searchParams.get('item'), 'mop:19364')
  await p.goto(link, { waitUntil: 'load' })
  await p.locator('#selected').getByText(/Ashkandi/).waitFor()
  assert.equal(await p.inputValue('#rate'), '9.03')
  await p.click('#choose')
  await edition('Classic Era')
  await search.fill('Thunderfury')
  await choice('19019').filter({ hasText: 'No drop rate available' }).waitFor()
  await choice('17802').filter({ hasText: 'No drop rate available' }).waitFor()
  assert.equal(await p.locator('.choices button:disabled').count(), 3)
  await search.press('Enter')
  assert.ok(await p.getByRole('dialog').isVisible())
  assert.equal(await p.inputValue('#rate'), '9.03')
  await fits()
  await html('missing-rate')
  await edition('Burning Crusade Classic')
  await search.fill('32458')
  await choice('32458').waitFor()
  await edition('Titan Reforged')
  await search.fill('50818')
  await choice('50818').filter({ hasText: 'No drop rate available' }).waitFor()
  assert.ok(await choice('50818').isDisabled())
  await search.press('Enter')
  assert.equal(await p.inputValue('#rate'), '9.03')
  assert.equal(await p.locator('.edition').innerText(), 'Mists of Pandaria Classic')
  let release
  const hold = new Promise(resolve => { release = resolve })
  const request = p.waitForRequest(base + 'tooltip/item/19364')
  let requests = 0
  await p.route(base + 'tooltip/item/19364', async route => {
    requests++
    await hold
    await route.fulfill({ json: { tooltip: 'Drop Chance: 11.21%' }, headers })
  })
  await search.fill('https://www.wowhead.com/item=19364')
  await request
  await choice('19364').filter({ hasText: 'Checking rate' }).waitFor()
  assert.ok(await choice('19364').isDisabled())
  await search.press('Enter')
  assert.ok(await p.getByRole('dialog').isVisible())
  release()
  await choice('19364').click()
  assert.equal(await p.inputValue('#rate'), '11.21')
  await p.fill('#rate', '2.5')
  await p.waitForLoadState('networkidle')
  assert.equal(requests, 1)
  await click('Calculate odds')
  assert.equal(await p.inputValue('#rate'), '2.5')
  await p.goto(url + '?item=49636&weeks=4&kill=j1651:1.45:1&kill=j1651.10-player-normal:1:1')
  await p.locator('.pending').filter({ hasText: 'conflicting' }).waitFor()
  await click('Choose drop sources')
  assert.ok(await p.getByRole('button', { name: 'Apply' }).isDisabled())
  await click('Cancel')
}

try {
  let backup
  let historyBackup
  let completedBackup
  let rosterBackup
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch({ args: engine === chromium ? ['--mute-audio'] : [] })
    try {
      for (const size of sizes) await verify(browser, ...size)
      backup = await verifyBackups(browser, url, backup)
      historyBackup = await verifyHistory(browser, url, historyBackup)
      completedBackup = await verifyObtained(browser, url, completedBackup, async (page, state) => {
        if (!server || engine !== chromium) return
        const file = output + '/' + state + '.html'
        await writeFile(file, await page.content())
        snapshots.push(file)
      })
      await verifyStats(browser, url, async (page, width, state = 'farming-stats') => {
        if (!server || engine !== chromium || width !== 1366) return
        const file = output + '/' + state + '.html'
        await writeFile(file, await page.content())
        snapshots.push(file)
      })
      const captureState = async (page, state) => {
        if (!server || engine !== chromium) return
        if (state === 'rate-picker') {
          await page.screenshot({ path: output + '/readme.jpg', quality: 92, animations: 'disabled' })
        }
        const file = output + '/' + state + '.html'
        await writeFile(file, await page.content())
        snapshots.push(file)
      }
      rosterBackup = await verifyRoster(browser, url, rosterBackup, captureState)
      await verifyMulti(browser, url, captureState)
      await verifyAcquisition(browser, url, captureState)
      await verifyRatePicker(browser, url, captureState)
      await verifyWeekly(browser, url, async (page, state) => {
        if (!server || engine !== chromium) return
        const file = output + '/' + state + '.html'
        await writeFile(file, await page.content())
        snapshots.push(file)
      })
    } finally {
      await browser.close()
    }
  }
  if (server) {
    await checker.vnu.check(['--Werror', 'docs/index.html', ...snapshots])
    console.log('Nu HTML Checker passed for the production shell and', snapshots.length, 'rendered states')
  }
} finally {
  await server?.close()
}
