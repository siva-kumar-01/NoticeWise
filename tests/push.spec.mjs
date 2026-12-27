import { test, expect } from '@playwright/test'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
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
      await enable.click()
      await expect(page.getByText(/Allow notifications in browser settings/)).toBeVisible()
      expect(await count()).toBe(0)
      await enable.click()
      await expect(page.getByText(/Background alerts enabled/)).toBeVisible()
      expect(await count()).toBe(1)
      await page.getByRole('dialog').getByLabel('Close').click()
      await button('Notifications').click()
      await button('Turn off background alerts').click()
      await expect(page.getByText(/Background alerts off/)).toBeVisible()
      expect(await count()).toBe(0)
    },
    true,
  )
})
