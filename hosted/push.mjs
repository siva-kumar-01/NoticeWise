import { buildPushPayload } from '@block65/webcrypto-web-push'
import { invalid } from '../server/validation.mjs'
import { matches } from '../src/domain.mjs'
import { profiles } from './directory.mjs'
import { sessionDigest, throttle } from './accounts.mjs'

// Only browser push relays may receive server requests. Never follow redirects.
function safeEndpoint(value) {
  if (typeof value !== 'string' || value.length > 2048) return false
  try {
    const u = new URL(value)
    if (u.protocol !== 'https:' || u.port || u.username || u.password || u.hash || u.pathname.length < 2)
      return false
    return (
      ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'].includes(
        u.hostname,
      ) || /^[a-z0-9-]+\.notify\.windows\.com$/.test(u.hostname)
    )
  } catch {
    return false
  }
}
function bytes(value, length) {
  if (typeof value !== 'string' || !/^[\w-]+$/.test(value) || value.length > 120)
    invalid('Invalid subscription.')
  const b = Uint8Array.fromBase64
    ? Uint8Array.fromBase64(value, { alphabet: 'base64url' })
    : Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
  if (b.length !== length) invalid('Invalid subscription.')
  return b
}
export async function subscription(request, env, user, data, ctx) {
  if (user.admin || !user.membership) invalid('Access denied.', 403)
  const db = env.DB
  const key = await sessionDigest(request)
  if (data === undefined) {
    if (!env.NOTICEWISE_VAPID_JWK) return { available: false }
    const { x, y } = JSON.parse(env.NOTICEWISE_VAPID_JWK)
    const publicKey = [4, ...bytes(x, 32), ...bytes(y, 32)]
    const active = await db
      .prepare('SELECT 1 FROM push_subscriptions WHERE session_digest=?')
      .bind(key)
      .first()
    return { available: true, active: !!active, publicKey }
  }
  if (data?.action === 'remove') {
    await db.prepare('DELETE FROM push_subscriptions WHERE session_digest=?').bind(key).run()
    return { active: false }
  }
  if (data?.action === 'test') {
    if (
      !env.NOTICEWISE_VAPID_JWK ||
      typeof data.delay !== 'boolean' ||
      typeof data.testId !== 'string' ||
      !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(data.testId) ||
      Object.keys(data).length !== 3
    )
      invalid('Invalid test request.')
    const lookup = () =>
      db
        .prepare(
          `SELECT p.*,s.expires FROM push_subscriptions p
           JOIN login_sessions s ON s.digest=p.session_digest
           JOIN accounts a ON a.id=s.account_id JOIN memberships m ON m.id=a.membership
           JOIN ${profiles} c ON c.university_id=m.university_id AND c.code=a.code
           WHERE p.session_digest=? AND s.expires>? AND m.id=? AND m.university_id=?
           AND m.active=1 AND m.admin=0 AND m.role=a.role AND m.email=a.email`,
        )
        .bind(key, Date.now(), user.membership, user.universityId)
        .first()
    const device = await lookup()
    if (!device) return { active: false }
    await throttle(db, 'push-test:' + user.membership, 5)
    const origin = new URL(request.url).origin
    const test = (row) => deliver(env, row, { kind: 'test', testId: data.testId }, origin, fetch)
    if (data.delay) {
      if (!ctx?.waitUntil) invalid('Delay unavailable. Try an immediate test.')
      ctx.waitUntil(
        (async () => {
          await new Promise((resolve) => setTimeout(resolve, 10000))
          // Never reuse a stale destination after logout, opt-out or a device change.
          const current = await lookup()
          if (current?.endpoint === device.endpoint) await test(current)
        })().catch(() => console.warn('Delayed push test unavailable')),
      )
      return { scheduled: true }
    }
    const status = await test(device).catch(() => 0)
    if (status === 404 || status === 410) return { active: false }
    return { accepted: status >= 200 && status < 300 }
  }
  if (data?.action !== 'subscribe' || !env.NOTICEWISE_VAPID_JWK || !safeEndpoint(data.endpoint))
    invalid('This push subscription is unavailable or unsupported.')
  const { p256dh, auth } = data.keys || {}
  try {
    bytes(auth, 16)
    await crypto.subtle.importKey(
      'raw',
      bytes(p256dh, 65),
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      [],
    )
  } catch {
    invalid('Invalid subscription.')
  }
  // A browser endpoint has one current account. A new opt-in replaces this device's prior binding.
  await db.batch([
    db
      .prepare('DELETE FROM push_subscriptions WHERE session_digest=? OR endpoint=?')
      .bind(key, data.endpoint),
    db
      .prepare('INSERT INTO push_subscriptions(session_digest,endpoint,p256dh,auth) VALUES (?,?,?,?)')
      .bind(key, data.endpoint, p256dh, auth),
  ])
  return { active: true }
}
export async function sendUpdates(env, publisher, notice, origin, send = fetch) {
  if (!env.NOTICEWISE_VAPID_JWK) return
  const db = env.DB
  const { results } = await db
    .prepare(
      `SELECT p.*,m.role,m.department,m.year,s.expires
 FROM push_subscriptions p JOIN login_sessions s ON s.digest=p.session_digest
 JOIN accounts a ON a.id=s.account_id JOIN memberships m ON m.id=a.membership
 JOIN ${profiles} c ON c.university_id=m.university_id AND c.code=a.code
 WHERE s.expires>? AND m.university_id=? AND m.active=1 AND m.admin=0 AND m.id<>?
 AND m.role=a.role AND m.email=a.email`,
    )
    .bind(Date.now(), publisher.universityId, publisher.membership)
    .all()
  const queue = results.filter((r) =>
    r.role === 'faculty'
      ? ['both', 'faculty'].includes(notice.recipients)
      : notice.recipients !== 'faculty' && matches(notice, r),
  )
  const kind = notice.version > 1 ? 'revision' : notice.kind === 'reminder' ? 'reminder' : 'notice'
  for (let i = 0; i < queue.length; i += 5)
    await Promise.allSettled(queue.slice(i, i + 5).map((r) => deliver(env, r, { kind }, origin, send)))
}

async function deliver(env, r, event, origin, send) {
  if (!safeEndpoint(r.endpoint) || r.expires <= Date.now()) return 0
  const { x, y, d } = JSON.parse(env.NOTICEWISE_VAPID_JWK)
  const publicKey = btoa(String.fromCharCode(4, ...bytes(x, 32), ...bytes(y, 32)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
  const vapid = { publicKey, privateKey: d, subject: origin }
  const subscription = { endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } }
  // No titles, links, membership identifiers or deadlines appear on a locked device.
  const message = {
    data: JSON.stringify(event),
    options: {
      ttl: Math.min(event.kind === 'test' ? 60 : 300, Math.floor((r.expires - Date.now()) / 1000)),
      urgency: event.kind === 'test' ? 'high' : 'normal',
    },
  }
  const payload = await buildPushPayload(message, subscription, vapid)
  const response = await send(r.endpoint, {
    ...payload,
    redirect: 'error',
    signal: AbortSignal.timeout(6500),
  })
  if ([404, 410].includes(response.status))
    await env.DB.prepare('DELETE FROM push_subscriptions WHERE session_digest=? AND endpoint=?')
      .bind(r.session_digest, r.endpoint)
      .run()
  await response.body?.cancel()
  return response.status
}
