import { useState, useEffect, useRef } from 'react'
import { BellRing } from 'lucide-react'
import { api, type Session } from './access'

interface PushInfo {
  available: boolean
  active?: boolean
  publicKey?: number[]
}

export function DevicePush({ account }: { account: Session }) {
  const [info, setInfo] = useState<PushInfo>()
  const [busy, setBusy] = useState<'toggle' | 'test' | null>(null)
  const [delay, setDelay] = useState(false)
  const pending = useRef<string | null>(null)
  const [message, setMessage] = useState('')
  const [worker, setWorker] = useState<ServiceWorkerRegistration>()
  const supported =
    'Notification' in window &&
    'PushManager' in window &&
    'serviceWorker' in navigator &&
    window.isSecureContext
  useEffect(() => {
    if (!supported) return
    let current = true
    function received(event: MessageEvent) {
      if (
        event.data?.type === 'noticewise-test-received' &&
        pending.current &&
        event.data.testId === pending.current
      ) {
        pending.current = null
        setMessage('Test received by this browser. Check your device notifications.')
      }
    }
    navigator.serviceWorker.addEventListener('message', received)
    Promise.all([api('push', account), navigator.serviceWorker.ready])
      .then(async ([data, reg]) => {
        const sub = await reg.pushManager.getSubscription()
        if (!current) return
        setWorker(reg)
        setInfo({ ...data, active: data.active && !!sub && Notification.permission === 'granted' })
      })
      .catch(() => {
        if (current) setMessage('Device alerts are unavailable. Reopen this panel to retry.')
      })
    return () => {
      current = false
      navigator.serviceWorker.removeEventListener('message', received)
    }
  }, [account, supported])
  async function toggle() {
    if (!worker || !info?.publicKey || busy) return
    pending.current = null
    setBusy('toggle')
    setMessage('')
    try {
      if (info.active) {
        await api('push', account, { action: 'remove' })
        setInfo({ ...info, active: false })
        setMessage('Background alerts off for this session.')
        return
      }
      if ((await Notification.requestPermission()) !== 'granted') {
        setMessage('Allow notifications in browser settings to enable background alerts.')
        return
      }
      const sub = await worker.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: new Uint8Array(info.publicKey),
      })
      await api('push', account, { ...sub.toJSON(), action: 'subscribe' })
      setInfo({ ...info, active: true })
      setMessage('Background alerts enabled on this device.')
    } catch {
      setMessage('Could not change background alerts. Check the connection and browser permissions.')
    } finally {
      setBusy(null)
    }
  }
  async function sendTest() {
    if (!info?.active || busy || !worker) return
    const testId = crypto.randomUUID()
    pending.current = testId
    setBusy('test')
    setMessage('')
    try {
      if (Notification.permission !== 'granted' || !(await worker.pushManager.getSubscription())) {
        await api('push', account, { action: 'remove' })
        setInfo({ ...info, active: false })
        setMessage('Check notification permissions and enable background alerts again.')
        return
      }
      const result = await api('push', account, { action: 'test', testId, delay })
      // A fast push may have already arrived while the request was in flight.
      if (pending.current !== testId) return
      if (result.active === false) {
        setInfo({ ...info, active: false })
        setMessage('This subscription expired. Enable background alerts again.')
      } else if (result.scheduled) {
        setMessage('Test scheduled for 10 seconds from now. Close this tab without signing out.')
      } else if (result.accepted) {
        setMessage('The push service accepted your test. Check your device notifications.')
      } else {
        setMessage('Could not send the test. Check your connection and try again.')
      }
    } catch (err) {
      if (pending.current === testId)
        setMessage(
          err instanceof Error && /^(Too many attempts|Delay unavailable)/.test(err.message)
            ? err.message
            : 'Could not confirm the test. Check your connection and try again.',
        )
    } finally {
      setBusy(null)
    }
  }
  return (
    <section className="devicePush">
      <h3>Background alerts</h3>
      <p>
        {!supported
          ? 'This browser does not support Web Push here. Try an installed PWA on a supported device.'
          : info && !info.available
            ? 'Background delivery is unavailable on this server.'
            : info?.active
              ? 'Alerts are on while you’re signed in. Tests go only to this device and won’t publish a notice.'
              : 'Get alerts for new or revised notices and campus reminders, even with this tab closed. Alerts stop when your session ends.'}
      </p>
      {info?.available && (
        <>
          {info.active && (
            <label className="check">
              <input
                type="checkbox"
                checked={delay}
                disabled={!!busy}
                onChange={(event) => setDelay(event.target.checked)}
              />
              Wait 10 seconds so I can close the app
            </label>
          )}
          <div className="pushActions">
            {info.active && (
              <button type="button" className="btn primary" disabled={!!busy} onClick={sendTest}>
                <BellRing aria-hidden="true" />
                {busy === 'test' ? 'Sending…' : 'Send Test Notification'}
              </button>
            )}
            <button
              type="button"
              className={info.active ? 'link' : 'btn outline'}
              disabled={!!busy}
              onClick={toggle}
            >
              {busy === 'toggle'
                ? 'Updating…'
                : info.active
                  ? 'Turn off background alerts'
                  : 'Enable background alerts'}
            </button>
          </div>
        </>
      )}
      <div role="status" aria-live="polite">
        {message}
      </div>
    </section>
  )
}
