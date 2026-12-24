import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { relative, join } from 'node:path'
export function precache(folder) {
  const template = readFileSync('scripts/worker.js', 'utf8')
  const files = readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name !== 'sw.js')
    .map((entry) => '/' + relative(folder, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
    .sort()
  const hash = createHash('sha256').update(template)
  for (const file of files) hash.update(file).update(readFileSync(folder + file))
  const version = 'noticewise-' + hash.digest('hex').slice(0, 16)
  writeFileSync(
    folder + '/sw.js',
    'const version=' + JSON.stringify(version) + ',assets=' + JSON.stringify(files) + ';\n' + template,
  )
  console.log('Offline cache:', version, files.length, 'assets')
}
