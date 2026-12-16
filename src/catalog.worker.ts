import retail from './data/retail.bin?url'
import classic from './data/classic.bin?url'
import tbc from './data/tbc.bin?url'
import mop from './data/mop.bin?url'
import titan from './data/titan.bin?url'
import retailLoot from './data/drops/retail.bin?url'
import classicLoot from './data/drops/classic.bin?url'
import tbcLoot from './data/drops/tbc.bin?url'
import mopLoot from './data/drops/mop.bin?url'
import { type Edition, type Query } from './catalog'
import { createIndex } from './search'

const urls = { retail, classic, tbc, mop, titan }
const loot = { retail: retailLoot, classic: classicLoot, tbc: tbcLoot, mop: mopLoot, titan: null }
let cache: { edition: Edition, index: Promise<ReturnType<typeof createIndex>>, request: AbortController } | undefined
let latest = 0

async function decompress(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal })
  if (!response.ok || !response.body) throw new Error('Catalog unavailable')
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).text()
}

async function load(edition: Edition, signal: AbortSignal) {
  const source = loot[edition]
  const [text, drops] = await Promise.all([
    decompress(urls[edition], signal),
    source ? decompress(source, signal) : '{}',
  ])
  signal.throwIfAborted()
  return createIndex(text, JSON.parse(drops))
}

self.onmessage = async ({ data }: MessageEvent<Query & { serial: number }>) => {
  latest = data.serial
  if (cache?.edition !== data.edition) {
    cache?.request.abort()
    const request = new AbortController()
    cache = { edition: data.edition, index: load(data.edition, request.signal), request }
  }
  try {
    const search = await cache.index
    if (data.serial === latest) self.postMessage({ serial: latest, result: search(data) })
  } catch {
    if (data.serial !== latest) return
    cache = undefined
    self.postMessage({ serial: latest, error: true })
  }
}
