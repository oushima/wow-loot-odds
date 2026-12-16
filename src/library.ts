import type { Query, SearchResult } from './catalog'

let worker: Worker | undefined
let serial = 0

export function requestPage(query: Query, deliver: (result?: SearchResult) => void) {
  worker ??= new Worker(new URL('./catalog.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = ({ data }) => {
    if (data.serial === serial) deliver(data.result)
  }
  worker.onerror = () => {
    worker?.terminate()
    worker = undefined
    deliver()
  }
  worker.postMessage({ ...query, serial: ++serial })
}
