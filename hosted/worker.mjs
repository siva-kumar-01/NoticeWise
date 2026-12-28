// Deploy only behind Sites' authenticated dispatch. Never expose a direct Worker URL.
import { invalid } from '../server/validation.mjs'
import { list, publish, removeNotice } from './notices.mjs'

import { manage } from './membership.mjs'
import { authenticate, accountSession, checkCookie, changeSuperPassword } from './accounts.mjs'
import { manageAdmins } from './super.mjs'
import { publicDirectory, profiles } from './directory.mjs'
import { subscription, sendUpdates } from './push.mjs'
import { emailPreferences, emailLink, dispatchMail } from './email.mjs'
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
export async function handle(request, env, assets = {}, ctx) {
  try {
    const url = new URL(request.url)
    if (url.pathname.startsWith('/api/')) {
      if (url.pathname === '/api/reminders/run' && request.method === 'POST') {
        return json(await dispatchMail(env, request))
      }
      if (url.pathname === '/api/reminders/link' && request.method === 'POST')
        return json(await emailLink(env.DB, await body(request, url)))
      if (url.pathname === '/api/directory' && request.method === 'GET') {
        const links = (await env.DB.prepare('SELECT code,domain FROM ' + profiles).all()).results
        const configured = new Map(links.map((p) => [p.code, p.domain]))
        return json(publicDirectory.map((u) => ({ ...u, domain: configured.get(u.code) || u.domain })))
      }
      const auth = /^\/api\/auth\/(register|login|admin-login|super-login|logout)$/.exec(url.pathname)
      if (auth) {
        if (request.method !== 'POST') invalid('Method not allowed.', 405)
        const result = await authenticate(request, env, auth[1], await body(request, url))
        return json(result.data, auth[1] === 'register' ? 201 : 200, result.cookie)
      }
      const user = await accountSession(request, env.DB)
      if (!user) invalid('Sign in to NoticeWise.', 401)
      if (url.pathname === '/api/session' && request.method === 'GET') return json(user)
      if (user.role === 'superadmin') {
        if (url.pathname === '/api/super/admins' && ['GET', 'POST'].includes(request.method))
          return json(
            await manageAdmins(
              env.DB,
              user,
              request.method === 'GET' ? undefined : await body(request, url),
            ),
          )
        if (url.pathname === '/api/super/password' && request.method === 'POST') {
          const result = await changeSuperPassword(env.DB, await body(request, url))
          return json(result.data, 200, result.cookie)
        }
        invalid('Access denied.', 403)
      }
      if (!user.membership || request.headers.get('x-noticewise-membership') !== user.membership)
        invalid('Sign in again.', 403)
      if (url.pathname === '/api/email' && ['GET', 'POST'].includes(request.method))
        return json(
          await emailPreferences(
            env,
            user,
            request.method === 'GET' ? undefined : await body(request, url),
          ),
        )
      if (url.pathname === '/api/push' && ['GET', 'POST'].includes(request.method)) {
        return json(
          await subscription(
            request,
            env,
            user,
            request.method === 'GET' ? undefined : await body(request, url),
            ctx,
          ),
        )
      }
      if (url.pathname === '/api/admin/delete-notice' && request.method === 'POST')
        return json(await removeNotice(env.DB, user, await body(request, url)))
      if (url.pathname === '/api/admin/settings' && user.admin && request.method === 'GET') {
        const campus = await env.DB.prepare(
          'SELECT code,domain FROM ' + profiles + ' WHERE university_id=?',
        )
          .bind(user.universityId)
          .first()
        return json({ campus, login: user.login })
      }
      if (url.pathname === '/api/faculty/members') {
        if (request.method === 'GET') return json(await manage(env, user))
        if (request.method === 'POST') return json(await manage(env, user, await body(request, url)))
        invalid('Method not allowed.', 405)
      }
      if (url.pathname !== '/api/' + user.role + '/notices') invalid('Access denied.', 403)
      if (request.method === 'GET') return json(await list(env.DB, user))
      if (user.role !== 'faculty') invalid('Students cannot publish or revise notices.', 403)
      if (request.method === 'POST') {
        const saved = await publish(env.DB, user, await body(request, url))
        const pending = sendUpdates(env, user, saved, url.origin).catch(() =>
          console.warn('Push dispatch unavailable'),
        )
        if (ctx?.waitUntil) ctx.waitUntil(pending)
        else await pending
        return json(saved, 201)
      }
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
