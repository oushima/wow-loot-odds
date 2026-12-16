import assert from 'node:assert/strict'
import { PNG } from 'pngjs'

// Inspect the painted 2, 6 and 4 in the README plan. Equal outer boxes alone
// cannot detect the number moving left to make room for a chevron.
export async function verifyCountAlignment(page) {
  const panel = page.locator('.farm-counts')
  const crop = PNG.sync.read(await panel.screenshot({ animations: 'disabled', scale: 'css' }))
  const rows = await panel.evaluate(root => {
    const box = root.getBoundingClientRect()
    return [...root.querySelectorAll('#characters, .kill-count button, #weeks')].map(field => {
      const rect = field.getBoundingClientRect()
      const style = field.ownerDocument.defaultView.getComputedStyle(field)
      return { x: rect.x - box.x + rect.width / 2, y: rect.y - box.y + rect.height / 2, font: style.fontSize }
    })
  })
  assert.equal(rows.length, 3)
  const centers = rows.map(row => {
    const columns = []
    for (let x = Math.round(row.x) - 16; x <= Math.round(row.x) + 16; x++) {
      for (let y = Math.round(row.y) - 11; y <= Math.round(row.y) + 11; y++) {
        const offset = (y * crop.width + x) * 4
        if (crop.data[offset] > 170 && crop.data[offset + 1] > 170 && crop.data[offset + 2] > 170) {
          columns.push(x)
          break
        }
      }
    }
    assert.ok(columns.length > 0, 'No visible number in the count field')
    return (columns[0] + columns.at(-1)) / 2
  })
  console.log('Count centers in CSS pixels', centers)
  assert.ok(Math.max(...centers) - Math.min(...centers) <= 1, 'The weekly kill count is off center')
  assert.equal(new Set(rows.map(row => row.font)).size, 1)
}
