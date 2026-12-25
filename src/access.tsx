import { useState, useEffect, type FormEvent } from 'react'
import { University, Users, GraduationCap, ShieldCheck, CalendarClock, History } from 'lucide-react'
import { departments, years } from './domain.mjs'
import './access.css'
import { AuthForm, authHeaders, CampusPicker, type Campus } from './auth'

export interface Session {
  id: string
  login?: string
  email: string
  name: string
  role: 'faculty' | 'student' | 'setup' | 'unassigned'
  university?: string
  universityId?: string
  membership?: string
  department?: string
  year?: string
  admin?: boolean
  operator?: boolean
}
export const signOut = '/signout-with-chatgpt?return_to=%2F'
const signIn = '/signin-with-chatgpt?return_to=%2F'
export function scope(membership?: string): Record<string, string> {
  return { ...authHeaders(), ...(membership ? { 'X-NoticeWise-Membership': membership } : {}) }
}
export async function api(path: string, account: Session, data?: unknown) {
  const response = await fetch('/api/' + path, {
    method: data ? 'POST' : 'GET',
    cache: 'no-store',
    headers: { ...scope(account.membership), 'Content-Type': 'application/json' },
    body: data ? JSON.stringify(data) : undefined,
  })
  if (response.status === 401 || response.status === 403)
    window.dispatchEvent(new Event('session-ended'))
  const result = await response.json()
  if (!response.ok) throw Error(result.error || 'Please try again.')
  return result
}
function Brand() {
  return (
    <div className="brand">
      <img src="/mark.svg" alt="" />
      <span>
        Notice<span>Wise</span>
      </span>
    </div>
  )
}

