import assert from 'node:assert/strict'

export async function verifyRatePicker(browser, url, capture = async () => {}) {
  const page = await browser.newPage({ viewport: { width: 393, height: 852 }, hasTouch: true })
  page.setDefaultTimeout(13000)
  const errors = []
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) errors.push(m.text()) })
  page.on('pageerror', e => errors.push(e.message))
  page.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()) })
  const requests = []
  const endpoint = 'https://nether.wowhead.com/'
  const headers = { 'access-control-allow-origin': '*' }
  const link = 'https://www.wowhead.com/'
  const row = id => page.locator('.choices button').filter({ hasText: '#' + id })
  const search = page.getByRole('searchbox')
  const click = label => page.getByRole('button', { name: label, exact: true }).click()
  const checkPlan = async () => {
    assert.ok(await page.locator('dialog').isVisible())
    assert.equal(await page.inputValue('#rate'), '8.05')
    assert.ok((await page.locator('#selected').innerText()).includes('Sulfuras'))
    assert.equal(await page.locator('.chance').innerText(), '48.90%')
  }
  let release
  const held = new Promise(resolve => { release = resolve })
  const remote = 'mop-classic/tooltip/item/19364'
  const retry = 'tooltip/item/19364'
  await page.route(endpoint + '**', async route => {
    const path = route.request().url().slice(endpoint.length)
    requests.push(path)
    if (path === remote) await held
    if (path === retry && requests.filter(v => v === retry).length === 1) {
      await route.fulfill({ body: 'invalid JSON', headers })
      return
    }
    const tooltip = path === retry ? 'Drop Chance: 11.21%' : path === remote ? 'Drop Chance: 9.03%'
      : path.endsWith('19395') ? 'Drop Chance: 15%' : ''
    await route.fulfill({ json: { tooltip }, headers })
  })
  try {
    await page.goto(url + '?item=classic:17182&rate=8.05&runs=1&weeks=4&characters=2&source=a-molten_core-ragnaros-n')
    await page.locator('.origin').filter({ hasText: 'Ragnaros' }).waitFor()
    await page.click('#choose')
    const unavailable = row(19019)
    await unavailable.filter({ hasText: 'No drop rate available' }).waitFor()
    await page.locator('.choices button[aria-busy=true]').first().waitFor({ state: 'hidden' })
    assert.equal(await page.locator('.choices button').count(), 8)
    assert.ok(await unavailable.isDisabled())
    assert.ok(await row(17182).isEnabled())
    await page.locator('.choices img').evaluateAll(imgs => Promise.all(imgs.map(img => img.decode())))
    await page.locator('#dialog-title').click()
    await capture(page, 'rate-picker-phone')
    for (const [width, height] of [[320, 640], [844, 390], [768, 1024], [1366, 768]]) {
      await page.setViewportSize({ width, height })
      assert.deepEqual(await page.evaluate(() => [globalThis.innerWidth, globalThis.innerHeight]), [width, height])
      assert.ok(await page.locator('.choices').evaluate(el => el.scrollWidth <= el.clientWidth + 1))
    }
    await page.mouse.move(0, 0)
    await capture(page, 'rate-picker')
    await search.fill('19019')
    await page.locator('.choices button:only-child').filter({ hasText: 'No drop rate available' }).waitFor()
    const box = await unavailable.boundingBox()
    await page.touchscreen.tap(box.x + 25, box.y + 20)
    await page.mouse.click(box.x + 75, box.y + 20)
    await search.press('Enter')
    await checkPlan()
    assert.ok(!requests.some(path => path.endsWith('/19019')))
    const waiting = page.waitForRequest(endpoint + remote)
    await search.fill(link + 'mop-classic/item=19364')
    await waiting
    assert.ok(await row(19364).isDisabled())
    await search.press('Enter')
    await checkPlan()
    await search.fill(link + 'classic/item=19019')
    await unavailable.waitFor()
    release()
    await search.fill(link + 'tbc/item=19395')
    await row(19395).filter({ hasText: 'No drop rate available' }).waitFor()
    assert.ok(await row(19395).isDisabled(), 'One pooled estimate cannot authorize several bosses')
    await search.fill(link + 'mop-classic/item=50818')
    await row(50818).filter({ hasText: 'No drop rate available' }).waitFor()
    assert.ok(await row(50818).isDisabled())
    await search.fill(link + 'item=19364')
    await row(19364).filter({ hasText: 'Rate check failed' }).waitFor()
    assert.ok(await row(19364).isDisabled())
    await capture(page, 'rate-failed')
    await click('Retry rate check')
    await page.locator('.choices button:enabled').filter({ hasText: '#19364' }).waitFor()
    await search.press('Enter')
    assert.equal(await page.inputValue('#rate'), '11.21')
    await page.click('#choose')
    await search.fill(link + 'item=19364')
    await row(19364).click()
    assert.equal(await page.inputValue('#rate'), '11.21')
    assert.equal(requests.filter(path => path === retry).length, 2, 'Reuse a verified rate after retry')
    assert.deepEqual(errors, [])
    console.log(browser.browserType().name(), 'unavailable items visible, blocked tap, click and Enter, retry and rate cache passed')
  } finally {
    release()
    await page.close()
  }
}
