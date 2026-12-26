import { useEffect, useState, type FormEvent } from 'react'
import { KeyRound, LogOut, University, Plus, ShieldCheck, RefreshCw, Search, Trash2 } from 'lucide-react'
import { api, Brand, type Session } from './access'
import { CampusPicker, logout, type Campus } from './auth'
import { Modal } from './ui'

interface Row {
  id: string
  name: string
  code?: string
  domain?: string
  adminId?: string
  login?: string
  revision?: string
  active: number
}
type Action = 'save' | 'enable' | 'disable' | 'delete' | 'password' | 'domain'
type Task = { action: Action; row?: Row }

export function SuperAdmin({ account }: { account: Session }) {
  const [rows, setRows] = useState<Row[]>([])
  const [task, setTask] = useState<Task>()
  const [busy, setBusy] = useState(true)
  const [filter, setFilter] = useState('All')
  const [query, setQuery] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [campus, setCampus] = useState<Campus>()
  const [domain, setDomain] = useState('')
  const status = (u: Row) => (!u.login ? 'Needs admin' : u.active ? 'Active' : 'Disabled')
  const visible = rows.filter(
    (u) =>
      (filter === 'All' || filter === status(u)) &&
      [u.name, u.code, u.domain, u.login].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
  )
  async function refresh() {
    setBusy(true)
    setError('')
    try {
      setRows(await api('super/admins', account))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    void refresh()
  }, [])
  function open(action: Action, row?: Row) {
    setCampus(undefined)
    setDomain(action === 'domain' ? row?.domain || '' : '')
    setTask({ action, row })
    setMessage('')
    setError('')
  }
  const row = task?.row
  const action = task?.action
  const title =
    action === 'password'
      ? 'Change my login'
      : action === 'domain'
        ? 'Set email domain'
        : action === 'save'
          ? row?.login
            ? 'Edit admin'
            : 'Create admin'
          : action === 'delete'
            ? 'Delete admin'
            : action === 'enable'
              ? 'Enable admin'
              : 'Disable admin'
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy || !task) return
    const data = Object.fromEntries(new FormData(e.currentTarget))
    if ((data.newPassword ?? data.password) !== data.confirm) return setError('Passwords must match.')
    setBusy(true)
    setError('')
    try {
      if (action === 'password') {
        await api('super/password', account, {
          newLogin: data.newLogin,
          password: data.password,
          newPassword: data.newPassword,
        })
        await logout()
        return
      }
      if ((action === 'save' || action === 'domain') && !row?.code && !campus)
        throw Error('Choose a university from the directory.')
      await api('super/admins', account, {
        action,
        id: row?.id,
        adminId: row?.adminId,
        revision: row?.revision,
        login: data.login,
        password: data.password,
        code: row?.code || campus?.code,
        previousDomain: row?.domain,
        domain,
      })
      setTask(undefined)
      setMessage(
        (row?.name || campus?.name) +
          ' · ' +
          (action === 'domain'
            ? 'Registration domain updated.'
            : action === 'save'
              ? row?.login
                ? 'Admin login updated.'
                : 'Admin login created.'
              : action === 'delete'
                ? 'Admin login deleted.'
                : action === 'disable'
                  ? 'Admin disabled.'
                  : 'Admin enabled.'),
      )
      setFilter('All')
      setQuery('')
      await refresh()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="superPage">
      <header>
        <Brand />
        <div className="actions">
          <button className="link" onClick={() => open('password')}>
            <KeyRound />
            Change my login
          </button>
          <button className="btn outline" onClick={() => void logout()}>
            <LogOut />
            Sign out
          </button>
        </div>
      </header>
      <section className="superHero">
        <div className="row">
          <ShieldCheck />
          Super admin
        </div>
        <h1>University admins</h1>
        <p>Create and manage one administrator login per university.</p>
        <div className="actions">
          <button className="btn primary" disabled={busy} onClick={() => open('save')}>
            <Plus />
            Create admin
          </button>
          <button className="btn outline" disabled={busy} onClick={() => open('domain')}>
            Set email domain
          </button>
        </div>
      </section>
      <div className="superTools">
        <div className="memberFilters">
          {['All', 'Active', 'Needs admin', 'Disabled'].map((k) => (
            <button key={k} aria-pressed={k === filter} onClick={() => setFilter(k)}>
              {k} ({k === 'All' ? rows.length : rows.filter((u) => status(u) === k).length})
            </button>
          ))}
        </div>
        <div className="row">
          <label className="superSearch">
            <Search />
            <input
              type="search"
              aria-label="Search universities"
              placeholder="University, code or user ID"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <button
            className="icon"
            title="Refresh"
            aria-label="Refresh universities"
            disabled={busy}
            onClick={() => void refresh()}
          >
            <RefreshCw />
          </button>
        </div>
      </div>
      {message && (
        <p role="status" className="intro">
          {message}
        </p>
      )}
      {!task && error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <section className="card campusList" aria-label="University accounts">
        {!visible.length && (
          <div className="superEmpty">
            <University />
            <h2>
              {busy
                ? 'Loading universities…'
                : rows.length
                  ? 'No matching universities'
                  : 'No universities yet'}
            </h2>
            <p className="muted">
              {!busy &&
                (rows.length
                  ? 'Try another search or filter.'
                  : 'Choose Create admin to add your first university.')}
            </p>
          </div>
        )}
        {visible.map((u) => (
          <article key={u.id}>
            <div className="campusInfo">
              <University />
              <div>
                <h3>{u.name}</h3>
                <p>{u.code ? u.code + ' · @' + u.domain : 'Connect a directory entry during setup'}</p>
                {u.code && (
                  <button
                    type="button"
                    className="link"
                    disabled={busy}
                    onClick={() => open('domain', u)}
                  >
                    Edit email domain
                  </button>
                )}
              </div>
            </div>
            <div className="campusLogin">
              <span className={'stateTag ' + (u.login ? (u.active ? 'enabled' : 'paused') : '')}>
                {status(u)}
              </span>
              <strong>{u.login}</strong>
            </div>
            <div className="actions">
              <button className="btn outline" disabled={busy} onClick={() => open('save', u)}>
                {u.login ? 'Edit admin' : 'Set up admin'}
              </button>
              {u.login && (
                <>
                  <button
                    className="link"
                    disabled={busy}
                    onClick={() => open(u.active ? 'disable' : 'enable', u)}
                  >
                    {u.active ? 'Disable' : 'Enable'}
                  </button>
                  <button
                    className="icon superDelete"
                    disabled={busy}
                    title="Delete admin"
                    aria-label={'Delete admin for ' + u.name}
                    onClick={() => open('delete', u)}
                  >
                    <Trash2 />
                  </button>
                </>
              )}
            </div>
          </article>
        ))}
      </section>
      {task && (
        <Modal
          title={title}
          close={() => {
            if (!busy) {
              setTask(undefined)
              setError('')
            }
          }}
        >
          <form className="dialogBody form" onSubmit={submit}>
            {row && (
              <div>
                <h3>{row.name}</h3>
                <p className="muted">
                  {row.code && row.code + ' · @' + row.domain} {action !== 'save' && row.login}
                </p>
              </div>
            )}
            {(action === 'save' || action === 'domain') && (
              <>
                {!row?.code && (
                  <>
                    <p className="fine">
                      {row
                        ? 'Select the matching university. This connects its existing members and notices.'
                        : action === 'domain'
                          ? 'For an existing campus, choose Edit email domain in its row.'
                          : 'For an existing university, use Set up admin in its row.'}
                    </p>
                    <CampusPicker
                      value={campus}
                      onChange={(c) => {
                        setCampus(c)
                        setDomain(c?.domain || '')
                      }}
                    />
                  </>
                )}
                {(!row?.code || action === 'domain') && (
                  <label>
                    University email domain
                    <input
                      required
                      maxLength={253}
                      value={domain}
                      onChange={(e) => setDomain(e.target.value)}
                      placeholder="university.ac.in"
                    />
                  </label>
                )}
                {action === 'domain' && (
                  <p className="fine">
                    Confirm the official student and faculty email domain before saving. Changes apply to
                    future registrations. Existing accounts and notices stay with this university.
                  </p>
                )}
              </>
            )}
            {action === 'save' && (
              <>
                <label>
                  Admin user ID
                  <input
                    name="login"
                    autoComplete="off"
                    required
                    minLength={4}
                    maxLength={32}
                    defaultValue={row?.login || ''}
                    placeholder="Choose a unique user ID"
                  />
                </label>
                <label>
                  {row?.login ? 'New admin password' : 'Admin password'}
                  <input
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={128}
                    required={!row?.login}
                    placeholder={
                      row?.login ? 'Leave blank to keep the password' : 'At least 12 characters'
                    }
                  />
                </label>
                <label>
                  Confirm admin password
                  <input
                    name="confirm"
                    type="password"
                    autoComplete="new-password"
                    required={!row?.login}
                  />
                </label>
                <p className="fine">
                  {row?.login ? 'Saving signs this admin out on all devices. ' : ''}Existing passwords
                  cannot be displayed. Share new credentials privately.
                </p>
              </>
            )}
            {action === 'password' && (
              <>
                <label>
                  Current password
                  <input required name="password" type="password" autoComplete="current-password" />
                </label>
                <p className="fine">
                  Change your user ID, password or both. Leave a field blank to keep the current value.
                </p>
                <label>
                  New user ID
                  <input
                    name="newLogin"
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    minLength={4}
                    maxLength={32}
                    placeholder="4–32 characters"
                  />
                </label>
                <label>
                  New password
                  <input
                    name="newPassword"
                    type="password"
                    minLength={12}
                    maxLength={128}
                    placeholder="At least 12 characters"
                    autoComplete="new-password"
                  />
                </label>
                <label>
                  Confirm new password
                  <input name="confirm" type="password" autoComplete="new-password" />
                </label>
                <p>Save your credentials before continuing. Changes sign you out on all devices.</p>
              </>
            )}
            {action === 'delete' && (
              <p>
                This permanently removes this login and ends its sessions. The university, students,
                faculty and published notices will stay in place.
              </p>
            )}
            {action === 'disable' && (
              <p>End this administrator’s sessions and prevent sign-in until you enable access again?</p>
            )}
            {action === 'enable' && (
              <p>Restore sign-in using this administrator’s current user ID and password?</p>
            )}
            {error && (
              <div role="alert" className="error">
                {error}
              </div>
            )}
            <button className="btn primary" type="submit" disabled={busy}>
              {busy ? 'Saving…' : action === 'save' && row?.login ? 'Save changes' : title}
            </button>
          </form>
        </Modal>
      )}
    </main>
  )
}
