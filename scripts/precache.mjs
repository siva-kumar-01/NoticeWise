import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
const template = readFileSync('scripts/worker.js', 'utf8')
const files = readdirSync('dist', { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name !== 'sw.js')
  .map((entry) => entry.parentPath.replaceAll('\\', '/').split('dist').pop() + '/' + entry.name)
  .sort()
const hash = createHash('sha256').update(template)
for (const file of files) hash.update(file).update(readFileSync('dist' + file))
const version = 'noticewise-' + hash.digest('hex').slice(0, 16)
writeFileSync(
  'dist/sw.js',
  'const version=' + JSON.stringify(version) + ',assets=' + JSON.stringify(files) + ';\n' + template,
)
console.log('Offline cache:', version, files.length, 'assets')
