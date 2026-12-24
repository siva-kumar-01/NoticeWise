import { predict } from '../src/intelligence.mjs'
import { analyze } from '../src/analyze.mjs'
const examples = [
  ['Exams', 'Revise chapters four and five for the upcoming class test'],
  ['Exams', 'Hall tickets for end semester papers available online'],
  ['Exams', 'Check your practical assessment schedule'],
  ['Assignments', 'Reminder to finish the chemistry lab record'],
  ['Assignments', 'Submit your project synopsis in the portal'],
  ['Assignments', 'Week 9 problem set closes on Sunday'],
  ['Events', 'Photography club presents a guest talk'],
  ['Events', 'Intercollege robotics competition starts on Monday'],
  ['Events', 'Student innovation workshop in Hall 2'],
  ['Placements', 'Shortlist for the summer internship interviews'],
  ['Placements', 'Campus hiring drive for final year students'],
  ['Placements', 'Register for aptitude round at the career centre'],
  ['General', 'Revised shuttle buses from north gate'],
  ['General', 'Changes to library card renewal and hours'],
  ['General', 'Pay the hostel fees at the counter'],
]
console.log('Expected | Predicted | Short example')
let total = 0
for (const [key, text] of examples) {
  const predicted = predict(text)
  total += Number(predicted === key)
  console.log([key, predicted, text].join(' | '))
}
console.log('Correct categories:', total, '/', examples.length)
const checks = [
  ['Submit by tomorrow at 7 PM', 6, 19],
  ['Deadline is April 13, 2028 at 9 AM', 13, 9],
  ['Please register by April 10, 2028', 10, 23],
  ['Dated April 2, 2028. Submit by April 9, 2028 at 3 PM', 9, 15],
  ['Faculty meeting postponed', 0, 0],
]
let correct = 0
for (const [text, day, hour] of checks) {
  const result = analyze(text, new Date(2028, 3, 5, 12))
  const due = new Date(result.fields.due)
  const ok = day === 0 ? !result.fields.due : due.getDate() === day && due.getHours() === hour
  correct += Number(ok)
  console.log(ok ? 'Pass' : 'Miss', '|', text)
}
console.log('Day and hour checks:', correct, '/', checks.length)
