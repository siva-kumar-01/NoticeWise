// Explicitly opt in to a real desktop push on a temporary, isolated Chrome profile.
import { chromium } from '@playwright/test'
import { generateKeyPairSync } from 'node:crypto'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { withWorker } from '../tests/harness.mjs'

const context = await chromium.launchPersistentContext('', {
  channel: 'chrome',
  headless: true,
  permissions: ['notifications'],
  ignoreDefaultArgs: ['--disable-background-networking'],
  viewport: { width: 1280, height: 920 },
})
try {
  const page = await context.newPage()
  page.setDefaultTimeout(90000)
  await withWorker(
    page,
    async ({ env, setIdentity }) => {
      env.NOTICEWISE_VAPID_JWK = JSON.stringify(
        generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ format: 'jwk' }),
      )
      setIdentity({ 'x-noticewise-session': '2'.repeat(64) })
      await page.reload()
      const root = page.url()
      const btn = (name) => page.getByRole('button', { name, exact: true })
      const log = {
        browser: context.browser()?.version() || (await page.evaluate(() => navigator.userAgent)),
      }
      await btn('Notifications').click()
      await btn('Enable background alerts').click()
      await page.waitForFunction(() => document.querySelector('.devicePush [role=status]')?.textContent)
      assert.ok(
        await btn('Send Test Notification').isVisible(),
        'Could not register a real push subscription',
      )
      await btn('Send Test Notification').click()
      await page.getByText(/Test received by this browser/).waitFor({ timeout: 30000 })
      log.immediateReceived = new Date().toISOString()
      console.log('Test received through Chrome Web Push.')
      await page.screenshot({ path: '.tmp/push-received.png' })
      await page.evaluate(async () => {
        for (const n of await (
          await navigator.serviceWorker.ready
        ).getNotifications({ tag: 'noticewise-test' }))
          n.close()
      })
      await page.setViewportSize({ width: 390, height: 844 })
      await page.getByRole('checkbox', { name: /Wait 10 seconds/ }).check()
      await btn('Send Test Notification').click()
      await page.getByText(/Test scheduled/).waitFor()
      await page.screenshot({ path: '.tmp/push-scheduled.png' })
      await page.close()
      log.tabClosed = new Date().toISOString()
      assert.ok(context.pages().every((p) => !p.url().startsWith(root)))
      console.log('Closed all app tabs. Waiting for delayed push.')
      await new Promise((r) => setTimeout(r, 20000))
      log.reopened = new Date().toISOString()
      const reopened = await context.newPage()
      await reopened.goto(root)
      const records = await reopened.evaluate(async () =>
        (await (await navigator.serviceWorker.ready).getNotifications({ tag: 'noticewise-test' })).map(
          (n) => ({ timestamp: n.timestamp, body: n.body }),
        ),
      )
      assert.equal(records.length, 1)
      log.delayedReceived = new Date(records[0].timestamp).toISOString()
      assert.ok(log.delayedReceived > log.tabClosed && log.delayedReceived < log.reopened)
      assert.match(records[0].body, /Test notification received/)
      console.log(log)
      writeFileSync('.tmp/push-run.json', JSON.stringify(log, null, 2) + '\n')
      await reopened.evaluate(async () => {
        const r = await navigator.serviceWorker.ready
        await (await r.pushManager.getSubscription())?.unsubscribe()
      })
    },
    true,
  )
} finally {
  await context.close()
}
