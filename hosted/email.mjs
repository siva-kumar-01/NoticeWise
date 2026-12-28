import { invalid } from '../server/validation.mjs'
import { throttle } from './accounts.mjs'
import { list } from './notices.mjs'
import { profiles } from './directory.mjs'

const day = 86400000
const indiaDay = (time) => Math.floor((time + 330 * 60000) / day)
const milestones = [1, 3, 5, 7, 10]
const mailAddress = /^[a-z0-9._%+\-]+@[a-z0-9.-]+\.[a-z]{2,}$/i
const configured = (env) => /^[0-9a-f]{64}$/.test(env.NOTICEWISE_MAIL_TOKEN_SHA256 || '')
const digest = async (key) => {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')
}

// Public links carry only a single-purpose capability in a URL fragment.
// A mail scanner loading the page cannot turn reminders on or off.
export async function emailLink(db, input) {
  if (typeof input?.key !== 'string' || !/^[0-9a-f-]{36}$/.test(input.key))
    invalid('Invalid reminder link.')
  if (input.action === 'stop') {
    await db.prepare('DELETE FROM email_reminders WHERE stop_key=?').bind(input.key).run()
    return { stopped: true }
  }
  if (input.action !== 'confirm') invalid('Invalid reminder link.')
  const result = await db
    .prepare(
      `UPDATE email_reminders SET confirm_digest=NULL
     WHERE confirm_digest=? AND confirm_until>? AND EXISTS (
       SELECT 1 FROM memberships m WHERE m.id=email_reminders.membership
       AND m.email=email_reminders.address AND m.active=1 AND m.admin=0)`,
    )
    .bind(await digest(input.key), Date.now())
    .run()
  if (!result.meta.changes) invalid('This link has expired or was already used.', 410)
  return { confirmed: true }
}

export async function emailPreferences(env, user, data) {
  if (user.admin || !user.membership) invalid('Access denied.', 403)
  const db = env.DB
  const available =
    configured(env) &&
    mailAddress.test(user.email) &&
    !!(await db
      .prepare('SELECT 1 FROM email_sender_health WHERE id=1 AND last_poll>?')
      .bind(Date.now() - 45 * 60000)
      .first())
  if (data?.action === 'stop') {
    await db.prepare('DELETE FROM email_reminders WHERE membership=?').bind(user.membership).run()
    return { available, status: 'off' }
  }
  const prefs = await db
    .prepare('SELECT confirm_digest,confirm_until FROM email_reminders WHERE membership=? AND address=?')
    .bind(user.membership, user.email)
    .first()
  const status = !prefs
    ? 'off'
    : !prefs.confirm_digest
      ? 'on'
      : prefs.confirm_until > Date.now()
        ? 'pending'
        : 'off'
  if (data === undefined) return { available, status }
  if (data?.action === 'progress') {
    if (status !== 'off') await updateProgress(db, user, data.changes)
    return { status }
  }
  if (data?.action !== 'start' || !available) invalid('Email reminders are unavailable.')
  if (status === 'on') return { available, status }
  await throttle(db, 'reminder-confirm:' + user.email, 2)
  const result = await db
    .prepare(
      `INSERT INTO email_reminders(membership,address,confirm_digest,confirm_until,stop_key)
      VALUES(?,?,?,?,?) ON CONFLICT(membership) DO UPDATE SET confirm_digest=excluded.confirm_digest,
      confirm_until=excluded.confirm_until,stop_key=excluded.stop_key
      WHERE email_reminders.confirm_digest IS NOT NULL`,
    )
    .bind(user.membership, user.email, 'queued', Date.now() + day, crypto.randomUUID())
    .run()
  if (!result.meta.changes) return { available, status: 'on' }
  return { available, status: 'pending' }
}

