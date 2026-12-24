import { upcoming, departments, changed } from './domain.mjs'
// Short labeled examples kept with the app so classification can run offline.
const examples = {
  Exams: [
    'Exam timetable for mid semester examination hall tickets',
    'Final exams schedule for theory papers and practical exam',
    'Quiz assessment marks and results announced',
    'Examinations seating plan and admit card for written test',
    'Revaluation supplementary exam invigilation and hall ticket clearance',
  ],
  Assignments: [
    'Assignment submission deadline extended submit homework',
    'Project report upload your work and submit by Friday',
    'Lab record assignment due on the portal',
    'Submit course work proposal assignment project with feedback',
    'Worksheet homework problem set and lab exercise submission',
  ],
  Events: [
    'Campus event workshop lecture seminar and conference',
    'Club annual festival hackathon robotics workshop registration',
    'Join the symposium for a guest talk',
    'Register for sports competition and cultural events',
    'Attend the conference talk or join a community meetup',
  ],
  Placements: [
    'Campus placement drive recruitment internship registration',
    'Company hiring career placements aptitude round and interviews',
    'Job application with resume for recruitment drive',
    'Placement interview and internship registration closes tomorrow',
    'Recruiters inviting candidates for career fair vacancies and jobs',
  ],
  General: [
    'Library opening hours update on campus',
    'General holiday administrative circular and announcement',
    'College fees payment and scholarship notice',
    'University transport buses hostel student services',
    'Administrative services housing cafeteria health centre hours',
  ],
}
const tokens = (text) => text.toLowerCase().match(/[a-z0-9]+/g) || []
const stopWords = new Set(
  tokens('and the with this that for your from our all their are will has have by'),
)
const vocab = new Set()
const model = Object.entries(examples).map(([name, docs]) => {
  const words = tokens(docs.join(' ')).filter((w) => w.length > 2 && !stopWords.has(w)),
    counts = new Map()
  for (const word of words) {
    vocab.add(word)
    counts.set(word, (counts.get(word) || 0) + 1)
  }
  return { name, counts, total: words.length }
})
export function predict(text) {
  const words = tokens(text).filter((w) => w.length > 2 && vocab.has(w))
  if (!words.length) return 'General'
  return model
    .map((m) => ({
      name: m.name,
      score: words.reduce(
        (s, w) => s + Math.log(((m.counts.get(w) || 0) + 1) / (m.total + vocab.size)),
        0,
      ),
    }))
    .sort((a, b) => b.score - a.score)[0].name
}
export function draft(text) {
  const lines = text
    .trim()
    .split(/\n+/)
    .map((t) => t.trim())
    .filter(Boolean)
  const heading =
    lines.find((t) => /^(subject|title)\s*[:-]/i.test(t)) ||
    lines.find((t) => !/^(circular|notice|date|ref)\b/i.test(t)) ||
    lines[0] ||
    ''
  const title = heading
    .replace(/^(subject|title)\s*[:-]\s*/i, '')
    .split(/[.!?]\s/)[0]
    .slice(0, 140)
  const sentences = (lines.length > 1 ? lines.filter((t) => t !== heading).join(' ') : text).split(
    /(?<=[.!?])\s+/,
  )
  const freq = new Map()
  for (const word of tokens(text)) if (word.length > 3) freq.set(word, (freq.get(word) || 0) + 1)
  const score = (t) =>
    tokens(t).reduce((n, w) => n + (freq.get(w) || 0), 0) / Math.sqrt(t.length || 1) +
    (/\b(submit|due|register|deadline|by|must|bring|held|extended)\b/i.test(t) ? 5 : 0)
  const summary = sentences
    .map((s, i) => ({ s, i, score: score(s) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .sort((a, b) => a.i - b.i)
    .map((r) => r.s)
    .join(' ')
    .trim()
    .slice(0, 480)
  const department =
    departments.find((d) => text.toLowerCase().includes(d.toLowerCase())) ||
    (/\bCSE\b/i.test(text) ? 'Computer Science' : 'All')
  const year =
    text.match(/\byear\s*[-:]?\s*([1-4])\b/i)?.[1] ||
    text.match(/\b([1-4])(?:st|nd|rd|th)?[ -]+year\b/i)?.[1] ||
    'All'
  return {
    title,
    summary,
    body: text,
    category: predict(title + ' ' + text),
    department,
    year,
    important: /\b(urgent|important|mandatory)\b/i.test(text),
  }
}

// Match titles across new document imports without making a silent replacement.
export function related(title, items) {
  const clean = (s) => [
    ...new Set(
      tokens(s).filter(
        (w) =>
          ![
            'a',
            'the',
            'for',
            'of',
            'on',
            'revised',
            'revision',
            're',
            'updated',
            'update',
            'urgent',
            'extended',
            'deadline',
            'notice',
          ].includes(w),
      ),
    ),
  ]
  const a = clean(title)
  if (a.length < 2) return
  const numbers = (words) => words.filter((w) => /^\d+$/.test(w)).join(' ')
  let best,
    threshold = 0.74
  for (const n of items) {
    const b = clean(n.title)
    if (numbers(a) !== numbers(b)) continue
    const similarity = (2 * a.filter((word) => b.includes(word)).length) / (a.length + b.length)
    if (similarity > threshold) {
      threshold = similarity
      best = n
    }
  }
  return best
}
export function answer(query, list, states) {
  const q = query.toLowerCase()
  const future = upcoming(list, states)
  const week = /week|seven days|7 days/.test(q)
  const revised = /revis|updated|change|extended|extension/.test(q)
  const deadlines = /\bdue\b|deadline|next|upcoming|tomorrow|today|when/.test(q) || week
  let pool = revised ? list.filter((n) => n.version > 1) : deadlines ? future : list
  if (week) pool = pool.filter((n) => new Date(n.due).getTime() < Date.now() + 7 * 86400000)
  if (/today|tomorrow/.test(q)) {
    const day = new Date()
    if (q.includes('tomorrow')) day.setDate(day.getDate() + 1)
    pool = pool.filter((n) => new Date(n.due).toDateString() === day.toDateString())
  }
  if (/important|priority/.test(q)) pool = pool.filter((n) => n.important)
  const stop = tokens(
    'what whats which when where about tell me show can find get and the are have has why how that any this with all upcoming next due today tomorrow deadline deadlines week change changed revised revisions updated notification notices updates from for important priority there new',
  )
  const terms = tokens(q)
    .filter((t) => t.length > 2 && !stop.includes(t))
    .map((w) => w.replace(/s$/, ''))
  if (terms.length) {
    const ranked = pool
      .map((n) => {
        const heading = (n.title + ' ' + n.category + ' ' + n.source).toLowerCase()
        const details = (n.summary + ' ' + n.body).toLowerCase()
        const score = terms.reduce(
          (s, w) => s + (heading.includes(w) ? 3 : details.includes(w) ? 1 : 0),
          0,
        )
        return { n, score }
      })
      .filter((r) => r.score)
      .sort((a, b) => b.score - a.score)
    if (ranked.length || (!deadlines && !revised)) pool = ranked.map((r) => r.n)
  }
  let message = 'Here’s what I found in your notices.'
  if (!pool.length)
    message = 'I couldn’t find a match in your notices. Try a course name, “deadlines” or “revisions”.'
  else if (revised)
    message =
      pool.length +
      ' notice' +
      (pool.length === 1 ? ' has' : 's have') +
      ' changed. Select one to compare versions.'
  else if (deadlines) {
    const next = pool.reduce((a, b) => (Date.parse(a.due) < Date.parse(b.due) ? a : b))
    const time = new Date(next.due).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })
    message =
      pool.length === 1
        ? next.title + ' is due ' + time + '.'
        : 'You have ' +
          pool.length +
          ' matching deadlines. ' +
          next.title +
          ' is first, on ' +
          time +
          '.'
  } else if (/^(where|how|what|which)\b/.test(q) && terms.length) {
    const sentences = (pool[0].summary + ' ' + pool[0].body).split(/(?<=[.!?])\s+/)
    const rank = (t) =>
      terms.filter((w) => t.toLowerCase().includes(w)).length +
      (/^where/.test(q) && /\b(room|hall|block|desk|lab|venue|portal|centre)\b/i.test(t) ? 4 : 0)
    message = sentences.sort((a, b) => rank(b) - rank(a))[0].slice(0, 300)
  }
  return { message, items: pool.slice(0, 5), revised }
}
export function latestChange(n) {
  const previous = n.history[0]
  if (!previous) return n.summary
  const changes = changed(previous, n)
  const format = (t) =>
    t
      ? new Date(t).toLocaleString('en-US', {
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        })
      : 'no deadline'
  if (previous.due !== n.due)
    return 'Deadline changed from ' + format(previous.due) + ' to ' + format(n.due) + '.'
  return 'Updated ' + changes.map((c) => c.label.toLowerCase()).join(', ') + '. ' + n.summary
}
