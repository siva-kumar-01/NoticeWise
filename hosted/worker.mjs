// Deploy only behind Sites' authenticated dispatch. Never expose a direct Worker URL.
import { validate, invalid } from '../server/validation.mjs'
import { changed, matches } from '../src/domain.mjs'

import { principal, register, manage } from './membership.mjs'
import { authenticate, accountSession, checkCookie, requests } from './accounts.mjs'
import { publicDirectory } from './directory.mjs'
const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
}
const json = (data, status = 200, cookie) =>
  Response.json(data, {
    status,
    headers: cookie ? { ...privateHeaders, 'Set-Cookie': cookie } : privateHeaders,
  })
async function body(request, url) {
  if (
    request.headers.get('origin') !== url.origin ||
    request.headers.get('sec-fetch-site') === 'cross-site'
  )
    invalid('Use the NoticeWise app to publish.', 403)
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json')
    invalid('Expected a JSON notice.', 415)
  const reader = request.body?.getReader()
  if (!reader) invalid('Missing notice.')
  const decoder = new TextDecoder()
  let length = 0,
    text = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.byteLength
    if (length > 100000) {
      await reader.cancel()
      invalid('Notice too large.', 413)
    }
    text += decoder.decode(value, { stream: true })
  }
  try {
    return JSON.parse(text + decoder.decode())
  } catch {
    invalid('Invalid JSON.')
  }
}
async function list(db, user) {
  const faculty = user.role === 'faculty'
  const statement = faculty
    ? db
        .prepare(
          `SELECT content FROM notice_versions
  WHERE owner_id=? AND (university_id=? OR (university_id IS NULL AND ?=1))
  ORDER BY notice_id,version DESC`,
        )
        .bind(user.id, user.universityId, user.operator ? 1 : 0)
    : db
        .prepare(
          'SELECT content FROM notice_versions WHERE university_id=? ORDER BY notice_id,version DESC',
        )
        .bind(user.universityId)
  const { results } = await statement.all()
  const latest = new Map()
  for (const row of results) {
    const n = JSON.parse(row.content)
    if (latest.has(n.id)) {
      if (faculty || matches(n, user)) latest.get(n.id).history.push(n)
    } else latest.set(n.id, { ...n, history: [] })
  }
  // A retargeted notice must disappear completely, including its older revisions.
  return [...latest.values()]
    .filter((n) => faculty || matches(n, user))
    .sort((a, b) => b.created.localeCompare(a.created))
}
async function publish(db, user, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) invalid('A notice is required.')
  const fields = validate({ ...input, source: user.name })
  const id = input.id ?? crypto.randomUUID()
  if (typeof id !== 'string' || !/^[-0-9a-f]{36}$/i.test(id)) invalid('Invalid notice ID.')
  let version = 1
  if (input.id != null) {
    const prior = await db
      .prepare(
        'SELECT content FROM notice_versions WHERE owner_id=? AND notice_id=? AND (university_id=? OR (university_id IS NULL AND ?=1)) ORDER BY version DESC LIMIT 1',
      )
      .bind(user.id, id, user.universityId, user.operator ? 1 : 0)
      .first()
    if (!prior) invalid('Notice not found.', 404)
    const previous = JSON.parse(prior.content)
    if (input.version !== previous.version) invalid('A newer revision exists. Reopen the notice.', 409)
    if (!changed(previous, { ...fields, attachment: '' }).length)
      invalid('Make a change before publishing a revision.')
    version = previous.version + 1
  }
  const current = { ...fields, id, version, created: new Date().toISOString(), attachment: '' }
  // The composite primary key makes two simultaneous revisions mutually exclusive.
  const result = await db
    .prepare(
      'INSERT INTO notice_versions (owner_id,notice_id,version,content,university_id) VALUES (?,?,?,?,?) ON CONFLICT (owner_id,notice_id,version) DO NOTHING',
    )
    .bind(user.id, id, version, JSON.stringify(current), user.universityId)
    .run()
  if (result.meta.changes !== 1) invalid('This version was already published. Reopen the notice.', 409)
  return current
}
export async function handle(request, env, assets = {}) {
  try {
    const url = new URL(request.url)
    if (url.pathname.startsWith('/api/')) {
      if (url.pathname === '/api/directory' && request.method === 'GET') {
        const profiles = (await env.DB.prepare('SELECT code,domain FROM campus_profiles').all()).results
        const configured = new Map(profiles.map((p) => [p.code, p.domain]))
        return json(publicDirectory.map((u) => ({ ...u, domain: configured.get(u.code) || u.domain })))
      }
      const auth = /^\/api\/auth\/(register|login|logout)$/.exec(url.pathname)
      if (auth) {
        if (request.method !== 'POST') invalid('Method not allowed.', 405)
        const result = await authenticate(request, env, auth[1], await body(request, url))
        return json(result.data, auth[1] === 'register' ? 201 : 200, result.cookie)
      }
      const user = (await accountSession(request, env.DB)) || (await principal(request, env))
      if (url.pathname === '/api/session' && request.method === 'GET') return json(user)
      if (url.pathname === '/api/universities' && request.method === 'POST' && user.role === 'setup')
        return json(await register(env, user, await body(request, url)), 201)
      if (!user.membership || request.headers.get('x-noticewise-membership') !== user.membership)
        invalid('Sign in again.', 403)
      if (url.pathname === '/api/universities' && request.method === 'POST')
        return json(await register(env, user, await body(request, url)), 201)
      if (url.pathname === '/api/faculty/requests') {
        if (request.method === 'GET') return json(await requests(env.DB, user))
        if (request.method === 'POST')
          return json(await requests(env.DB, user, await body(request, url)))
        invalid('Method not allowed.', 405)
      }
      if (url.pathname === '/api/faculty/members') {
        if (request.method === 'GET') return json(await manage(env, user))
        if (request.method === 'POST') return json(await manage(env, user, await body(request, url)))
        invalid('Method not allowed.', 405)
      }
      if (url.pathname !== '/api/' + user.role + '/notices') invalid('Access denied.', 403)
      if (request.method === 'GET') return json(await list(env.DB, user))
      if (user.role !== 'faculty') invalid('Students cannot publish or revise notices.', 403)
      if (request.method === 'POST')
        return json(await publish(env.DB, user, await body(request, url)), 201)
      invalid('Method not allowed.', 405)
    }
    if (!['GET', 'HEAD'].includes(request.method)) invalid('Method not allowed.', 405)
    const path = url.pathname === '/' ? '/index.html' : url.pathname
    if (!Object.hasOwn(assets, path)) invalid('Not found.', 404)
    const [mime, base64] = assets[path]
    const bytes =
      request.method === 'HEAD' ? null : Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
    return new Response(bytes, { headers: { ...privateHeaders, 'Content-Type': mime } })
  } catch (error) {
    if (error.status >= 400 && error.status < 500)
      return json(
        { error: error.message },
        error.status,
        error.status === 401 && new URL(request.url).pathname === '/api/session'
          ? checkCookie
          : undefined,
      )
    return json({ error: 'NoticeWise is unavailable. Please try again.' }, 500)
  }
}
