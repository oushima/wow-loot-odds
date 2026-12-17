import assert from 'node:assert/strict'

// Sample farms for the overview and README. Use the same saved-plan format
// the calculator writes, with repeated items obtained on separate farms.
function farm(name, id, title, boss, rate, attempts, character) {
  return {
    name, query: 'item=' + id + '&rate=' + rate + '&runs=1&characters=1&weeks=4&source=boss',
    item: { id, name: title, edition: 'retail', icon: '', quality: 4, group: 'mount' },
    choices: [{ key: 'boss', boss, instance: name, modes: ['Normal'], rate }],
    obtained: { slot: 1, character, key: 'boss', boss, detail: name, at: Date.now(), alreadyLogged: false, attempts },
  }
}

function sample() {
  return [
    farm('Icecrown', '50818', 'Invincible’s Reins', 'The Lich King', 0.77, 12, 'Moonleaf'),
    farm('Tempest Keep', '32458', 'Ashes of Al’ar', 'Kael’thas Sunstrider', 1.7, 55, 'Stormvale'),
    farm('Ulduar', '45693', 'Mimiron’s Head', 'Yogg-Saron', 0.98, 237, 'Rimeleaf'),
    farm('Onyxia', '49636', 'Reins of the Onyxian Drake', 'Onyxia', 1.45, 51, 'Moonleaf'),
    farm('Sethekk Halls', '32768', 'Reins of the Raven Lord', 'Anzu', 1.61, 81, 'Rimeleaf'),
    farm('Second raid', '50818', 'Invincible’s Reins', 'The Lich King', 0.77, 67, 'Stormvale'),
    farm('Vault', '45693', 'Mimiron’s Head', 'Yogg-Saron', 0.98, 148, 'Moonleaf'),
    farm('Weekly raid', '32458', 'Ashes of Al’ar', 'Kael’thas Sunstrider', 1.7, 23, 'Rimeleaf'),
  ]
}

export async function verifyStats(browser, url, capture = async () => {}) {
  const name = browser.browserType().name()
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, hasTouch: true })
  context.setDefaultTimeout(15000)
  const errors = []
  context.on('page', tab => {
    tab.on('pageerror', e => errors.push(e.message))
    tab.on('console', m => { if (['error', 'warning'].includes(m.type())) errors.push(m.text()) })
    tab.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()) })
  })
  const p = await context.newPage()
  const other = await context.newPage()
  const tap = (page, label) => page.getByRole('button', { name: label, exact: true }).tap()
  const restore = async plans => {
    const buffer = Buffer.from(JSON.stringify({ format: 'wow-loot-odds', version: 1, last: null, plans }))
    await other.locator('input[type=file]').setInputFiles({ name: 'stats.json', mimeType: 'application/json', buffer })
    await other.getByText('Imported ' + plans.length + ' plans.').waitFor()
  }
  const numbers = async (items, attempts, average) => {
    await p.locator('.stat-totals dd').first().filter({ hasText: new RegExp('^' + items + '$') }).waitFor()
    assert.deepEqual(await p.locator('.stat-totals dd').allInnerTexts(), [String(items), attempts, average])
  }
  try {
    await p.goto(url)
    await tap(p, 'My plans')
    await tap(p, 'Farming stats')
    await numbers(0, '0', '—')
    await other.goto(url)
    await tap(other, 'My plans')
    await other.getByText('No saved plans yet.').waitFor()
    await restore(sample())
    await p.bringToFront()
    await numbers(8, '674', '84.25')
    assert.deepEqual(await p.locator('.stat-counts span').allInnerTexts(), ['5 lucky', '0 as expected', '3 unlucky'])
    assert.equal(await p.locator('.stat-drop.lucky strong').innerText(), 'Invincible’s Reins')
    assert.equal(await p.locator('.stat-drop.unlucky strong').innerText(), 'Mimiron’s Head')
    await p.locator('.stat-link img').evaluateAll(images => Promise.all(images.map(image => image.decode())))
    await p.mouse.move(0, 0)
    for (const [width, height] of [[1366, 768], [768, 1024], [390, 844], [320, 640]]) {
      await p.setViewportSize({ width, height })
      const overflow = await p.locator('.dialog-body, .farming-stats, .stat-link, .stat-counts, .stat-totals')
        .evaluateAll(rows => rows.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.className))
      assert.deepEqual(overflow, [])
      await capture(p, width)
    }
    await tap(p, 'View history for Ulduar')
    await p.locator('.luck-report').waitFor()
    assert.equal(await p.locator('.comparison dd').first().innerText(), '237')
    await tap(p, 'Back to farming stats')
    await numbers(8, '674', '84.25')

    // Go past two worker batches, including one unrated drop and a new winner.
    await other.bringToFront()
    const rows = Array.from({ length: 200 }, (_, i) =>
      farm('Test ' + i, '50818', 'Invincible’s Reins', 'The Lich King', 1, 100, 'Moonleaf'))
    rows.push(farm('Zero', '45693', 'Mimiron’s Head', 'Yogg-Saron', 0, 25, 'Pine'))
    rows.push(farm('ZZ last', '50818', 'Invincible’s Reins', 'The Lich King', 1, 1, 'Pine'))
    await restore(rows)
    await p.bringToFront()
    await numbers(210, '20,700', '98.57')
    assert.deepEqual(await p.locator('.stat-counts span').allInnerTexts(), ['6 lucky', '200 as expected', '3 unlucky'])
    assert.match(await p.locator('.stat-drop.lucky').innerText(), /ZZ last/)
    assert.match(await p.locator('.farming-stats').innerText(), /1 drop included in totals/)
    assert.deepEqual(errors, [])
    console.log(name, 'farming stats passed cross-tab imports, 210 plans, rankings, mixed rates and history navigation')
  } catch (reason) {
    console.error(name, errors, (await p.locator('body').innerText()).slice(-900))
    throw reason
  } finally { await context.close() }
}
