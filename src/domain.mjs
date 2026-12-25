export const categories = ['Exams', 'Assignments', 'Events', 'Placements', 'General']
export const departments = ['Computer Science', 'Electronics', 'Mechanical', 'Civil', 'Business']
export const years = ['1', '2', '3', '4']
export function matches(n, profile) {
  return (
    (n.department === 'All' || n.department === profile.department) &&
    (n.year === 'All' || n.year === profile.year)
  )
}
export function audience(n) {
  if (n.recipients === 'both') return 'All students and faculty'
  if (n.recipients === 'faculty') return 'All faculty'
  if (n.recipients === 'students') return 'All students'
  return [
    n.department === 'All' ? 'All departments' : n.department,
    n.year === 'All' ? 'All years' : 'Year ' + n.year,
  ].join(' · ')
}
export function changed(before, after) {
  return Object.keys(labels)
    .filter((key) => before[key] !== after[key])
    .map((key) => ({ key, label: labels[key], before: before[key], after: after[key] }))
}
const labels = {
  recipients: 'Recipients',
  reminderLead: 'Reminder (minutes before deadline)',
  title: 'Title',
  category: 'Category',
  summary: 'Summary',
  body: 'Details',
  due: 'Deadline',
  department: 'Department',
  year: 'Year',
  important: 'Important',
  source: 'Publisher',
  attachment: 'Attachment',
}
export function dueAt(n) {
  return n.due ? Date.parse(n.due) : 0
}
export function isDone(n, status) {
  return Boolean(n.due && status[n.id]?.done === n.due)
}
export function upcoming(list, status, now = Date.now()) {
  return list.filter((n) => dueAt(n) > now && !isDone(n, status)).sort((a, b) => dueAt(a) - dueAt(b))
}
export function needsAlert(n, s, minutes, now) {
  const reminder = n.reminderLead === -1 ? -1 : (s?.lead ?? n.reminderLead ?? minutes)
  return (
    reminder >= 0 &&
    dueAt(n) > now &&
    dueAt(n) - now <= reminder * 60000 &&
    s?.done !== n.due &&
    s?.alerted !== n.due
  )
}
const stamp = (d) =>
  new Date(d)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '')
const escapeText = (t) =>
  t
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/[,;]/g, (c) => '\\' + c)
function fold(line) {
  let bytes = 0,
    result = ''
  for (const ch of line) {
    const size = new TextEncoder().encode(ch).length
    if (bytes + size > 75) {
      result += '\r\n '
      bytes = 1
    }
    bytes += size
    result += ch
  }
  return result
}
export function calendar(n, lead) {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//NoticeWise//Academic Deadlines//EN',
    'BEGIN:VEVENT',
    'UID:' + n.id + '@noticewise.local',
    'SEQUENCE:' + (n.version - 1),
    'DTSTAMP:' + stamp(n.created),
    'DTSTART:' + stamp(n.due),
    'DTEND:' + stamp(dueAt(n) + 15 * 60000),
    'SUMMARY:' + escapeText(n.title),
    'DESCRIPTION:' + escapeText(n.summary),
    ...(lead < 0
      ? []
      : [
          'BEGIN:VALARM',
          'ACTION:DISPLAY',
          'TRIGGER:-PT' + lead + 'M',
          'DESCRIPTION:' + escapeText(n.title),
          'END:VALARM',
        ]),
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]
    .map(fold)
    .join('\r\n')
}
