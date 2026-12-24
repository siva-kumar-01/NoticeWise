// Deploy only behind Sites' authenticated dispatch. Never expose a direct Worker URL.
import { validate, invalid } from '../server/validation.mjs'
import { changed } from '../src/domain.mjs'

const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
}
const json = (data, status = 200) => Response.json(data, { status, headers: privateHeaders })
function principal(request, env) {
  const headers = request.headers
  const id = headers.get('oai-authenticated-user-id')?.trim()
  const email = headers.get('oai-authenticated-user-email')?.trim().toLowerCase()
  if (!id || !email) invalid('Sign in to NoticeWise.', 401)
  if (!env.NOTICEWISE_OWNER_EMAIL || email !== env.NOTICEWISE_OWNER_EMAIL.trim().toLowerCase())
    invalid('This workspace is private.', 403)
  let name = ''
  const fullName = headers.get('oai-authenticated-user-full-name')
  if (fullName && headers.get('oai-authenticated-user-full-name-encoding') === 'percent-encoded-utf-8') {
    try {
      name = decodeURIComponent(fullName)
        .trim()
        .replace(/[\x00-\x1f]/g, '')
        .slice(0, 70)
    } catch {}
  }
  return { id, name: name || email.split('@')[0].slice(0, 70) || 'Owner', role: 'owner' }
}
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
async function list(db, owner) {
  const { results } = await db
    .prepare('SELECT content FROM notice_versions WHERE owner_id=? ORDER BY notice_id, version DESC')
    .bind(owner)
    .all()
  const latest = new Map()
  for (const row of results) {
    const n = JSON.parse(row.content)
    if (latest.has(n.id)) latest.get(n.id).history.push(n)
    else latest.set(n.id, { ...n, history: [] })
  }
  return [...latest.values()].sort((a, b) => b.created.localeCompare(a.created))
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
        'SELECT content FROM notice_versions WHERE owner_id=? AND notice_id=? ORDER BY version DESC LIMIT 1',
      )
      .bind(user.id, id)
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
      'INSERT INTO notice_versions (owner_id,notice_id,version,content) VALUES (?,?,?,?) ON CONFLICT (owner_id,notice_id,version) DO NOTHING',
    )
    .bind(user.id, id, version, JSON.stringify(current))
    .run()
  if (result.meta.changes !== 1) invalid('This version was already published. Reopen the notice.', 409)
  return current
}
export async function handle(request, env, assets = {}) {
  try {
    const url = new URL(request.url)
    const user = principal(request, env)
    if (url.pathname === '/api/session' && request.method === 'GET') return json(user)
    if (url.pathname === '/api/notices') {
      if (request.method === 'GET') return json(await list(env.DB, user.id))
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
    if (error.status >= 400 && error.status < 500) return json({ error: error.message }, error.status)
    return json({ error: 'NoticeWise is unavailable. Please try again.' }, 500)
  }
}
