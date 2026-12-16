import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import { editions, estimate, imageUrl, itemKey, itemLink, pageSize, parseLink, versions, type Edition } from '../src/catalog'
import { createIndex } from '../src/search'
import { fromLink } from '../src/odds'

const load = (edition: Edition) => gunzipSync(readFileSync('src/data/' + edition + '.bin')).toString()

for (const edition of Object.keys(editions) as Edition[]) {
  test(edition + ' has complete, unique, searchable records with shareable item IDs', () => {
    const data = load(edition)
    const keys = new Set<string>()
    for (const row of data.split('\n')) {
      const [id, quality, group, icon, name] = row.split('\t')
      assert.match(id, /^[1-9]\d+$/)
      assert.match(quality, /^\d$/)
      assert.ok(group && name)
      assert.match(icon, /^[\w-]*$/)
      assert.ok(!keys.has(id))
      keys.add(id)
    }
    assert.equal(keys.size, versions[edition].total)
    const search = createIndex(data)
    const browse = { edition, term: '', group: '', page: 0 }
    const first = search(browse)
    assert.equal(first.total, keys.size)
    assert.equal(first.items.length, pageSize)
    assert.equal(search({ ...browse, page: Math.floor((keys.size - 1) / pageSize) }).items.length, keys.size % pageSize || pageSize)
    const thunder = search({ ...browse, term: '19019' }).items[0]
    assert.match(thunder.name, /^Thunderfury/)
    assert.equal(thunder.quality, 5)
    assert.equal(thunder.icon, 'inv_sword_39')
    const key = itemKey(thunder)
    assert.equal(fromLink('?item=' + encodeURIComponent(key) + '&rate=1&runs=2&weeks=10')?.item, key)
    if (edition !== 'titan') assert.deepEqual(parseLink(itemLink(thunder)), { edition, id: '19019' })
    else assert.equal(itemLink(thunder), '')
  })
}

test('Classic mount use is recorded as spell category 330, even for miscellaneous items', () => {
  const search = createIndex(load('classic'))
  for (const id of ['13335', '19872', '19902', '21176']) {
    assert.equal(search({ edition: 'classic', term: id, group: 'mount', page: 0 }).total, 1)
  }
})

test('retail search handles punctuation, type filters, links and repeated item names', () => {
  const search = createIndex(load('retail'))
  const find = (term: string, group = '') => search({ term, group, edition: 'retail', page: 0 })
  assert.equal(find('invincible’s reins', 'mount').items[0].id, '50818')
  assert.equal(find('alar ashes').items[0].id, '32458')
  assert.equal(find('Thunderfury', 'mount').total, 0)
  assert.equal(find('#19019').items[0].quality, 5)
  assert.equal(find('|cffa335ee|Hitem:19364:0:0|h[Ashkandi]|h|r').items[0].id, '19364')
  assert.equal(find('Eye of Midnight').items[0].id, '249920')
  assert.match(imageUrl(find('271889').items[0]), /^https:\/\/wow\.zamimg\.com\//)
  assert.match(imageUrl(find('280521').items[0]), /^https:\/\/wow\.zamimg\.com\//)
  assert.ok(find('Bindings of the Windseeker').total >= 2)
  assert.equal(find('no matching wow item name').total, 0)
  assert.deepEqual(parseLink('https://www.wowhead.com/classic/item=19364/ashkandi'), { edition: 'classic', id: '19364' })
  assert.equal(parseLink('https://unrelated.example/item=50818'), null)
})

test('only an explicit non-boundary tooltip estimate supplies a rate', () => {
  assert.equal(estimate('<div class="whtt-dropchance">Drop Chance: 11.21%</div>'), 11.21)
  assert.equal(estimate('Drop Chance: 0,77%'), 0.77)
  for (const text of ['15% chance on hit', 'Drop Chance: 0.00%', 'Drop Chance: 100%', 'Drop Chance: <0.1%', '']) {
    assert.equal(estimate(text), null)
  }
})
