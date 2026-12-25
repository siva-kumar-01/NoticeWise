import { useRef, useEffect, useState, type ReactNode } from 'react'
import {
  ArrowRight,
  Bookmark,
  Clock3,
  X,
  Paperclip,
  Building2,
  UserRound,
  Flag,
  History,
  CalendarDays,
  Check,
  CalendarPlus,
  Bell,
  PenLine,
  ChevronRight,
  ChevronDown,
  Inbox,
  ArrowUp,
  Sparkles,
  CheckCircle2,
} from 'lucide-react'
import {
  type Notice,
  type State,
  type States,
  type Profile,
  icons,
  relative,
  time,
  short,
  full,
  reminders,
  exportNotice,
} from './model'
import { answer, latestChange } from './intelligence.mjs'
import { audience, changed, dueAt, isDone } from './domain.mjs'

export function Modal({
  title,
  close,
  children,
  large = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  large?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      dialog.close()
      document.body.style.overflow = previous
    }
  }, [])
  return (
    <dialog
      className={large ? 'large' : ''}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
      aria-label={title}
    >
      <div>
        <header className="dialogHead">
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
export function Empty({
  label = 'No notices here',
  description = 'Try another filter or check back later.',
}) {
  return (
    <div className="empty">
      <Inbox size={32} />
      <h3>{label}</h3>
      <p>{description}</p>
    </div>
  )
}
export function Badges({ n }: { n: Notice }) {
  const Icon = icons[n.category]
  return (
    <div className="badges">
      {n.kind === 'reminder' && (
        <span className="badge revised">
          <Bell />
          Reminder
        </span>
      )}
      {n.incoming && <span className="badge important">From admin</span>}
      <span className={'badge ' + n.category}>
        <Icon />
        {n.category}
      </span>
      {n.important && (
        <span className="badge important">
          <Flag />
          Important
        </span>
      )}
      {n.version > 1 && (
        <span className="badge revised">
          <History />
          Revised
        </span>
      )}
    </div>
  )
}
export function NoticeCard({
  n,
  state = {},
  faculty,
  open,
  toggle,
}: {
  n: Notice
  state?: State
  faculty: boolean
  open: () => void
  toggle: () => void
}) {
  const unread = (!faculty || n.incoming) && (state.read || 0) < n.version
  return (
    <article className="card notice" onClick={open}>
      <div className="row">
        <Badges n={n} />
        <div className="rightMeta">
          {unread && <span className="unreadDot" aria-label="Unread" role="img" />}
          <span>{relative(n.created)}</span>
          {!faculty && (
            <button
              className={'icon save ' + (state.saved ? 'isSaved' : '')}
              title={state.saved ? 'Remove from saved' : 'Save notice'}
              aria-pressed={!!state.saved}
              aria-label={(state.saved ? 'Unsave ' : 'Save ') + n.title}
              onClick={(e) => {
                e.stopPropagation()
                toggle()
              }}
            >
              <Bookmark />
            </button>
          )}
        </div>
      </div>
      <h3>
        <button
          onClick={(e) => {
            e.stopPropagation()
            open()
          }}
        >
          {n.title}
        </button>
      </h3>
      <p className="summary">{n.summary}</p>
      <div className="noticeMeta">
        <span>
          {/^(Dr|Prof)/i.test(n.source) ? <UserRound /> : <Building2 />}
          {n.source}
        </span>
        {n.attachment && (
          <span>
            <Paperclip />1 attachment
          </span>
        )}
        {n.due && (
          <span className={state.done === n.due ? 'completed' : ''}>
            {state.done === n.due ? <Check /> : <CalendarDays />}
            {state.done === n.due ? 'Completed' : 'Due ' + short(n.due) + ', ' + time(n.due)}
          </span>
        )}
        {faculty && <span>{audience(n)}</span>}
      </div>
    </article>
  )
}
export function DeadlineItem({ n, open }: { n: Notice; open: () => void }) {
  const d = new Date(n.due)
  const relativeDay = Math.round(
    (new Date(d).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000,
  )
  return (
    <button
      className={'deadlineItem ' + (relativeDay <= 0 ? 'soon' : relativeDay <= 2 ? 'near' : 'later')}
      onClick={open}
    >
      <span className="tile">
        <span>{d.toLocaleDateString('en-US', { month: 'short' })}</span>
        <b>{d.getDate()}</b>
      </span>
      <span className="deadlineText">
        <strong>{n.title}</strong>
        <span className="when">
          <Clock3 />
          {relativeDay === 0 ? 'Today, ' : relativeDay === 1 ? 'Tomorrow, ' : ''}
          {time(n.due)}
        </span>
      </span>
      <ChevronRight className="endArrow" size={16} />
    </button>
  )
}
export function LeadSelect({
  lead,
  onChange,
  allowPreference = false,
}: {
  lead: number
  onChange: (v: number) => void
  allowPreference?: boolean
}) {
  return (
    <select value={lead} aria-label="Remind me" onChange={(e) => onChange(Number(e.target.value))}>
      {allowPreference && <option value={-2}>Use recipient’s preference</option>}
      {reminders.map(([v, t]) => (
        <option key={v} value={v}>
          {t}
        </option>
      ))}
    </select>
  )
}
function difference(key: string, v: unknown) {
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  if (!v) return 'None'
  return key === 'due' ? full(String(v)) : String(v)
}
export function Detail({
  n,
  faculty,
  profile,
  states,
  update,
  edit,
  remove,
  admin = false,
}: {
  admin?: boolean
  n: Notice
  faculty: boolean
  profile: Profile
  states: States
  update: (s: State) => void
  edit: () => void
  remove: () => void
}) {
  const [confirm, setConfirm] = useState(false)
  const state = states[n.id] || {}
  const done = isDone(n, states)
  const lead = n.reminderLead === -1 ? -1 : (state.lead ?? n.reminderLead ?? profile.lead)
  const past = dueAt(n) < Date.now()
  return (
    <div className="dialogBody detail">
      <div className="row">
        <Badges n={n} />
        {!faculty && (
          <button
            className={'icon ' + (state.saved ? 'isSaved' : '')}
            aria-label={state.saved ? 'Remove from saved' : 'Save notice'}
            title={state.saved ? 'Remove from saved' : 'Save notice'}
            onClick={() => update({ saved: !state.saved })}
          >
            <Bookmark />
          </button>
        )}
      </div>
      <h1>{n.title}</h1>
      <p className="muted">
        {n.source} · {full(n.created)}
      </p>
      <p className="muted">{n.personal ? 'Stored in this browser' : audience(n)}</p>
      {n.summary !== n.title && <div className="intro">{n.summary}</div>}
      {n.body !== n.summary && <div className="detailsText">{n.body}</div>}
      {n.attachment && (
        <a href="/mid-semester.pdf" className="btn outline" download={n.attachment}>
          <Paperclip />
          {n.attachment}
        </a>
      )}
      {n.due && (
        <div className="dueBox">
          <div className="smallTitle">
            <CalendarDays />
            {done && !faculty ? 'Completed' : past ? 'Past deadline' : 'Due'} · {full(n.due)}
          </div>
          {faculty && (
            <p className="fine">
              Reminder · {reminders.find(([v]) => v === n.reminderLead)?.[1] ?? 'Recipient’s preference'}
            </p>
          )}
          {!faculty && (
            <>
              {!done && !past && n.reminderLead !== -1 && (
                <label className="row">
                  <span>
                    <Bell size={16} />
                    Remind me
                  </span>
                  <LeadSelect lead={lead} onChange={(lead) => update({ lead, alerted: '' })} />
                </label>
              )}
              <div className="actions">
                <button className="btn primary" onClick={() => update({ done: done ? '' : n.due })}>
                  <CheckCircle2 />
                  {done ? 'Mark incomplete' : 'Mark complete'}
                </button>
                {!past && (
                  <button className="btn outline" onClick={() => exportNotice(n, lead)}>
                    <CalendarPlus />
                    Add to calendar
                  </button>
                )}
              </div>
              {!past && (
                <p className="fine">
                  Reminders run while NoticeWise is open. Import the calendar file for alerts outside the
                  app. Re-import after a date change.
                </p>
              )}
            </>
          )}
        </div>
      )}
      {n.history.length > 0 && (
        <div className="history">
          <h3>
            <History />
            Revision history
          </h3>
          {n.history.map((v, i) => {
            const next = i === 0 ? n : n.history[i - 1]
            return (
              <details key={v.version} open={i === 0}>
                <summary>
                  Version {next.version} · {full(next.created)}
                  <ChevronDown />
                </summary>
                {changed(v, next).map((change) => (
                  <div className="change" key={change.key}>
                    <strong>{change.label}</strong>
                    <del>{difference(change.key, change.before)}</del>
                    <ins>{difference(change.key, change.after)}</ins>
                  </div>
                ))}
              </details>
            )
          })}
          <p className="fine">Originally published {full(n.history[n.history.length - 1].created)}</p>
        </div>
      )}
      {faculty && n.canEdit !== false && (
        <button className="btn primary" onClick={edit}>
          <PenLine />
          {n.kind === 'reminder' ? 'Edit reminder' : 'Revise notice'}
        </button>
      )}
      {admin &&
        (confirm ? (
          <div className="review form">
            <strong>
              Delete this {n.kind === 'reminder' ? 'reminder' : 'notice'} and all its revisions for
              everyone?
            </strong>
            <div className="actions">
              <button className="btn danger" onClick={remove}>
                Confirm deletion
              </button>
              <button className="link" onClick={() => setConfirm(false)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button className="link remove" onClick={() => setConfirm(true)}>
            Delete {n.kind === 'reminder' ? 'reminder' : 'notice'}
          </button>
        ))}
      {n.personal &&
        (confirm ? (
          <div className="actions">
            <strong>Remove this deadline and its history?</strong>
            <button className="btn outline" onClick={() => setConfirm(false)}>
              Cancel
            </button>
            <button className="btn error" onClick={remove}>
              Confirm removal
            </button>
          </div>
        ) : (
          <div className="actions split">
            <button className="btn outline" onClick={edit}>
              <PenLine />
              Edit deadline
            </button>
            <button className="link" onClick={() => setConfirm(true)}>
              Remove deadline
            </button>
          </div>
        ))}
    </div>
  )
}
export function AskForm({ ask, initial = '' }: { ask: (q: string) => void; initial?: string }) {
  const [query, setQuery] = useState(initial)
  return (
    <form
      className="askForm"
      onSubmit={(e) => {
        e.preventDefault()
        if (query.trim()) ask(query.trim())
      }}
    >
      <input
        aria-label="Ask about your notices"
        placeholder="Ask a question..."
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        maxLength={160}
        required
      />
      <button className="icon" aria-label="Ask NoticeWise">
        <ArrowUp />
      </button>
    </form>
  )
}
export function Assistant({
  initial,
  list,
  states,
  open,
}: {
  initial: string
  list: Notice[]
  states: States
  open: (n: Notice) => void
}) {
  const [q, setQ] = useState(initial)
  const result = answer(q, list, states)
  return (
    <div className="dialogBody assistant">
      <AskForm ask={setQ} initial={q} />
      <div className="actions">
        {['What’s due this week?', 'What changed?', 'Important notices'].map((t) => (
          <button className="btn outline" key={t} onClick={() => setQ(t)}>
            {t}
          </button>
        ))}
      </div>
      {q && (
        <>
          <h3>{q}</h3>
          <p className="smallTitle">
            <Sparkles />
            {result.message}
          </p>
          {result.items.map((n: Notice) => (
            <button key={n.id} className="result" onClick={() => open(n)}>
              <strong>
                {n.title} <ArrowRight size={15} />
              </strong>
              <span>{result.revised ? latestChange(n) : n.summary}</span>
              {n.due && <b>Due {full(n.due)}</b>}
            </button>
          ))}
        </>
      )}
      <p className="fine">
        Answers use a local search of your notices. Open the source to confirm details.
      </p>
    </div>
  )
}