export function Welcome({ account, status }: { account?: Session; status: string }) {
  const loggedOut = !account && (status === 'login' || status === 'expired')
  return (
    <main className="welcome">
      <header>
        <Brand />
        <span className="safe">
          <ShieldCheck />
          University access
        </span>
      </header>
      <div className="welcomeContent">
        <section className="welcomeStory">
          <div>
            <h1>
              Campus notices.
              <br />
              <em>Clear deadlines.</em>
            </h1>
            <p>Stay on top of announcements, revisions and reminders from your university.</p>
          </div>
        </section>
        <section className="accessCard">
          {account?.role === 'setup' ? (
            <>
              <div className="entryIcon">
                <University />
              </div>
              <h2>Set up your university</h2>
              <p>Register your campus to start as its faculty administrator.</p>
              <Register account={account} />
            </>
          ) : account?.role === 'unassigned' ? (
            <>
              <div className="entryIcon">
                <GraduationCap />
              </div>
              <h2>Join your university</h2>
              <p>
                To register with your university email and a new user ID, sign out below and choose
                Register. If an administrator has already enrolled <strong>{account.email}</strong>,
                check access again.
              </p>
              <button className="btn primary" onClick={() => location.reload()}>
                Check access
              </button>
            </>
          ) : loggedOut ? (
            <AuthForm signIn={signIn} />
          ) : (
            <>
              <div className="entryIcon">
                <ShieldCheck />
              </div>
              <h2>
                {status === 'loading'
                  ? 'Checking access…'
                  : status === 'denied'
                    ? 'Account unavailable'
                    : 'Reconnect to NoticeWise'}
              </h2>
              <p>
                {status === 'loading'
                  ? 'Checking your university membership.'
                  : status === 'denied'
                    ? 'Contact your university administrator to review access.'
                    : 'Please check your connection and try again.'}
              </p>
              {status === 'offline' && (
                <button className="btn primary" onClick={() => location.reload()}>
                  Retry
                </button>
              )}
            </>
          )}
          {(account || status === 'denied') && (
            <a className="link" target="_top" href={signOut}>
              Sign out
            </a>
          )}
        </section>
      </div>
      <footer>
        <span>
          <Users />
          Targeted notices
        </span>
        <span>
          <History />
          Revision history
        </span>
        <span>
          <CalendarClock />
          Deadline reminders
        </span>
      </footer>
    </main>
  )
}
function Register({ account }: { account: Session }) {
  const initial = account.role === 'setup'
  const [campus, setCampus] = useState<Campus>()
  const [domain, setDomain] = useState('')
  const [seed, setSeed] = useState(0)
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setDone('')
    try {
      if (!campus) throw Error('Select a university from the list.')
      const result = await api('universities', account, { code: campus.code, domain, email })
      if (initial) {
        location.reload()
        return
      }
      setCampus(undefined)
      setDomain('')
      setSeed((s) => s + 1)
      setEmail('')
      setDone(result.name + ' is ready. Its administrator can now use managed sign-in.')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="form" onSubmit={submit}>
      <CampusPicker
        key={seed}
        value={campus}
        onChange={(u) => {
          setCampus(u)
          setDomain(u?.domain || '')
        }}
      />
      <label>
        University email domain
        <input
          required
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
          placeholder="university.ac.in"
        />
      </label>
      {initial ? (
        <div className="fine">University administrator · {account.email}</div>
      ) : (
        <label>
          University administrator email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {done && (
        <p role="status" className="intro">
          {done}
        </p>
      )}
      <button className="btn primary" disabled={busy}>
        {busy ? 'Registering…' : 'Register university'}
      </button>
    </form>
  )
}
export function AdminSettings({ account }: { account: Session }) {
  const [info, setInfo] = useState<{
    campus?: Campus
    login?: string
    waiting: Array<{ name: string; code: string }>
  }>()
  const [selected, setSelected] = useState<Campus>()
  const [domain, setDomain] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  async function load(data?: Record<string, unknown>) {
    setBusy(true)
    setError('')
    setSaved('')
    try {
      const value = await api('admin/settings', account, data)
      setInfo(value)
      if (data)
        setSaved(
          data.action === 'link'
            ? 'University connected.'
            : 'Saved. Use the Admin tab with your user ID and password.',
        )
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    void load()
  }, [])
  return (
    <section className="dialogBody form adminArea">
      <h3>{account.university}</h3>
      {info && !info.campus && account.operator && (
        <form
          className="form review"
          onSubmit={(e) => {
            e.preventDefault()
            if (selected) void load({ action: 'link', code: selected.code, domain })
          }}
        >
          <h3>Connect your university</h3>
          <p>Choose the matching AISHE record and confirm the email domain. This link is permanent.</p>
          <CampusPicker
            value={selected}
            onChange={(u) => {
              setSelected(u)
              setDomain(u?.domain || '')
            }}
          />
          <label>
            University email domain
            <input
              required
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              placeholder="university.ac.in"
            />
          </label>
          <button className="btn primary" disabled={!selected || busy}>
            Connect university
          </button>
        </form>
      )}
      {info?.campus && (
        <>
          <p className="muted">
            {info.campus.code} · @{info.campus.domain}
          </p>
          {account.login ? (
            <p>
              Signed in as {account.login}. To reset your admin credentials, sign out and use the managed
              sign-in link on the Admin tab.
            </p>
          ) : (
            <form
              className="form review"
              onSubmit={(e) => {
                e.preventDefault()
                const form = e.currentTarget
                const fields = Object.fromEntries(new FormData(form))
                if (fields.password !== fields.confirm) return setError('Passwords must match.')
                void load({ action: 'credentials', login: fields.login, password: fields.password })
                form.reset()
              }}
            >
              <h3>{info.login ? 'Change admin login' : 'Set up admin login'}</h3>
              <p>
                Choose credentials for the Admin tab. This signs out existing password sessions for this
                administrator.
              </p>
              <label>
                Admin user ID
                <input
                  name="login"
                  required
                  minLength={4}
                  maxLength={32}
                  autoComplete="username"
                  defaultValue={info.login || ''}
                />
              </label>
              <label>
                New admin password
                <input
                  name="password"
                  required
                  type="password"
                  minLength={12}
                  maxLength={128}
                  autoComplete="new-password"
                  placeholder="At least 12 characters"
                />
              </label>
              <label>
                Confirm admin password
                <input name="confirm" type="password" required autoComplete="new-password" />
              </label>
              <button className="btn primary" disabled={busy}>
                Save admin login
              </button>
            </form>
          )}
        </>
      )}
      {error && (
        <div role="alert" className="error">
          {error}
        </div>
      )}
      {saved && (
        <p role="status" className="intro">
          {saved}
        </p>
      )}
      {account.operator && (
        <>
          <h3>Appoint another university’s admin</h3>
          <p className="muted">
            Enter the appointed administrator’s ChatGPT email. They can use Admin → Sign in with ChatGPT
            to set their own user ID and password.
          </p>
          {info?.waiting?.length ? (
            <div className="intro">
              Universities without an admin:{' '}
              {info.waiting.map((x) => x.name + ' (' + x.code + ')').join(', ')}
            </div>
          ) : null}
          <Register account={account} />
        </>
      )}
    </section>
  )
}
interface Member {
  id: string
  firstName?: string
  lastName?: string
  email: string
  login?: string
  role: string
  admin: number
  active: number
  department: string
  year: string
  created?: number
}
function MemberForm({
  member,
  save,
  cancel,
  busy,
}: {
  member?: Member
  save: (data: Record<string, unknown>) => void
  cancel: () => void
  busy: boolean
}) {
  const [role, setRole] = useState(member?.role || 'student')
  return (
    <form
      className="form review"
      onSubmit={(e) => {
        e.preventDefault()
        save({
          ...Object.fromEntries(new FormData(e.currentTarget)),
          action: member ? 'update' : 'add',
          id: member?.id,
          role,
        })
      }}
    >
      <h3>{member ? 'Edit member' : 'Add managed account'}</h3>
      {!member && (
        <p>
          For a managed sign-in, add the member’s existing ChatGPT university address. For password
          login, use Register on the public page.
        </p>
      )}
      {member && (
        <div className="fieldGrid">
          <label>
            First name
            <input name="firstName" required maxLength={35} defaultValue={member.firstName || ''} />
          </label>
          <label>
            Last name
            <input name="lastName" required maxLength={35} defaultValue={member.lastName || ''} />
          </label>
        </div>
      )}
      {member?.login && (
        <label>
          User ID
          <input name="login" minLength={4} maxLength={32} required defaultValue={member.login} />
        </label>
      )}
      <label>
        Member email
        <input name="email" type="email" required defaultValue={member?.email || ''} />
      </label>
      <label>
        Role
        <select value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="student">Student</option>
          <option value="faculty">Faculty</option>
        </select>
      </label>
      {role === 'student' && (
        <div className="fieldGrid">
          <label>
            Department
            <select name="department" defaultValue={member?.department || departments[0]}>
              {departments.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </label>
          <label>
            Year
            <select name="year" defaultValue={member?.year || years[0]}>
              {years.map((y) => (
                <option key={y} value={y}>
                  Year {y}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {member && (
        <p>
          Saving signs out this member’s password sessions. Check any change to their role before saving.
        </p>
      )}
      <div className="actions">
        <button className="btn primary" disabled={busy}>
          {member ? 'Save changes' : 'Add member'}
        </button>
        <button type="button" className="link" onClick={cancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}

export function Members({ account }: { account: Session }) {
  const [rows, setRows] = useState<Member[]>([])
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('all')
  const [edit, setEdit] = useState<Member | 'add'>()
  const [confirm, setConfirm] = useState<{ member: Member; action: string }>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  function cancel() {
    setEdit(undefined)
    setConfirm(undefined)
    setError('')
    setMessage('')
  }
  async function refresh(data?: Record<string, unknown>) {
    setError('')
    setMessage('')
    setBusy(true)
    try {
      setRows(await api('faculty/members', account, data))
      cancel()
      if (data) {
        setMessage(data.action === 'delete' ? 'Member deleted.' : 'Member saved.')
        setQ('')
        setFilter('all')
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    void refresh()
  }, [])
  const show = rows.filter(
    (m) =>
      (filter === 'all' || (!m.admin && m.role === filter)) &&
      [m.email, m.login, m.firstName, m.lastName, m.department]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  )
  return (
    <div className="dialogBody form adminArea">
      <div className="row">
        <h3>{account.university}</h3>
        <button className="link" disabled={busy} onClick={() => refresh()}>
          Refresh
        </button>
      </div>
      {edit ? (
        <MemberForm
          member={edit === 'add' ? undefined : edit}
          cancel={cancel}
          save={refresh}
          busy={busy}
        />
      ) : confirm ? (
        <div className="review form">
          <h3>
            {confirm.action === 'delete'
              ? 'Delete member permanently?'
              : confirm.action === 'disable'
                ? 'Disable access?'
                : 'Restore access?'}
          </h3>
          <strong>{confirm.member.email}</strong>
          {confirm.action === 'delete' && (
            <p>
              This removes this member’s login and university membership. Published notices stay
              available until deleted separately.
            </p>
          )}
          <div className="actions">
            <button
              className={'btn ' + (confirm.action === 'delete' ? 'danger' : 'primary')}
              disabled={busy}
              onClick={() => refresh({ action: confirm.action, id: confirm.member.id })}
            >
              Confirm {confirm.action}
            </button>
            <button className="link" onClick={cancel}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="memberFilters">
            {['all', 'student', 'faculty'].map((k) => (
              <button key={k} aria-pressed={k === filter} onClick={() => setFilter(k)}>
                {k === 'student' ? 'Students' : k === 'faculty' ? 'Faculty' : 'All'} (
                {k === 'all' ? rows.length : rows.filter((m) => !m.admin && m.role === k).length})
              </button>
            ))}
          </div>
          <label>
            Search members
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Name, user ID, email or department"
            />
          </label>
          <div className="roster">
            {show.map((m) => (
              <div className="member" key={m.id}>
                <div className="row">
                  <strong>
                    {[m.firstName, m.lastName].filter(Boolean).join(' ') || m.login || m.email}
                  </strong>
                  <b className="memberRole">
                    {m.admin ? 'Admin' : m.role === 'student' ? 'Student' : 'Faculty'}
                    {!m.active ? ' · Disabled' : ''}
                  </b>
                </div>
                {(m.login || m.firstName) && <div>{m.email}</div>}
                <p className="fine">
                  {[
                    m.login && 'ID: ' + m.login,
                    m.department,
                    m.year && 'Year ' + m.year,
                    m.created && 'Joined ' + new Date(m.created).toLocaleDateString(),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {!m.admin && (
                  <div className="actions">
                    <button className="btn outline" onClick={() => setEdit(m)}>
                      Edit
                    </button>
                    <button
                      className="link"
                      onClick={() => setConfirm({ member: m, action: m.active ? 'disable' : 'enable' })}
                    >
                      {m.active ? 'Disable' : 'Enable'}
                    </button>
                    <button
                      className="link remove"
                      onClick={() => setConfirm({ member: m, action: 'delete' })}
                    >
                      Delete
                    </button>
                  </div>
                )}
              </div>
            ))}
            {!busy && !show.length && <p className="muted">No matching members.</p>}
          </div>
          <button className="btn outline" onClick={() => setEdit('add')}>
            Add managed account
          </button>
        </>
      )}
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {message && (
        <p className="intro" role="status">
          {message}
        </p>
      )}
    </div>
  )
}
