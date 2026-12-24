import { createServer } from 'node:http'
import { mkdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { openStore } from './store.mjs'
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.pdf': 'application/pdf',
  '.wasm': 'application/wasm',
}
export function app(store, dir = path.resolve('dist')) {
  return createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'no-cache')
    function json(code, data) {
      res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' })
      res.end(JSON.stringify(data))
    }
    try {
      const host = req.headers.host || ''
      if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host))
        return json(403, { error: 'Local connections only.' })
      const url = new URL(req.url, 'http://localhost')
      if (url.pathname === '/api/notices') {
        if (req.method === 'GET') return json(200, store.list())
        if (req.method !== 'POST') return json(405, { error: 'Unsupported method.' })
        if (
          (req.headers.origin && req.headers.origin !== 'http://' + host) ||
          req.headers['content-type'] !== 'application/json'
        )
          return json(403, { error: 'Expected a local JSON request.' })
        const chunks = []
        let length = 0
        for await (const chunk of req) {
          length += chunk.length
          if (length > 100000) return json(413, { error: 'Document too large.' })
          chunks.push(chunk)
        }
        const data = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        return json(201, store.publish(data))
      }
      const file = path.resolve(
        dir,
        '.' + (url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)),
      )
      if (!file.startsWith(dir + path.sep) || !statSync(file, { throwIfNoEntry: false })?.isFile())
        return json(404, { error: 'Not found' })
      res.setHeader('content-type', types[path.extname(file)] || 'application/octet-stream')
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; worker-src 'self' blob:",
      )
      res.end(readFileSync(file))
    } catch (err) {
      if (err instanceof SyntaxError || err instanceof URIError)
        return json(400, { error: 'Malformed request.' })
      json(err.status || 500, { error: err.status ? err.message : 'Cannot process this request.' })
    }
  })
}
export function start(port) {
  const root = process.env.NOTICEWISE_DATA || 'data'
  mkdirSync(root, { recursive: true })
  const server = app(openStore(path.join(root, 'notices.sqlite')))
  server.listen(port, '127.0.0.1', () =>
    console.log('NoticeWise is running at http://127.0.0.1:' + port),
  )
  return server
}
