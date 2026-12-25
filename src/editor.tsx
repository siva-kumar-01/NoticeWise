import { useState, useRef } from 'react'
import {
  ArrowRight,
  FileUp,
  Sparkles,
  PenLine,
  Send,
  ArrowLeft,
  Users,
  CheckCircle2,
} from 'lucide-react'
import {
  dateInput,
  full,
  blank,
  type Draft,
  type Notice,
  type Profile,
  initialProfile,
  hosted,
} from './model'
import { categories, departments, years, matches, audience, changed } from './domain.mjs'
import { scope } from './access'
import { readSource } from './import'
import { LeadSelect } from './ui'
import { related } from './intelligence.mjs'

function Fields({
  value,
  update,
  all = false,
}: {
  value: { department: string; year: string }
  update: (s: { department?: string; year?: string }) => void
  all?: boolean
}) {
  return (
    <div className="fieldGrid">
      <label>
        Department
        <select value={value.department} onChange={(e) => update({ department: e.target.value })}>
          {all && <option value="All">All departments</option>}
          {departments.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
      </label>
      <label>
        Year
        <select value={value.year} onChange={(e) => update({ year: e.target.value })}>
          {all && <option value="All">All years</option>}
          {years.map((y) => (
            <option key={y} value={y}>
              Year {y}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}
export function Settings({ profile, submit }: { profile: Profile; submit: (profile: Profile) => void }) {
  const [p, set] = useState(profile)
  const [error, setError] = useState('')
  async function notifications(enabled: boolean) {
    setError('')
    if (!enabled) return set({ ...p, system: false })
    if (!('Notification' in window))
      return setError(
        'This browser does not support system notifications. You can still export calendar reminders.',
      )
    const permission = await Notification.requestPermission()
    if (permission === 'granted') set({ ...p, system: true })
    else setError('Allow notifications in your browser settings to enable system alerts.')
  }
  return (
    <form
      className="dialogBody form"
      onSubmit={(e) => {
        e.preventDefault()
        if (p.name.trim()) submit({ ...p, name: p.name.trim() })
      }}
    >
      <h3>Student profile</h3>
      <label>
        Full name
        <input
          value={p.name}
          readOnly={hosted}
          onChange={(e) => set({ ...p, name: e.target.value })}
          maxLength={48}
          required
        />
      </label>
      {hosted ? (
        <strong>
          {p.department} · Year {p.year}
        </strong>
      ) : (
        <Fields value={p} update={(s) => set({ ...p, ...s })} />
      )}
      <p className="fine">
        {hosted
          ? 'Your department and year are assigned by your institution.'
          : 'Your department and year determine which notices you receive on this device.'}
      </p>
      <h3>Deadline reminders</h3>
      <label>
        Default reminder
        <LeadSelect lead={p.lead} onChange={(lead) => set({ ...p, lead })} />
      </label>
      <label className="check">
        <input type="checkbox" checked={p.system} onChange={(e) => notifications(e.target.checked)} />
        Show system notifications while the app is open
      </label>
      <p className="fine">
        The bell lists notices and reminders. Download a deadline to your calendar for reminders when
        NoticeWise is closed.
      </p>
      {error && <p className="error">{error}</p>}
      <div className="row">
        {!hosted && (
          <button type="button" className="link" onClick={() => set(initialProfile)}>
            Use sample profile
          </button>
        )}
        <button className="btn primary">Save settings</button>
      </div>
    </form>
  )
}
export function Editor({
  existing: original,
  admin = false,
  reminder = false,
  membership,
  profile,
  published,
  items,
  personal,
}: {
  admin?: boolean
  reminder?: boolean
  existing?: Notice
  membership?: string
  profile: Profile
  published: (n: Notice) => void
  items: Notice[]
  personal: boolean
}) {
  const [existing, setExisting] = useState(original)
  const [stage, setStage] = useState(original || reminder ? 'edit' : 'start')
  const general = admin ? 'both' : 'students'
  const empty: Draft = hosted
    ? { ...blank, source: profile.name, kind: reminder ? 'reminder' : 'notice', recipients: general }
    : blank
  const [form, setForm] = useState<Draft>(() =>
    existing && hosted && !personal
      ? {
          ...existing,
          source: profile.name,
          recipients:
            existing.recipients ||
            (existing.department !== 'All' || existing.year !== 'All' ? 'cohort' : 'students'),
        }
      : existing || empty,
  )
  const [source, setSource] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [dates, setDates] = useState<{ iso: string; assumed: boolean; text: string; rank: number }[]>([])
  const top = useRef<HTMLDivElement>(null)
  const candidate: Notice | undefined = existing || reminder ? undefined : related(form.title, items)
  function linkRevision(n: Notice) {
    setExisting(n)
    update({
      source: hosted ? profile.name : n.source,
      recipients: n.recipients,
      reminderLead: n.reminderLead,
      department: n.department,
      year: n.year,
      category: n.category,
      important: n.important,
      due: form.due || n.due,
    })
    move('edit')
  }
  const update = (data: Partial<Draft>) => setForm((v) => ({ ...v, ...data }))
  function move(next: string) {
    setStage(next)
    setMessage('')
    top.current?.closest('dialog')?.scrollTo(0, 0)
  }
  async function upload(file: File) {
    setBusy(true)
    setMessage('')
    try {
      const content = (await readSource(file)).trim()
      if (!content) throw Error('No text found. For a scanned document, paste the text instead.')
      setName(file.name)
      setSource(content)
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'Unable to read this document. Paste its text below.',
      )
    } finally {
      setBusy(false)
    }
  }
  async function draft() {
    if (!source.trim()) return setMessage('Upload a document or paste the notice text first.')
    setBusy(true)
    try {
      const { analyze } = await import('./analyze.mjs')
      const result = analyze(source.trim())
      const fields = result.fields
      const cohort =
        fields.category !== 'General' && (fields.department !== 'All' || fields.year !== 'All')
      setForm({
        ...empty,
        ...fields,
        ...(hosted && !personal
          ? {
              source: profile.name,
              recipients: cohort ? 'cohort' : general,
              ...(!cohort ? { department: 'All', year: 'All' } : {}),
            }
          : {}),
      })
      setDates(result.dates)
      move('edit')
    } catch {
      setMessage('Could not extract this notice. You can still write it manually.')
    } finally {
      setBusy(false)
    }
  }
  async function publish() {
    setBusy(true)
    setMessage('')
    if (personal) {
      const history = existing ? [...existing.history] : []
      if (existing) {
        const { history: _, ...prior } = existing
        if (!changed(prior, { ...form, attachment: '' }).length) {
          setMessage('Make a change before saving.')
          setBusy(false)
          return
        }
        history.unshift(prior)
      }
      published({
        ...form,
        id: existing?.id || crypto.randomUUID(),
        version: (existing?.version || 0) + 1,
        created: new Date().toISOString(),
        attachment: '',
        history,
        personal: true,
        source: 'Personal',
        year: 'All',
        department: 'All',
      })
      setBusy(false)
      return
    }
    try {
      const data = { ...form, id: existing?.id, version: existing?.version, history: undefined }
      const response = await fetch(hosted ? '/api/faculty/notices' : '/api/notices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...scope(membership) },
        body: JSON.stringify(data),
      })
      if (hosted && [401, 403].includes(response.status)) {
        window.dispatchEvent(new Event('session-ended'))
        return
      }
      const result = await response.json()
      if (!response.ok) {
        setMessage(result.error || 'Unable to publish.')
        return
      }
      published({ ...result, history: existing ? [existing, ...existing.history] : [] })
    } catch {
      setMessage('Cannot reach NoticeWise. Keep this window open and retry when connected.')
    } finally {
      setBusy(false)
    }
  }
  const error = message && (
    <p role="alert" className="error">
      {message}
    </p>
  )
  return (
    <div ref={top} className="dialogBody form">
      {stage === 'start' ? (
        <>
          <h3>
            {personal ? 'Turn a message into a personal deadline' : 'Start with an academic document'}
          </h3>
          <p className="muted">
            {personal
              ? 'Paste an email or import a document. Personal deadlines stay in this browser.'
              : 'Import text to suggest a title, summary, category, audience and deadline. The file stays on this device.'}
          </p>
          <label
            className="drop"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              if (e.dataTransfer.files[0]) upload(e.dataTransfer.files[0])
            }}
          >
            <FileUp />
            <strong>{name || 'Choose a file or drop it here'}</strong>
            <span>PDF, DOCX, TXT or Markdown · Up to 5 MB</span>
            <input
              type="file"
              disabled={busy}
              accept=".pdf,.docx,.txt,.md"
              onChange={(e) => {
                if (e.target.files?.[0]) upload(e.target.files[0])
                e.target.value = ''
              }}
            />
          </label>
          <div className="row">
            <strong>Document text</strong>
            <button
              className="link"
              onClick={() => {
                setSource(
                  'Subject: Data Structures Lab Report\nComputer Science Year 3 students must submit their lab report by Friday at 5 PM. Include the output of your sorting algorithms and a short analysis of their time complexity. Upload a single PDF to the lab portal.',
                )
                setName('')
                setMessage('')
              }}
            >
              Try sample
            </button>
          </div>
          <textarea
            rows={7}
            aria-label="Document text"
            value={source}
            placeholder="Or paste your notice here..."
            onChange={(e) => setSource(e.target.value)}
          />
          {source.length > 16000 && (
            <p className="error">Shorten the text to 16,000 characters before drafting.</p>
          )}
          {error}
          <div className="actions split">
            <button
              className="btn outline"
              disabled={busy}
              onClick={() => {
                setForm({ ...empty, body: source.slice(0, 16000) })
                move('edit')
              }}
            >
              <PenLine />
              Write manually
            </button>
            <button className="btn primary" disabled={busy || source.length > 16000} onClick={draft}>
              <Sparkles />
              {busy ? 'Reading…' : 'Generate draft'}
            </button>
          </div>
        </>
      ) : stage === 'edit' ? (
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault()
            if (
              !form.title.trim() ||
              (!personal && !reminder && [form.summary, form.body, form.source].some((x) => !x.trim()))
            )
              return setMessage('Complete the required fields.')
            if (
              hosted &&
              !personal &&
              form.recipients === 'cohort' &&
              form.department === 'All' &&
              form.year === 'All'
            )
              return setMessage('Choose a department or year for these students.')
            if (reminder) {
              if (form.reminderLead === -1) return setMessage('Set a reminder time.')
              update({
                summary: form.summary.trim() || form.title,
                body: form.summary.trim() || form.title,
              })
            }
            if (personal)
              update({
                source: 'Personal',
                summary: form.summary.trim() || form.title,
                body: form.body.trim() || form.summary.trim() || form.title,
                year: 'All',
                department: 'All',
              })
            move('review')
          }}
        >
          {candidate && (
            <div className="match">
              <strong>Possible revision</strong>
              <p>
                {candidate.title} · Version {candidate.version}
              </p>
              <p>Link this draft to keep its history and update the same deadline.</p>
              <button type="button" className="link" onClick={() => linkRevision(candidate)}>
                Link as revision <ArrowRight />
              </button>
            </div>
          )}
          {existing && !original && (
            <div className="match">
              <strong>Linked to {existing.title}</strong>
              <p>Review the original settings and the new text before saving.</p>
              <button type="button" className="link" onClick={() => setExisting(undefined)}>
                Unlink
              </button>
            </div>
          )}
          {source && (
            <div className="intro">
              <strong>
                <Sparkles size={17} /> Draft suggestions
              </strong>
              <br />
              Check the extracted details before {personal ? 'saving' : 'publishing'}.{' '}
              {dates.length > 1 ? 'Multiple dates found. Confirm the deadline below. ' : ''}
              {!dates[0]?.iso || !dates[0].rank
                ? 'No clear deadline found.'
                : dates[0]?.assumed
                  ? 'No time given. The suggestion uses 11:59 PM.'
                  : ''}
              {/\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/.test(source) &&
                ' Check the day and month in numeric dates.'}
            </div>
          )}
          <label>
            Notice title
            <input
              required
              maxLength={140}
              value={form.title}
              onChange={(e) => update({ title: e.target.value })}
            />
          </label>
          <label>
            {personal || reminder ? 'Notes (optional)' : 'Summary'}
            <textarea
              rows={3}
              required={!personal && !reminder}
              maxLength={480}
              value={form.summary}
              onChange={(e) => update({ summary: e.target.value })}
            />
          </label>
          {!reminder && (!personal || source || existing) && (
            <label>
              {personal ? 'Source text' : 'Full notice'}
              <textarea
                rows={5}
                required={!personal}
                maxLength={16000}
                value={form.body}
                onChange={(e) => update({ body: e.target.value })}
              />
            </label>
          )}
          <div className="fieldGrid">
            <label>
              Category
              <select
                value={form.category}
                onChange={(e) =>
                  update({
                    category: e.target.value,
                    ...(hosted && !personal && e.target.value === 'General'
                      ? { recipients: general, department: 'All', year: 'All' }
                      : {}),
                  })
                }
              >
                {categories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            {!personal && (
              <label>
                Published by
                <input
                  required
                  maxLength={80}
                  value={form.source}
                  readOnly={hosted}
                  onChange={(e) => update({ source: e.target.value })}
                />
              </label>
            )}
          </div>
          {hosted && !personal && (
            <div className="audienceBox form">
              <label>
                Send to
                <select
                  value={form.recipients}
                  onChange={(e) => {
                    const recipients = e.target.value as Draft['recipients']
                    update({
                      recipients,
                      ...(recipients === 'cohort' ? {} : { department: 'All', year: 'All' }),
                    })
                  }}
                >
                  {admin && <option value="both">Students and faculty</option>}
                  <option value="students">All students</option>
                  {admin && <option value="faculty">All faculty</option>}
                  <option value="cohort">Student department and year</option>
                </select>
              </label>
              {form.recipients === 'cohort' ? (
                <Fields all value={form} update={update} />
              ) : (
                <p className="fine">
                  {audience(form)} at your university will receive this{' '}
                  {reminder ? 'reminder' : 'notice'}.
                </p>
              )}
            </div>
          )}
          {!hosted && !personal && <Fields all value={form} update={update} />}
          <label>
            {personal || reminder ? 'Deadline' : 'Deadline (optional)'}
            <input
              type="datetime-local"
              required={personal || reminder}
              value={dateInput(form.due)}
              onChange={(e) =>
                update({ due: e.target.value ? new Date(e.target.value).toISOString() : '' })
              }
            />
          </label>
          {hosted && !personal && form.due && (
            <label>
              Default reminder
              <LeadSelect
                lead={form.reminderLead ?? (reminder ? 1440 : -2)}
                allowPreference={!reminder}
                onChange={(lead) => update({ reminderLead: lead === -2 ? undefined : lead })}
              />
            </label>
          )}
          {dates.length > 1 && (
            <div className="actions">
              {dates.slice(0, 6).map((d, i) => (
                <button
                  key={i}
                  type="button"
                  className="btn outline"
                  onClick={() => update({ due: d.iso })}
                >
                  {full(d.iso)}
                </button>
              ))}
            </div>
          )}
          <label className="check">
            <input
              type="checkbox"
              checked={form.important}
              onChange={(e) => update({ important: e.target.checked })}
            />
            Mark as important
          </label>
          {error}
          <div className="actions split">
            {!existing && !reminder && (
              <button type="button" className="btn outline" onClick={() => move('start')}>
                <ArrowLeft />
                Import
              </button>
            )}
            <button className="btn primary">
              {personal ? 'Review deadline' : reminder ? 'Review reminder' : 'Review notice'}
              <ArrowRight />
            </button>
          </div>
        </form>
      ) : (
        <>
          {personal ? (
            <p className="smallTitle">Personal · Only on this device</p>
          ) : (
            <>
              <p className="smallTitle">
                <Users />
                {audience(form)}
              </p>
              <div className="intro">
                {hosted
                  ? 'Only the selected audience at your university will receive this ' +
                    (reminder ? 'reminder.' : 'notice.')
                  : matches(form, profile)
                    ? profile.name + ' will see this notice.'
                    : 'This notice is outside ' + profile.name + '’s current audience.'}
              </div>
            </>
          )}
          <h2>{form.title}</h2>
          <p className="muted">
            {form.category} · {form.source}
            {form.important ? ' · Important' : ''}
          </p>
          {form.summary !== form.title && <p>{form.summary}</p>}
          {form.body !== form.summary && <div className="detailsText">{form.body}</div>}
          <strong>{form.due ? 'Due ' + full(form.due) : 'No deadline'}</strong>
          {form.due && Date.parse(form.due) <= Date.now() && (
            <p className="error">This date is in the past. No reminders will be sent.</p>
          )}
          {existing && (
            <p>
              Changed fields ·{' '}
              {changed(existing, form)
                .filter((c) => c.key !== 'attachment')
                .map((c) => c.label)
                .join(', ') || 'None'}
            </p>
          )}
          {error}
          <div className="actions split">
            <button className="btn outline" disabled={busy} onClick={() => move('edit')}>
              <ArrowLeft />
              Back to edit
            </button>
            <button className="btn primary" disabled={busy} onClick={publish}>
              {existing ? <CheckCircle2 /> : <Send />}
              {personal
                ? 'Save deadline'
                : busy
                  ? 'Publishing…'
                  : existing
                    ? 'Publish revision'
                    : reminder
                      ? 'Publish reminder'
                      : 'Publish notice'}
            </button>
          </div>
        </>
      )}
    </div>
  )
}
