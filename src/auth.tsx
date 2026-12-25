import { useEffect, useState, useId, useRef, type FormEvent } from 'react'
import { Eye, EyeOff, GraduationCap, School, ChevronDown, Check, LockKeyhole } from 'lucide-react'
import { departments, years } from './domain.mjs'

let inMemory = ''
export const authHeaders = (): Record<string, string> =>
  inMemory ? { 'X-NoticeWise-Session': inMemory } : {}
async function post(path: string, data: unknown) {
  const response = await fetch('/api/auth/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    cache: 'no-store',
    redirect: 'error',
    body: JSON.stringify(data),
  })
  const value = await response.json()
  if (!response.ok) throw Error(value.error || 'Could not complete this request.')
  return value
}
export async function logout() {
  try {
    await post('logout', {})
    inMemory = ''
    location.replace('/')
  } catch {
    window.alert('Sign-out was interrupted. Reconnect and try again.')
  }
}

export type Campus = { code: string; name: string; state: string; domain: string }
function searchable(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '')
}
function abbreviate(name: string) {
  return name
    .replace(/Indian Institute of Technology/gi, 'IIT')
    .replace(/National Institute of Technology/gi, 'NIT')
    .replace(/Indian Institute of Management/gi, 'IIM')
    .replace(/Indian Institute of Information Technology/gi, 'IIIT')
    .replace(/All India Institute of Medical Sciences/gi, 'AIIMS')
    .replace(/Birla Institute of Technology & Sciences?/gi, 'BITS')
}
let cached: Campus[] | undefined
export function CampusPicker({ value, onChange }: { value?: Campus; onChange: (u?: Campus) => void }) {
  const [list, setList] = useState<Campus[]>(cached || [])
  const [error, setError] = useState(false)
  const [query, setQuery] = useState(value?.name || '')
  const [open, setOpen] = useState(false)
  const [index, setIndex] = useState(0)
  const input = useId(),
    box = useId()
  const container = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (cached) return
    fetch('/api/directory', { cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok) throw Error()
        cached = (await r.json()) as Campus[]
        setList(cached)
      })
      .catch(() => setError(true))
  }, [])
  const find = searchable(query)
  const matches =
    !find || value
      ? list
      : list.filter((c) =>
          [c.name, c.state, c.code, c.domain, abbreviate(c.name)].some((s) =>
            searchable(s).includes(find),
          ),
        )
  const choose = (u: Campus) => {
    onChange(u)
    setQuery(u.name)
    setOpen(false)
    setIndex(0)
  }
  useEffect(() => {
    if (open)
      container.current?.querySelector('[data-focus="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [index, open])
  return (
    <div
      className="campusPick"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
      }}
    >
      <label htmlFor={input}>University name</label>
      <div className="pickerField">
        <input
          id={input}
          autoComplete="off"
          role="combobox"
          aria-expanded={open}
          aria-controls={box}
          aria-autocomplete="list"
          aria-activedescendant={open && matches[index] ? box + index : undefined}
          placeholder="Search university, state or AISHE code"
          required
          value={query}
          onFocus={(e) => {
            e.target.select()
            setOpen(true)
          }}
          onClick={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value)
            onChange()
            setOpen(true)
            setIndex(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && open) {
              e.preventDefault()
              e.stopPropagation()
              setOpen(false)
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              setOpen(true)
              setIndex((i) =>
                Math.max(0, Math.min(matches.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1))),
              )
            }
            if (e.key === 'Enter' && open) {
              e.preventDefault()
              if (matches[index]) choose(matches[index])
            }
          }}
        />
        {value ? <Check /> : <ChevronDown />}
      </div>
      {value && (
        <div className="campusSelection">
          {value.name} · {value.code}
        </div>
      )}
      {open && (
        <div className="campusResults" role="listbox" id={box} ref={container}>
          {matches.map((u, i) => (
            <button
              type="button"
              role="option"
              key={u.code}
              id={box + i}
              tabIndex={-1}
              aria-selected={value?.code === u.code}
              data-focus={i === index}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(u)}
            >
              {u.name}
              <small>
                {u.state} · {u.code}
              </small>
            </button>
          ))}
          {!matches.length && (
            <div className="fine">
              {error
                ? 'Directory unavailable. Reload to retry.'
                : list.length
                  ? 'No results. Try another spelling or AISHE code.'
                  : 'Loading universities…'}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export function AuthForm({ signIn }: { signIn: string }) {
  const [register, setRegister] = useState(false)
  const [campus, setCampus] = useState<Campus>()
  const [role, setRole] = useState('student')
  const [login, setLogin] = useState(location.hash === '#super-admin' ? 'superadmin' : '')
  const [show, setShow] = useState(false)
  const [admin, setAdmin] = useState(false)
  const [owner, setOwner] = useState(location.hash === '#super-admin')
  const [setup, setSetup] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const student = role === 'student'
  function switchTo(signup: boolean, asAdmin = false, superAdmin = false) {
    if (signup === register && admin === asAdmin && owner === superAdmin) return
    setOwner(superAdmin)
    setSetup(false)
    setAdmin(asAdmin)
    setRegister(signup)
    setShow(false)
    setLogin(superAdmin ? 'superadmin' : '')
    setError('')
    setNote('')
    setCampus(undefined)
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    if (register && !campus) return setError('Choose a university from the search results.')
    const data = Object.fromEntries(new FormData(e.currentTarget))
    if (setup && data.newPassword !== data.confirm) return setError('New passwords must match.')
    delete data.confirm
    setBusy(true)
    try {
      const result = await post(
        owner ? 'super-login' : register ? 'register' : admin ? 'admin-login' : 'login',
        {
          ...data,
          code: campus?.code,
          role: register ? role : undefined,
        },
      )
      if (result.setupRequired) {
        setSetup(true)
        setShow(false)
        return
      }
      if (result.registered) {
        setRegister(false)
        setShow(false)
        setCampus(undefined)
        setNote('Registration complete. Enter your password to log in.')
        return
      }
      inMemory = result.token || ''
      window.dispatchEvent(new Event('signed-in'))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <div className="authTabs" aria-label="Account access">
        <button
          type="button"
          disabled={busy}
          aria-pressed={!register && !admin && !owner}
          onClick={() => switchTo(false)}
        >
          Log in
        </button>
        <button type="button" disabled={busy} aria-pressed={register} onClick={() => switchTo(true)}>
          Register
        </button>
        <button type="button" disabled={busy} aria-pressed={admin} onClick={() => switchTo(false, true)}>
          Admin
        </button>
        <button
          type="button"
          disabled={busy}
          aria-pressed={owner}
          onClick={() => switchTo(false, false, true)}
        >
          Super admin
        </button>
      </div>
      <div className="authTitle">
        <h2>
          {owner
            ? setup
              ? 'Set your password'
              : 'Super admin login'
            : register
              ? 'Create your account'
              : admin
                ? 'University admin login'
                : 'Welcome back'}
        </h2>
        <p role="status">
          {owner
            ? setup
              ? 'Choose a permanent password to finish setup. Your temporary password will expire.'
              : 'Manage administrator access across universities.'
            : register
              ? 'Choose your role at your university.'
              : admin
                ? 'Use the administrator credentials assigned to your university.'
                : note || 'Log in to your university dashboard.'}
        </p>
      </div>
      <form
        className="form credentials"
        key={owner ? 'owner' : register ? 'register' : admin ? 'admin' : 'login'}
        onSubmit={submit}
      >
        {register && (
          <>
            <div className="chooseRole" role="group" aria-label="Register as">
              <button type="button" aria-pressed={student} onClick={() => setRole('student')}>
                <GraduationCap />
                Student
              </button>
              <button type="button" aria-pressed={!student} onClick={() => setRole('faculty')}>
                <School />
                Faculty
              </button>
            </div>
            <div className="fieldGrid">
              <label>
                First name
                <input name="firstName" autoComplete="given-name" required maxLength={35} />
              </label>
              <label>
                Last name
                <input name="lastName" autoComplete="family-name" required maxLength={35} />
              </label>
            </div>
            <CampusPicker value={campus} onChange={setCampus} />
            <label>
              University email
              <input
                type="email"
                name="email"
                required
                autoComplete="email"
                maxLength={254}
                placeholder={
                  (student ? 'student' : 'faculty') + '@' + (campus?.domain || 'university.ac.in')
                }
              />
            </label>
            {student && (
              <div className="fieldGrid">
                <label>
                  Department
                  <select name="department" required defaultValue="">
                    <option value="" disabled>
                      Select
                    </option>
                    {departments.map((d: string) => (
                      <option key={d}>{d}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Year
                  <select name="year" required defaultValue="">
                    <option value="" disabled>
                      Select
                    </option>
                    {years.map((y: string) => (
                      <option key={y} value={y}>
                        Year {y}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
          </>
        )}
        <label>
          User ID
          <input
            name="login"
            autoCapitalize="none"
            spellCheck={false}
            autoComplete="username"
            required
            value={login}
            readOnly={setup}
            onChange={(e) => setLogin(e.target.value)}
            minLength={4}
            maxLength={32}
            placeholder={register ? 'Choose a unique user ID' : 'Enter your user ID'}
          />
        </label>
        <div className="pwField">
          <label>
            {setup ? 'Temporary password' : 'Password'}
            <input
              name="password"
              readOnly={setup}
              placeholder={register ? 'At least 12 characters' : 'Enter your password'}
              type={show ? 'text' : 'password'}
              required
              minLength={12}
              maxLength={128}
              autoComplete={register ? 'new-password' : 'current-password'}
            />
          </label>
          <button
            type="button"
            aria-label={show ? 'Hide password' : 'Show password'}
            onClick={() => setShow(!show)}
          >
            {show ? <EyeOff /> : <Eye />}
          </button>
        </div>
        {setup && (
          <>
            <label>
              New password
              <input
                autoComplete="new-password"
                name="newPassword"
                required
                minLength={12}
                maxLength={128}
                placeholder="At least 12 characters"
                type="password"
              />
            </label>
            <label>
              Confirm new password
              <input
                autoComplete="new-password"
                name="confirm"
                required
                minLength={12}
                maxLength={128}
                type="password"
              />
            </label>
          </>
        )}
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
        {register && (
          <div className="authHint">
            <LockKeyhole />
            Use a new password for NoticeWise. Your role and university are fixed when you register.
          </div>
        )}
        <button className="btn primary" type="submit" disabled={busy}>
          {busy
            ? 'Please wait…'
            : owner
              ? setup
                ? 'Save password and log in'
                : 'Log in as super admin'
              : register
                ? 'Register as ' + (student ? 'student' : 'faculty')
                : admin
                  ? 'Log in as admin'
                  : 'Log in'}
        </button>
      </form>
      {!register && !admin && !owner && (
        <div className="authFoot">
          New to NoticeWise?{' '}
          <button className="link" type="button" onClick={() => switchTo(true)}>
            Create account
          </button>
        </div>
      )}
      {!register && !admin && !owner && (
        <div className="legacy">
          <span>Existing students and faculty</span>
          <a className="link" href={signIn} target="_top">
            Sign in with ChatGPT
          </a>
        </div>
      )}
    </>
  )
}
