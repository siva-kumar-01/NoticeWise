import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { analyze } from '../src/analyze.mjs'
import { parse } from 'chrono-node'
const historical = process.argv.includes('--historical')
const read = (name) => readFileSync('evaluation/' + name + '.json', 'utf8')
const { task, low, high } = JSON.parse(read('effort'))
const overlap = low.filter((x, i) => x[0] === high[i][0] && x[1] === high[i][1]).length
console.log('Codex effort runs, exact pair agreement', overlap, 'of', low.length)
assert.equal(low.length, 12)
assert.equal(high.length, 12)
const day = (date) =>
  date
    ? [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, '0'),
        String(date.getDate()).padStart(2, '0'),
      ].join('-')
    : null
for (const name of ['holdout', 'field']) {
  const raw = read(name),
    rows = JSON.parse(raw)
  assert.equal(rows.length, name === 'holdout' ? 25 : 10)
  const reference = new Date(name === 'holdout' ? 2028 : 2025, 0, 1, 9)
  let correct = 0,
    dates = 0,
    both = 0,
    naiveDates = 0,
    naiveCategories = 0
  const failures = []
  for (const [i, [category, expected, text]] of rows.entries()) {
    const { fields } = analyze(text, reference)
    const due = fields.due ? day(new Date(fields.due)) : null
    const first = day(parse(text, reference, { forwardDate: true })[0]?.start.date())
    if (category === fields.category) correct++
    if (due === expected) dates++
    if (expected === first) naiveDates++
    if (category === 'General') naiveCategories++
    if (category === fields.category && expected === due) both++
    else failures.push([i + 1, category, fields.category, expected, due])
  }
  console.log(name, createHash('sha256').update(raw).digest('hex').slice(0, 12), {
    n: rows.length,
    correct,
    dates,
    both,
    naiveCategories,
    naiveDates,
  })
  console.log(
    'Misses [row, expected category, predicted category, expected day, predicted day]',
    JSON.stringify(failures),
  )
  if (historical) {
    assert.deepEqual([correct, dates, both], name === 'field' ? [10, 9, 9] : [23, 24, 22])
  } else {
    assert.ok(dates === rows.length && correct >= (name === 'field' ? 10 : 23), name + ' regression')
  }
}
assert.equal(task.split(/\d+\. /).length > 12, true)
