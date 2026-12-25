import { useState, useEffect, type FormEvent } from 'react'
import {
  University,
  Users,
  GraduationCap,
  ShieldCheck,
  BookOpen,
  CalendarClock,
  History,
} from 'lucide-react'
import { departments, years } from './domain.mjs'
import './access.css'

export interface Session {
  id: string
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
  return membership ? { 'X-NoticeWise-Membership': membership } : {}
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
  const loggedOut = !account && status === 'login'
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
                Ask your university administrator to enroll <strong>{account.email}</strong> as a student
                or faculty member.
              </p>
              <button className="btn primary" onClick={() => location.reload()}>
                Check access
              </button>
            </>
          ) : loggedOut ? (
            <>
              <div className="entryIcon">
                <BookOpen />
              </div>
              <h2>Welcome to NoticeWise</h2>
              <p>Sign in with the account registered by your university.</p>
              <a className="btn primary" href={signIn} target="_top">
                Sign in with ChatGPT
              </a>
              <div className="accessNote">
                <ShieldCheck />
                Your university assigns your student or faculty access.
              </div>
            </>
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
                    : status === 'expired'
                      ? 'Your session ended'
                      : 'Reconnect to NoticeWise'}
              </h2>
              <p>
                {status === 'loading'
                  ? 'Checking your university membership.'
                  : status === 'denied'
                    ? 'Contact your university administrator to review access.'
                    : status === 'expired'
                      ? 'Sign in again to open your workspace.'
                      : 'Please check your connection and try again.'}
              </p>
              {status === 'offline' && (
                <button className="btn primary" onClick={() => location.reload()}>
                  Retry
                </button>
              )}
              {status === 'expired' && (
                <a className="btn primary" href={signIn} target="_top">
                  Sign in with ChatGPT
                </a>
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
  const [name, setName] = useState('')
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
      const result = await api('universities', account, { name, email })
      if (initial) {
        location.reload()
        return
      }
      setName('')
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
      <label>
        University name
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          minLength={2}
          maxLength={100}
          required
          placeholder="Enter the official name"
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
