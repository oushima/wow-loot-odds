import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// The first version of the checklist retained only its most recent week.
// Seed that actual v1 shape in a throwaway profile before the upgrade runs.
export async function verifyHistory(browser, url, previous) {
  const name = browser.browserType().name()
  const errors = []
  const fresh = async () => {
    const p = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, timezoneId: 'Europe/Amsterdam' })
    p.setDefaultTimeout(15000)
    p.on('console', m => { if (['error', 'warning'].includes(m.type())) errors.push(m.text()) })
    p.on('pageerror', e => errors.push(e.message))
    return p
  }
  const click = (p, label) => p.getByRole('button', { name: label, exact: true }).click()
  const closed = p => p.locator('dialog[open]').waitFor({ state: 'hidden' })
  const check = async (p, attempts, chance) => {
    await p.locator('.lifetime').waitFor()
    assert.deepEqual(await p.locator('.lifetime dd').allInnerTexts(), [String(attempts), chance])
  }
  let file
  const p = await fresh()
  try {
    await p.clock.install({ time: new Date('2026-11-11T08:00:00Z') })
    const seed = url + 'legacy-fixture.html'
    await p.route(seed, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Legacy storage</title>' }))
    await p.goto(seed)
    await p.evaluate(() => new Promise((resolve, reject) => {
      const open = globalThis.indexedDB.open('wow-loot-odds', 1)
      open.onupgradeneeded = () => {
        open.result.createObjectStore('plans')
        open.result.createObjectStore('preferences')
      }
      open.onerror = () => reject(open.error)
      open.onsuccess = () => {
        const db = open.result
        const tx = db.transaction(['plans', 'preferences'], 'readwrite')
        tx.objectStore('plans').add({
          name: 'Old farm', query: 'item=custom&rate=10&runs=2&characters=1&weeks=4',
          item: { id: 'custom', name: 'Custom item', edition: 'retail', group: '', quality: 1, icon: '' },
          choices: [], weekly: { region: 'eu', week: Date.UTC(2026, 10, 4, 4), names: { 1: 'Thorn' }, counts: { '1:manual': 2 } },
        }, 'old farm')
        tx.objectStore('preferences').put('old farm', 'last')
        tx.oncomplete = () => { db.close(); resolve() }
        tx.onabort = () => reject(tx.error)
      }
    }))
    await p.goto(url)
    await click(p, 'Kill history for Old farm')
    await check(p, 2, '19.00%')
    await click(p, 'Close dialog')
    await p.fill('#rate', '20')
    await click(p, 'Save plan')
    await click(p, 'Update plan')
    await closed(p)
    await p.locator('.weekly-shortcut button').click()
    await p.locator('.roster').waitFor()
    for (let week = 0; week < 7; week++) {
      if (week) await p.clock.fastForward(604800000)
      await p.locator('.weekly-tally strong').filter({ hasText: '0 / 2' }).waitFor()
      await p.getByRole('button', { name: /Add one kill of Custom run for Thorn/ }).tap()
      await p.locator('.weekly-tally strong').filter({ hasText: '1 / 2' }).waitFor()
    }
    await click(p, 'Kill history')
    await check(p, 9, '83.01%')
    assert.equal(await p.locator('.log-row').count(), 6)
    await click(p, 'Older weeks')
    await p.getByText('Page 2 of 2').waitFor()
    assert.equal(await p.locator('.log-row').count(), 2)
    assert.match(await p.locator('.through').innerText(), /3 attempts · 35.20%/)
    await p.locator('.log-row button').last().click()
    assert.match(await p.locator('.roll').innerText(), /2 × 10%/)
    await click(p, 'Back to My plans')
    await click(p, 'Rename Old farm')
    await p.fill('#plan-name', 'Moved')
    await click(p, 'Rename')
    await p.getByText('Plan renamed.').waitFor()
    const [download] = await Promise.all([p.waitForEvent('download'), click(p, 'Export all')])
    file = await readFile(await download.path())
    assert.equal(JSON.parse(file).plans[0].history.length, 8)
    await click(p, 'Delete Moved')
    await click(p, 'Delete')
    await p.getByText('No saved plans yet.').waitFor()
    const count = await p.evaluate(() => new Promise((resolve, reject) => {
      const open = globalThis.indexedDB.open('wow-loot-odds')
      open.onsuccess = () => {
        const db = open.result
        const records = db.transaction('history').objectStore('history').count()
        records.onsuccess = () => { db.close(); resolve(records.result) }
        records.onerror = () => reject(records.error)
      }
    }))
    assert.equal(count, 0)
  } finally { await p.close() }

  const other = await fresh()
  try {
    await other.goto(url)
    await click(other, 'My plans')
    await other.getByText('No saved plans yet.').waitFor()
    const input = other.locator('input[type=file]')
    const restore = () => input.setInputFiles({ name: 'history.json', mimeType: 'application/json', buffer: previous ?? file })
    await restore()
    await other.getByText(/Imported 1 plan/).waitFor()
    await restore()
    await other.getByText(/Skipped 1 duplicate/).waitFor()
    await other.reload()
    await click(other, 'Kill history for Moved')
    await check(other, 9, '83.01%')
    await click(other, 'Older weeks')
    await other.getByText('Page 2 of 2').waitFor()
    assert.match(await other.locator('.through').innerText(), /3 attempts · 35.20%/)
    assert.deepEqual(errors, [])
    console.log(name, 'kill history passed v1 upgrade, eight weeks, pagination, rename, delete, backup and repeat import')
  } finally { await other.close() }
  return file
}
