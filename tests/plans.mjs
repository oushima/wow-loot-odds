import assert from 'node:assert/strict'

export async function verifyPlans(p, click, fits, html, width, url) {
  const closed = () => p.locator('dialog[open]').waitFor({ state: 'hidden' })
  const openPlans = async () => {
    await click('My plans')
    await p.locator('.plan-row').first().waitFor()
  }
  const save = async name => {
    await click('Save plan')
    await p.fill('#plan-name', name)
    await click('Save')
    await closed()
  }
  await click('Save plan')
  assert.equal(await p.inputValue('#plan-name'), 'Rejuvenating Gem')
  await html('save-plan')
  await p.fill('#plan-name', 'Tuesday raid')
  await click('Save')
  await closed()
  assert.equal(p.url(), url)
  await p.reload({ waitUntil: 'load' })
  await p.locator('.selected-sources').filter({ hasText: 'Flamegor' }).waitFor()
  assert.equal(await p.inputValue('#characters'), '2')
  assert.equal(await p.locator('.chance').innerText(), '95.30%')
  assert.equal(await p.locator('.selected-sources > div').count(), 3)
  if (width !== 390) {
    await openPlans()
    await fits()
    return
  }
  const shared = url + '?item=classic%3A19395&source=a-blackwing_lair-ebonroc-n&rate=7.5&runs=1&weeks=9&characters=3'
  await p.goto(shared)
  await p.locator('.origin').filter({ hasText: 'Ebonroc' }).waitFor()
  await p.goto(url)
  await p.locator('.selected-sources').filter({ hasText: 'Firemaw' }).waitFor()
  await p.goto(shared)
  await p.locator('.origin').filter({ hasText: 'Ebonroc' }).waitFor()
  await save('Solo route')
  await openPlans()
  await html('my-plans')
  await fits()
  assert.equal(await p.locator('.plan-row').count(), 2)
  await click('Open Tuesday raid')
  await closed()
  assert.equal(await p.inputValue('#characters'), '2')
  await p.fill('#characters', '4')
  await click('Save plan')
  await click('Update plan')
  await closed()
  await openPlans()
  await click('Rename Tuesday raid')
  await p.fill('#plan-name', ' solo ROUTE ')
  await click('Rename')
  await p.getByText('A plan already has that name.', { exact: false }).waitFor()
  await p.fill('#plan-name', 'Raid team')
  await click('Rename')
  await p.getByRole('button', { name: 'Open Raid team' }).waitFor()
  await p.reload()
  assert.equal(await p.inputValue('#characters'), '4')
  await openPlans()
  await click('Open Solo route')
  await closed()
  assert.match(await p.locator('.origin').innerText(), /Ebonroc/)
  assert.equal(await p.inputValue('#rate'), '7.5')
  assert.equal(await p.inputValue('#characters'), '3')
  await click('Share plan')
  const link = new URL(await p.inputValue('#share-url'))
  assert.equal(link.searchParams.get('source'), 'a-blackwing_lair-ebonroc-n')
  assert.doesNotMatch(link.toString(), /Solo|Raid team/)
  await click('Close dialog')
  await openPlans()
  await click('Delete Raid team')
  await click('Cancel')
  assert.equal(await p.locator('.plan-row').count(), 2)
  await click('Delete Raid team')
  await click('Delete')
  await p.getByText('Plan deleted.').waitFor()
  assert.equal(await p.locator('.plan-row').count(), 1)
  await click('Close dialog')
  await click('Reset')
  await p.locator('.chance').filter({ hasText: '78.69%' }).waitFor()
  await p.reload()
  assert.equal(await p.inputValue('#characters'), '5')
  await openPlans()
  assert.equal(await p.locator('.plan-row').count(), 1)
  await click('Open Solo route')
  await closed()
  await openPlans()
  await click('Delete Solo route')
  await click('Delete')
  await p.getByText('No saved plans yet.').waitFor()
  await p.reload()
  assert.equal(await p.inputValue('#characters'), '5')
}

