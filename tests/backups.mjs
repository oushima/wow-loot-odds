import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// New browser contexts have independent site storage. Hand the actual Chromium
// download to WebKit as well as importing it back into an empty Chromium profile.
export async function verifyBackups(browser, url, previous) {
  const name = browser.browserType().name()
  const errors = []
  const open = async width => {
    const page = await browser.newPage({
      timezoneId: 'Europe/Amsterdam', viewport: { width, height: 844 }, hasTouch: width < 800,
    })
    page.setDefaultTimeout(15000)
    page.on('pageerror', e => errors.push(e.message))
    page.on('console', m => { if (['error', 'warning'].includes(m.type())) errors.push(m.text()) })
    page.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()) })
    await page.clock.setFixedTime(new Date('2026-12-16T23:15:00Z'))
    await page.goto(url)
    return page
  }
  const button = (p, label) => p.getByRole('button', { name: label, exact: true })
  const click = (p, label) => button(p, label).click()
  const save = async (p, label) => {
    await click(p, 'Save plan')
    await p.fill('#plan-name', label)
    await click(p, 'Save')
    await p.locator('dialog[open]').waitFor({ state: 'hidden' })
  }
  const exportAll = async p => {
    const [download] = await Promise.all([p.waitForEvent('download'), click(p, 'Export all')])
    assert.equal(download.suggestedFilename(), 'wow-loot-odds-2026-12-17.json')
    return readFile(await download.path())
  }
  const load = async (p, buffer) => {
    const [chooser] = await Promise.all([p.waitForEvent('filechooser'), button(p, 'Import plans').tap()])
    await chooser.setFiles({ name: 'plans.json', mimeType: 'application/json', buffer })
  }

  let file
  const desktop = await open(1366)
  try {
    for (let i = 1; i <= 5; i++) {
      await desktop.fill('#characters', String(i))
      await save(desktop, 'Raid ' + i)
    }
    await desktop.goto(url + '?item=custom&rate=1.234567&characters=7&runs=2&weeks=10')
    await save(desktop, 'Personal rate')
    const readme = await readFile('README.md', 'utf8')
    const example = readme.match(/\[Farm all three Blackwing Lair bosses\]\(([^)]+)\)/)
    await desktop.goto(url + new URL(example[1]).search)
    await desktop.locator('.selected-sources').waitFor()
    await save(desktop, 'Tuesday raid')
    await click(desktop, 'My plans')
    await click(desktop, 'More plans')
    await button(desktop, 'Open Tuesday raid').waitFor()
    file = await exportAll(desktop)
    assert.equal(JSON.parse(file).plans.length, 7)
    assert.equal(JSON.parse(file).last, 'Tuesday raid')
    if (previous) assert.deepEqual(JSON.parse(file), JSON.parse(previous))
    // This is a throwaway test profile. Clear its site data and restore the
    // downloaded backup on the original device as well as a fresh profile.
    await desktop.evaluate(() => new Promise((resolve, reject) => {
      globalThis.localStorage.clear()
      const request = globalThis.indexedDB.deleteDatabase('wow-loot-odds')
      request.onsuccess = () => resolve()
      request.onerror = () => reject(request.error)
    }))
    await desktop.reload()
    await click(desktop, 'My plans')
    await desktop.getByText('No saved plans yet.').waitFor()
    const [chooser] = await Promise.all([desktop.waitForEvent('filechooser'), click(desktop, 'Import plans')])
    await chooser.setFiles({ name: 'recovery.json', mimeType: 'application/json', buffer: file })
    await desktop.getByText(/Imported 7 plans/).waitFor()
    assert.deepEqual(JSON.parse(await exportAll(desktop)), JSON.parse(file))
  } finally { await desktop.close() }

  const mobile = await open(390)
  try {
    await click(mobile, 'My plans')
    await mobile.getByText('No saved plans yet.').waitFor()
    assert.ok(await button(mobile, 'Export all').isDisabled())
    const backup = previous ?? file
    const broken = JSON.parse(backup)
    broken.plans[6].query += '&kill=bad'
    await load(mobile, Buffer.from(JSON.stringify(broken)))
    await mobile.getByRole('alert').filter({ hasText: 'No plans were imported' }).waitFor()
    assert.equal(await mobile.locator('.plan-row').count(), 0)
    await load(mobile, backup)
    await mobile.getByText(/Imported 7 plans/).waitFor()
    assert.deepEqual(JSON.parse(await exportAll(mobile)), JSON.parse(backup))
    await mobile.reload()
    await mobile.locator('.selected-sources').filter({ hasText: 'Flamegor' }).waitFor()
    assert.equal(await mobile.inputValue('#characters'), '2')
    assert.equal(await mobile.locator('.chance').innerText(), '95.30%')
    await click(mobile, 'My plans')
    await click(mobile, 'Open Personal rate')
    await mobile.locator('dialog[open]').waitFor({ state: 'hidden' })
    assert.equal(await mobile.inputValue('#rate'), '1.234567')
    assert.equal(await mobile.inputValue('#runs'), '2')
    await mobile.fill('#characters', '9')
    await click(mobile, 'Save plan')
    await click(mobile, 'Update plan')
    await mobile.locator('dialog[open]').waitFor({ state: 'hidden' })
    await click(mobile, 'My plans')
    await load(mobile, backup)
    await mobile.getByText(/Imported 1 plan\. Renamed 1 plan.*Skipped 6 duplicates/).waitFor()
    await load(mobile, backup)
    await mobile.getByText(/Skipped 7 duplicates/).waitFor()
    const merged = JSON.parse(await exportAll(mobile))
    assert.equal(merged.last, 'Personal rate')
    assert.equal(merged.plans.length, 8)
    await click(mobile, 'Open Personal rate (2)')
    await mobile.locator('dialog[open]').waitFor({ state: 'hidden' })
    assert.equal(await mobile.inputValue('#characters'), '7')
    await click(mobile, 'My plans')
    await click(mobile, 'Open Personal rate')
    await mobile.locator('dialog[open]').waitFor({ state: 'hidden' })
    assert.equal(await mobile.inputValue('#characters'), '9')
  } finally { await mobile.close() }
  assert.deepEqual(errors, [])
  console.log(name, '7-plan backup round trip, corrupt file, conflict and repeat import passed')
  return file
}
