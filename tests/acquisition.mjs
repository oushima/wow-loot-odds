import assert from 'node:assert/strict'

export async function verifyAcquisition(browser, url, capture = async () => {}) {
  const page = await browser.newPage({ viewport: { width: 393, height: 852 }, hasTouch: true })
  page.setDefaultTimeout(15000)
  const errors = []
  const lookups = []
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) errors.push(message.text()) })
  page.on('pageerror', e => errors.push(e.message))
  page.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()) })
  page.on('request', r => { if (r.url().includes('nether.wowhead.com')) lookups.push(r.url()) })
  await page.route('https://nether.wowhead.com/**', route =>
    route.fulfill({ json: { tooltip: '' }, headers: { 'access-control-allow-origin': '*' } }))
  const click = name => page.getByRole('button', { name, exact: true }).click()
  const pick = async id => {
    await page.locator('#choose').tap()
    await page.getByRole('searchbox').fill('https://www.wowhead.com/classic/item=' + id)
    await page.locator('.choices button').filter({ hasText: '#' + id }).tap()
  }
  const fits = async () => {
    // Measure content inside the decorative frame, which extends 8px past the panels.
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('body,.settings > div,.results > div,.dialog-body')]
      .filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.className || el.nodeName)), [])
  }
  const close = async () => {
    await click('Close dialog')
    await page.locator('dialog[open]').waitFor({ state: 'hidden' })
  }
  const ready = async rate => {
    await page.locator('.component-drop').filter({ hasText: 'Eye of Sulfuras' }).waitFor()
    await page.locator('.origin').filter({ hasText: 'Molten Core' }).waitFor()
    assert.equal(await page.inputValue('#rate'), rate)
    assert.equal(await page.locator('.pending').count(), 0)
  }
  try {
    await page.goto(url)
    await page.fill('#characters', '2')
    await page.fill('#weeks', '4')
    await pick('17182')
    await ready('8.05')
    assert.match(await page.locator('#choose').innerText(), /Sulfuras, Hand of Ragnaros/)
    assert.equal(await page.locator('.component-drop a').getAttribute('href'), 'https://www.wowhead.com/classic/item=17204')
    assert.match(await page.locator('.origin').innerText(), /Sulfuron Hammer[\s\S]+Ragnaros\s+Molten Core — 40-player/)
    assert.equal(await page.locator('.chance').innerText(), '48.90%')
    assert.match(await page.locator('.summary').innerText(), /Eye of Sulfuras[\s\S]+15.45% per week/)
    assert.equal(await page.locator('.source').innerText(), 'AtlasLoot estimate')
    await page.locator('#choose img').evaluate(image => image.decode())
    await page.evaluate(() => scrollTo(0, 0))
    await capture(page, 'sulfuras-phone')
    for (const [width, height] of [[320, 640], [844, 390], [768, 1024], [1366, 768]]) {
      await page.setViewportSize({ width, height })
      assert.deepEqual(await page.evaluate(() => [innerWidth, innerHeight]), [width, height])
      await fits()
    }
    await page.evaluate(() => scrollTo(0, 0))
    await page.mouse.move(0, 0)
    await capture(page, 'sulfuras')
    await page.fill('#rate', '4')
    await click('Share plan')
    const link = new URL(await page.inputValue('#share-url'))
    assert.equal(link.searchParams.get('item'), 'classic:17182')
    assert.equal(link.searchParams.get('source'), 'a-molten_core-ragnaros-n')
    assert.equal(link.searchParams.get('rate'), '4')
    await page.goto(link.href)
    await ready('4')
    await click('Save plan')
    await click('Save')
    await page.locator('.weekly-shortcut button').waitFor()
    await page.reload()
    await ready('4')
    await page.locator('.weekly-shortcut button').click()
    await page.getByText('Tracking Eye of Sulfuras', { exact: true }).waitFor()
    await page.getByRole('combobox', { name: 'WoW region' }).click()
    await page.getByRole('option', { name: 'Europe', exact: true }).click()
    await page.getByRole('checkbox', { name: /Ragnaros for Character 1/ }).check()
    await page.locator('.weekly-tally strong').filter({ hasText: '1 / 2' }).waitFor()
    assert.equal(await page.locator('.remaining-odds strong').innerText(), '4.00%')
    await click('Kill history')
    await page.locator('.kill-log').filter({ hasText: 'Tracking Eye of Sulfuras' }).waitFor()
    await close()
    await click('Mark as obtained')
    await page.locator('.drop-form').filter({ hasText: 'Tracking Eye of Sulfuras' }).waitFor()
    await close()
    await click('Use 8.05% estimate')
    await ready('8.05')
    await pick('17204')
    assert.equal(await page.locator('.component-drop').count(), 0)
    assert.equal(await page.inputValue('#rate'), '8.05')
    await pick('22423')
    await page.locator('.component-drop').filter({ hasText: 'Desecrated Bracers' }).waitFor()
    assert.equal(await page.inputValue('#rate'), '33.7')
    await click('Choose drop sources')
    await page.getByText('Tracking Desecrated Bracers').waitFor()
    await page.locator('.source-check').filter({ hasText: 'Gluth' }).click()
    await click('Apply')
    await page.locator('.selected-sources').filter({ hasText: 'Gluth' }).waitFor()
    assert.deepEqual(await page.locator('.source-values').evaluateAll(rows => rows.map(row => row.firstChild.textContent)), ['33.7%', '8.9%'])
    await fits()
    await capture(page, 'tier-three')
    await click('Choose drop sources')
    await page.getByLabel(/Drop rate for Gluth/).fill('4')
    await click('Apply')
    assert.match(await page.locator('.drop-allocation').innerText(), /custom rate/)
    assert.deepEqual(lookups.filter(path => /\/(17182|17204|22423|22355)$/.test(path)), [])
    assert.deepEqual(errors, [])
    console.log(browser.browserType().name(), 'automatic component rates, share, save, history and multi-boss token passed')
  } finally { await page.close() }
}