export async function verifyPlanSafety(p, click, width, url) {
  if (width === 390) {
    await p.addInitScript(() => Object.defineProperty(window, 'indexedDB', {
      get() { throw new DOMException('Storage blocked', 'SecurityError') },
    }))
    await p.goto(url)
    await click('Save plan')
    await click('Save')
    await p.getByRole('alert').filter({ hasText: 'Check site storage settings' }).waitFor()
    await click('Cancel')
    await click('Share plan')
    assert.equal(new URL(await p.inputValue('#share-url')).searchParams.get('item'), '50818')
    return
  }

  await click('Close dialog')
  if (width === 320) {
    // The test context has an isolated database. Simulate an unreadable sixth
    // entry. The valid plan that follows it must still be reachable.
    await p.evaluate(() => new Promise((resolve, reject) => {
      const open = indexedDB.open('wow-loot-odds')
      open.onerror = () => reject(open.error)
      open.onsuccess = () => {
        const db = open.result
        const tx = db.transaction('plans', 'readwrite')
        const plans = tx.objectStore('plans')
        const first = plans.get('tuesday raid')
        first.onsuccess = () => {
          for (let i = 1; i <= 5; i++) plans.put({ ...first.result, name: 'Farm ' + i }, 'farm ' + i)
          plans.put({}, 'farm 6')
        }
        tx.oncomplete = () => { db.close(); resolve() }
        tx.onabort = () => reject(tx.error)
      }
    }))
    await click('My plans')
    await p.getByText(/Some entries could not be read/).waitFor()
    await click('More plans')
    await p.getByRole('button', { name: 'Open Tuesday raid' }).waitFor()
    assert.equal(await p.locator('.plan-row').count(), 1)
    await click('Previous plans')
    await p.getByRole('button', { name: 'Open Farm 1' }).waitFor()
    return
  }

  if (width === 768) {
    const other = await p.context().newPage()
    try {
      await other.goto(url)
      await other.fill('#characters', '5')
      await other.getByRole('button', { name: 'Save plan', exact: true }).click()
      await other.getByRole('button', { name: 'Update plan' }).click()
      await other.locator('dialog[open]').waitFor({ state: 'hidden' })
    } finally { await other.close() }
    await click('Save plan')
    await click('Update plan')
    await p.getByRole('alert').filter({ hasText: 'changed in another tab' }).waitFor()
    await click('Cancel')
    await click('My plans')
    await click('Rename Tuesday raid')
    await p.fill('#plan-name', 'Tuesday group')
    await click('Rename')
    await p.getByRole('button', { name: 'Open Tuesday group' }).waitFor()
    await click('Close dialog')
    await click('Save plan')
    assert.equal(await p.inputValue('#plan-name'), 'Rejuvenating Gem')
    await p.reload()
    assert.equal(await p.inputValue('#characters'), '5')
    return
  }

  // A shared rate can be calculated before its boss name arrives.
  const path = 'https://nether.wowhead.com/classic/tooltip/item/19019'
  const requested = p.waitForRequest(path)
  let release
  const hold = new Promise(resolve => { release = resolve })
  await p.route(path, async route => {
    await hold
    await route.fulfill({ json: { tooltip: 'Dropped by: Test boss<br>Location: Test raid' },
      headers: { 'access-control-allow-origin': '*' } })
  })
  await p.goto(url + '?item=classic:19019&source=tooltip&rate=2&runs=1&weeks=4')
  await requested
  const save = p.getByRole('button', { name: 'Save plan', exact: true })
  await save.waitFor()
  const pending = await save.isDisabled()
  release()
  assert.equal(pending, true, 'Wait for the shared source before allowing a save')
  await p.locator('.origin').filter({ hasText: 'Test boss' }).waitFor()
  await click('Save plan')
  await click('Save')
  await p.locator('dialog[open]').waitFor({ state: 'hidden' })
  await p.reload()
  await p.locator('.origin').filter({ hasText: 'Test boss' }).waitFor()
  assert.equal(await p.inputValue('#rate'), '2')
}
