// Refresh only after the built site has passed the browser and HTML checks.
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile, rename, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const readme = await readFile('README.md', 'utf8')
const matches = readme.match(/reference\/calculator(?:-[a-f0-9]{12})?\.(?:webp|jpg)/g)
assert.equal(matches?.length, 1, 'Expected one calculator preview in README.md')
const previous = matches[0]
const capture = await readFile('output/playwright/readme.jpg')
assert.equal(capture.readUInt16BE(), 0xffd8, 'Expected a JPEG from the desktop check')
// Include the build in the URL so a cached GitHub preview cannot survive a UI change.
const digest = createHash('sha256').update(await readFile('docs/index.html')).digest('hex').slice(0, 12)
const next = 'reference/calculator-' + digest + '.jpg'
if (process.env.CI) {
  assert.equal(previous, next, 'Run npm run check locally and commit the refreshed README preview')
  assert.ok(existsSync(next), 'README preview missing')
} else if (previous !== next || !existsSync(next)) {
  const updated = readme.replace(previous, next)
  await writeFile(next, capture)
  await writeFile('README.md', updated)
  if (previous !== next && existsSync(previous)) {
    await rename(previous, 'output/playwright/' + previous.split('/').pop())
  }
  console.log('Updated README preview', next)
}
