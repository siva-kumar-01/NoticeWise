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
async function api(path: string, account: Session, data?: unknown) {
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
      setDone(result.name + ' is registered. Its administrator can now sign in.')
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
        <div className="fine">Faculty administrator · {account.email}</div>
      ) : (
        <label>
          Faculty administrator email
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
interface Pending {
  id: string
  first_name: string
  last_name: string
  email: string
  login: string
  role: string
  department?: string
  year?: string
  activation_expires?: number
}
function Review({ account }: { account: Session }) {
  const [info, setInfo] = useState<{
    campus?: Campus
    pending: Pending[]
    approval?: { email: string; code: string; role: string }
    waiting: string[]
  }>()
  const [selected, setSelected] = useState<Campus>()
  const [domain, setDomain] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState('')
  async function load(data?: unknown) {
    setBusy(true)
    setError('')
    try {
      setInfo(await api('faculty/requests', account, data))
      setConfirm('')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    void load()
  }, [])
  const approval = info?.approval
  return (
    <section className="review form">
      <div className="row">
        <strong>Registration requests</strong>
        <button type="button" className="link" disabled={busy} onClick={() => void load()}>
          Refresh
        </button>
      </div>
      {info && !info.campus && account.operator && (
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault()
            if (!selected) return setError('Select your university from the list.')
            void load({ action: 'link', code: selected.code, domain })
          }}
        >
          <p>
            Connect {account.university} to its directory record to review applications. Confirm the
            university and email domain carefully. This link is permanent.
          </p>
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
          <button className="btn primary" disabled={busy || !selected}>
            Connect university
          </button>
        </form>
      )}
      {info && !info.campus && !account.operator && (
        <p>Ask the site administrator to connect your university to the directory.</p>
      )}
      {info?.campus && (
        <div className="fine">
          {info.campus.code} · @{info.campus.domain} · {info.pending.length} awaiting activation
        </div>
      )}
      {info?.waiting?.length ? (
        <p className="fine">
          Waiting for campus setup: {info.waiting.join(', ')}. Use Register another university below for
          additional campuses.
        </p>
      ) : null}
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {approval && (
        <div className="activation" role="status">
          <p>
            Send this single-use code only to <strong>{approval.email}</strong>. It expires in 24 hours
            and will only be shown once.
          </p>
          <strong className="code">{approval.code}</strong>
          <a
            className="link"
            href={
              'mailto:' +
              encodeURIComponent(approval.email) +
              '?subject=NoticeWise%20activation&body=' +
              encodeURIComponent(
                'Your NoticeWise ' +
                  approval.role +
                  ' activation code is ' +
                  approval.code +
                  '. Sign in at ' +
                  location.origin +
                  ' with your user ID and password, then enter the code within 24 hours. If you did not register, please contact your university administrator.',
              )
            }
          >
            Draft activation email
          </a>
        </div>
      )}
      {info && info.pending.length > 0 && (
        <div className="memberList">
          {info.pending.map((p) => (
            <div key={p.id} className="member">
              <strong>
                {p.first_name} {p.last_name} ·{' '}
                {p.role === 'student' ? p.department + ' · Year ' + p.year + ' · Student' : 'Faculty'}
              </strong>
              <p>
                {p.email} · {p.login}
              </p>
              {confirm === p.id ? (
                <>
                  <p>
                    Confirm identity and {p.role} status against university records before issuing a
                    code.
                  </p>
                  <div className="actions">
                    <button
                      className="btn primary"
                      disabled={busy}
                      onClick={() => load({ action: 'issue', id: p.id })}
                    >
                      Issue code
                    </button>
                    <button className="link" onClick={() => setConfirm('')}>
                      Cancel
                    </button>
                  </div>
                </>
              ) : confirm === 'reject' + p.id ? (
                <div className="actions">
                  <button
                    className="btn outline"
                    disabled={busy}
                    onClick={() => load({ action: 'reject', id: p.id })}
                  >
                    Confirm rejection
                  </button>
                  <button className="link" onClick={() => setConfirm('')}>
                    Cancel
                  </button>
                </div>
              ) : (
                <div className="actions">
                  <button className="btn outline" disabled={busy} onClick={() => setConfirm(p.id)}>
                    {(p.activation_expires || 0) > Date.now() ? 'Reissue code' : 'Review request'}
                  </button>
                  <button className="link" disabled={busy} onClick={() => setConfirm('reject' + p.id)}>
                    Reject
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
interface Member {
  id: string
  email: string
  role: string
  department: string
  year: string
  admin: number
  active: number
}
export function Members({ account }: { account: Session }) {
  const [members, setMembers] = useState<Member[]>([])
  const [role, setRole] = useState('student')
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [q, setQ] = useState('')
  const [department, setDepartment] = useState(departments[0])
  const [year, setYear] = useState(years[0])
  const [confirmed, setConfirmed] = useState('')
  async function update(data?: {
    action: string
    id?: string
    email?: string
    role?: string
    department?: string
    year?: string
  }) {
    setBusy(true)
    setError('')
    try {
      setMembers(await api('faculty/members', account, data))
      if (data?.action === 'add') {
        setEmail('')
        setQ('')
      }
      setConfirmed('')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    void update()
  }, [])
  return (
    <div className="dialogBody form">
      <h3>{account.university}</h3>
      <Review account={account} />
      <h3>Existing accounts</h3>
      <p className="muted">
        Add the email the member uses to sign in with ChatGPT. Each account can join one university with
        one role. No email is sent.
      </p>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          void update({ action: 'add', role, email, department, year })
        }}
      >
        <div className="fieldGrid">
          <label>
            Member email
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@university.edu"
            />
          </label>
          <label>
            Role
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="student">Student</option>
              <option value="faculty">Faculty</option>
            </select>
          </label>
        </div>
        {role === 'student' && (
          <div className="fieldGrid">
            <label>
              Department
              <select value={department} onChange={(e) => setDepartment(e.target.value)}>
                {departments.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </label>
            <label>
              Year
              <select value={year} onChange={(e) => setYear(e.target.value)}>
                {years.map((y) => (
                  <option key={y} value={y}>
                    Year {y}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        <button className="btn primary" disabled={busy}>
          Add member
        </button>
      </form>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <label>
        Members ({members.length})
        <input
          type="search"
          value={q}
          placeholder="Find a member by email"
          onChange={(e) => setQ(e.target.value)}
        />
      </label>
      <section className="memberList">
        {members
          .filter((m) => m.email.toLowerCase().includes(q.trim().toLowerCase()))
          .map((m) => (
            <div className="row member" key={m.id}>
              <div>
                <strong>{m.email}</strong>
                <p className="fine">
                  {m.admin
                    ? 'Faculty administrator'
                    : m.role === 'student'
                      ? m.department + ' · Year ' + m.year + ' · Student'
                      : 'Faculty'}
                  {!m.active ? ' · Disabled' : ''}
                </p>
              </div>
              {!m.admin &&
                (confirmed === m.id ? (
                  <div className="actions">
                    <button className="link" onClick={() => setConfirmed('')}>
                      Cancel
                    </button>
                    <button
                      className="btn outline"
                      disabled={busy}
                      onClick={() => update({ action: m.active ? 'disable' : 'enable', id: m.id })}
                    >
                      Confirm
                    </button>
                  </div>
                ) : (
                  <button className="btn outline" onClick={() => setConfirmed(m.id)}>
                    {m.active ? 'Disable' : 'Enable'}
                  </button>
                ))}
            </div>
          ))}
      </section>
      {account.operator && (
        <details className="universitySetup">
          <summary>Register another university</summary>
          <p className="muted">
            Use a separate administrator account. You will not have access to that university’s members
            or notices.
          </p>
          <Register account={account} />
        </details>
      )}
    </div>
  )
}
