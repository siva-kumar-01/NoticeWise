import { useEffect, useRef, useState } from 'react'
import { api, Brand, type Session } from './access'
import type { Notice, States } from './model'
import { Mail } from 'lucide-react'

type Preference = { available: boolean; status: 'off' | 'pending' | 'on' }
type Change = { id: string; version: number; read?: boolean; done?: boolean }

export function useEmailReminders(account: Session | undefined, toast: (s: string) => void) {
  const [value, setValue] = useState<Preference>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const queue = useRef(Promise.resolve())
  useEffect(() => {
    if (!account || account.admin) return
    let current = true
    api('email', account)
      .then((result) => {
        if (current) setValue(result)
      })
      .catch(() => {
        if (current) setError('Could not load email preferences. Refresh to retry.')
      })
    return () => {
      current = false
    }
  }, [account])

  function sync(changes: Change[], initial = false) {
    if (!account || !changes.length || (!initial && (!value || value.status === 'off'))) return
    queue.current = queue.current
      .then(async () => {
        for (let i = 0; i < changes.length; i += 50)
          await api('email', account, { action: 'progress', changes: changes.slice(i, i + 50) })
      })
      .catch(() => toast('Email reminder status could not sync. Reopen the notice to retry.'))
  }
  async function change(action: 'start' | 'stop', inbox: Notice[], states: States) {
    if (!account || busy) return
    setBusy(true)
    setError('')
    try {
      const next = await api('email', account, { action })
      setValue(next)
      if (action === 'start') {
        const changes: Change[] = []
        for (const n of inbox) {
          if (n.personal) continue
          const read = (states[n.id]?.read ?? 0) >= n.version
          const done = !!n.due && states[n.id]?.done === n.due
          if (read || done)
            changes.push({
              id: n.id,
              version: n.version,
              read: read || undefined,
              done: done || undefined,
            })
        }
        sync(changes, true)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update reminders.')
    } finally {
      setBusy(false)
    }
  }
  return { value, busy, error, change, sync }
}

export function EmailReminders({
  email,
  reminders,
  inbox,
  states,
}: {
  email: string
  reminders: ReturnType<typeof useEmailReminders>
  inbox: Notice[]
  states: States
}) {
  const { value, busy, error, change } = reminders
  const active = value?.status === 'on'
  const pending = value?.status === 'pending'
  return (
    <section className="devicePush emailReminders">
      <h3>University email reminders</h3>
      <p>
        One email after 9 am IST on days 1, 3, 5, 7 and 10 after a notice or revision, only for unread
        notices or unfinished tasks.
      </p>
      <div role="status">
        {!value
          ? error
            ? ''
            : 'Checking email preferences…'
          : !value.available
            ? 'Email reminders are temporarily unavailable. Please try again later.'
            : pending
              ? 'Check ' +
                email +
                ' for the opt-in link. Allow about 10 minutes. It expires in 24 hours.'
              : active
                ? 'Reminders are on for ' + email + '.'
                : 'Send an opt-in link to ' + email + '. Signing in stays the same.'}
      </div>
      {value?.available && !active && (
        <p>
          Turning this on syncs read and completion status for university notices. Personal tasks stay on
          your device.
        </p>
      )}
      <div className="pushActions">
        {value?.available && !active && (
          <button className="btn outline" disabled={busy} onClick={() => change('start', inbox, states)}>
            <Mail aria-hidden="true" />
            {busy ? 'Updating…' : pending ? 'Resend opt-in link' : 'Enable email reminders'}
          </button>
        )}
        {(active || pending) && (
          <button className="link" disabled={busy} onClick={() => change('stop', inbox, states)}>
            {pending ? 'Cancel request' : 'Turn off email reminders'}
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
    </section>
  )
}

export function ReminderLink({ action, token }: { action: string; token: string }) {
  const [result, setResult] = useState('')
  const [busy, setBusy] = useState(false)
  const stop = action === 'stop'
  useEffect(() => {
    history.replaceState(null, '', '/')
  }, [])
  async function confirm() {
    setBusy(true)
    try {
      const response = await fetch('/api/reminders/link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, key: token }),
        cache: 'no-store',
      })
      const data = await response.json()
      setResult(
        response.ok
          ? stop
            ? 'You will no longer receive email reminders.'
            : 'Email reminders are now on.'
          : data.error,
      )
    } catch {
      setResult('Could not update reminders. Reopen your email link and try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="reminderLink">
      <Brand />
      <h1>University email reminders</h1>
      {result ? (
        <p role="status">{result}</p>
      ) : (
        <>
          <p>
            {stop
              ? 'Stop future reminder emails for this address?'
              : 'Get one email for unread notices or unfinished activities on days 1, 3, 5, 7 and 10 after publication or revision.'}
          </p>
          <button type="button" className="btn primary" disabled={busy} onClick={confirm}>
            {busy ? 'Updating…' : stop ? 'Stop email reminders' : 'Confirm email reminders'}
          </button>
        </>
      )}
      <a className="link" href="/">
        Open NoticeWise
      </a>
    </main>
  )
}
