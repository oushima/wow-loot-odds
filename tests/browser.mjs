import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium, webkit } from 'playwright'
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
  const p = await browser.newPage({ viewport: { width, height }, hasTouch: width < 800, reducedMotion: width === 320 ? 'reduce' : 'no-preference' })
  p.setDefaultTimeout(15000)
  const errors = []
  const indexes = []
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
    await p.goto(url, { waitUntil: 'load', timeout: 25000 })
    await result('78.69%')
    await p.evaluate(() => document.fonts.ready)
    assert.deepEqual(await p.evaluate(() => [innerWidth, innerHeight]), [width, height])
    assert.equal(await p.evaluate(() => [...document.images].every(img => img.naturalWidth > 0)), true)
    assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('.chance')).textShadow), 'none')
    await fits()
    await html('chart')
    assert.match(await p.locator('.origin').innerText(), /The Lich King\s+Icecrown Citadel — 25-player Heroic/)
    await p.screenshot({ path: output + '/' + tag + '-' + name + '-' + width + '.png', fullPage: true, animations: 'disabled' })
    if (server && width === 1366 && name === 'chromium') {
      await p.screenshot({ path: output + '/readme.jpg', quality: 92, fullPage: true, animations: 'disabled' })
    }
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
    const gutters = await p.locator('.filters > div').evaluateAll(fields => fields.map(field => {
      const select = field.querySelector('select')
      const arrow = field.querySelector('svg')
      const style = getComputedStyle(select)
      return [select.getBoundingClientRect().right - arrow.getBoundingClientRect().right, parseFloat(style.paddingRight)]
    }))
    assert.equal(gutters.length, 2)
    for (const [gap, space] of gutters) assert.ok(gap >= 11 && space >= 30, String(gutters))
    assert.ok(await p.locator('.search-status').getByText(/176,750 items/).isVisible())
    await fits()
    await html('items')
    await search.fill('no item with this name')
    await p.locator('.empty').waitFor()
    await search.fill('49636')
    await p.locator('.choices button').filter({ hasText: 'Onyxian' }).click()
    assert.equal(await p.inputValue('#rate'), '1.45')
    await fits()
    await click('Choose a drop source')
    await p.locator('.source-list button').filter({ hasText: 'Enter rate' }).first().click()
    assert.equal(await p.inputValue('#rate'), '')
    assert.ok(await button('Calculate odds').isDisabled())
    await click('Choose a drop source')
    await p.locator('.source-list button').filter({ hasText: 'Combined' }).click()
    assert.equal(await p.inputValue('#rate'), '1.45')
    await p.locator('.settings .item').click()
    await click('Custom item')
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
    await html('invalid')
    await click('Reset')
    await result('78.69%')
    await p.getByRole('switch').click()
    await p.fill('#rate', '1')
    await p.fill('#weeks', '20')
    await p.press('#weeks', 'Enter')
    await result('63.40%')
    await click('Increase weeks to farm')
    await click('Calculate odds')
    await result('65.19%')
    await click('Share plan')
    const link = await p.inputValue('#share-url')
    await html('share')
    assert.equal(new URL(link).searchParams.get('weeks'), '21')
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
    assert.deepEqual(errors, [])
    console.log(tag, name, width + '×' + height, '224 weeks to second frame', elapsed + 'ms')
  } catch (error) {
    console.error(name, width, errors, (await p.locator('body').innerText()).slice(0, 1100))
    throw error
  } finally {
    await p.close()
  }
}

async function verifyCatalog(p, click, fits, html) {
  const search = p.getByRole('searchbox')
  const choice = id => p.locator('.choices button').filter({ hasText: '#' + id })
  const base = 'https://nether.wowhead.com/'
  const headers = { 'access-control-allow-origin': '*' }
  await p.route(base + '**', async route => {
    const tooltip = route.request().url().includes('19364') ? 'Drop Chance: 9.03%' : ''
    await route.fulfill({ json: { tooltip }, headers })
  })
  await p.click('#choose')
  await search.fill('https://www.wowhead.com/classic/item=19395')
  await choice('19395').click()
  assert.equal(await p.inputValue('#rate'), '10.69')
  await click('Choose a drop source')
  await html('sources')
  await fits()
  await p.locator('.source-list button').filter({ hasText: 'Ebonroc' }).click()
  assert.equal(await p.inputValue('#rate'), '12.78')
  await p.fill('#rate', '7.5')
  await click('Calculate odds')
  await click('Share plan')
  const saved = await p.inputValue('#share-url')
  assert.equal(new URL(saved).searchParams.get('source'), 'a-blackwing_lair-ebonroc-n')
  await p.goto(saved, { waitUntil: 'load' })
  await p.locator('.origin').filter({ hasText: 'Ebonroc' }).waitFor()
  assert.equal(await p.inputValue('#rate'), '7.5')
  await click('Choose a drop source')
  await p.locator('.source-list button').filter({ hasText: 'Flamegor' }).click()
  assert.equal(await p.inputValue('#rate'), '12.39')
  await p.click('#choose')
  await search.fill('https://www.wowhead.com/tbc/item=27794')
  await choice('27794').click()
  assert.equal(await p.inputValue('#rate'), '20.09')
  await click('Choose a drop source')
  await p.locator('.source-list button').filter({ hasText: 'Heroic' }).click()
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
  await p.getByLabel('Game version').selectOption('classic')
  await search.fill('Thunderfury')
  await choice('19019').click()
  await p.locator('.notice').filter({ hasText: 'No rate listed' }).waitFor()
  assert.equal(await p.inputValue('#rate'), '')
  await fits()
  await html('missing-rate')
  await p.click('#choose')
  await p.getByLabel('Game version').selectOption('tbc')
  await search.fill('32458')
  await choice('32458').waitFor()
  await p.getByLabel('Game version').selectOption('titan')
  await search.fill('50818')
  await choice('50818').click()
  assert.equal(await p.inputValue('#rate'), '')
  assert.equal(await p.locator('.edition').innerText(), 'Titan Reforged')
  await p.click('#choose')
  await search.fill('https://www.wowhead.com/item=19364')
  let release
  const hold = new Promise(resolve => { release = resolve })
  const request = p.waitForRequest(base + 'tooltip/item/19364')
  await p.route(base + 'tooltip/item/19364', async route => {
    await hold
    await route.fulfill({ json: { tooltip: 'Drop Chance: 11.21%' }, headers })
  })
  await choice('19364').click()
  await request
  await p.fill('#rate', '2.5')
  release()
  await p.waitForLoadState('networkidle')
  await click('Calculate odds')
  assert.equal(await p.inputValue('#rate'), '2.5')
}

try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch({ args: engine === chromium ? ['--mute-audio'] : [] })
    try {
      for (const size of sizes) await verify(browser, ...size)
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
