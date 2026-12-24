import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { unzipSync } from 'fflate'
const root = mkdtempSync(join(tmpdir(), 'noticewise-release-'))
const folder = join(root, 'NoticeWise')
let store, server
try {
  const files = unzipSync(readFileSync('release/NoticeWise-1.0.0.zip'))
  for (const [key, data] of Object.entries(files)) {
    const file = resolve(root, key)
    assert.ok(file.startsWith(root + sep))
    if (key.endsWith('/')) continue
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, data)
  }
  const { app } = await import(pathToFileURL(join(folder, 'server/http.mjs')))
  const { openStore } = await import(pathToFileURL(join(folder, 'server/store.mjs')))
  store = openStore(join(folder, 'test.sqlite'))
  server = app(store, join(folder, 'dist')).listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port
  const first = await fetch(base)
  assert.ok(first.ok)
  assert.match(await first.text(), /<title>NoticeWise<\/title>/)
  const feed = await (await fetch(base + '/api/notices')).json()
  assert.ok(feed.length > 0)
  for (const file of Object.keys(files).filter(
    (f) => f.startsWith('NoticeWise/dist/') && !f.endsWith('/'),
  )) {
    const r = await fetch(base + file.slice('NoticeWise/dist'.length))
    assert.equal(r.status, 200)
    assert.equal((await r.arrayBuffer()).byteLength, files[file].length)
  }
  console.log(
    'Extracted release served index, API and all production assets from a temporary folder without node_modules.',
  )
} finally {
  server?.close()
  store?.close()
  rmSync(root, { recursive: true, force: true })
}
