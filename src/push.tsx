import { useState, useEffect } from 'react'
import { api, type Session } from './access'

interface PushInfo {
  available: boolean
  active?: boolean
  publicKey?: number[]
}

export function DevicePush({ account }: { account: Session }) {
  const [info, setInfo] = useState<PushInfo>()
  const [busy, setBusy] = useState(false)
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
    }
  }, [account, supported])
  async function toggle() {
    if (!worker || !info?.publicKey || busy) return
    setBusy(true)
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
      setBusy(false)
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
            : 'Get a private alert for new or revised notices and published reminders while signed in, even with this tab closed. Signing out or session expiry ends delivery.'}
      </p>
      {info?.available && (
        <button type="button" className="btn outline" disabled={busy} onClick={toggle}>
          {busy ? 'Updating…' : info.active ? 'Turn off background alerts' : 'Enable background alerts'}
        </button>
      )}
      <div role="status">{message}</div>
    </section>
  )
}
