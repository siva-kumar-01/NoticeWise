import { useEffect, useRef, useState } from 'react'
import { CalendarClock, Check, CheckCircle2, FileText, RefreshCw, Users, X } from 'lucide-react'
import { Brand } from './access'
import { analyze } from './analyze.mjs'
import { related } from './intelligence.mjs'
import { matches, changed, isDone, needsAlert } from './domain.mjs'
import './tour.css'

const original =
  'Subject: Database lab assignment 4\nComputer Science students in Year 3 must upload the SQL report by 12 April 2030 at 5 PM. Include the query results in your submission.'
const update =
  'Subject: Revised database lab assignment 4\nThe submission deadline has been extended from 12 April 2030 to 15 April 2030 at 5 PM. Upload the updated report to the course portal.'
const clock = new Date(2030, 3, 9, 9)
const titles = [
  'From circular to draft',
  'Choose the right class',
  'A student finishes early',
  'A revised deadline',
  'One task, up to date',
]
const labels = ['Generate draft', 'Send in demo', 'Mark complete', 'Apply revision', 'Start again']
const date = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
const sample = analyze(original, clock).fields
const revision = analyze(update, clock).fields
const classes = ['Computer Science', 'Civil']
const recipients = [
  ['Maya', 'Computer Science', '3'],
  ['Ishan', 'Computer Science', '2'],
  ['Leena', 'Civil', '3'],
  ['Kabir', 'Civil', '2'],
]

export default function Tour() {
  const [step, setStep] = useState(0)
  const [department, setDepartment] = useState(sample.department)
  const [year, setYear] = useState(sample.year)
  const [lead, setLead] = useState(60)
  const focus = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    document.title = 'Interactive demo · NoticeWise'
  }, [])
  function navigate(n: number) {
    if (n === 0) {
      setDepartment(sample.department)
      setYear(sample.year)
      setLead(60)
    }
    setStep(n)
    requestAnimationFrame(() => {
      focus.current?.focus({ preventScroll: true })
      window.scrollTo(0, 0)
    })
  }
  const first = { ...sample, department, year, id: 'lab-4', version: 1 }
  const target = recipients.find(([, dept, yr]) => matches(first, { department: dept, year: yr }))!
  const candidate = related(revision.title, [first])
  const revised = { ...first, due: revision.due, body: revision.body, version: 2 }
  const progress = { done: first.due, lead }
  const states = { [first.id]: progress }
  const dueChange = changed(first, revised).find((c) => c.key === 'due')
  const alarm = Date.parse(revised.due) - lead * 60000
  const active = needsAlert(revised, progress, lead, alarm)
  return (
    <main className="tour">
      <header>
        <Brand />
        <a href="/">
          Exit demo <X size={17} aria-hidden="true" />
        </a>
      </header>
      <section className="tourBoard">
        <aside>
          <span className="tourKicker">Interactive demo</span>
          <h1>
            One notice.
            <br />
            One deadline.
          </h1>
          <p>Follow a lab assignment through a change of plan at fictional Riverbank University.</p>
          <ol>
            {titles.map((name, i) => (
              <li key={name} aria-current={i === step ? 'step' : undefined}>
                <span>{i < step ? <Check size={15} /> : i + 1}</span>
                {name}
              </li>
            ))}
          </ol>
        </aside>
        <section className="tourScene">
          <div className="tourTop">
            <span>Step {step + 1} of 5</span>
            <span>{step === 2 || step === 4 ? 'Student view' : 'Faculty view'}</span>
          </div>
          <div className="tourMeter">
            <span style={{ width: (step + 1) * 20 + '%' }} />
          </div>
          <h2 ref={focus} tabIndex={-1}>
            {titles[step]}
          </h2>
          {step === 0 && (
            <>
              <p>
                Start with the text of a circular. NoticeWise extracts the audience and due date on this
                device.
              </p>
              <section className="tourPaper">
                <strong>
                  <FileText size={18} /> Database lab · Circular 04
                </strong>
                <p>{original}</p>
              </section>
              <p>Try the local analysis, review the draft and decide who should receive it.</p>
            </>
          )}
          {step === 1 && (
            <>
              <p>
                The draft proposes a class. Change the department or year and see who receives the
                notice.
              </p>
              <div className="tourPaper">
                <strong>{first.title}</strong>
                <p>
                  {first.category} · Due {date(first.due)}
                </p>
              </div>
              <div className="tourSelect">
                <label>
                  Department
                  <select value={department} onChange={(e) => setDepartment(e.target.value)}>
                    {classes.map((d) => (
                      <option key={d}>{d}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Year
                  <select value={year} onChange={(e) => setYear(e.target.value)}>
                    {['2', '3'].map((y) => (
                      <option key={y}>{y}</option>
                    ))}
                  </select>
                </label>
              </div>
              <p className="tourResult" role="status">
                <Users size={18} /> {target[0]} receives this notice. The other three students are
                excluded.
              </p>
            </>
          )}
          {step === 2 && (
            <>
              <p>
                {target[0]} sees the assignment in the {department} Year {year} feed. The report is
                already submitted.
              </p>
              <div className="tourPaper">
                <strong>
                  <CalendarClock size={18} />
                  {first.title}
                </strong>
                <p>Due {date(first.due)}</p>
              </div>
              <p>Mark it complete to see how NoticeWise handles a later change.</p>
            </>
          )}
          {step === 3 && (
            <>
              <p>
                {target[0]} marked the first version complete. A new circular arrives with a different
                date.
              </p>
              <div className="tourPaper">
                <strong>
                  <RefreshCw size={18} /> {revision.title}
                </strong>
                <p>{update.split('\n')[1]}</p>
              </div>
              <p className="tourResult">
                <CheckCircle2 size={18} />
                {candidate
                  ? 'Matched to ' + candidate.title + '. Review before applying.'
                  : 'Review the revised circular.'}
              </p>
            </>
          )}
          {step === 4 && (
            <>
              <p>
                {target[0]} has one assignment. Its new date reopens the task and keeps the original in
                history.
              </p>
              <div className="tourPaper">
                <strong>{first.title}</strong>
                <p>
                  <s>{date(dueChange?.before)}</s>
                </p>
                <strong>Due {date(dueChange?.after)}</strong>
                <p>
                  Version 1 · {isDone(first, states) ? 'Completed' : 'Open'} &nbsp; / &nbsp; Version 2 ·{' '}
                  {isDone(revised, states) ? 'Completed' : 'Open'}
                </p>
              </div>
              <label>
                Remind me
                <select value={lead} onChange={(e) => setLead(Number(e.target.value))}>
                  <option value={15}>15 minutes before</option>
                  <option value={60}>1 hour before</option>
                  <option value={1440}>1 day before</option>
                </select>
              </label>
              <p className="tourResult" role="status">
                <CalendarClock size={18} />
                {active ? 'Reminder preview · ' + date(new Date(alarm).toISOString()) : 'Reminder off'}
              </p>
            </>
          )}
          <div className="tourEnd">
            {step > 0 && (
              <button type="button" className="btn outline" onClick={() => navigate(step - 1)}>
                Back
              </button>
            )}
            <button type="button" className="btn primary" onClick={() => navigate((step + 1) % 5)}>
              {labels[step]}
            </button>
          </div>
          <small>Fictional data only. Nothing is saved, sent or scheduled.</small>
        </section>
      </section>
    </main>
  )
}