// Accept only state for current, visible campus notices. Personal tasks never leave the device.
async function updateProgress(db, user, changes) {
  if (!Array.isArray(changes) || changes.length < 1 || changes.length > 50) invalid('Invalid progress.')
  const allowed = new Map(
    (await list(db, user)).filter((n) => user.role === 'student' || n.incoming).map((n) => [n.id, n]),
  )
  const writes = changes.map((item) => {
    const n = allowed.get(item?.id)
    if (!n || n.version !== item.version) invalid('Refresh to update this notice.', 409)
    if (
      (item.read !== true && item.done === undefined) ||
      (item.done !== undefined && (!n.due || typeof item.done !== 'boolean'))
    )
      invalid('Invalid progress.')
    return db
      .prepare(
        `INSERT INTO reminder_progress(membership,notice_id,read_version,done_due)
       VALUES(?,?,?,?) ON CONFLICT(membership,notice_id) DO UPDATE SET
       read_version=max(read_version,excluded.read_version),
       done_due=CASE WHEN ?=1 THEN excluded.done_due ELSE done_due END`,
      )
      .bind(
        user.membership,
        n.id,
        item.read ? n.version : 0,
        item.done ? n.due : '',
        item.done === undefined ? 0 : 1,
      )
  })
  await db.batch(writes)
}

export async function needsEmail(db, user, time) {
  const notices = await list(db, user)
  const { results } = await db
    .prepare('SELECT * FROM reminder_progress WHERE membership=?')
    .bind(user.membership)
    .all()
  const state = new Map(results.map((r) => [r.notice_id, r]))
  return notices.some((n) => {
    if (user.role === 'faculty' && !n.incoming) return false
    if (!milestones.includes(indiaDay(time) - indiaDay(Date.parse(n.created)))) return false
    const record = state.get(n.id)
    return (record?.read_version ?? 0) < n.version || (!!n.due && n.due !== record?.done_due)
  })
}

// A private time-driven Gmail script pulls one recipient at a time. Claim before
// returning it so a second trigger cannot send the same day's message.
export async function dispatchMail(env, request, time = Date.now()) {
  const token = request.headers.get('x-noticewise-mail')
  if (
    !configured(env) ||
    !token ||
    token.length > 160 ||
    (await digest(token)) !== env.NOTICEWISE_MAIL_TOKEN_SHA256
  )
    invalid('Sender authentication required.', 401)
  const db = env.DB
  // A connection check must never claim an actual recipient or mark a trigger healthy.
  const check = request.headers.get('x-noticewise-check')
  if (check !== null) {
    if (check !== 'self') invalid('Unknown sender check.')
    return { action: 'test', days: milestones }
  }
  await db
    .prepare(
      'INSERT INTO email_sender_health(id,last_poll) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET last_poll=excluded.last_poll WHERE last_poll<?',
    )
    .bind(Date.now(), Date.now() - 60000)
    .run()
  const today = indiaDay(time)
  const morning = (time + 330 * 60000) % day >= 9 * 3600000
  const { results } = await db
    .prepare(
      `SELECT e.membership,e.address,e.stop_key,e.confirm_digest,m.university_id AS universityId,
       m.user_id AS id,m.role,m.department,m.year FROM email_reminders e
       JOIN memberships m ON e.membership=m.id JOIN accounts a ON m.id=a.membership
       JOIN ${profiles} c ON c.university_id=m.university_id AND c.code=a.code
       WHERE e.address=m.email AND m.active=1 AND m.admin=0 AND a.role=m.role AND a.email=m.email
       AND ((e.confirm_digest='queued' AND e.confirm_until>?) OR
            (e.confirm_digest IS NULL AND e.checked_day<? AND ?=1))
       ORDER BY e.confirm_digest IS NULL,e.checked_day,e.membership LIMIT 8`,
    )
    .bind(time, today, morning ? 1 : 0)
    .all()
  for (const user of results) {
    if (user.confirm_digest === 'queued') {
      const key = crypto.randomUUID()
      const claim = await db
        .prepare(
          "UPDATE email_reminders SET confirm_digest=? WHERE membership=? AND stop_key=? AND confirm_digest='queued'",
        )
        .bind(await digest(key), user.membership, user.stop_key)
        .run()
      if (claim.meta.changes) return { to: user.address, action: 'confirm', key }
      continue
    }
    const eligible = await needsEmail(db, user, time)
    const claim = await db
      .prepare(
        `UPDATE email_reminders SET checked_day=? WHERE membership=? AND stop_key=?
       AND confirm_digest IS NULL AND checked_day<?
       AND EXISTS(SELECT 1 FROM memberships m WHERE m.id=email_reminders.membership AND m.active=1
       AND m.admin=0 AND m.email=email_reminders.address AND m.university_id=?)`,
      )
      .bind(today, user.membership, user.stop_key, today, user.universityId)
      .run()
    if (claim.meta.changes && eligible) return { to: user.address, action: 'remind', key: user.stop_key }
  }
  return { more: results.length === 8 }
}
