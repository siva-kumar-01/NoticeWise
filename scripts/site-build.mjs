import { build } from 'vite'
import { readFileSync, writeFileSync, mkdirSync, existsSync, cpSync, readdirSync } from 'node:fs'
import { extname, join, relative } from 'node:path'
import { precache } from './cache-assets.mjs'

const configured = existsSync('.openai/hosting.json')
const target = configured ? 'dist' : '.tmp/site-build'
const root = '.tmp/client'
await build({ mode: 'hosted', build: { outDir: root, emptyOutDir: true } })
precache(root)
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
  '.pdf': 'application/pdf',
}
const assets = {}
for (const file of readdirSync(root, { recursive: true, withFileTypes: true })) {
  if (!file.isFile()) continue
  const path = join(file.parentPath, file.name)
  const type = mime[extname(path)]
  if (!type) throw Error('Unsupported asset ' + file.name)
  assets['/' + relative(root, path).replaceAll('\\', '/')] = [
    type,
    readFileSync(path).toString('base64'),
  ]
}
const result = await build({
  configFile: false,
  publicDir: false,
  ssr: { noExternal: ['@noble/hashes', '@block65/webcrypto-web-push', 'uint8array-extras'] },
  build: { ssr: 'hosted/worker.mjs', write: false, minify: false },
})
const worker = result[0]?.output?.[0]?.code || result.output[0].code
if (!worker.includes('function handle(')) throw Error('Worker entry missing')
mkdirSync(target + '/server', { recursive: true })
writeFileSync(
  target + '/server/index.js',
  worker +
    '\nconst assets=' +
    JSON.stringify(assets) +
    ';\nexport default {fetch(request,env,ctx){return handle(request,env,assets,ctx)}}\n',
)
if (configured) {
  const config = JSON.parse(readFileSync('.openai/hosting.json', 'utf8'))
  if (!config.project_id || config.d1 !== 'DB' || config.static)
    throw Error('Expected a Sites Worker with D1')
  mkdirSync(target + '/.openai', { recursive: true })
  cpSync('.openai/hosting.json', target + '/.openai/hosting.json')
}
cpSync('drizzle', target + '/.openai/drizzle', { recursive: true })
console.log('Authenticated Worker built in', target)
