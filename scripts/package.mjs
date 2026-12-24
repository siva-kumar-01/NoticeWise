import { zipSync, strToU8 } from 'fflate'
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
const files = {}
for (const dir of ['dist', 'server']) {
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || entry.name === 'dev.mjs') continue
    const path = join(entry.parentPath, entry.name).replaceAll('\\', '/')
    files[path] = readFileSync(path)
  }
}
for (const path of ['src/domain.mjs', 'docs/ARTWORK.md']) files[path] = readFileSync(path)
files['package.json'] = strToU8(
  JSON.stringify(
    {
      name: 'noticewise',
      version: '1.0.0',
      private: true,
      type: 'module',
      engines: { node: '>=22.13.0' },
      scripts: { start: 'node server/start.mjs' },
    },
    null,
    2,
  ),
)
files['Start NoticeWise.cmd'] = strToU8(
  [
    '@echo off',
    'cd /d "%~dp0"',
    'where node >nul 2>nul',
    'if errorlevel 1 (',
    ' echo Install Node.js 22.13 or newer first.',
    ' pause',
    ' exit /b 1',
    ')',
    'set "PORT=4173"',
    'echo Open http://127.0.0.1:4173 in your browser. Keep this window open.',
    'node server/start.mjs',
    'pause',
    '',
  ].join('\r\n'),
)
files['START HERE.txt'] = strToU8(`NoticeWise 1.0 | Local PWA

Extract this folder to a writable location. Requires Node.js 22.13+.
Windows: double-click Start NoticeWise.cmd.
All platforms: from this folder run node server/start.mjs
Open http://127.0.0.1:4173. No npm install or API key is needed.
Keep the terminal open. Press Ctrl+C to stop.

Choose Switch to faculty > Create notice > Try sample > Generate draft.
Review the date and audience before publishing. Switch to student to read
the announcement. Use Settings to change department or year.
Use Deadlines > Add deadline to keep personal dates in this browser.
Install from the browser's install option where supported. Open online once
before testing offline reload. Reopen after reconnecting to sync changes.

This is a local demonstration. The role switch is for evaluation.
Anyone with local access can read or edit demo notices. Use fictional
data only. Server data is in data/notices.sqlite. Browser settings, read
marks, personal deadlines and offline copies are local to the browser.
Reminders run while the app is open. Use Add to calendar for external
alarms and re-import after a change. Check all draft suggestions manually.
`)
for (const pkg of [
  'react',
  'react-dom',
  'scheduler',
  'lucide-react',
  '@fontsource-variable/inter',
  '@fontsource-variable/plus-jakarta-sans',
  'pdfjs-dist',
  'fflate',
  'chrono-node',
]) {
  const folder = 'node_modules/' + pkg
  const license = readdirSync(folder).find((f) => /^license(\.txt)?$/i.test(f))
  if (!license) throw Error('Missing license for ' + pkg)
  files['licenses/' + pkg.replace('/', '-') + '.txt'] = readFileSync(join(folder, license))
}
const archive = zipSync({ NoticeWise: files }, { level: 6 })
mkdirSync('release', { recursive: true })
const name = 'NoticeWise-1.0.0.zip'
writeFileSync('release/' + name, archive)
writeFileSync(
  'release/' + name + '.sha256',
  createHash('sha256').update(archive).digest('hex') + '  ' + name + '\n',
)
console.log(name, archive.length, 'bytes')
