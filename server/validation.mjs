import { categories, departments, years } from '../src/domain.mjs'

export function invalid(message, status = 400) {
  throw Object.assign(new Error(message), { status })
}
export function validate(input) {
  const data = {}
  if (!input || typeof input !== 'object') invalid('A notice is required.')
  for (const [key, max] of Object.entries({ title: 140, summary: 480, body: 16000, source: 80 })) {
    if (typeof input[key] !== 'string' || !input[key].trim() || input[key].length > max)
      invalid('Check the ' + key + ' field (1–' + max + ' characters).')
    data[key] = input[key].trim()
  }
  for (const [key, opts] of Object.entries({
    department: ['All', ...departments],
    year: ['All', ...years],
    category: categories,
  })) {
    if (!opts.includes(input[key])) invalid('Invalid ' + key + '.')
    data[key] = input[key]
  }
  data.due = input.due
  if (
    data.due !== '' &&
    (typeof data.due !== 'string' ||
      !Number.isFinite(Date.parse(data.due)) ||
      new Date(data.due).toISOString() !== data.due)
  )
    invalid('Invalid deadline.')
  if (typeof input.important !== 'boolean') invalid('Check importance.')
  data.important = input.important
  return data
}
