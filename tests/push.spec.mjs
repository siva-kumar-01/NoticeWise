import { test, expect } from '@playwright/test'
import { createHash, generateKeyPairSync, randomBytes } from 'node:crypto'
import { withWorker } from './harness.mjs'

test('student alerts need permission and can be turned off after reopening the panel', async ({
  page,
}) => {
  const keys = () =>
    generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ format: 'jwk' })
  const { x, y } = keys()
  const sub = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/local-fixture',
    keys: {
      auth: randomBytes(16).toString('base64url'),
      p256dh: Buffer.concat([
        Buffer.from([4]),
        Buffer.from(x, 'base64url'),
        Buffer.from(y, 'base64url'),
      ]).toString('base64url'),
    },
  }
  await withWorker(
    page,
    async ({ env, setIdentity }) => {
      env.NOTICEWISE_VAPID_JWK = JSON.stringify(keys())
      setIdentity({ 'x-noticewise-session': '2'.repeat(64) })
      // Simulate the permission dialog and external push relay. Exercise the real app, service worker registration and session API.
      await page.addInitScript((subscription) => {
        let active = null
        let permission = 'default'
        Object.defineProperty(Notification, 'permission', { get: () => permission })
        Notification.requestPermission = async () =>
          (permission = permission === 'default' ? 'denied' : 'granted')
        PushManager.prototype.getSubscription = async () => active
        PushManager.prototype.subscribe = async (opts) => {
          if (
            !opts.userVisibleOnly ||
            opts.applicationServerKey.length !== 65 ||
            permission !== 'granted'
          )
            throw Error('Unexpected subscribe')
          active = { toJSON: () => subscription }
          return active
        }
      }, sub)
      await page.reload()
      const count = async () =>
        (await env.DB.prepare('SELECT count(*) n FROM push_subscriptions').first()).n
      const button = (name) => page.getByRole('button', { name, exact: true })
      await button('Notifications').click()
      const enable = button('Enable background alerts')
      const send = button('Send Test Notification')
      await expect(send).toHaveCount(0)
      await enable.click()
      await expect(page.getByText(/Allow notifications in browser settings/)).toBeVisible()
      expect(await count()).toBe(0)
      await enable.click()
      await expect(page.getByText(/Background alerts enabled/)).toBeVisible()
      expect(await count()).toBe(1)
      await button('Close').click()
      await button('Notifications').click()
      const replies = [{ accepted: true }, { accepted: false }, { scheduled: true }]
      const probes = []
      await page.route('**/api/push', async (route) => {
        if (route.request().method() !== 'POST') return route.continue()
        const input = route.request().postDataJSON()
        if (input?.action !== 'test') return route.continue()
        probes.push(input)
        return route.fulfill({ json: replies.shift() })
      })
      await send.click()
      await expect(page.getByText(/push service accepted/)).toBeVisible()
      await expect(page.getByText(/Test received by this browser/)).toHaveCount(0)
      await send.click()
      await expect(page.getByText(/Could not send the test/)).toBeVisible()
      await page.setViewportSize({ width: 390, height: 844 })
      await page.getByLabel(/Wait 10 seconds/).check()
      await send.click()
      await expect(page.getByText(/Test scheduled/)).toBeVisible()
      expect(probes.map((p) => p.delay)).toEqual([false, false, true])
      expect(new Set(probes.map((p) => p.testId)).size).toBe(3)
      expect(await page.getByRole('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
        true,
      )
      await button('Turn off background alerts').click()
      await expect(send).toHaveCount(0)
      await expect(page.getByText(/Background alerts off/)).toBeVisible()
      expect(await count()).toBe(0)
    },
    true,
  )
})

test('faculty can enable and stop email reminders without changing their sign-in', async ({ page }) => {
  await withWorker(
    page,
    async ({ env, setIdentity }) => {
      const sender = crypto.randomUUID()
      env.NOTICEWISE_MAIL_TOKEN_SHA256 = createHash('sha256').update(sender).digest('hex')
      setIdentity({ 'x-noticewise-session': '3'.repeat(64) })
      const root = page.url()
      await page.request.post(root + 'api/reminders/run', { headers: { 'x-noticewise-mail': sender } })
      await page.reload()
      const click = (name) => page.getByRole('button', { name, exact: true }).click()
      await click('Notifications')
      await click('Enable email reminders')
      await expect(page.getByText(/Check faculty@example.test/)).toBeVisible()
      const job = await (
        await page.request.post(root + 'api/reminders/run', { headers: { 'x-noticewise-mail': sender } })
      ).json()
      expect(job.action).toBe('confirm')
      const link = await page.context().newPage()
      await link.goto(root + '#reminders/confirm/' + job.key)
      await link.getByRole('button', { name: 'Confirm email reminders' }).click()
      await expect(link.getByText('Email reminders are now on.')).toBeVisible()
      await link.close()
      await page.reload()
      await click('Notifications')
      await expect(page.getByText(/Reminders are on for faculty/)).toBeVisible()
      await page.screenshot({ path: '.tmp/email-preferences.png' })
      await click('Turn off email reminders')
      await expect(page.getByRole('button', { name: 'Enable email reminders' })).toBeVisible()
    },
    true,
  )
})
