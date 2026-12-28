import { chromium } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import { existsSync, writeFileSync, readFileSync, readdirSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { generateKeyPairSync } from 'node:crypto'
import { withWorker } from '../tests/harness.mjs'
const browser = await chromium.launch({
  channel:
    process.env.NOTICEWISE_BROWSER ||
    (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'chrome' : undefined),
})
const results = []
const timings = []
const base = '.tmp/client/assets/'
const files = readdirSync(base).filter((name) => /^index-.*\.(css|js)$/.test(name))
const size = files.reduce((n, file) => n + gzipSync(readFileSync(base + file)).length, 0)
async function measure(page, screen) {
  await page.evaluate(() => document.fonts.ready)
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  const violations = result.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    n: v.nodes.length,
    examples: v.nodes.slice(0, 4).map((n) => [n.target, n.failureSummary]),
  }))
  results.push({
    screen,
    violations,
    overflow,
    passes: result.passes.length,
    incomplete: result.incomplete.map((r) => r.id),
  })
  console.log(
    screen,
    'violations',
    violations.map((v) => v.id + ' ' + v.n).join(', ') || 'none',
    'overflow',
    overflow,
  )
}
try {
  for (const width of [390, 1440]) {
    const context = await browser.newContext({
      viewport: { width, height: width === 390 ? 844 : 940 },
      locale: 'en-IN',
    })
    const page = await context.newPage()
    await withWorker(
      page,
      async ({ headers, setIdentity }) => {
        const root = page.url()
        await page.getByText('Welcome back').waitFor()
        await measure(page, width + ' sign-in')
        await page.getByText('Register', { exact: true }).click()
        await page.getByLabel('University name').fill('Chandigarh University')
        await page.getByRole('option', { name: /U-0747/ }).waitFor()
        await measure(page, width + ' university search')
        await page.getByRole('option', { name: /U-0747/ }).click()
        await page.getByText('Faculty', { exact: true }).click()
        await measure(page, width + ' faculty registration')
        await page.goto(root + '?demo=1')
        await page.getByRole('button', { name: 'Generate draft' }).waitFor()
        await measure(page, width + ' demo start')
        await page.getByText('Generate draft').click()
        await measure(page, width + ' targeting')
        await page.getByText('Send in demo').click()
        await page.getByText('Mark complete').click()
        await page.getByText('Apply revision').click()
        await measure(page, width + ' revised deadline')
        setIdentity(headers)
        await page.goto(root)
        await page.getByText('Create notice', { exact: true }).first().waitFor()
        await measure(page, width + ' university admin')
        if (width === 1440) {
          await page.getByRole('button', { name: 'Members', exact: true }).click()
          await page.getByRole('dialog').waitFor()
          await measure(page, 'member management')
        }
      },
      'browser',
    )
    await withWorker(
      page,
      async ({ env, setIdentity }) => {
        env.NOTICEWISE_VAPID_JWK = JSON.stringify(
          generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ format: 'jwk' }),
        )
        env.NOTICEWISE_MAIL_TOKEN_SHA256 = 'c'.repeat(64)
        await env.DB.prepare('INSERT INTO email_sender_health VALUES(1,?)').bind(Date.now()).run()
        setIdentity({ 'x-noticewise-session': '2'.repeat(64) })
        await page.addInitScript(() => {
          Object.defineProperty(Notification, 'permission', { get: () => 'granted' })
          PushManager.prototype.getSubscription = async () => ({})
        })
        await env.DB.prepare(
          "INSERT INTO push_subscriptions SELECT digest,'https://fcm.googleapis.com/fcm/send/audit','unused','unused' FROM login_sessions WHERE account_id='test2'",
        )
          .bind()
          .run()
        await page.reload()
        await page.getByRole('button', { name: 'Notifications', exact: true }).click()
        await page.getByRole('button', { name: 'Send Test Notification' }).waitFor()
        await page.getByRole('button', { name: 'Enable email reminders' }).waitFor()
        await measure(page, width + ' notification settings')
      },
      true,
    )
    await context.close()
  }
  for (let sample = 0; sample < 5; sample++) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      serviceWorkers: 'block',
    })
    const page = await context.newPage()
    await withWorker(page, async () => {
      await page.getByText('Welcome back').waitFor()
      await page.evaluate(() => document.fonts.ready)
      await page.evaluate(
        () =>
          new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
      )
      timings.push(
        await page.evaluate(() => ({
          ready: Math.round(performance.now()),
          fcp: Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime || 0),
          load: Math.round(performance.getEntriesByType('navigation')[0].loadEventEnd),
        })),
      )
    })
    await context.close()
  }
  const report = { version: browser.version(), size, timings, results }
  writeFileSync('.tmp/audit.json', JSON.stringify(report, null, 2))
  console.log('Chrome', report.version, 'initial gzip bytes', size, 'cold local ms', timings)
  if (results.some((r) => r.violations.length || r.overflow) || size > 150000) process.exitCode = 1
} finally {
  await browser.close()
}
